import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  parseEnvExample,
  validateEnvExampleSecrets,
  validateNoHighConfidenceSecrets,
  validateSecretHygiene
} from "./validate-secret-hygiene.mjs";

test("accepts placeholder env examples and clean source", () => {
  const root = fixtureRoot({
    ".env.example": cleanEnvExample(),
    "backend/.env.example": cleanEnvExample(),
    "admin/.env.example": "VITE_API_BASE_URL=http://localhost:8000\nVITE_SENTRY_DSN=\n",
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/app/index.tsx": "export default function Route() { return null; }\n"
  });

  assert.deepEqual(validateSecretHygiene({ root }), []);
});

test("rejects high-confidence secret patterns in text files", () => {
  assert.deepEqual(
    validateNoHighConfidenceSecrets({
      relPath: "backend/app/config.py",
      text:
        `OPENAI_API_KEY='${openAiToken()}'\n` +
        `GOOGLE_KEY='${googleApiKey()}'\n` +
        `AWS='${awsAccessKey()}'\n`
    }),
    [
      "backend/app/config.py appears to contain a AWS access key.",
      "backend/app/config.py appears to contain a Google API key.",
      "backend/app/config.py appears to contain a OpenAI API key."
    ]
  );
});

test("rejects private key and platform tokens", () => {
  assert.deepEqual(
    validateNoHighConfidenceSecrets({
      relPath: "README.md",
      text:
        `${privateKeyHeader()}\n` + `${githubToken()}\n` + `${slackToken()}\n`
    }),
    [
      "README.md appears to contain a private key block.",
      "README.md appears to contain a GitHub token.",
      "README.md appears to contain a Slack token."
    ]
  );
});

test("rejects populated secret values in env examples", () => {
  assert.deepEqual(
    validateEnvExampleSecrets({
      relPath: ".env.example",
      text:
        "JWT_SECRET_KEY=real-production-secret-that-should-not-be-here\n" +
        `GOOGLE_PLACES_API_KEY=${googleApiKey()}\n` +
        "ADMIN_BOOTSTRAP_PASSWORD=admin-password\n" +
        "SENTRY_DSN=https://public@example.invalid/1\n"
    }),
    [
      ".env.example must leave ADMIN_BOOTSTRAP_PASSWORD empty.",
      ".env.example must leave GOOGLE_PLACES_API_KEY empty.",
      ".env.example must leave SENTRY_DSN empty.",
      ".env.example must use an approved placeholder for JWT_SECRET_KEY."
    ]
  );
});

test("parses quoted env example values", () => {
  assert.deepEqual([...parseEnvExample("OPENAI_API_KEY=''\nJWT_SECRET_KEY=\"replace-with-a-long-random-secret\"\n")], [
    ["OPENAI_API_KEY", ""],
    ["JWT_SECRET_KEY", "replace-with-a-long-random-secret"]
  ]);
});

function fixtureRoot(files) {
  const root = mkdtempSync(join(tmpdir(), "places-secret-hygiene-"));
  for (const [relativePath, text] of Object.entries(files)) {
    const absolutePath = join(root, relativePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, text);
  }
  return root;
}

function cleanEnvExample() {
  return `JWT_SECRET_KEY=replace-with-a-long-random-secret
GOOGLE_PLACES_API_KEY=
OPENAI_API_KEY=
SENTRY_DSN=
EXPO_PUBLIC_SENTRY_DSN=
VITE_SENTRY_DSN=
OTEL_EXPORTER_OTLP_ENDPOINT=
ADMIN_BOOTSTRAP_PASSWORD=
`;
}

function openAiToken() {
  return "sk-" + "proj-abcdefghijklmnopqrstuvwxyz123456";
}

function googleApiKey() {
  return "AI" + "za12345678901234567890123456789012345";
}

function awsAccessKey() {
  return "AK" + "IA1234567890ABCDEF";
}

function privateKeyHeader() {
  return "-----BEGIN " + "PRIVATE KEY-----";
}

function githubToken() {
  return "ghp_" + "abcdefghijklmnopqrstuvwxyz1234567890AB";
}

function slackToken() {
  return "xox" + "b-123456789012-abcdefghijklmnopqrstuvwx";
}
