#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const AI_PROVIDER_FACT_KEYS = [
  "id",
  "displayName",
  "primaryType",
  "types",
  "rating",
  "userRatingCount",
  "priceLevel",
  "formattedAddress",
  "businessStatus",
  "websiteUri",
  "nationalPhoneNumber",
  "internationalPhoneNumber"
];

if (isMainModule(import.meta.url)) {
  const errors = validateAiContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`ai_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("ai_contract_ok");
}

export function validateAiContract({ root }) {
  const files = {
    schemas: resolve(root, "backend", "app", "modules", "ai_enrichment", "ai_enrichment_schemas.py"),
    service: resolve(root, "backend", "app", "modules", "ai_enrichment", "ai_enrichment_service.py"),
    job: resolve(root, "backend", "app", "jobs", "enrich_places.py"),
    dispatch: resolve(root, "backend", "app", "jobs", "dispatch.py"),
    repository: resolve(root, "backend", "app", "modules", "places", "places_repository.py"),
    models: resolve(root, "backend", "app", "models.py"),
    cli: resolve(root, "backend", "app", "cli.py"),
    config: resolve(root, "backend", "app", "core", "config.py")
  };
  const labels = {
    schemas: "backend/app/modules/ai_enrichment/ai_enrichment_schemas.py",
    service: "backend/app/modules/ai_enrichment/ai_enrichment_service.py",
    job: "backend/app/jobs/enrich_places.py",
    dispatch: "backend/app/jobs/dispatch.py",
    repository: "backend/app/modules/places/places_repository.py",
    models: "backend/app/models.py",
    cli: "backend/app/cli.py",
    config: "backend/app/core/config.py"
  };
  const errors = [];

  for (const [key, path] of Object.entries(files)) {
    if (!existsSync(path)) {
      errors.push(`${labels[key]} is required.`);
    }
  }
  const migrationText = readMigrationText(root, errors);
  if (errors.length > 0) {
    return errors;
  }

  return [
    ...validateAiSchemasText(readFileSync(files.schemas, "utf8")),
    ...validateAiServiceText(readFileSync(files.service, "utf8")),
    ...validateAiJobText(readFileSync(files.job, "utf8")),
    ...validateAiDispatchText(readFileSync(files.dispatch, "utf8")),
    ...validateAiPersistenceText(readFileSync(files.repository, "utf8"), readFileSync(files.models, "utf8"), migrationText),
    ...validateAiCliText(readFileSync(files.cli, "utf8")),
    ...validateAiConfigText(readFileSync(files.config, "utf8"))
  ];
}

export function validateAiSchemasText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/MAX_AI_PROVIDER_FACTS_JSON_CHARS\s*=\s*6_000\b/, "AI prompt input must cap provider facts JSON size at 6000 characters."],
    [/MAX_AI_PROVIDER_FACT_KEY_LENGTH\s*=\s*80\b/, "AI prompt input must bound provider fact key length."],
    [/AI_PROVIDER_FACT_KEY_PATTERN\s*=\s*re\.compile\(\s*r["']\^\[A-Za-z0-9_\.-\]\+\$["']\s*\)/, "AI prompt input must keep provider fact keys key-safe."],
    [/class\s+PlaceEnrichmentInput\(StrictModel\):/, "AI prompt input schema must use StrictModel."],
    [/rating:\s*float\s*\|\s*None\s*=\s*Field\(\s*default\s*=\s*None\s*,\s*ge\s*=\s*0\s*,\s*le\s*=\s*5\s*,\s*allow_inf_nan\s*=\s*False\s*\)/, "AI prompt input must reject non-finite or out-of-range ratings."],
    [/opening_hours:\s*dict\[str,\s*object\]\s*\|\s*None\s*=\s*None/, "AI prompt input must accept bounded opening-hours facts."],
    [/provider_facts:\s*dict\[str,\s*object\]\s*=\s*Field\(default_factory\s*=\s*dict\)/, "AI prompt input must include provider_facts as a bounded object."],
    [/normalize_provider_categories\(value\)/, "AI prompt input must normalize provider categories."],
    [/from\s+app\.modules\.places\.normalizer\s+import\s+safe_opening_hours/, "AI prompt input must use shared opening-hours normalization."],
    [/@field_validator\(\s*["']opening_hours["']\s*,\s*mode\s*=\s*["']before["']\s*\)[\s\S]*safe_opening_hours\(value\)[\s\S]*json_char_length\(normalized\)\s*>\s*MAX_OPENING_HOURS_JSON_CHARS/, "AI prompt input must normalize and bound opening-hours JSON."],
    [/len\(key\)\s*>\s*MAX_AI_PROVIDER_FACT_KEY_LENGTH[\s\S]*AI_PROVIDER_FACT_KEY_PATTERN\.fullmatch\(key\)\s+is\s+None/, "AI prompt input must validate provider fact keys."],
    [/json_char_length\(value\)\s*>\s*MAX_AI_PROVIDER_FACTS_JSON_CHARS/, "AI prompt input must bound provider facts JSON size."],
    [/def\s+source_field_names\(self\)\s*->\s*set\[str\]:/, "AI prompt input must expose source field names for attribution."],
    [/fields\.add\(\s*["']name["']\s*\)[\s\S]*fields\.add\(\s*["']categories["']\s*\)[\s\S]*fields\.add\(\s*["']address["']\s*\)[\s\S]*fields\.add\(\s*["']rating["']\s*\)[\s\S]*fields\.add\(\s*["']review_count["']\s*\)[\s\S]*fields\.add\(\s*["']opening_hours["']\s*\)[\s\S]*fields\.add\(\s*["']price_level["']\s*\)/, "AI prompt input source fields must include all factual base fields."],
    [/fields\.add\(f["']provider_facts\.\{key\}["']\)/, "AI prompt input source fields must include provider_facts.* entries."],
    [/class\s+PlaceAiEnrichment\(StrictModel\):/, "AI enrichment output schema must use StrictModel."],
    [/summary:\s*str\s*=\s*Field\(min_length\s*=\s*20\s*,\s*max_length\s*=\s*420\)/, "AI enrichment output must bound summary length."],
    [/tourist_appeal:\s*str\s*=\s*Field\(min_length\s*=\s*20\s*,\s*max_length\s*=\s*700\)/, "AI enrichment output must bound tourist appeal length."],
    [/best_for:\s*list\[str\]\s*=\s*Field\(default_factory\s*=\s*list,\s*max_length\s*=\s*8\)/, "AI enrichment output must cap best_for items."],
    [/practical_notes:\s*list\[str\]\s*=\s*Field\(default_factory\s*=\s*list,\s*max_length\s*=\s*8\)/, "AI enrichment output must cap practical_notes items."],
    [/confidence:\s*Literal\[\s*["']high["']\s*,\s*["']medium["']\s*,\s*["']low["']\s*\]/, "AI enrichment output must use known confidence labels."],
    [/source_fields_used:\s*list\[str\]\s*=\s*Field\(default_factory\s*=\s*list,\s*min_length\s*=\s*1,\s*max_length\s*=\s*16\)/, "AI enrichment output must require 1-16 source fields."],
    [/normalize_string_list\(\s*value,\s*field_name\s*=\s*["']source_fields_used["'][\s\S]*unique\s*=\s*True/, "AI enrichment output must de-duplicate source fields."],
    [/if\s+not\s+normalized:[\s\S]*raise\s+ValueError\(["']source_fields_used must include at least one source field["']\)/, "AI enrichment output must reject empty source_fields_used after normalization."]
  ]);

  return errors;
}

export function validateAiServiceText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/AI_SCHEMA\s*=\s*\{[\s\S]*["']additionalProperties["']\s*:\s*False[\s\S]*["']source_fields_used["'][\s\S]*["']minItems["']\s*:\s*1[\s\S]*["']maxItems["']\s*:\s*16[\s\S]*\}/, "AI service JSON schema must be strict and require source field attribution."],
    [/MAX_AI_PROVIDER_RESPONSE_BYTES\s*=\s*64\s*\*\s*1024\b/, "AI service must cap provider response bytes at 64 KiB."],
    [/MAX_AI_OUTPUT_TEXT_CHARS\s*=\s*10_000\b/, "AI service must cap model output text size."],
    [/if\s+settings\.openai_api_key\s+is\s+None:[\s\S]*["']ai_not_configured["']/, "AI service must fail closed when OpenAI is not configured."],
    [/allowed_source_fields\s*=\s*data\.source_field_names\(\)/, "AI service must derive allowed source fields from prompt input."],
    [/Create a concise tourist-facing enrichment from only the provided factual fields/, "AI prompt must restrict enrichment to provided factual fields."],
    [/Do not invent opening hours, prices, safety claims, reviews, or facts not present/, "AI prompt must explicitly ban invented factual claims."],
    [/source_fields_used array must only contain exact names from this allowed list/, "AI prompt must constrain source_fields_used to the allowed field list."],
    [/data\.model_dump_json\(\)/, "AI prompt must send validated prompt input JSON."],
    [/httpx\.AsyncClient\(timeout\s*=\s*30\)/, "AI service must use a bounded provider timeout."],
    [/["']https:\/\/api\.openai\.com\/v1\/responses["']/, "AI service must call the HTTPS OpenAI Responses API."],
    [/["']Authorization["']\s*:\s*f["']Bearer \{settings\.openai_api_key\.get_secret_value\(\)\}["']/, "AI service must send the OpenAI API key only as an Authorization header."],
    [/["']model["']\s*:\s*settings\.openai_model/, "AI service must use the configured model identifier."],
    [/["']type["']\s*:\s*["']json_schema["'][\s\S]*["']schema["']\s*:\s*AI_SCHEMA[\s\S]*["']strict["']\s*:\s*True/, "AI service must request strict JSON schema output."],
    [/client\.stream\([\s\S]*["']https:\/\/api\.openai\.com\/v1\/responses["'][\s\S]*follow_redirects\s*=\s*False[\s\S]*\)\s+as\s+response:/, "AI service must disable automatic redirects for OpenAI responses."],
    [/if\s+response\.status_code\s*>=\s*300:[\s\S]*["']ai_invalid_response["'][\s\S]*AI enrichment response redirected unexpectedly/, "AI service must reject unexpected OpenAI response redirects."],
    [/ai_json_content_type\(response\.headers\.get\(\s*["']content-type["']\s*\)\)/, "AI service must reject non-JSON OpenAI responses before parsing."],
    [/def\s+ai_json_content_type\(content_type:\s*str\s*\|\s*None\)\s*->\s*bool:[\s\S]*media_type\s*=\s*content_type\.split\([\s\S]*\.casefold\(\)[\s\S]*media_type\s*==\s*["']application\/json["'][\s\S]*media_type\.endswith\(\s*["']\+json["']\s*\)/, "AI service must expose a strict JSON content-type helper."],
    [/ai_response_too_large\(response\.headers\.get\(\s*["']content-length["']\s*\)\)/, "AI service must reject oversized provider content-length values."],
    [/response_content\s*=\s*await\s+read_limited_ai_response_content\(response\)/, "AI service must read provider responses through a byte-limited reader."],
    [/response_text\s*=\s*decode_ai_json_content\(response_content\)[\s\S]*payload\s*=\s*json\.loads\(response_text\)/, "AI service must decode byte-limited provider response content before JSON parsing."],
    [/def\s+decode_ai_json_content\(content:\s*bytes\)\s*->\s*str:[\s\S]*content\.decode\(\s*["']utf-8["']\s*\)[\s\S]*except\s+UnicodeDecodeError\s+as\s+exc:[\s\S]*["']ai_invalid_response["'][\s\S]*AI enrichment returned non-UTF-8 JSON/, "AI service must reject non-UTF-8 provider JSON bytes."],
    [/except\s+httpx\.TimeoutException[\s\S]*["']ai_provider_timeout["']/, "AI service must map provider timeouts to ai_provider_timeout."],
    [/except\s+httpx\.HTTPError[\s\S]*["']ai_provider_unavailable["']/, "AI service must map provider HTTP errors to ai_provider_unavailable."],
    [/extract_output_text\(payload\)/, "AI service must extract text from supported Responses API shapes."],
    [/return\s+parse_enrichment_output\(output_text,\s*allowed_source_fields\s*=\s*allowed_source_fields\)/, "AI service must validate model output against allowed source fields."],
    [/if\s+len\(output_text\)\s*>\s*MAX_AI_OUTPUT_TEXT_CHARS:[\s\S]*["']ai_invalid_response["']/, "AI service must reject oversized model output text."],
    [/PlaceAiEnrichment\.model_validate\(json\.loads\(output_text\)\)/, "AI service must validate model JSON through PlaceAiEnrichment."],
    [/unknown_fields\s*=\s*sorted\(set\(enrichment\.source_fields_used\)\s*-\s*allowed_source_fields\)[\s\S]*if\s+unknown_fields:[\s\S]*["']AI enrichment referenced source fields that were not provided\.["']/, "AI service must reject source fields that were not provided."],
    [/async\s+for\s+chunk\s+in\s+response\.aiter_bytes\(\):[\s\S]*ai_response_too_large\(None,\s*actual_bytes\s*=\s*len\(content\)\)/, "AI service byte reader must enforce response size while streaming."]
  ]);

  return errors;
}

export function validateAiJobText(text) {
  const errors = [];

  for (const key of AI_PROVIDER_FACT_KEYS) {
    if (!text.includes(`"${key}"`) && !text.includes(`'${key}'`)) {
      errors.push(`AI enrichment provider fact allowlist must include ${key}.`);
    }
  }
  requireAllPatterns(errors, text, [
    [/DEFAULT_MISSING_PLACE_ENRICHMENT_LIMIT\s*=\s*25\b/, "AI missing-place enrichment must default to a bounded batch size."],
    [/MAX_MISSING_PLACE_ENRICHMENT_LIMIT\s*=\s*25\b/, "AI missing-place enrichment must cap batch size at 25."],
    [/MAX_AI_PROVIDER_FACTS_JSON_CHARS\s*=\s*6000\b/, "AI missing-place enrichment must cap provider facts JSON size."],
    [/if\s+settings\.openai_api_key\s+is\s+None:[\s\S]*logger\.info\(\s*["']place_ai_enrichment_skipped["'][\s\S]*return/, "AI missing-place enrichment job must skip before DB work when OpenAI is not configured."],
    [/missing_place_enrichment_query\(limit\)/, "AI missing-place enrichment job must use the bounded missing-place query."],
    [/PlaceEnrichmentInput\([\s\S]*name\s*=\s*place\.name[\s\S]*categories\s*=\s*place\.categories[\s\S]*provider_facts\s*=\s*provider_facts_for_ai\(place\.raw_provider_payload\)/, "AI missing-place enrichment must build prompt input from bounded place/provider facts."],
    [/except\s+\(ApiError,\s*ValidationError\)\s+as\s+exc:[\s\S]*logger\.warning\(\s*["']place_ai_enrichment_failed["']/, "AI missing-place enrichment must log and continue on provider/input failures."],
    [/source_fields_used\s*=\s*enrichment\.source_fields_used/, "AI missing-place enrichment must persist model source field attribution."],
    [/reviewed_by_admin\s*=\s*False/, "AI missing-place enrichment must not mark AI output as admin-reviewed."],
    [/await\s+session\.commit\(\)/, "AI missing-place enrichment must commit persisted enrichment rows."],
    [/await\s+repository\.upsert_enrichment\([\s\S]*reviewed_by_admin\s*=\s*False,[\s\S]*\)\s*\r?\n {12}await\s+session\.commit\(\)/, "AI missing-place enrichment must commit each successful enrichment write before the next paid call."],
    [/if\s+isinstance\(limit,\s*bool\)\s+or\s+not\s+isinstance\(limit,\s*int\):[\s\S]*return\s+DEFAULT_MISSING_PLACE_ENRICHMENT_LIMIT[\s\S]*return\s+max\(1,\s*min\(limit,\s*MAX_MISSING_PLACE_ENRICHMENT_LIMIT\)\)/, "AI missing-place enrichment must normalize direct actor batch limits."],
    [/Place\.moderation_status\s*==\s*["']approved["'][\s\S]*Place\.business_status\.is_distinct_from\(\s*["']CLOSED_PERMANENTLY["']\s*\)/, "AI missing-place enrichment query must only select public non-permanently-closed places."],
    [/candidate\s*=\s*\{\*\*facts,\s*key:\s*payload\[key\]\}[\s\S]*json_char_length\(candidate\)\s*<=\s*MAX_AI_PROVIDER_FACTS_JSON_CHARS/, "AI provider fact selection must add only facts that keep prompt JSON bounded."],
    [/except\s+TypeError:[\s\S]*return\s+MAX_AI_PROVIDER_FACTS_JSON_CHARS\s*\+\s*1/, "AI provider fact JSON sizing must reject non-serializable payloads."]
  ]);

  return errors;
}

export function validateAiDispatchText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/def\s+enqueue_missing_place_enrichment\(limit:\s*int\s*=\s*25\)\s*->\s*None:/, "AI enrichment dispatch must expose a bounded enqueue helper."],
    [/if\s+get_settings\(\)\.openai_api_key\s+is\s+None:[\s\S]*return/, "AI enrichment dispatch must skip enqueueing when OpenAI is not configured."],
    [/enrich_missing_places\.send\(bounded_enrichment_limit\(limit\)\)/, "AI enrichment dispatch must bound limits before enqueueing."],
    [
      /except\s+Exception\s+as\s+exc:[\s\S]*logger\.warning\(\s*["']enqueue_missing_place_enrichment_failed["'](?:(?!def\s+enqueue_google_place_refresh)[\s\S])*error_type\s*=\s*type\(exc\)\.__name__/,
      "AI enrichment dispatch must log enqueue failures with the exception type."
    ]
  ]);

  return errors;
}

export function validateAiPersistenceText(repositoryText, modelText, migrationText) {
  return [
    ...validateAiRepositoryPersistenceText(repositoryText),
    ...validateAiModelPersistenceText(modelText, "model"),
    ...validateAiModelPersistenceText(migrationText, "migration")
  ];
}

export function validateAiRepositoryPersistenceText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/async\s+def\s+upsert_enrichment\([\s\S]*source_fields_used:\s*list\[str\][\s\S]*reviewed_by_admin:\s*bool/, "Place repository enrichment upsert must accept source fields and review state."],
    [/source_fields_used\s*=\s*source_fields_used/, "Place repository enrichment upsert must insert source_fields_used."],
    [/reviewed_by_admin\s*=\s*reviewed_by_admin/, "Place repository enrichment upsert must insert reviewed_by_admin."],
    [/"source_fields_used"\s*:\s*stmt\.excluded\.source_fields_used/, "Place repository enrichment upsert must update source_fields_used on conflict."],
    [/"ai_confidence"\s*:\s*stmt\.excluded\.ai_confidence/, "Place repository enrichment upsert must update ai_confidence on conflict."],
    [/"reviewed_by_admin"\s*:\s*stmt\.excluded\.reviewed_by_admin/, "Place repository enrichment upsert must update reviewed_by_admin on conflict."]
  ]);

  return errors;
}

export function validateAiModelPersistenceText(text, sourceLabel) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/place_enrichments_ai_model_format_ck/, `AI enrichment ${sourceLabel} must constrain ai_model.`],
    [/ai_model\s+is\s+null\s+or\s+\(char_length\(ai_model\)\s+between\s+1\s+and\s+120[\s\S]*ai_model\s+!~\s+'\[\[:space:\]\]'/, `AI enrichment ${sourceLabel} must reject blank or whitespace-bearing ai_model values.`],
    [/place_enrichments_ai_confidence_ck/, `AI enrichment ${sourceLabel} must constrain ai_confidence.`],
    [/ai_confidence\s+is\s+null\s+or\s+ai_confidence\s+in\s+\('high',\s*'medium',\s*'low'\)/, `AI enrichment ${sourceLabel} must allow only known ai_confidence values.`],
    [/place_enrichments_source_fields_used_json_array_ck/, `AI enrichment ${sourceLabel} must constrain source_fields_used shape.`],
    [/jsonb_typeof\(source_fields_used\)\s*=\s*'array'[\s\S]*jsonb_array_length\(source_fields_used\)\s*<=\s*16[\s\S]*ai_confidence\s+is\s+null\s+or\s+jsonb_array_length\(source_fields_used\)\s*>=\s*1/, `AI enrichment ${sourceLabel} must require source fields for AI-confidence rows.`],
    [/place_enrichments_source_fields_used_size_ck/, `AI enrichment ${sourceLabel} must constrain source_fields_used size.`],
    [/char_length\(source_fields_used::text\)\s*<=\s*2400\b/, `AI enrichment ${sourceLabel} must cap source_fields_used serialized size.`]
  ]);

  return errors;
}

export function validateAiCliText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/smoke_ai\s*=\s*subcommands\.add_parser\(\s*["']smoke-ai["']\s*\)/, "CLI must expose smoke-ai command."],
    [/--confirm-paid-call[\s\S]*Required because this command makes a real OpenAI API request/, "AI smoke command must require explicit paid-call confirmation."],
    [/if\s+not\s+confirm_paid_call:[\s\S]*raise\s+SystemExit\([\s\S]*smoke-ai makes a real OpenAI API request/, "AI smoke command must fail without paid-call confirmation."],
    [/provider_facts\s*=\s*\{[\s\S]*["']displayName["']\s*:\s*\{\s*["']text["']\s*:\s*place_name\s*\}[\s\S]*parse_provider_fact_overrides\(provider_fact_overrides\)/, "AI smoke command must use bounded factual sample provider facts and overrides."],
    [/request\s*=\s*PlaceEnrichmentInput\(/, "AI smoke command must validate smoke input through PlaceEnrichmentInput."],
    [/except\s+ValidationError\s+as\s+exc:[\s\S]*ai_smoke_input_error/, "AI smoke command must report invalid smoke inputs without making provider calls."],
    [/except\s+ApiError\s+as\s+exc:[\s\S]*ai_smoke_error\s+status=\{exc\.status_code\}\s+code=\{exc\.code\}/, "AI smoke command must report provider/API errors with status and code."],
    [/ai_smoke_ok[\s\S]*source_fields=\{','.join\(enrichment\.source_fields_used\)\}[\s\S]*summary_chars=\{len\(enrichment\.summary\)\}/, "AI smoke command must print source-field attribution and summary length."],
    [/key,\s*separator,\s*value\s*=\s*override\.partition\(\s*["']=["']\s*\)[\s\S]*if\s+not\s+separator\s+or\s+not\s+key\.strip\(\):[\s\S]*--provider-fact values must use key=value form/, "AI smoke provider-fact overrides must require key=value form."]
  ]);

  return errors;
}

export function validateAiConfigText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/openai_api_key:\s*SecretStr\s*\|\s*None\s*=\s*None/, "OpenAI API key must remain optional for core discovery uptime."],
    [/openai_model:\s*str\s*=\s*Field\([\s\S]*default\s*=\s*["']gpt-5-mini["'][\s\S]*min_length\s*=\s*1[\s\S]*max_length\s*=\s*120[\s\S]*pattern\s*=\s*r["']\^\[A-Za-z0-9\._:-\]\+\$["']/, "OpenAI model identifier must be bounded and key-safe."],
    [/production_secret_errors\(\s*["']OPENAI_API_KEY["'][\s\S]*required\s*=\s*False/, "OpenAI API key must be optional but validated when configured in release environments."],
    [/@field_validator\(["']jwt_issuer["'],\s*["']openai_model["'],\s*mode\s*=\s*["']before["']\)[\s\S]*return\s+value\.strip\(\)/, "OpenAI model identifier must be trimmed before validation."]
  ]);

  return errors;
}

function readMigrationText(root, errors) {
  const migrationsDirectory = resolve(root, "backend", "migrations", "versions");
  if (!existsSync(migrationsDirectory)) {
    errors.push("backend/migrations/versions is required.");
    return "";
  }
  const migrationFiles = readdirSync(migrationsDirectory)
    .filter((fileName) => fileName.endsWith(".py"))
    .sort((left, right) => left.localeCompare(right));
  if (migrationFiles.length === 0) {
    errors.push("backend/migrations/versions must contain migration files.");
    return "";
  }
  return migrationFiles
    .map((fileName) => readFileSync(resolve(migrationsDirectory, fileName), "utf8"))
    .join("\n");
}

function requireAllPatterns(errors, text, requiredPatterns) {
  for (const [pattern, message] of requiredPatterns) {
    requirePattern(errors, text, pattern, message);
  }
}

function requirePattern(errors, text, pattern, message) {
  if (!pattern.test(text)) {
    errors.push(message);
  }
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
