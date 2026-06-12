import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateAdminProviderBudgetSchemaText,
  validateGoogleNormalizerText,
  validateGooglePlacesProviderText,
  validatePlaceProviderCategoryText,
  validatePlaceRefreshServiceText,
  validatePhotoProxyText,
  validateProviderContract,
  validateProviderDispatchText,
  validateProviderMetricsText,
  validateProviderRefreshJobText,
  validateProviderSchemasText
} from "./validate-provider-contract.mjs";

test("accepts the provider safety contract", () => {
  assert.deepEqual(validateProviderContract({ root: fixtureRoot() }), []);
});

test("rejects Google Places field-mask and paid-call budget drift", () => {
  const errors = validateGooglePlacesProviderText(
    sourceText("backend/app/modules/places/google_places.py")
      .replace('        "places.photos",\n', "")
      .replace(
        '        await reserve_provider_call_budget("google_places", self.daily_call_limit)\n',
        "        # budget reservation disabled\n"
      )
  );

  assert.deepEqual(errors, [
    "Google Places search field mask must include places.photos.",
    "Google Places provider must reserve daily call budget before paid HTTP requests."
  ]);
});

test("rejects unbounded Google Places provider JSON responses", () => {
  const errors = validateGooglePlacesProviderText(
    sourceText("backend/app/modules/places/google_places.py")
      .replace(
        "MAX_GOOGLE_PLACES_RESPONSE_BYTES = 1 * 1024 * 1024",
        "MAX_GOOGLE_PLACES_RESPONSE_BYTES = 20 * 1024 * 1024"
      )
      .replace("async with self.client.stream(", "response = await self.client.request(")
      .replace(
        "                if google_places_response_too_large(response.headers.get(\"content-length\")):\n" +
          "                    raise ApiError(\n" +
          "                        502,\n" +
          "                        \"provider_invalid_response\",\n" +
          "                        \"Google Places response was too large.\",\n" +
          "                    )\n" +
          "                content = await read_limited_google_places_response_content(response)\n" +
          "                return GooglePlacesResponse(status_code=response.status_code, content=content)\n",
        "                return GooglePlacesResponse(status_code=response.status_code, content=response.content)\n"
      )
      .replace(
        "            response_text = decode_google_places_json_content(response.content)\n" +
          "            payload = json_module.loads(response_text)",
        "        payload = response.json()"
      )
      .replace(
        /def decode_google_places_json_content\(content: bytes\) -> str:[\s\S]*?\n\n(?=async def read_limited_google_places_response_content)/,
        ""
      )
      .replace(
        "    async for chunk in response.aiter_bytes():",
        "    for chunk in [response.content]:"
      )
  );

  assert.deepEqual(errors, [
    "Google Places provider must cap provider JSON responses at 1 MiB.",
    "Google Places provider must reserve daily call budget before paid HTTP requests.",
    "Google Places provider must stream provider JSON responses instead of buffering them eagerly.",
    "Google Places provider must disable automatic redirects for provider JSON requests.",
    "Google Places provider must reject oversized provider content-length values.",
    "Google Places provider must read provider JSON through a byte-limited reader.",
    "Google Places provider byte reader must enforce the response size while streaming.",
    "Google Places provider must reject non-UTF-8 provider JSON bytes."
  ]);
});

test("rejects Google Places provider JSON redirects and non-JSON responses", () => {
  const errors = validateGooglePlacesProviderText(
    sourceText("backend/app/modules/places/google_places.py")
      .replace("                follow_redirects=False,\n", "                follow_redirects=True,\n")
      .replace(
        "                if response.status_code >= 300:\n" +
          "                    raise ApiError(\n" +
          "                        502,\n" +
          "                        \"provider_invalid_response\",\n" +
          "                        \"Google Places response redirected unexpectedly.\",\n" +
          "                    )\n",
        ""
      )
      .replace(
        "                if not google_places_json_content_type(response.headers.get(\"content-type\")):\n" +
          "                    raise ApiError(\n" +
          "                        502,\n" +
          "                        \"provider_invalid_response\",\n" +
          "                        \"Google Places returned a non-JSON response.\",\n" +
          "                    )\n",
        ""
      )
      .replace(
        /def google_places_json_content_type\(content_type: str \| None\) -> bool:[\s\S]*?\n\n(?=def decode_google_places_json_content)/,
        "def google_places_json_content_type(content_type: str | None) -> bool:\n" +
          "    return True\n\n"
      )
  );

  assert.deepEqual(errors, [
    "Google Places provider must disable automatic redirects for provider JSON requests.",
    "Google Places provider must reject unexpected provider JSON redirects.",
    "Google Places provider must reject non-JSON provider responses before parsing.",
    "Google Places provider must expose a strict JSON content-type helper."
  ]);
});

test("rejects Google Places nearby search that treats malformed places as empty", () => {
  const errors = validateGooglePlacesProviderText(
    sourceText("backend/app/modules/places/google_places.py")
      .replace(
        "        places = google_places_search_results(payload)\n",
        "        places = payload.get(\"places\", [])\n" +
          "        if not isinstance(places, list):\n" +
          "            return []\n"
      )
      .replace(
        /def google_places_search_results\(payload: Mapping\[str, object\]\) -> list\[Mapping\[str, object\]\]:[\s\S]*?\n\n(?=def google_places_normalized_search_results)/,
        ""
      )
  );

  assert.deepEqual(errors, [
    "Google Places nearby search must parse places through the validated search-results helper.",
    "Google Places nearby search must fail closed when the provider returns malformed places data."
  ]);
});

test("rejects Google Places nearby search that skips malformed result items", () => {
  const errors = validateGooglePlacesProviderText(
    sourceText("backend/app/modules/places/google_places.py")
      .replace(
        "        for item in places:\n" +
          "            result = google_place_to_external(item)\n" +
          "            if result is not None:\n" +
          "                normalized.append(result)\n",
        "        for item in places:\n" +
          "            if isinstance(item, Mapping):\n" +
          "                result = google_place_to_external(item)\n" +
          "                if result is not None:\n" +
          "                    normalized.append(result)\n"
      )
      .replace(
        "    results: list[Mapping[str, object]] = []\n" +
          "    for item in places:\n" +
          "        if not isinstance(item, Mapping):\n" +
          "            raise ApiError(\n" +
          "                502,\n" +
          "                \"provider_invalid_response\",\n" +
          "                \"Google Places returned invalid search result items.\",\n" +
          "            )\n" +
          "        results.append(item)\n" +
          "    return results\n",
        "    return [item for item in places if isinstance(item, Mapping)]\n"
      )
  );

  assert.deepEqual(errors, [
    "Google Places nearby search must fail closed when the provider returns malformed places data."
  ]);
});

test("rejects Google Places nearby search that skips incomplete result objects", () => {
  const errors = validateGooglePlacesProviderText(
    sourceText("backend/app/modules/places/google_places.py")
      .replace(
        /def google_places_normalized_search_results\(\n\s+places: list\[Mapping\[str, object\]],\n\) -> list\[ExternalPlaceResult\]:[\s\S]*?\n\n(?=def google_places_response_too_large)/,
        "def google_places_normalized_search_results(\n" +
          "    places: list[Mapping[str, object]],\n" +
          ") -> list[ExternalPlaceResult]:\n" +
          "    normalized: list[ExternalPlaceResult] = []\n" +
          "    for item in places:\n" +
          "        result = google_place_to_external(item)\n" +
          "        if result is not None:\n" +
          "            normalized.append(result)\n" +
          "    return normalized\n\n"
      )
  );

  assert.deepEqual(errors, [
    "Google Places nearby search must reject unnormalizable provider search result items."
  ]);
});

test("rejects Google Places nearby search that bypasses fail-closed normalization", () => {
  const errors = validateGooglePlacesProviderText(
    sourceText("backend/app/modules/places/google_places.py").replace(
      "        return google_places_normalized_search_results(places)\n",
      "        return []\n"
    )
  );

  assert.deepEqual(errors, [
    "Google Places nearby search must normalize through the fail-closed search normalizer."
  ]);
});

test("rejects weakened provider budget and metric label controls", () => {
  const errors = validateProviderMetricsText(
    sourceText("backend/app/modules/places/provider_metrics.py")
      .replace("if current >= daily_limit then", "if false then")
      .replace("except (RedisError, ValueError) as exc:", "except RedisError as exc:")
      .replace(
        "logger.warning(\n" +
          "            \"provider_metrics_count_failed\",\n" +
          "            provider=provider_label,",
        "logger.warning(\n" +
          "            \"provider_metrics_count_failed\",\n" +
          "            provider=provider,"
      )
      .replace("PROVIDER_METRIC_LABEL_PATTERN.fullmatch(normalized) is None", "False")
  );

  assert.deepEqual(errors, [
    "Provider budget reservation must reject exhausted daily budgets without reserving another call.",
    "Provider budget checks must fail closed when Redis budget validation fails.",
    "Provider metric count reads and failure logs must use bounded provider labels.",
    "Provider metric label normalization must reject unsafe labels.",
    "Provider budget reservation must check the daily limit before incrementing."
  ]);
});

test("rejects weakened provider budget count telemetry controls", () => {
  const errors = validateProviderMetricsText(
    sourceText("backend/app/modules/places/provider_metrics.py")
      .replace(
        /PROVIDER_BUDGET_COUNT_SCRIPT = """[\s\S]*?"""/,
        'PROVIDER_BUDGET_COUNT_SCRIPT = """\nreturn 0\n"""'
      )
      .replace(
        "return provider_budget_count_result(\n" +
          "            await redis_client.eval(\n" +
          "                PROVIDER_BUDGET_COUNT_SCRIPT,\n" +
          "                1,\n" +
          "                provider_daily_budget_key(provider),\n" +
          "                PROVIDER_METRIC_TTL_SECONDS,\n" +
          "            )\n" +
          "        )",
        "return redis_count_value(await redis_client.get(provider_daily_budget_key(provider)))"
      )
      .replace(
        "    if count < 0:\n" +
          "        raise ValueError(\"Redis budget count returned a negative result.\")\n" +
          "    return count\n",
        "    return redis_count_value(result)\n"
      )
  );

  assert.deepEqual(errors, [
    "Provider budget count reads must repair corrupt counters and maintain TTLs.",
    "Provider budget count reads must use the repair script and fail unavailable on Redis or parse errors.",
    "Provider budget count parsing must reject malformed or negative Redis results."
  ]);
});

test("rejects weakened admin provider budget response invariants", () => {
  const errors = validateAdminProviderBudgetSchemaText(
    sourceText("backend/app/modules/admin/admin_schemas.py")
      .replace("from pydantic import Field, field_validator, model_validator", "from pydantic import Field, field_validator")
      .replace("@model_validator(mode=\"after\")", "# provider budget invariant removed")
  );

  assert.deepEqual(errors, [
    "Admin quality metrics schema must import model_validator for provider budget invariants.",
    "Admin quality metrics schema must reject inconsistent Google Places budget counts."
  ]);
});

test("rejects weakened photo proxy safety controls", () => {
  const errors = validatePhotoProxyText(
    sourceText("backend/app/modules/places/places_service.py")
      .replace('"image/webp"', '"image/svg+xml"')
      .replace(" or not photo_name_is_allowed(record.photos, photo_name)", "")
      .replace(
        '        await reserve_provider_call_budget("google_places", settings.google_places_daily_call_limit)\n',
        "        # budget reservation disabled\n"
      )
  );

  assert.deepEqual(errors, [
    "Photo proxy must allow only expected image media types.",
    "Photo proxy must reject missing or unpersisted provider photo names.",
    "Photo proxy must reserve provider call budget before paid photo media requests."
  ]);
});

test("rejects photo proxy implementations that follow unchecked provider redirects", () => {
  const errors = validatePhotoProxyText(
    sourceText("backend/app/modules/places/places_service.py")
      .replace(/GOOGLE_PHOTO_REDIRECT_HOST_SUFFIXES\s*=\s*\([\s\S]*?\)\n/, "")
      .replace("MAX_PHOTO_REDIRECT_URL_CHARS = 2048\n", "")
      .replace(
        /def safe_google_photo_redirect_url\(location: str \| None\) -> str \| None:[\s\S]*?\n(?=def photo_response_is_redirect)/,
        "def safe_google_photo_redirect_url(location: str | None) -> str | None:\n" +
          "    return location\n\n"
      )
      .replace(
        "                    follow_redirects=False,\n" +
          "                ) as response:",
        "                    follow_redirects=True,\n" +
          "                ) as response:"
      )
      .replace(
        "                        redirect_url = safe_google_photo_redirect_url(\n" +
          "                            response.headers.get(\"location\")\n" +
          "                        )",
        "                        redirect_url = response.headers.get(\"location\")"
      )
      .replace(
        "                            follow_redirects=False,\n" +
          "                        ) as redirected_response:",
        "                            follow_redirects=True,\n" +
          "                        ) as redirected_response:"
      )
  );

  assert.deepEqual(errors, [
    "Photo proxy must define explicit Google-owned redirect host suffixes.",
    "Photo proxy must bound provider photo redirect URLs.",
    "Photo proxy must validate Google photo redirect targets before following them.",
    "Photo proxy must call Google media endpoint with bounded width, API key, and automatic redirects disabled.",
    "Photo proxy must manually validate and fetch Google photo redirects without automatic redirect following."
  ]);
});

test("rejects place refresh service cleanup that can discard paid details results", () => {
  const errors = validatePlaceRefreshServiceText(
    sourceText("backend/app/modules/places/places_service.py")
      .replace(
        "            await close_google_places_provider(provider_client)",
        "            await provider_client.aclose()"
      )
      .replace(
        /async def close_google_places_provider\(provider_client: GooglePlacesProvider\) -> None:[\s\S]*?\n\n(?=async def read_validated_photo_response)/,
        ""
      )
  );

  assert.deepEqual(errors, [
    "Place refresh service must close Google provider clients through the fail-soft close helper after paid details calls.",
    "Place refresh service provider cleanup must log typed close failures without discarding paid details results."
  ]);
});

test("rejects weakened provider schema bounds", () => {
  const errors = validateProviderSchemasText(
    sourceText("backend/app/modules/places/places_schemas.py")
      .replace("MAX_PROVIDER_PHOTOS = 20", "MAX_PROVIDER_PHOTOS = 200")
      .replace("PROVIDER_SEARCH_COORDINATE_DECIMALS = 5", "PROVIDER_SEARCH_COORDINATE_DECIMALS = 8")
      .replaceAll(
        "    attribution_uri: str | None = Field(default=None, max_length=MAX_HTTP_URL_LENGTH)\n",
        ""
      )
      .replace(
        "    photo_attribution_uri: str | None = Field(default=None, max_length=MAX_HTTP_URL_LENGTH)\n",
        ""
      )
      .replace("le=20)", "le=100)")
  );

  assert.deepEqual(errors, [
    "Provider photos must be capped.",
    "Provider search coordinates must be rounded to 5 decimal places.",
    "Provider search max results must be capped at 20.",
    "Provider photo schemas must expose bounded attribution_uri values.",
    "Place summaries must expose bounded photo_attribution_uri values."
  ]);
});

test("rejects provider schemas without public external URL normalization", () => {
  const errors = validateProviderSchemasText(
    sourceText("backend/app/modules/places/places_schemas.py")
      .replaceAll(
        'normalize_public_http_url(value, field_name="photo_attribution_uri")',
        'normalize_http_url(value, field_name="photo_attribution_uri")'
      )
      .replaceAll(
        'normalize_public_http_url(value, field_name="website_uri")',
        'normalize_http_url(value, field_name="website_uri")'
      )
  );

  assert.deepEqual(errors, [
    "Photo attribution URI fields must validate through public HTTP URL normalization.",
    "Provider website URI fields must validate through public HTTP URL normalization."
  ]);
});

test("rejects weakened provider smart-filter category mappings", () => {
  const errors = validatePlaceProviderCategoryText(
    sourceText("backend/app/modules/places/places_providers.py")
      .replace('"photo_spots": ["tourist_attraction", "historical_landmark", "park"],\n', "")
      .replace('"shopping": ["shopping_mall", "store"],', '"shopping": ["shopping_mall", "market"],')
  );

  assert.deepEqual(errors, [
    "Provider category mapping for shopping must include store.",
    "Provider category mappings must support the photo_spots smart filter.",
    "Provider category mappings must not use unsupported Google type market."
  ]);
});

test("rejects weakened Google normalizer bounds", () => {
  const errors = validateGoogleNormalizerText(
    sourceText("backend/app/modules/places/normalizer.py")
      .replace(" and isfinite(value)", "")
      .replace("if len(photos) >= MAX_PROVIDER_PHOTOS:", "if False:")
      .replace(
        "        attribution, attribution_uri = google_photo_attribution(photo_map)\n",
        "        attribution = None\n"
      )
      .replace("                attribution_uri=attribution_uri,\n", "")
      .replace("website_uri=http_url_text(raw.get(\"websiteUri\")),", "website_uri=_text(raw.get(\"websiteUri\")),")
  );

  assert.deepEqual(errors, [
    "Google Places normalizer must reject boolean and non-finite numbers.",
    "Google Places normalizer must attach photo attribution URIs to persisted photos.",
    "Google Places normalizer must cap provider photos.",
    "Google Places normalizer must validate website URLs through public HTTP URL normalization."
  ]);
});

test("rejects Google normalizer without public provider URL normalization", () => {
  const errors = validateGoogleNormalizerText(
    sourceText("backend/app/modules/places/normalizer.py").replace(
      "normalized = safe_public_http_url(value)",
      'normalized = normalize_http_url(value, field_name="url")'
    )
  );

  assert.deepEqual(errors, [
    "Google Places normalizer must validate provider URLs through public HTTP URL normalization."
  ]);
});

test("rejects weakened provider text normalization", () => {
  const errors = validateGoogleNormalizerText(
    sourceText("backend/app/modules/places/normalizer.py")
      .replace('CONTROL_TEXT_PATTERN = re.compile(r"[\\x00-\\x1f\\x7f]+")\n', "")
      .replace('WHITESPACE_TEXT_PATTERN = re.compile(r"\\s+")\n', "")
      .replace(
        '        normalized = WHITESPACE_TEXT_PATTERN.sub(\n            " ", CONTROL_TEXT_PATTERN.sub(" ", value)\n        ).strip()\n',
        "        normalized = value.strip()\n"
      )
  );

  assert.deepEqual(errors, [
    "Google Places normalizer must normalize control characters in provider text.",
    "Google Places normalizer must normalize repeated whitespace in provider text.",
    "Google Places normalizer must collapse provider text controls and whitespace before persistence."
  ]);
});

test("rejects provider refresh jobs that batch commits after paid calls", () => {
  const errors = validateProviderRefreshJobText(
    sourceText("backend/app/jobs/refresh_places.py")
      .replace(
        "                await repository.upsert_external_place(external)\n" +
          "                await session.commit()\n",
        "                await repository.upsert_external_place(external)\n"
      )
      .replace(
        "            await repository.upsert_external_place(external)\n" +
          "            await session.commit()\n" +
          "        finally:\n",
        "            await repository.upsert_external_place(external)\n" +
          "        finally:\n"
      )
  );

  assert.deepEqual(errors, [
    "Stale Google refresh job must commit each successful provider refresh before the next paid call.",
    "Single Google refresh job must commit the successful provider refresh before provider cleanup."
  ]);
});

test("rejects provider refresh jobs with retry-triggering cleanup failures", () => {
  const errors = validateProviderRefreshJobText(
    sourceText("backend/app/jobs/refresh_places.py")
      .replaceAll("await close_google_places_provider(provider)", "await provider.aclose()")
      .replace(
        /async def close_google_places_provider\(provider: GooglePlacesProvider\) -> None:[\s\S]*?\n\n(?=def bounded_stale_refresh_limit)/,
        ""
      )
  );

  assert.deepEqual(errors, [
    "Single Google refresh job must commit the successful provider refresh before provider cleanup.",
    "Stale Google refresh job must close provider clients through the fail-soft close helper.",
    "Provider refresh jobs must log typed provider close failures without retrying paid work."
  ]);
});

test("rejects provider refresh jobs that trust malformed stale-refresh limits", () => {
  const errors = validateProviderRefreshJobText(
    sourceText("backend/app/jobs/refresh_places.py")
      .replace("DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT = 50\n", "")
      .replace(
        "def refresh_stale_google_places(\n" +
          "    limit: int = DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT,\n" +
          "    language_code: str = DEFAULT_PROVIDER_REFRESH_LANGUAGE_CODE,\n" +
          ") -> None:",
        'def refresh_stale_google_places(limit: int = 50, language_code: str = "en") -> None:'
      )
      .replace(
        "\n\ndef bounded_stale_refresh_limit(limit: object) -> int:\n" +
          "    if isinstance(limit, bool):\n" +
          "        return DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT\n" +
          "    if isinstance(limit, int):\n" +
          "        parsed_limit = limit\n" +
          "    elif isinstance(limit, str):\n" +
          "        stripped = limit.strip()\n" +
          "        if not stripped.isdigit():\n" +
          "            return DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT\n" +
          "        parsed_limit = int(stripped)\n" +
          "    else:\n" +
          "        return DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT\n" +
          "    return min(max(parsed_limit, 1), MAX_STALE_GOOGLE_PLACE_REFRESH_LIMIT)\n",
        "\n\ndef bounded_stale_refresh_limit(limit: int) -> int:\n" +
          "    return min(max(limit, 1), MAX_STALE_GOOGLE_PLACE_REFRESH_LIMIT)\n"
      )
  );

  assert.deepEqual(errors, [
    "Stale Google refresh job must define a safe default batch limit.",
    "Stale Google refresh actor must use shared safe defaults.",
    "Stale Google refresh job must safely bound malformed queued limits."
  ]);
});

test("rejects provider refresh actors that retry malformed place ids", () => {
  const errors = validateProviderRefreshJobText(
    sourceText("backend/app/jobs/refresh_places.py")
      .replace("from app.core.logging import safe_log_text\n", "")
      .replace(
        "    parsed_place_id = refresh_place_uuid(place_id)\n" +
          "    if parsed_place_id is None:\n" +
          "        logger.warning(\n" +
          "            \"google_place_refresh_invalid_place_id\",\n" +
          "            place_id=refresh_place_log_value(place_id),\n" +
          "        )\n" +
          "        return\n" +
          "    run_async_job(_refresh_google_place_by_id(parsed_place_id, language_code))",
        "    run_async_job(_refresh_google_place_by_id(UUID(place_id), language_code))"
      )
      .replace(
        "\n\ndef refresh_place_log_value(place_id: object) -> str:\n" +
          "    return safe_log_text(place_id) or \"invalid\"\n",
        "\n"
      )
      .replace(
        "\n\ndef refresh_place_uuid(place_id: object) -> UUID | None:\n" +
          "    if not isinstance(place_id, str):\n" +
          "        return None\n" +
          "    try:\n" +
          "        return UUID(place_id)\n" +
          "    except ValueError:\n" +
          "        return None\n",
        "\n"
      )
  );

  assert.deepEqual(errors, [
    "Single Google refresh actor must drop malformed place ids before async job execution.",
    "Single Google refresh actor must parse queued place ids through a fail-closed UUID helper."
  ]);
});

test("rejects Google Places dispatch without typed and bounded enqueue failure logs", () => {
  const errors = validateProviderDispatchText(
    sourceText("backend/app/jobs/dispatch.py")
      .replace(
        "from app.jobs.refresh_places import refresh_google_place_by_id, refresh_place_log_value",
        "from app.jobs.refresh_places import refresh_google_place_by_id"
      )
      .replace("place_id=refresh_place_log_value(place_id)", "place_id=place_id")
      .replace(/^\s+error_type=type\(exc\)\.__name__,\r?\n/gm, "")
  );

  assert.deepEqual(errors, [
    "Google Places dispatch must log typed enqueue failures with bounded place ids."
  ]);
});

test("validates provider contract from a root directory", () => {
  assert.deepEqual(validateProviderContract({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-provider-contract-"));
  for (const relativePath of [
    "backend/app/modules/places/google_places.py",
    "backend/app/modules/places/provider_metrics.py",
    "backend/app/modules/places/places_service.py",
    "backend/app/modules/places/places_schemas.py",
    "backend/app/modules/places/places_providers.py",
    "backend/app/modules/places/normalizer.py",
    "backend/app/modules/admin/admin_schemas.py",
    "backend/app/jobs/dispatch.py",
    "backend/app/jobs/refresh_places.py"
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
