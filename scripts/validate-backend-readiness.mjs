#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateBackendReadiness({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`backend_readiness_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_readiness_ok");
}

export function validateBackendReadiness({ root }) {
  const mainPath = resolve(root, "backend", "app", "main.py");
  const dockerfilePath = resolve(root, "backend", "Dockerfile");
  const errors = [];

  if (!existsSync(mainPath)) {
    errors.push("backend/app/main.py is required.");
  }
  if (!existsSync(dockerfilePath)) {
    errors.push("backend/Dockerfile is required.");
  }
  if (errors.length > 0) {
    return errors;
  }

  return [
    ...validateBackendReadinessText(readFileSync(mainPath, "utf8")),
    ...validateBackendReadinessDockerfile(readFileSync(dockerfilePath, "utf8"))
  ];
}

export function validateBackendReadinessText(text) {
  const errors = [];

  if (!/READINESS_CHECK_TIMEOUT_SECONDS\s*=\s*3\.0\b/.test(text)) {
    errors.push("backend readiness probes must use the bounded 3 second timeout.");
  }
  if (
    !/class\s+StatusResponse\(StrictModel\):[\s\S]*status:\s*Literal\[\s*["']ok["']\s*,\s*["']ready["']\s*\]/.test(
      text
    )
  ) {
    errors.push("backend health/readiness responses must use the strict StatusResponse schema.");
  }

  const health = extractFunctionBlock(text, "health");
  if (
    !/@app\.get\(\s*["']\/health["']\s*,\s*response_model\s*=\s*StatusResponse\s*\)[\s\S]*async\s+def\s+health\(\)\s*->\s*StatusResponse:[\s\S]*return\s+StatusResponse\(status\s*=\s*["']ok["']\)/.test(
      health
    )
  ) {
    errors.push("backend /health must return the stable ok StatusResponse envelope.");
  }

  const ready = extractFunctionBlock(text, "ready");
  if (
    !/@app\.get\(\s*["']\/ready["']\s*,\s*response_model\s*=\s*StatusResponse\s*\)[\s\S]*async\s+def\s+ready\(\)\s*->\s*StatusResponse:[\s\S]*await\s+verify_redis\(redis_client\)[\s\S]*async\s+with\s+SessionLocal\(\)\s+as\s+session:[\s\S]*await\s+verify_database_connection\(session\)[\s\S]*await\s+verify_database_migrations\(session\)[\s\S]*return\s+StatusResponse\(status\s*=\s*["']ready["']\)/.test(
      ready
    )
  ) {
    errors.push("backend /ready must check Redis, database connectivity, and exact migrations before returning ready.");
  }

  const verifyRedis = extractFunctionBlock(text, "verify_redis");
  if (
    !/async\s+with\s+asyncio\.timeout\(READINESS_CHECK_TIMEOUT_SECONDS\):[\s\S]*response\s*=\s*await\s+redis\.ping\(\)/.test(
      verifyRedis
    ) ||
    !/except\s+\(TimeoutError,\s*RedisError\)\s+as\s+exc:[\s\S]*raise\s+ApiError\(\s*503\s*,\s*["']redis_unavailable["']\s*,\s*["']Redis is unavailable\.["']\s*\)\s+from\s+exc/.test(
      verifyRedis
    ) ||
    !/if\s+not\s+redis_ping_succeeded\(response\):[\s\S]*raise\s+ApiError\(\s*503\s*,\s*["']redis_unavailable["']\s*,\s*["']Redis is unavailable\.["']\s*\)/.test(
      verifyRedis
    )
  ) {
    errors.push("backend Redis readiness must require a successful bounded ping and stable 503 error.");
  }

  const redisPingSucceeded = extractFunctionBlock(text, "redis_ping_succeeded");
  if (
    !/return\s+response\s+is\s+True\s+or\s+response\s*==\s*["']PONG["']\s+or\s+response\s*==\s*b["']PONG["']/.test(
      redisPingSucceeded
    )
  ) {
    errors.push("backend Redis readiness must only accept True, PONG, or b'PONG' ping responses.");
  }

  const verifyDatabaseConnection = extractFunctionBlock(text, "verify_database_connection");
  if (
    !/async\s+with\s+asyncio\.timeout\(READINESS_CHECK_TIMEOUT_SECONDS\):[\s\S]*await\s+session\.execute\(text\(\s*["']select 1["']\s*\)\)/.test(
      verifyDatabaseConnection
    ) ||
    !/except\s+\(TimeoutError,\s*SQLAlchemyError\)\s+as\s+exc:[\s\S]*raise\s+ApiError\(\s*503\s*,\s*["']database_unavailable["']\s*,\s*["']Database is unavailable\.["']\s*\)\s+from\s+exc/.test(
      verifyDatabaseConnection
    )
  ) {
    errors.push("backend database readiness must require a bounded select 1 probe and stable 503 error.");
  }

  const verifyDatabaseMigrations = extractFunctionBlock(text, "verify_database_migrations");
  if (
    !/async\s+with\s+asyncio\.timeout\(READINESS_CHECK_TIMEOUT_SECONDS\):[\s\S]*session\.execute\(text\(\s*["']select version_num from alembic_version["']\s*\)\)[\s\S]*current_revisions\s*=\s*frozenset\([\s\S]*result\.scalars\(\)\.all\(\)/.test(
      verifyDatabaseMigrations
    ) ||
    !/except\s+\(TimeoutError,\s*SQLAlchemyError\)\s+as\s+exc:[\s\S]*raise\s+ApiError\([\s\S]*503[\s\S]*["']database_migrations_unavailable["'][\s\S]*["']Database migration state is unavailable\.["'][\s\S]*\)\s+from\s+exc/.test(
      verifyDatabaseMigrations
    ) ||
    !/expected_revisions\s*=\s*expected_migration_heads\(\)[\s\S]*if\s+current_revisions\s*!=\s*expected_revisions:[\s\S]*raise\s+ApiError\([\s\S]*503[\s\S]*["']database_migrations_pending["'][\s\S]*["']Database migrations are not up to date\.["']/.test(
      verifyDatabaseMigrations
    )
  ) {
    errors.push("backend migration readiness must require exact Alembic heads with stable unavailable and pending errors.");
  }

  const expectedMigrationHead = extractFunctionBlock(text, "expected_migration_head");
  if (
    !/@lru_cache[\s\S]*def\s+expected_migration_head\(\)\s*->\s*str:[\s\S]*heads\s*=\s*expected_migration_heads\(\)[\s\S]*if\s+len\(heads\)\s*!=\s*1:[\s\S]*raise\s+RuntimeError\(\s*["']Alembic has multiple migration heads configured\.["']\s*\)[\s\S]*return\s+next\(iter\(heads\)\)/.test(
      expectedMigrationHead
    )
  ) {
    errors.push("backend expected_migration_head must reject multiple Alembic heads.");
  }

  const expectedMigrationHeads = extractFunctionBlock(text, "expected_migration_heads");
  if (
    !/@lru_cache[\s\S]*def\s+expected_migration_heads\(\)\s*->\s*frozenset\[str\]:[\s\S]*project_root\s*=\s*Path\(__file__\)\.resolve\(\)\.parent\.parent[\s\S]*Config\(str\(project_root\s*\/\s*["']alembic\.ini["']\)\)[\s\S]*ScriptDirectory\.from_config\(config\)[\s\S]*heads\s*=\s*frozenset\(script\.get_heads\(\)\)[\s\S]*if\s+not\s+heads:[\s\S]*raise\s+RuntimeError\(\s*["']Alembic migration head is not configured\.["']\s*\)[\s\S]*return\s+heads/.test(
      expectedMigrationHeads
    )
  ) {
    errors.push("backend expected_migration_heads must derive non-empty Alembic heads from backend/alembic.ini.");
  }

  return errors;
}

export function validateBackendReadinessDockerfile(text) {
  if (!/^HEALTHCHECK\b[\s\S]*curl\s+-f\s+http:\/\/localhost:8000\/ready\s+\|\|\s+exit\s+1/im.test(text)) {
    return ["backend Docker healthcheck must call /ready, not only /health or a process probe."];
  }
  return [];
}

function extractFunctionBlock(text, name) {
  const pattern = new RegExp(
    `(?:^|\\n)(?:\\s*@lru_cache\\s*\\r?\\n)?(?:\\s*@app\\.get\\([^\\n]+\\)\\s*\\r?\\n)?\\s*(?:async\\s+)?def\\s+${escapeRegExp(name)}\\s*\\(`,
    "m"
  );
  const match = pattern.exec(text);
  if (!match) {
    return "";
  }
  const start = match.index;
  const bodyStart = start + match[0].length;
  const rest = text.slice(bodyStart);
  const next = /\n(?:\s*@lru_cache\s*\r?\n)?\s*(?:async\s+)?def\s+[A-Za-z_][A-Za-z0-9_]*\s*\(/.exec(rest);
  return next ? text.slice(start, bodyStart + next.index) : text.slice(start);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
