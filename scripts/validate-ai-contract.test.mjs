import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateAiCliText,
  validateAiConfigText,
  validateAiContract,
  validateAiDispatchText,
  validateAiJobText,
  validateAiModelPersistenceText,
  validateAiSchemasText,
  validateAiServiceText
} from "./validate-ai-contract.mjs";

test("accepts the AI grounding contract", () => {
  assert.deepEqual(validateAiContract({ root: fixtureRoot() }), []);
});

test("rejects weakened AI prompt and output schemas", () => {
  const errors = validateAiSchemasText(
    sourceText("backend/app/modules/ai_enrichment/ai_enrichment_schemas.py")
      .replace("MAX_AI_PROVIDER_FACTS_JSON_CHARS = 6_000", "MAX_AI_PROVIDER_FACTS_JSON_CHARS = 60_000")
      .replace("from app.modules.places.normalizer import safe_opening_hours\n", "")
      .replace('    @field_validator("opening_hours", mode="before")', '    @field_validator("opening_hours")')
      .replace("        normalized = safe_opening_hours(value)\n", "        normalized = value\n")
      .replace("source_fields_used: list[str] = Field(default_factory=list, min_length=1, max_length=16)", "source_fields_used: list[str] = Field(default_factory=list, max_length=16)")
      .replace("        if not normalized:\n            raise ValueError(\"source_fields_used must include at least one source field\")\n", "")
  );

  assert.deepEqual(errors, [
    "AI prompt input must cap provider facts JSON size at 6000 characters.",
    "AI prompt input must use shared opening-hours normalization.",
    "AI prompt input must normalize and bound opening-hours JSON.",
    "AI enrichment output must require 1-16 source fields.",
    "AI enrichment output must reject empty source_fields_used after normalization."
  ]);
});

test("rejects weakened AI service grounding and response controls", () => {
  const errors = validateAiServiceText(
    sourceText("backend/app/modules/ai_enrichment/ai_enrichment_service.py")
      .replace("Do not invent opening hours, prices, safety claims, reviews, or facts not present. ", "")
      .replace('"strict": True,', '"strict": False,')
      .replace("unknown_fields = sorted(set(enrichment.source_fields_used) - allowed_source_fields)", "unknown_fields = []")
  );

  assert.deepEqual(errors, [
    "AI prompt must explicitly ban invented factual claims.",
    "AI service must request strict JSON schema output.",
    "AI service must reject source fields that were not provided."
  ]);
});

test("rejects AI services that follow redirects or parse non-JSON provider responses", () => {
  const errors = validateAiServiceText(
    sourceText("backend/app/modules/ai_enrichment/ai_enrichment_service.py")
      .replace("                    follow_redirects=False,\n", "                    follow_redirects=True,\n")
      .replace(
        "                    if response.status_code >= 300:\n" +
          "                        raise ApiError(\n" +
          "                            502,\n" +
          "                            \"ai_invalid_response\",\n" +
          "                            \"AI enrichment response redirected unexpectedly.\",\n" +
          "                        )\n",
        ""
      )
      .replace(
        "                    if not ai_json_content_type(response.headers.get(\"content-type\")):\n" +
          "                        raise ApiError(\n" +
          "                            502,\n" +
          "                            \"ai_invalid_response\",\n" +
          "                            \"AI enrichment returned a non-JSON response.\",\n" +
          "                        )\n",
        ""
      )
      .replace(
        /def ai_json_content_type\(content_type: str \| None\) -> bool:[\s\S]*?\n\n(?=async def read_limited_ai_response_content)/,
        "def ai_json_content_type(content_type: str | None) -> bool:\n" +
          "    return True\n\n"
      )
      .replace(
        "            response_text = decode_ai_json_content(response_content)\n" +
          "            payload = json.loads(response_text)",
        "            payload = json.loads(response_content)"
      )
      .replace(
        /def decode_ai_json_content\(content: bytes\) -> str:[\s\S]*?\n\n(?=async def read_limited_ai_response_content)/,
        ""
      )
  );

  assert.deepEqual(errors, [
    "AI service must disable automatic redirects for OpenAI responses.",
    "AI service must reject unexpected OpenAI response redirects.",
    "AI service must reject non-JSON OpenAI responses before parsing.",
    "AI service must expose a strict JSON content-type helper.",
    "AI service must reject non-UTF-8 provider JSON bytes."
  ]);
});

test("rejects weakened AI job optionality and provider fact allowlist", () => {
  const errors = validateAiJobText(
    sourceText("backend/app/jobs/enrich_places.py")
      .replace("MAX_MISSING_PLACE_ENRICHMENT_LIMIT = 25", "MAX_MISSING_PLACE_ENRICHMENT_LIMIT = 250")
      .replace('    "websiteUri",\n', "")
      .replace(
        "    if settings.openai_api_key is None:\n        logger.info(\"place_ai_enrichment_skipped\", reason=\"openai_not_configured\")\n        return\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "AI enrichment provider fact allowlist must include websiteUri.",
    "AI missing-place enrichment must cap batch size at 25.",
    "AI missing-place enrichment job must skip before DB work when OpenAI is not configured."
  ]);
});

test("rejects AI jobs that batch commits after multiple paid calls", () => {
  const errors = validateAiJobText(
    sourceText("backend/app/jobs/enrich_places.py").replace(
      "            await session.commit()\n",
      "        await session.commit()\n"
    )
  );

  assert.deepEqual(errors, [
    "AI missing-place enrichment must commit each successful enrichment write before the next paid call."
  ]);
});

test("rejects AI dispatch without typed enqueue failure logs", () => {
  const errors = validateAiDispatchText(
    sourceText("backend/app/jobs/dispatch.py").replace(/^\s+error_type=type\(exc\)\.__name__,\r?\n/gm, "")
  );

  assert.deepEqual(errors, [
    "AI enrichment dispatch must log enqueue failures with the exception type."
  ]);
});

test("rejects weakened AI persistence and release config", () => {
  const persistenceErrors = validateAiModelPersistenceText(
    sourceText("backend/app/models.py")
      .replace("jsonb_array_length(source_fields_used) <= 16", "jsonb_array_length(source_fields_used) <= 160")
      .replace("(ai_confidence is null or jsonb_array_length(source_fields_used) >= 1) ", ""),
    "model"
  );
  const configErrors = validateAiConfigText(
    sourceText("backend/app/core/config.py")
      .replace("openai_api_key: SecretStr | None = None", "openai_api_key: SecretStr")
      .replace('required=False,\n            environment=environment,', 'required=True,\n            environment=environment,')
  );

  assert.deepEqual(persistenceErrors, [
    "AI enrichment model must require source fields for AI-confidence rows."
  ]);
  assert.deepEqual(configErrors, [
    "OpenAI API key must remain optional for core discovery uptime.",
    "OpenAI API key must be optional but validated when configured in release environments."
  ]);
});

test("rejects weakened AI smoke command safety", () => {
  const errors = validateAiCliText(
    sourceText("backend/app/cli.py")
      .replace("--confirm-paid-call", "--confirm")
      .replace("if not confirm_paid_call:", "if False:")
      .replace("source_fields={','.join(enrichment.source_fields_used)} ", "")
  );

  assert.deepEqual(errors, [
    "AI smoke command must require explicit paid-call confirmation.",
    "AI smoke command must fail without paid-call confirmation.",
    "AI smoke command must print source-field attribution and summary length."
  ]);
});

test("validates AI contract from a root directory", () => {
  assert.deepEqual(validateAiContract({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-ai-contract-"));
  for (const relativePath of [
    "backend/app/modules/ai_enrichment/ai_enrichment_schemas.py",
    "backend/app/modules/ai_enrichment/ai_enrichment_service.py",
    "backend/app/jobs/enrich_places.py",
    "backend/app/jobs/dispatch.py",
    "backend/app/modules/places/places_repository.py",
    "backend/app/models.py",
    "backend/app/cli.py",
    "backend/app/core/config.py",
    "backend/migrations/versions/0001_initial.py"
  ]) {
    writeFixture(root, relativePath, sourceText(relativePath));
  }
  return root;
}

function writeFixture(root, relativePath, text) {
  const path = join(root, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function sourceText(relativePath) {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}
