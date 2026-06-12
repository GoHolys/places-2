import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path
from typing import Literal

import sentry_sdk
from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from redis.exceptions import RedisError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.errors import ApiError, install_error_handlers
from app.core.logging import configure_logging
from app.core.rate_limits import rate_limit_middleware
from app.core.request_limits import request_body_limit_middleware
from app.core.redis import redis_client
from app.core.security_headers import security_headers_middleware
from app.core.telemetry import configure_telemetry
from app.modules.admin.admin_router import router as admin_router
from app.modules.analytics.analytics_router import router as analytics_router
from app.modules.auth.auth_router import router as auth_router
from app.modules.discovery.discovery_router import router as discovery_router
from app.modules.places.places_router import router as places_router
from app.modules.preferences.preferences_router import router as preferences_router
from app.modules.saved.saved_router import router as saved_router
from app.modules.schema_validation import StrictModel
from app.modules.users.users_router import router as users_router


READINESS_CHECK_TIMEOUT_SECONDS = 3.0


class StatusResponse(StrictModel):
    status: Literal["ok", "ready"]


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.redis = redis_client
    yield
    await redis_client.aclose()


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging()
    if settings.sentry_dsn:
        sentry_sdk.init(dsn=str(settings.sentry_dsn), environment=settings.environment)

    app = FastAPI(
        title="Smart Tourist Discovery API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.middleware("http")(rate_limit_middleware)
    app.middleware("http")(request_body_limit_middleware)
    app.middleware("http")(security_headers_middleware)
    install_error_handlers(app)
    configure_telemetry(app)

    app.include_router(auth_router, prefix="/auth", tags=["auth"])
    app.include_router(users_router, prefix="/users", tags=["users"])
    app.include_router(preferences_router, prefix="/preferences", tags=["preferences"])
    app.include_router(discovery_router, prefix="/discovery", tags=["discovery"])
    app.include_router(places_router, prefix="/places", tags=["places"])
    app.include_router(saved_router, prefix="/saved-places", tags=["saved places"])
    app.include_router(analytics_router, prefix="/events", tags=["events"])
    app.include_router(admin_router, prefix="/admin", tags=["admin"])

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
