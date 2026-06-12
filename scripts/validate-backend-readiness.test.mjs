import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateBackendReadiness,
  validateBackendReadinessDockerfile,
  validateBackendReadinessText
} from "./validate-backend-readiness.mjs";

test("accepts hardened backend readiness checks", () => {
  assert.deepEqual(validateBackendReadiness({ root: fixtureRoot() }), []);
});

test("rejects weakened readiness checks", () => {
  const errors = validateBackendReadinessText(
    mainText()
      .replace("READINESS_CHECK_TIMEOUT_SECONDS = 3.0", "READINESS_CHECK_TIMEOUT_SECONDS = 30.0")
      .replace('status: Literal["ok", "ready"]', "status: str")
      .replace('return StatusResponse(status="ok")', 'return {"status": "ok"}')
      .replace("await verify_database_migrations(session)", "# skipped")
      .replace(
        "async with asyncio.timeout(READINESS_CHECK_TIMEOUT_SECONDS):\n            response = await redis.ping()",
        "response = await redis.ping()"
      )
      .replace('response == b"PONG"', 'response == b"OK"')
      .replace('await session.execute(text("select 1"))', 'await session.execute(text("select now()"))')
      .replace('text("select version_num from alembic_version")', 'text("select 1")')
      .replace("if current_revisions != expected_revisions:", "if not current_revisions:")
      .replace("if len(heads) != 1:", "if False:")
      .replace('Config(str(project_root / "alembic.ini"))', 'Config("alembic.ini")')
  );

  assert.deepEqual(errors, [
    "backend readiness probes must use the bounded 3 second timeout.",
    "backend health/readiness responses must use the strict StatusResponse schema.",
    "backend /health must return the stable ok StatusResponse envelope.",
    "backend /ready must check Redis, database connectivity, and exact migrations before returning ready.",
    "backend Redis readiness must require a successful bounded ping and stable 503 error.",
    "backend Redis readiness must only accept True, PONG, or b'PONG' ping responses.",
    "backend database readiness must require a bounded select 1 probe and stable 503 error.",
    "backend migration readiness must require exact Alembic heads with stable unavailable and pending errors.",
    "backend expected_migration_head must reject multiple Alembic heads.",
    "backend expected_migration_heads must derive non-empty Alembic heads from backend/alembic.ini."
  ]);
});

test("rejects Docker healthchecks that do not call readiness", () => {
  assert.deepEqual(
    validateBackendReadinessDockerfile("HEALTHCHECK CMD curl -f http://localhost:8000/health || exit 1"),
    ["backend Docker healthcheck must call /ready, not only /health or a process probe."]
  );
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-backend-readiness-"));
  mkdirSync(join(root, "backend", "app"), { recursive: true });
  writeFileSync(join(root, "backend", "app", "main.py"), mainText());
  writeFileSync(
    join(root, "backend", "Dockerfile"),
    "HEALTHCHECK CMD curl -f http://localhost:8000/ready || exit 1\n"
  );
  return root;
}

function mainText() {
  return `
READINESS_CHECK_TIMEOUT_SECONDS = 3.0


class StatusResponse(StrictModel):
    status: Literal["ok", "ready"]


def create_app() -> FastAPI:
    app = FastAPI()

    @app.get("/health", response_model=StatusResponse)
    async def health() -> StatusResponse:
        return StatusResponse(status="ok")

    @app.get("/ready", response_model=StatusResponse)
    async def ready() -> StatusResponse:
        await verify_redis(redis_client)
        async with SessionLocal() as session:
            await verify_database_connection(session)
            await verify_database_migrations(session)
        return StatusResponse(status="ready")

    return app


async def verify_redis(redis) -> None:
    try:
        async with asyncio.timeout(READINESS_CHECK_TIMEOUT_SECONDS):
            response = await redis.ping()
    except (TimeoutError, RedisError) as exc:
        raise ApiError(503, "redis_unavailable", "Redis is unavailable.") from exc
    if not redis_ping_succeeded(response):
        raise ApiError(503, "redis_unavailable", "Redis is unavailable.")


def redis_ping_succeeded(response: object) -> bool:
    return response is True or response == "PONG" or response == b"PONG"


async def verify_database_connection(session: AsyncSession) -> None:
    try:
        async with asyncio.timeout(READINESS_CHECK_TIMEOUT_SECONDS):
            await session.execute(text("select 1"))
    except (TimeoutError, SQLAlchemyError) as exc:
        raise ApiError(503, "database_unavailable", "Database is unavailable.") from exc


async def verify_database_migrations(session: AsyncSession) -> None:
    try:
        async with asyncio.timeout(READINESS_CHECK_TIMEOUT_SECONDS):
            result = await session.execute(text("select version_num from alembic_version"))
            current_revisions = frozenset(
                str(revision) for revision in result.scalars().all() if revision is not None
            )
    except (TimeoutError, SQLAlchemyError) as exc:
        raise ApiError(
            503,
            "database_migrations_unavailable",
            "Database migration state is unavailable.",
        ) from exc
    expected_revisions = expected_migration_heads()
    if current_revisions != expected_revisions:
        raise ApiError(
            503,
            "database_migrations_pending",
            "Database migrations are not up to date.",
        )


@lru_cache
def expected_migration_head() -> str:
    heads = expected_migration_heads()
    if len(heads) != 1:
        raise RuntimeError("Alembic has multiple migration heads configured.")
    return next(iter(heads))


@lru_cache
def expected_migration_heads() -> frozenset[str]:
    project_root = Path(__file__).resolve().parent.parent
    config = Config(str(project_root / "alembic.ini"))
    script = ScriptDirectory.from_config(config)
    heads = frozenset(script.get_heads())
    if not heads:
        raise RuntimeError("Alembic migration head is not configured.")
    return heads
`;
}
