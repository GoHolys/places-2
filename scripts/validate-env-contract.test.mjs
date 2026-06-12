import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  parseBackendSettingsEnvKeys,
  parseComposeEnvDefaults,
  parseComposeEnvReferences,
  parseEnvExample,
  parsePublicEnvReferences,
  validateFrontendApiBaseUrlValues,
  validateEnvContract
} from "./validate-env-contract.mjs";

test("accepts env examples matching compose, backend settings, and frontend public env use", () => {
  const root = fixtureRoot();

  assert.deepEqual(validateEnvContract({ root }), []);
});

test("rejects compose variables missing from env example", () => {
  const root = fixtureRoot({
    env: rootEnv().replace("REDIS_URL=redis://redis:6379/0\n", "")
  });

  assert.deepEqual(validateEnvContract({ root }), [
    "docker-compose.yml references REDIS_URL, but .env.example does not define it.",
    "backend Settings defines REDIS_URL, but .env.example does not define it."
  ]);
});

test("rejects backend settings missing from backend env example", () => {
  const root = fixtureRoot({
    backendEnv: backendEnv().replace("REDIS_URL=redis://redis:6379/0\n", "")
  });

  assert.deepEqual(validateEnvContract({ root }), [
    "backend Settings defines REDIS_URL, but backend/.env.example does not define it."
  ]);
});

test("rejects backend settings missing from compose runtime environment", () => {
  const root = fixtureRoot({
    compose:
      composeText().replace("  REDIS_URL: ${REDIS_URL:-redis://redis:6379/0}\n", "") +
      "  redis:\n" +
      "    environment:\n" +
      "      REDIS_URL: ${REDIS_URL:-redis://redis:6379/0}\n"
  });

  assert.deepEqual(validateEnvContract({ root }), [
    "backend Settings defines REDIS_URL, but docker-compose.yml does not pass it."
  ]);
});

test("rejects mobile public env keys missing from root env example", () => {
  const root = fixtureRoot({
    env: rootEnv().replace("EXPO_PUBLIC_SENTRY_DSN=\n", "")
  });

  assert.deepEqual(validateEnvContract({ root }), [
    "mobile public env uses EXPO_PUBLIC_SENTRY_DSN, but .env.example does not define it."
  ]);
});

test("rejects admin public env keys missing from admin env example", () => {
  const root = fixtureRoot({
    adminEnv: adminEnv().replace("VITE_ENVIRONMENT=local\n", "")
  });

  assert.deepEqual(validateEnvContract({ root }), [
    "admin public env uses VITE_ENVIRONMENT, but admin/.env.example does not define it."
  ]);
});

test("rejects path-prefixed frontend API base URLs in env examples", () => {
  const root = fixtureRoot({
    env: rootEnv()
      .replace("EXPO_PUBLIC_API_BASE_URL=http://localhost:8000\n", "EXPO_PUBLIC_API_BASE_URL=https://api.example.com/v1\n")
      .replace("VITE_API_BASE_URL=http://localhost:8000\n", "VITE_API_BASE_URL=https://api.example.com/api\n"),
    adminEnv: adminEnv().replace(
      "VITE_API_BASE_URL=http://localhost:8000\n",
      "VITE_API_BASE_URL=https://api.example.com/admin-api\n"
    )
  });

  assert.deepEqual(validateEnvContract({ root }), [
    ".env.example EXPO_PUBLIC_API_BASE_URL must be an origin-only HTTP(S) URL without credentials, path, query, fragment, whitespace, or @ characters.",
    ".env.example VITE_API_BASE_URL must be an origin-only HTTP(S) URL without credentials, path, query, fragment, whitespace, or @ characters.",
    "admin/.env.example VITE_API_BASE_URL must be an origin-only HTTP(S) URL without credentials, path, query, fragment, whitespace, or @ characters."
  ]);
});

test("rejects path-prefixed frontend API base URL defaults in compose", () => {
  const root = fixtureRoot({
    compose: composeText().replace(
      "VITE_API_BASE_URL: ${VITE_API_BASE_URL:-http://localhost:8000}",
      "VITE_API_BASE_URL: ${VITE_API_BASE_URL:-https://api.example.com/api}"
    )
  });

  assert.deepEqual(validateEnvContract({ root }), [
    "docker-compose.yml defaults VITE_API_BASE_URL must be an origin-only HTTP(S) URL without credentials, path, query, fragment, whitespace, or @ characters."
  ]);
});

test("rejects duplicate or malformed env example keys", () => {
  const parsed = parseEnvExample(
    "API_BASE_URL=http://localhost:8000\n" +
      "API_BASE_URL=https://api.example.com\n" +
      "bad-key=x\n"
  );

  assert.deepEqual(parsed.errors, [
    ".env.example defines API_BASE_URL more than once.",
    ".env.example:3 must use uppercase KEY=value syntax."
  ]);
  assert.equal(parsed.values.get("API_BASE_URL"), "http://localhost:8000");
});

test("validates frontend API base URL values as origins", () => {
  const valid = new Map([
    ["EXPO_PUBLIC_API_BASE_URL", "https://api.example.com"],
    ["VITE_API_BASE_URL", '"http://localhost:8000"']
  ]);
  const invalid = new Map([
    ["EXPO_PUBLIC_API_BASE_URL", "https://user:password@api.example.com"],
    ["VITE_API_BASE_URL", "https://api.example.com/v1?x=1"]
  ]);

  assert.deepEqual(
    validateFrontendApiBaseUrlValues({
      relPath: "fixture.env",
      values: valid,
      keys: ["EXPO_PUBLIC_API_BASE_URL", "VITE_API_BASE_URL"]
    }),
    []
  );
  assert.deepEqual(
    validateFrontendApiBaseUrlValues({
      relPath: "fixture.env",
      values: invalid,
      keys: ["EXPO_PUBLIC_API_BASE_URL", "VITE_API_BASE_URL"]
    }),
    [
      "fixture.env EXPO_PUBLIC_API_BASE_URL must be an origin-only HTTP(S) URL without credentials, path, query, fragment, whitespace, or @ characters.",
      "fixture.env VITE_API_BASE_URL must be an origin-only HTTP(S) URL without credentials, path, query, fragment, whitespace, or @ characters."
    ]
  );
});

test("parses backend settings fields as env keys", () => {
  const parsed = parseBackendSettingsEnvKeys(
    "from pydantic_settings import BaseSettings\n\n" +
      "class Settings(BaseSettings):\n" +
      '    api_base_url: str = "http://localhost:8000"\n' +
      "    openai_model: str\n" +
      "\n" +
      "class Other:\n" +
      "    ignored_field: str\n"
  );

  assert.deepEqual([...parsed.keys].sort(), ["API_BASE_URL", "OPENAI_MODEL"]);
  assert.deepEqual(parsed.errors, []);
});

test("parses frontend public env references from code and manifests", () => {
  const parsed = parsePublicEnvReferences(
    "process.env.EXPO_PUBLIC_API_BASE_URL;\n" +
      '"${EXPO_PUBLIC_SENTRY_DSN}"\n' +
      "import.meta.env.VITE_API_BASE_URL;\n" +
      "ARG VITE_ENVIRONMENT\n",
    { prefixes: ["EXPO_PUBLIC_", "VITE_"], relPath: "fixture" }
  );

  assert.deepEqual([...parsed.keys].sort(), [
    "EXPO_PUBLIC_API_BASE_URL",
    "EXPO_PUBLIC_SENTRY_DSN",
    "VITE_API_BASE_URL",
    "VITE_ENVIRONMENT"
  ]);
  assert.deepEqual(parsed.errors, []);
});

test("rejects malformed compose env references", () => {
  const parsed = parseComposeEnvReferences("services:\n  api:\n    image: ${bad-key:-api}\n");

  assert.deepEqual(parsed.errors, [
    "docker-compose.yml references unsupported environment key bad-key."
  ]);
});

test("parses selected compose env defaults", () => {
  const parsed = parseComposeEnvDefaults(
    "args:\n  VITE_API_BASE_URL: ${VITE_API_BASE_URL:-http://localhost:8000}\n  OTHER: ${OTHER:-ignored}\n",
    { keys: ["VITE_API_BASE_URL"], relPath: "compose.yml" }
  );

  assert.deepEqual([...parsed.values.entries()], [
    ["VITE_API_BASE_URL", "http://localhost:8000"]
  ]);
  assert.deepEqual(parsed.errors, []);
});

function fixtureRoot({
  env = rootEnv(),
  backendEnv: backendEnvText = backendEnv(),
  adminEnv: adminEnvText = adminEnv(),
  compose = composeText(),
  backendConfig = backendConfigText()
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "places-env-contract-"));
  mkdirSync(join(root, "backend", "app", "core"), { recursive: true });
  mkdirSync(join(root, "admin", "src"), { recursive: true });
  mkdirSync(join(root, "mobile", "src"), { recursive: true });

  writeFileSync(join(root, ".env.example"), env);
  writeFileSync(join(root, "backend", ".env.example"), backendEnvText);
  writeFileSync(join(root, "admin", ".env.example"), adminEnvText);
  writeFileSync(join(root, "docker-compose.yml"), compose);
  writeFileSync(join(root, "backend", "app", "core", "config.py"), backendConfig);
  writeFileSync(
    join(root, "admin", "src", "client.ts"),
    "export const apiUrl = import.meta.env.VITE_API_BASE_URL;\n" +
      "export const environment = import.meta.env.VITE_ENVIRONMENT;\n" +
      "export const sentryDsn = import.meta.env.VITE_SENTRY_DSN;\n"
  );
  writeFileSync(
    join(root, "mobile", "app.json"),
    JSON.stringify(
      {
        expo: {
          extra: {
            apiBaseUrl: "${EXPO_PUBLIC_API_BASE_URL}",
            sentryDsn: "${EXPO_PUBLIC_SENTRY_DSN}"
          }
        }
      },
      null,
      2
    )
  );
  writeFileSync(
    join(root, "mobile", "src", "client.ts"),
    "export const apiUrl = process.env.EXPO_PUBLIC_API_BASE_URL;\n"
  );
  return root;
}

function rootEnv() {
  return [
    "ENVIRONMENT=local",
    "API_BASE_URL=http://localhost:8000",
    "EXPO_PUBLIC_API_BASE_URL=http://localhost:8000",
    "EXPO_PUBLIC_SENTRY_DSN=",
    "VITE_API_BASE_URL=http://localhost:8000",
    "VITE_ENVIRONMENT=local",
    "VITE_SENTRY_DSN=",
    "REDIS_URL=redis://redis:6379/0"
  ].join("\n") + "\n";
}

function backendEnv() {
  return [
    "ENVIRONMENT=local",
    "API_BASE_URL=http://localhost:8000",
    "REDIS_URL=redis://redis:6379/0"
  ].join("\n") + "\n";
}

function adminEnv() {
  return [
    "VITE_API_BASE_URL=http://localhost:8000",
    "VITE_ENVIRONMENT=local",
    "VITE_SENTRY_DSN="
  ].join("\n") + "\n";
}

function composeText() {
  return [
    "x-backend-environment: &backend-environment",
    "  ENVIRONMENT: ${ENVIRONMENT:-local}",
    "  API_BASE_URL: ${API_BASE_URL:-http://localhost:8000}",
    "  REDIS_URL: ${REDIS_URL:-redis://redis:6379/0}",
    "",
    "services:",
    "  backend:",
    "    environment: *backend-environment",
    "  admin:",
    "    build:",
    "      args:",
    "        VITE_API_BASE_URL: ${VITE_API_BASE_URL:-http://localhost:8000}",
    "        VITE_ENVIRONMENT: ${VITE_ENVIRONMENT:-local}",
    "        VITE_SENTRY_DSN: ${VITE_SENTRY_DSN:-}"
  ].join("\n") + "\n";
}

function backendConfigText() {
  return [
    "from pydantic_settings import BaseSettings",
    "",
    "class Settings(BaseSettings):",
    '    environment: str = "local"',
    '    api_base_url: str = "http://localhost:8000"',
    "    redis_url: str"
  ].join("\n") + "\n";
}
