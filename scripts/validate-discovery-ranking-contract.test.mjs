import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateDiscoveryConfigText,
  validateDiscoveryExplanationText,
  validateMobileDiscoveryCacheText,
  validateMobileDiscoveryKeysText,
  validateMobileLocationPermissionsText,
  validateMobilePlaceCachePolicyText,
  validateMobileDiscoveryScreenText,
  validateDiscoveryRankingContract,
  validateDiscoveryRankingText,
  validateDiscoverySchemasText,
  validateMobileDiscoverySchemasText,
  validateDiscoveryServiceText,
  validateMobileDiscoveryQueriesText,
  validateMobilePreferencesQueriesText,
  validateMobileNetworkStatusText,
  validateMobileQueryRetriesText,
  validateMobileQueryOnlineManagerText,
  validatePlacesRepositoryDiscoveryText
} from "./validate-discovery-ranking-contract.mjs";

test("accepts the deterministic discovery ranking contract", () => {
  assert.deepEqual(validateDiscoveryRankingContract({ root: fixtureRoot() }), []);
});

test("rejects weakened discovery runtime cache settings bounds", () => {
  const errors = validateDiscoveryConfigText(
    sourceText("backend/app/core/config.py")
      .replace(
        "discovery_cache_ttl_seconds: int = Field(default=300, ge=30, le=3600)",
        "discovery_cache_ttl_seconds: int = 300"
      )
      .replace(
        "provider_stale_after_hours: int = Field(default=72, ge=1, le=720)",
        "provider_stale_after_hours: int = 72"
      )
  );

  assert.deepEqual(errors, [
    "Discovery cache TTL seconds must be bounded in settings.",
    "Provider stale-after hours must be bounded in settings."
  ]);
});

test("rejects weakened ranking filters and formula", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py")
      .replace("if open_now_required and is_open_now(place.opening_hours) is not True:", "if False:")
      .replaceAll('components["quality_score"] * 0.28', 'components["quality_score"] * 0.20')
      .replace("score=round(clamp(base), 4)", "score=clamp(base)")
  );

  assert.deepEqual(errors, [
    "Ranking must require known-open status when open_now is requested.",
    "Ranking must preserve the deterministic weighted scoring formula.",
    "Ranking must round base scores to stable precision."
  ]);
});

test("rejects weakened food-restriction ranking signal", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py")
      .replace(
        "food_restrictions: list[str] = field(default_factory=list)",
        "food_restrictions_disabled: list[str] = field(default_factory=list)"
      )
      .replace("if matches_food_restriction(place, preferences):", "if False:")
  );

  assert.deepEqual(errors, [
    "Ranking preferences must include explicit, implicit, budget, walking, travel-pace, avoided, accessibility, and food-restriction inputs.",
    "Preference scoring must boost explicit food-restriction metadata matches."
  ]);
});

test("rejects weakened travel-pace ranking signal", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py")
      .replace(
        "travel_pace: str | None = None",
        "travel_pace_disabled: str | None = None"
      )
      .replace(
        "    if travel_pace_match_score(place, preferences) > 0:\n        score += 0.10\n",
        ""
      )
      .replace(
        "            \"travel_pace_match_score\": travel_pace_match_score(place, preferences),\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Ranking preferences must include explicit, implicit, budget, walking, travel-pace, avoided, accessibility, and food-restriction inputs.",
    "Preference scoring must boost matching travel pace without filtering unknown durations.",
    "Ranking must expose all score components, including travel-pace and food-restriction matches for explanations."
  ]);
});

test("rejects weakened open-hour proximity scoring", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py")
      .replace(
        "minutes_until_closing(place.opening_hours, now=now)",
        "None"
      )
      .replace(
        "minutes_until_next_opening(place.opening_hours, now=now)",
        "None"
      )
  );

  assert.deepEqual(errors, [
    "Open-now scoring must distinguish open, closing-soon, opening-soon, opening-later, closed, and unknown hours."
  ]);
});

test("rejects open-hour scoring that treats 24-hour places as closing soon", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py").replace(
      "        if start == 0 and end == 24 * 60:\n            return None\n",
      ""
    )
  );

  assert.deepEqual(errors, [
    "Open-now scoring must not treat 24-hour places as closing soon near midnight."
  ]);
});

test("rejects weakened temporary-closure ranking handling", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py")
      .replace(
        "    if place.business_status == \"CLOSED_TEMPORARILY\":\n        return 0.02\n",
        ""
      )
      .replace(
        "        if open_now_required and place.business_status == \"CLOSED_TEMPORARILY\":\n            continue\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Open-now scoring must strongly downgrade temporarily closed places.",
    "Ranking must exclude temporarily closed places from open-now requests."
  ]);
});

test("rejects weakened low-quality non-landmark filtering", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py")
      .replace(
        "LOW_QUALITY_RATING_THRESHOLD = 3.2",
        "LOW_QUALITY_RATING_THRESHOLD = 1.0"
      )
      .replace(
        "        if is_low_quality_non_landmark(place):\n            continue\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Ranking must define conservative low-quality filtering thresholds.",
    "Ranking must exclude established low-rated non-landmarks."
  ]);
});

test("rejects weakened few-review quality penalty", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py")
      .replace("LOW_REVIEW_COUNT_PENALTY_THRESHOLD = 10", "LOW_REVIEW_COUNT_PENALTY_THRESHOLD = 0")
      .replace(
        "    thin_review_penalty = -LOW_REVIEW_COUNT_PENALTY if has_weak_review_support(place) else 0.0\n",
        ""
      )
      .replace("        + thin_review_penalty\n", "")
  );

  assert.deepEqual(errors, [
    "Quality scoring must define a conservative few-review penalty.",
    "Quality scoring must downgrade weak review support."
  ]);
});

test("rejects weakened open-report ranking penalty", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py")
      .replace("OPEN_REPORT_COUNT_PENALTY = 0.06", "OPEN_REPORT_COUNT_PENALTY = 0")
      .replace(
        "    report_component = -min(\n" +
          "        place.open_report_count * OPEN_REPORT_COUNT_PENALTY,\n" +
          "        OPEN_REPORT_COUNT_PENALTY_CAP,\n" +
          "    )\n",
        "    report_component = 0.0\n"
      )
  );

  assert.deepEqual(errors, [
    "Quality scoring must define a bounded open-report penalty.",
    "Quality scoring must use rating, review count, photos, editorial quality, provider confidence, admin review, moderation, and open-report signals."
  ]);
});

test("rejects weakened provider-confidence and admin-review quality signals", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py")
      .replace("PROVIDER_CONFIDENCE_SCORES = {", "PROVIDER_CONFIDENCE_SCORES_DISABLED = {")
      .replace(
        "    provider_component = provider_confidence_score(place) * 0.08\n",
        "    provider_component = 0.0\n"
      )
      .replace(
        "    admin_review_component = (\n" +
          "        ADMIN_REVIEWED_QUALITY_BOOST if place.enrichment_reviewed_by_admin else 0.0\n" +
          "    )\n",
        "    admin_review_component = 0.0\n"
      )
      .replace(
        "def provider_confidence_score(place: PlaceRecord) -> float:\n" +
          "    return clamp(\n" +
          "        PROVIDER_CONFIDENCE_SCORES.get(\n" +
          "            place.provider_primary,\n" +
          "            DEFAULT_PROVIDER_CONFIDENCE_SCORE,\n" +
          "        )\n" +
          "    )\n\n\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Quality scoring must define bounded provider-confidence and admin-review signals.",
    "Quality scoring must use rating, review count, photos, editorial quality, provider confidence, admin review, moderation, and open-report signals.",
    "Provider confidence scoring must use the normalized provider identity."
  ]);
});

test("rejects weakened generic tourist relevance downgrade", () => {
  const errors = validateDiscoveryRankingText(
    sourceText("backend/app/modules/discovery/discovery_ranking.py")
      .replace("GENERIC_TOURIST_RELEVANCE_BASE = 0.28", "GENERIC_TOURIST_RELEVANCE_BASE = 0.45")
      .replace(
        "    base = (\n        CURATED_TOURIST_RELEVANCE_BASE\n        if category_hits or curated_tags or enrichment\n        else GENERIC_TOURIST_RELEVANCE_BASE\n    )\n",
        "    base = CURATED_TOURIST_RELEVANCE_BASE\n"
      )
  );

  assert.deepEqual(errors, [
    "Tourist relevance must define a lower generic baseline.",
    "Tourist relevance must downgrade generic uncurated places while preserving category, curated-tag, and enrichment signals."
  ]);
});

test("rejects discovery place repository without open-report ranking inputs", () => {
  const errors = validatePlacesRepositoryDiscoveryText(
    sourceText("backend/app/modules/places/places_repository.py")
      .replace(
        "REPORT_SIGNAL_CACHE_TOKEN_SQL = \"\"\"\n" +
          "                select\n" +
          "                  coalesce(count(*) filter (where status = 'open'), 0)::integer\n" +
          "                    as open_report_count,\n" +
          "                  coalesce(extract(epoch from max(created_at)), 0)::bigint\n" +
          "                    as latest_report_created_at,\n" +
          "                  coalesce(extract(epoch from max(resolved_at)), 0)::bigint\n" +
          "                    as latest_report_resolved_at\n" +
          "                from place_reports\n" +
          "                \"\"\"\n\n",
        ""
      )
      .replace("    open_report_count: int = 0\n", "")
      .replace("    enrichment_reviewed_by_admin: bool = False\n", "")
      .replace("        open_report_count=_int(mapping.get(\"open_report_count\")) or 0,\n", "")
      .replace(
        "        enrichment_reviewed_by_admin=mapping.get(\"enrichment_reviewed_by_admin\") is True,\n",
        ""
      )
      .replace(
        "    async def discovery_report_cache_token(self) -> str:\n" +
          "        rows = await self.session.execute(text(REPORT_SIGNAL_CACHE_TOKEN_SQL))\n" +
          "        mapping = rows.mappings().one()\n" +
          "        return (\n" +
          "            f\"reports:{_int(mapping.get('open_report_count')) or 0}:\"\n" +
          "            f\"{_int(mapping.get('latest_report_created_at')) or 0}:\"\n" +
          "            f\"{_int(mapping.get('latest_report_resolved_at')) or 0}\"\n" +
          "        )\n\n",
        ""
      )
      .replaceAll("                  coalesce(r.open_report_count, 0)::integer as open_report_count,\n", "")
      .replaceAll("                  coalesce(e.reviewed_by_admin, false) as enrichment_reviewed_by_admin,\n", "")
      .replaceAll(
        "                left join (\n" +
          "                  select place_id, count(*)::integer as open_report_count\n" +
          "                  from place_reports\n" +
          "                  where status = 'open'\n" +
          "                  group by place_id\n" +
          "                ) r on r.place_id = p.id\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Place repository must derive discovery cache tokens from mutable report state.",
    "Place records must expose unresolved report counts and admin-review state for ranking.",
    "Place records must map missing open-report counts safely.",
    "Place records must map admin-reviewed enrichment state safely.",
    "Place repository must expose a stable report-state token for discovery cache keys.",
    "Place repository must expose open-report counts for detail and nearby discovery queries.",
    "Place repository must expose admin-reviewed enrichment state for detail and nearby discovery queries.",
    "Place repository must count only unresolved place reports for detail and nearby discovery queries."
  ]);
});

test("rejects weakened recommendation explanations", () => {
  const errors = validateDiscoveryExplanationText(
    sourceText("backend/app/modules/discovery/discovery_explanations.py")
      .replace("if is_open_now(record.opening_hours) is True:", "if False:")
      .replace("if not parts:\n        parts.append(\"strong tourist relevance nearby\")\n", "")
      .replace("return \", \".join(parts).capitalize() + \".\"", "return \", \".join(parts)")
  );

  assert.deepEqual(errors, [
    "Recommendation reasons must mention open-now status.",
    "Recommendation reasons must include a fallback reason.",
    "Recommendation reasons must be user-facing sentences."
  ]);
});

test("rejects recommendation explanations that mix food restrictions with interests", () => {
  const errors = validateDiscoveryExplanationText(
    sourceText("backend/app/modules/discovery/discovery_explanations.py")
      .replace(
        "food_restrictions: list[str] | None = None,",
        "food_restrictions=None,"
      )
      .replace(
        "matched_food_restriction(record, food_restrictions or [])",
        "matched_food_restriction(record, interests)"
      )
  );

  assert.deepEqual(errors, [
    "Recommendation reasons must receive food restrictions and travel pace separately from interests.",
    "Recommendation reasons must explain explicit food-restriction matches."
  ]);
});

test("rejects recommendation explanations that omit travel pace", () => {
  const errors = validateDiscoveryExplanationText(
    sourceText("backend/app/modules/discovery/discovery_explanations.py")
      .replace(
        "travel_pace: str | None = None,",
        "travel_pace=None,"
      )
      .replace(
        "    if ranked.components.get(\"travel_pace_match_score\", 0.0) > 0 and travel_pace:\n",
        "    if False:\n"
      )
  );

  assert.deepEqual(errors, [
    "Recommendation reasons must receive food restrictions and travel pace separately from interests.",
    "Recommendation reasons must explain travel-pace matches."
  ]);
});

test("rejects weakened discovery service cache and provider flow", () => {
  const errors = validateDiscoveryServiceText(
    sourceText("backend/app/modules/discovery/discovery_service.py")
      .replace('DISCOVERY_CACHE_VERSION = "v4"', 'DISCOVERY_CACHE_VERSION = "v3"')
      .replace("{radius_meters}:", "")
      .replace("max_results=min(20, max(request.limit, 10)),", "max_results=request.limit,")
      .replace("enqueue_missing_place_enrichment(limit=min(25, len(external)))", "enqueue_missing_place_enrichment(limit=len(external))")
      .replace("await self.places_repository.session.commit()", "# commit disabled")
      .replace("        if not provider_failed:\n", "")
  );

  assert.deepEqual(errors, [
    "Discovery cache version must be bumped for report-sensitive ranking semantics.",
    "Discovery cache key must include location, radius, filters, language, audience, preferences, and report-signal versioning.",
    "Discovery service must call providers with bounded normalized search input.",
    "Discovery service must enqueue bounded AI enrichment for refreshed provider places.",
    "Discovery service must commit provider writes before caching refreshed results.",
    "Discovery service must cache only non-stale discovery responses.",
    "Discovery service must enqueue AI enrichment only after provider writes commit."
  ]);
});

test("rejects discovery service that enqueues AI enrichment before provider commit", () => {
  const errors = validateDiscoveryServiceText(
    sourceText("backend/app/modules/discovery/discovery_service.py").replace(
      "        if provider_data_written:\n" +
        "            await self.places_repository.session.commit()\n" +
        "            enqueue_missing_place_enrichment(limit=min(25, len(external)))\n",
      "        if provider_data_written:\n" +
        "            enqueue_missing_place_enrichment(limit=min(25, len(external)))\n" +
        "            await self.places_repository.session.commit()\n"
    )
  );

  assert.deepEqual(errors, [
    "Discovery service must enqueue AI enrichment only after provider writes commit."
  ]);
});

test("rejects discovery service provider cleanup that can discard paid results", () => {
  const errors = validateDiscoveryServiceText(
    sourceText("backend/app/modules/discovery/discovery_service.py")
      .replace(
        "                    await close_search_provider(provider)",
        "                    await provider.aclose()"
      )
      .replace(
        /async def close_search_provider\(provider: PlacesSearchProvider\) -> None:[\s\S]*?\n\n(?=async def cache_get)/,
        ""
      )
  );

  assert.deepEqual(errors, [
    "Discovery service must close provider clients through the fail-soft close helper.",
    "Discovery service provider cleanup must log typed close failures without discarding paid results."
  ]);
});

test("rejects discovery service cache keys without report-signal state", () => {
  const errors = validateDiscoveryServiceText(
    sourceText("backend/app/modules/discovery/discovery_service.py")
      .replace("        report_signal_token: str,\n", "")
      .replace(":{report_signal_token}", "")
      .replace(
        "        report_signal_token = await self.places_repository.discovery_report_cache_token()\n",
        ""
      )
      .replace("            report_signal_token,\n", "")
  );

  assert.deepEqual(errors, [
    "Discovery cache key must include location, radius, filters, language, audience, preferences, and report-signal versioning.",
    "Discovery cache reads must be keyed by current report-signal state."
  ]);
});

test("rejects discovery service that serves stale cached responses", () => {
  const errors = validateDiscoveryServiceText(
    sourceText("backend/app/modules/discovery/discovery_service.py")
      .replace(
        "                response = DiscoveryNearbyResponse.model_validate(data)\n                if response.stale:\n                    await cache_delete(self.redis, cache_key)\n                else:\n                    return response.model_copy(update={\"source\": \"cache\"})",
        "                response = DiscoveryNearbyResponse.model_validate(data)\n                return response.model_copy(update={\"source\": \"cache\"})"
      )
  );

  assert.deepEqual(errors, [
    "Discovery cache reads must validate response shape, delete stale payloads, and mark cache source."
  ]);
});

test("rejects unbounded backend discovery Redis cache payloads", () => {
  const errors = validateDiscoveryServiceText(
    sourceText("backend/app/modules/discovery/discovery_service.py")
      .replace("MAX_DISCOVERY_CACHE_CHARS = 1_000_000\n", "")
      .replaceAll(
        "        if discovery_cache_payload_too_large(value):\n            return None\n",
        ""
      )
      .replace(
        "def discovery_cache_payload_too_large(value: object) -> bool:\n" +
          "    return isinstance(value, (str, bytes)) and len(value) > MAX_DISCOVERY_CACHE_CHARS\n\n\n",
        ""
      )
      .replace(
        "    if discovery_cache_payload_too_large(value):\n" +
          "        logger.warning(\"discovery_cache_set_skipped\", key=key, reason=\"payload_too_large\")\n" +
          "        return\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Discovery Redis cache payloads must keep a 1 MB text cap.",
    "Discovery cache reads must reject empty or oversized cached strings and bytes before JSON parsing.",
    "Discovery cache payload size checks must cover strings and bytes.",
    "Discovery cache writes must skip oversized payloads before writing Redis."
  ]);
});

test("rejects discovery cache reads that keep empty Redis payloads", () => {
  const errors = validateDiscoveryServiceText(
    sourceText("backend/app/modules/discovery/discovery_service.py").replaceAll(
      "        if not value:\n            return None\n",
      ""
    )
  );

  assert.deepEqual(errors, [
    "Discovery cache reads must reject empty or oversized cached strings and bytes before JSON parsing."
  ]);
});

test("rejects discovery cache reads that keep undecodable Redis payloads", () => {
  const errors = validateDiscoveryServiceText(
    sourceText("backend/app/modules/discovery/discovery_service.py").replace(
      "    decoded = decode_cached_value(value)\n" +
        "    if value is not None and decoded is None:\n" +
        "        await cache_delete(redis, key)\n" +
        "    return decoded\n",
      "    return decode_cached_value(value)\n"
    )
  );

  assert.deepEqual(errors, [
    "Discovery cache must delete present but undecodable Redis payloads."
  ]);
});

test("rejects discovery service that omits travel pace from ranking and reasons", () => {
  const errors = validateDiscoveryServiceText(
    sourceText("backend/app/modules/discovery/discovery_service.py")
      .replace("            travel_pace=preferences_row.travel_pace if preferences_row else None,\n", "")
      .replace("                preferences.travel_pace,\n", "")
      .replace("        \"travel_pace\": preferences.travel_pace,\n", "")
  );

  assert.deepEqual(errors, [
    "Discovery service must map user preferences and implicit affinities into ranking preferences.",
    "Discovery service must attach ranking score and recommendation reason to each result.",
    "Discovery preference cache token must include travel pace."
  ]);
});

test("rejects mobile discovery analytics without stale response status", () => {
  const errors = validateMobileDiscoveryScreenText(
    sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace("        discovery.data.stale,\n", "")
      .replace("            stale: discovery.data.stale,\n", "")
  );

  assert.deepEqual(errors, [
    "Mobile discovery success analytics must include stale status and dedupe stale/non-stale responses separately."
  ]);
});

test("rejects weakened discovery request schema bounds", () => {
  const errors = validateDiscoverySchemasText(
    sourceText("backend/app/modules/discovery/discovery_schemas.py")
      .replace("MAX_DISCOVERY_CATEGORIES = 12", "MAX_DISCOVERY_CATEGORIES = 120")
      .replace("DISCOVERY_COORDINATE_DECIMALS = 5", "DISCOVERY_COORDINATE_DECIMALS = 8")
      .replace("limit: int = Field(default=30, ge=1, le=50)", "limit: int = Field(default=30, ge=1, le=500)")
  );

  assert.deepEqual(errors, [
    "Discovery filters must cap category count.",
    "Discovery coordinates must be rounded to 5 decimal places.",
    "Discovery request limit must be bounded."
  ]);
});

test("rejects discovery schemas that preserve inactive boolean filters", () => {
  const errors = validateDiscoverySchemasText(
    sourceText("backend/app/modules/discovery/discovery_schemas.py").replace(
      "    @field_validator(\"open_now\", \"walkable\")\n" +
        "    @classmethod\n" +
        "    def normalize_inactive_boolean_filters(cls, value: bool | None) -> bool | None:\n" +
        "        return True if value is True else None\n\n",
      ""
    )
  );

  assert.deepEqual(errors, [
    "Discovery filters must canonicalize inactive boolean filters."
  ]);
});

test("rejects weakened mobile discovery cache schema bounds", () => {
  const errors = validateMobileDiscoverySchemasText(
    sourceText("mobile/src/modules/discovery/discovery.schemas.ts")
      .replace(
        "const maxDiscoveryCacheLocationKeyLength = 16;",
        "const maxDiscoveryCacheLocationKeyLength = 160;"
      )
      .replace(
        "const maxDiscoveryCacheSignatureLength = 4_000;",
        "const maxDiscoveryCacheSignatureLength = 40_000;"
      )
      .replace(
        "const discoveryCacheLocationKeyPattern = /^-?\\d{1,2}\\.\\d{3},-?\\d{1,3}\\.\\d{3}$/;",
        "const discoveryCacheLocationKeyPattern = /^.+$/;"
      )
      .replace(
        "  .regex(discoveryCacheLocationKeyPattern)\n" +
          "  .refine(isDiscoveryCacheLocationKeyInRange);",
        ";"
      )
      .replace("  location_key: discoveryCacheLocationKeySchema,", "  location_key: z.string(),")
      .replace(
        "  filters_signature: z.string().min(1).max(maxDiscoveryCacheSignatureLength),",
        "  filters_signature: z.string(),"
      )
      .replace("Number.isFinite(latitude)", "true")
  );

  assert.deepEqual(errors, [
    "Mobile discovery cache location keys must be bounded to coarse coordinate length.",
    "Mobile discovery cache filter signatures must keep a bounded length.",
    "Mobile discovery cache location keys must require three-decimal latitude and longitude strings.",
    "Mobile discovery cache location keys must be length-bounded, coarse, and range checked.",
    "Mobile discovery cache schema must use the bounded coarse location key.",
    "Mobile discovery cache schema must bound filter signatures.",
    "Mobile discovery cache location keys must reject out-of-range coordinates."
  ]);
});

test("rejects stale mobile discovery cache versions", () => {
  const cacheErrors = validateMobileDiscoveryCacheText(
    sourceText("mobile/src/modules/discovery/discoveryCache.ts")
      .replace('import { ApiClientError } from "@/shared/api/errors";\n', "")
      .replace('export const discoveryCacheKeyPrefix = "last_discovery_response_v6";', 'export const discoveryCacheKeyPrefix = "last_discovery_response_v5";')
      .replace('  "last_discovery_response_v6:"\n', "")
      .replace(
        "export function clearDiscoveryResponseCaches() {\n" +
          "  readLocalKeys().forEach((key) => {\n" +
          "    if (discoveryCacheKeyPrefixes.some((prefix) => key.startsWith(prefix))) {\n" +
          "      deleteLocalValue(key);\n" +
          "    }\n" +
          "  });\n" +
          "}\n",
        ""
      )
  );
  const errors = validateMobileDiscoveryScreenText(
    sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace("  canUseCachedDiscovery,\n", "")
      .replace("  discoveryCacheKeyPrefix,\n", "")
      .replace(
        "  const showingStaleData = Boolean(data?.stale);\n",
        "  const showingStaleData = !showingCachedData && Boolean(data?.stale);\n"
      )
  );

  assert.deepEqual([...cacheErrors, ...errors], [
    "Mobile discovery cache policy must classify API client failures explicitly.",
    "Mobile discovery cache prefix must be versioned for current report-sensitive ranking semantics.",
    "Mobile discovery cache cleanup must include legacy and current discovery cache prefixes.",
    "Mobile report flows must be able to clear cached discovery responses.",
    "Mobile discovery screen must use the shared discovery cache policy and versioned prefix.",
    "Mobile discovery screen must show stale notices for live and cached stale discovery responses."
  ]);
});

test("rejects weakened mobile discovery offline cache fallback", () => {
  const cacheErrors = validateMobileDiscoveryCacheText(
    sourceText("mobile/src/modules/discovery/discoveryCache.ts")
      .replace("error instanceof ApiClientError &&", "true ||")
      .replace(
        "((error.status === 0 &&\n" +
          "      (error.code === \"network_error\" || error.code === \"request_timeout\")) ||\n" +
          "      error.status === 408 ||\n" +
          "      error.status === 429 ||\n" +
          "      error.status >= 500)",
        "true"
      )
  );
  const screenErrors = validateMobileDiscoveryScreenText(
    sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace(
        "  const usingCachedDiscovery = Boolean(\n" +
          "    !discovery.data &&\n" +
          "      cached &&\n" +
          "      (discovery.isLoading || canUseCachedDiscovery(discovery.error))\n" +
          "  );\n" +
          "  const data = discovery.data ?? (usingCachedDiscovery ? cached : null);\n",
        "  const data = discovery.data ?? cached;\n"
      )
      .replace("  const showingCachedData = usingCachedDiscovery;\n", "  const showingCachedData = !discovery.data && Boolean(cached);\n")
  );

  assert.deepEqual([...cacheErrors, ...screenErrors], [
    "Mobile discovery cache fallback must be limited to recoverable transport, timeout, rate-limit, and service failures while excluding local client validation errors.",
    "Mobile discovery screen must only show cached discovery while loading or after recoverable failures."
  ]);
});

test("rejects mobile discovery keys without preference signatures", () => {
  const keyErrors = validateMobileDiscoveryKeysText(
    sourceText("mobile/src/modules/discovery/discovery.keys.ts")
      .replace('import { type Preferences } from "../preferences/preferences.schemas";\n', "")
      .replace('const defaultPreferenceSignature = "preferences:unknown";\n', "")
      .replace("    preference_signature: safeDiscoveryPreferenceSignature(preferenceSignature),\n", "")
      .replace(
        "    accessibility_needs: stableStringRecord(preferences.accessibility_needs),\n" +
          "    avoided_categories: [...preferences.avoided_categories].sort(),\n" +
          "    budget_preference: preferences.budget_preference,\n" +
          "    food_restrictions: [...preferences.food_restrictions].sort(),\n" +
          "    interests: [...preferences.interests].sort(),\n" +
          "    language_code: safeDiscoveryLanguageCode(preferences.language_code),\n" +
          "    travel_pace: preferences.travel_pace,\n" +
          "    walking_preference: preferences.walking_preference\n",
        "    interests: preferences.interests\n"
      )
      .replace(
        "    preferenceSignature: safeDiscoveryPreferenceSignature(input.preferenceSignature),\n",
        ""
      )
      .replace(
        "function safeDiscoveryPreferenceSignature(value: string | undefined) {\n" +
          "  const normalized = value?.trim() ?? \"\";\n" +
          "  return normalized.length > 0 && normalized.length <= 2_000\n" +
          "    ? normalized\n" +
          "    : defaultPreferenceSignature;\n" +
          "}\n\n",
        ""
      )
      .replace(
        "function stableStringRecord(values: Record<string, string>) {\n" +
          "  return Object.fromEntries(\n" +
          "    Object.entries(values).sort(([left], [right]) => left.localeCompare(right))\n" +
          "  );\n" +
          "}\n\n",
        ""
      )
  );
  const screenErrors = validateMobileDiscoveryScreenText(
    sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace("  discoveryPreferenceSignature\n", "")
      .replace(
        "  const preferenceSignature = useMemo(\n" +
          "    () => discoveryPreferenceSignature(preferences.data),\n" +
          "    [preferences.data]\n" +
          "  );\n",
        ""
      )
      .replace(", preferenceSignature", "")
      .replace(
        "      filtersSignature: discoveryFilterSignature(\n" +
          "        filters,\n" +
          "        languageCode,\n" +
          "        radiusMeters,\n" +
          "        preferenceSignature\n" +
          "      )\n",
        "      filtersSignature: discoveryFilterSignature(filters, languageCode, radiusMeters)\n"
      )
      .replace(
        "      discoveryFilterSignature(filters, languageCode, radiusMeters, preferenceSignature)\n",
        "      discoveryFilterSignature(filters, languageCode, radiusMeters)\n"
      )
      .replace("    preferenceSignature,\n", "")
  );

  assert.deepEqual([...keyErrors, ...screenErrors], [
    "Mobile discovery keys must receive the normalized preferences type.",
    "Mobile discovery keys must define a stable unknown-preferences signature.",
    "Mobile discovery cache signatures must include the normalized preference signature.",
    "Mobile discovery preference signatures must include every preference field that can affect ranking or language.",
    "Mobile discovery query keys must include the normalized preference signature.",
    "Mobile discovery preference signatures must be bounded and have a stable fallback.",
    "Mobile discovery preference signatures must canonicalize accessibility-need key order.",
    "Mobile discovery screen must import preference-aware discovery key helpers.",
    "Mobile discovery screen must derive a stable preference signature from current preferences.",
    "Mobile discovery screen must include preference signatures in discovery query inputs.",
    "Mobile discovery screen must include preference signatures in persisted discovery cache signatures.",
    "Mobile discovery failure analytics must dedupe using the same coarse location and preference-aware discovery signature."
  ]);
});

test("rejects mobile discovery local cache keys with precise coordinates", () => {
  const errors = validateMobileDiscoveryKeysText(
    sourceText("mobile/src/modules/discovery/discovery.keys.ts")
      .replace("const cacheCoordinatePrecision = 3;", "const cacheCoordinatePrecision = 5;")
      .replace(
        "coordinates.latitude.toFixed(cacheCoordinatePrecision)",
        "coordinates.latitude.toFixed(queryCoordinatePrecision)"
      )
      .replace(
        "coordinates.longitude.toFixed(\n    cacheCoordinatePrecision\n  )",
        "coordinates.longitude.toFixed(queryCoordinatePrecision)"
      )
  );

  assert.deepEqual(errors, [
    "Mobile discovery offline cache coordinates must be coarsened to 3 decimal places.",
    "Mobile discovery local cache location keys must use the coarse coordinate precision."
  ]);
});

test("rejects preference updates that keep stale discovery caches", () => {
  const errors = validateMobilePreferencesQueriesText(
    sourceText("mobile/src/modules/preferences/preferences.queries.ts")
      .replace(
        'import { clearDiscoveryResponseCaches } from "@/modules/discovery/discoveryCache";\n',
        ""
      )
      .replace("      clearDiscoveryResponseCaches();\n", "")
  );

  assert.deepEqual(errors, [
    "Mobile preference updates must import discovery cache eviction.",
    "Mobile preference updates must clear persisted discovery caches before invalidating discovery queries."
  ]);
});

test("rejects weakened mobile place-detail offline cache fallback", () => {
  const errors = validateMobilePlaceCachePolicyText(
    sourceText("mobile/src/modules/places/placeCachePolicy.ts")
      .replace("error instanceof ApiClientError &&", "true &&")
      .replace(
        "((error.status === 0 &&\n" +
          "      (error.code === \"network_error\" || error.code === \"request_timeout\")) ||\n" +
          "      error.status === 408 ||\n" +
          "      error.status === 429 ||\n" +
          "      error.status >= 500)",
        "true"
      )
      .replace(
        "Number.isInteger(cachedAt) &&\n" +
          "    cachedAt >= 0 &&\n" +
          "    cachedAt <= nowMs &&\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Mobile place-detail cache fallback must be limited to recoverable transport, timeout, rate-limit, and service failures while excluding local client validation errors.",
    "Mobile place-detail cache freshness must reject invalid, future, and expired timestamps."
  ]);
});

test("rejects mobile roots without query online status bridging", () => {
  const errors = validateMobileQueryOnlineManagerText(
    sourceText("mobile/src/app/_layout.tsx")
      .replace('import { isNetworkOnline, subscribeToNetworkStatus } from "@/shared/utils/networkStatus";\n', "")
      .replace(", onlineManager", "")
      .replace(
        "onlineManager.setEventListener((setOnline) =>\n" +
          "  subscribeToNetworkStatus((state) => {\n" +
          "    setOnline(isNetworkOnline(state));\n" +
          "  })\n" +
          ");\n\n",
        ""
      )
      .replace(
        "import {\n" +
          "  mobileQueryRetryDelay,\n" +
          "  shouldRetryMobileQuery\n" +
          "} from \"@/shared/api/queryRetries\";\n",
        ""
      )
      .replace("retry: shouldRetryMobileQuery", "retry: true")
      .replace("retryDelay: mobileQueryRetryDelay", "retryDelay: 1000")
      .replace("retry: false", "retry: true")
  );

  assert.deepEqual(errors, [
    "Mobile root layout must import the shared fail-soft network status helpers.",
    "Mobile root layout must import TanStack Query onlineManager.",
    "Mobile root layout must bridge fail-soft network online state into TanStack Query.",
    "Mobile root layout must import shared query retry helpers.",
    "Mobile root layout must configure recoverable-only query retries and non-retried mutations."
  ]);
});

test("rejects weakened mobile network status helpers", () => {
  const errors = validateMobileNetworkStatusText(
    sourceText("mobile/src/shared/utils/networkStatus.ts")
      .replace('import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";\n', "")
      .replace(
        "  try {\n" +
          "    return NetInfo.addEventListener(onStatusChange);\n" +
          "  } catch {\n" +
          "    return () => undefined;\n" +
          "  }\n",
        "  return NetInfo.addEventListener(onStatusChange);\n"
      )
      .replace(
        "state.isConnected !== false && state.isInternetReachable !== false",
        "state.isConnected !== false"
      )
      .replace(
        "state.isConnected === false || state.isInternetReachable === false",
        "state.isConnected === false"
      )
  );

  assert.deepEqual(errors, [
    "Mobile network status helper must own the native NetInfo dependency.",
    "Mobile network status helper must fail soft when native NetInfo subscription fails.",
    "Mobile network status helper must treat only explicit disconnected or unreachable states as offline for query online status.",
    "Mobile network status helper must treat disconnected and unreachable states as offline."
  ]);
});

test("rejects weakened mobile query retry helper", () => {
  const errors = validateMobileQueryRetriesText(
    sourceText("mobile/src/shared/api/queryRetries.ts")
      .replace('import { ApiClientError } from "./errors";\n\n', "")
      .replace("export const mobileQueryRetryLimit = 2;", "export const mobileQueryRetryLimit = 20;")
      .replace("const mobileQueryRetryDelayMaxMs = 30_000;", "const mobileQueryRetryDelayMaxMs = 300_000;")
      .replace(
        "return failureCount < mobileQueryRetryLimit && isRecoverableApiClientError(error);",
        "return true;"
      )
      .replace(
        "return Math.min(1000 * 2 ** attemptIndex, mobileQueryRetryDelayMaxMs);",
        "return 1000;"
      )
      .replace(
        "    error instanceof ApiClientError &&\n" +
          "    ((error.status === 0 &&\n" +
          "      (error.code === \"network_error\" || error.code === \"request_timeout\")) ||\n" +
          "      error.status === 408 ||\n" +
          "      error.status === 429 ||\n" +
          "      error.status >= 500)\n",
        "    true\n"
      )
  );

  assert.deepEqual(errors, [
    "Mobile query retries must classify API client failures explicitly.",
    "Mobile query retry helper must keep retry attempts explicitly bounded.",
    "Mobile query retry helper must use capped exponential backoff.",
    "Mobile query retry helper must stop after the bounded retry limit.",
    "Mobile query retry helper must retry only recoverable transport, timeout, rate-limit, and server failures while excluding local client validation errors."
  ]);
});

test("rejects mobile discovery queries with broad retries", () => {
  const errors = validateMobileDiscoveryQueriesText(
    sourceText("mobile/src/modules/discovery/discovery.queries.ts")
      .replace('import { shouldRetryMobileQuery } from "@/shared/api/queryRetries";\n\n', "")
      .replace("retry: shouldRetryMobileQuery", "retry: 2")
  );

  assert.deepEqual(errors, [
    "Mobile discovery queries must import the shared query retry policy.",
    "Mobile discovery queries must retry only recoverable API failures.",
    "Mobile discovery queries must not use numeric retries for all errors."
  ]);
});

test("rejects mobile discovery screens that retain invalid local cache entries", () => {
  const errors = validateMobileDiscoveryScreenText(
    sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace(
        "  const cachedDiscoveryResult = useMemo(() => {\n" +
          "    if (!currentDiscoveryCacheKey || !discoveryCacheContext) {\n" +
          "      return emptyCachedDiscoveryRead;\n" +
          "    }\n" +
          "    return readCachedDiscovery(currentDiscoveryCacheKey, discoveryCacheContext);\n" +
          "  }, [currentDiscoveryCacheKey, discoveryCacheContext, cacheVersion]);\n" +
          "  const cached = cachedDiscoveryResult.response;\n",
        "  const cached = null;\n"
      )
      .replace(
        "  useEffect(() => {\n" +
          "    if (cachedDiscoveryResult.cacheKeyToDelete) {\n" +
          "      if (deleteLocalValue(cachedDiscoveryResult.cacheKeyToDelete)) {\n" +
          "        setCacheVersion((version) => version + 1);\n" +
          "      }\n" +
          "    }\n" +
          "  }, [cachedDiscoveryResult.cacheKeyToDelete]);\n",
        ""
      )
      .replace(
        "  const value = readLocalString(cacheKey);\n",
        "  const value = localStorage.getString(cacheKey);\n"
      )
      .replaceAll("cacheKeyToDelete: cacheKey", "cacheKeyToDelete: null")
      .replace("        location_key: discoveryCacheContext.locationKey,\n", "")
  );

  assert.deepEqual(errors, [
    "Mobile discovery persisted cache must store the coarse location key instead of raw coordinates.",
    "Mobile discovery screen must read cached discovery through a bounded cache-result helper.",
    "Mobile discovery screen must delete malformed or expired local discovery cache entries through the safe storage helper.",
    "Mobile discovery cache reads must use safe storage reads and delete malformed or expired payloads without deleting location/filter mismatches."
  ]);
});

test("rejects weakened mobile first-open location flow", () => {
  const permissionErrors = validateMobileLocationPermissionsText(
    sourceText("mobile/src/modules/location/location.permissions.ts")
      .replace("export const MAX_MANUAL_LOCATION_QUERY_LENGTH = 120;", "export const MAX_MANUAL_LOCATION_QUERY_LENGTH = 1000;")
      .replace("export const LOCATION_COORDINATE_DECIMALS = 5;", "export const LOCATION_COORDINATE_DECIMALS = 8;")
      .replace("  | { status: \"unavailable\" };\n", "")
      .replace(
        "    return coordinates ? { status: \"granted\", coordinates } : { status: \"unavailable\" };\n",
        "    return coordinates ? { status: \"granted\", coordinates } : { status: \"denied\" };\n"
      )
      .replace(
        "  } catch {\n" +
          "    return { status: \"unavailable\" };\n" +
          "  }\n",
        "  } catch {\n" +
          "    return { status: \"denied\" };\n" +
          "  }\n"
      )
      .replace("const trimmedQuery = normalizeManualLocationQuery(query);", "const trimmedQuery = query;")
      .replace(
        "  const normalizedQuery = query.trim().replace(/\\s+/g, \" \");\n" +
          "  if (\n" +
          "    !normalizedQuery ||\n" +
          "    normalizedQuery.length > MAX_MANUAL_LOCATION_QUERY_LENGTH ||\n" +
          "    unsafeManualLocationQueryPattern.test(normalizedQuery) ||\n" +
          "    urlLikeManualLocationQueryPattern.test(normalizedQuery) ||\n" +
          "    !searchableManualLocationQueryPattern.test(normalizedQuery)\n" +
          "  ) {\n" +
          "    return null;\n" +
          "  }\n" +
          "  return normalizedQuery;\n",
        "  const trimmedQuery = query.trim();\n" +
          "  if (!trimmedQuery || trimmedQuery.length > MAX_MANUAL_LOCATION_QUERY_LENGTH) {\n" +
          "    return null;\n" +
          "  }\n" +
          "  return trimmedQuery;\n"
      )
      .replace("!coordinateInRange(candidate.latitude, -90, 90) ||\n    !coordinateInRange(candidate.longitude, -180, 180)", "false")
      .replace("latitude: roundLocationCoordinate(candidate.latitude),", "latitude: candidate.latitude,")
      .replace("longitude: roundLocationCoordinate(candidate.longitude),", "longitude: candidate.longitude,")
      .replace("label: normalizeLocationLabel(label)", "label")
      .replace("return Number(value.toFixed(LOCATION_COORDINATE_DECIMALS));", "return value;")
  );
  const screenErrors = validateMobileDiscoveryScreenText(
    sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace('import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";\n', "")
      .replace(
        '  const displayLocationLabel = formatTextSnippet(coordinates?.label) || "Choose a location";\n',
        ""
      )
      .replace("{displayLocationLabel}", '{coordinates?.label ?? "Choose a location"}')
      .replace("Location stays private and is used for distance and nearby search.", "")
      .replace("void recordPlaceEvent({ eventType: \"location_permission_denied\" });", "")
      .replace(
        "                  Alert.alert(\n" +
          "                    \"Location unavailable\",\n" +
          "                    \"Try again or search a nearby city or landmark.\"\n" +
          "                  );\n",
        ""
      )
      .replace("                  void recordPlaceEvent({ eventType: \"location_unavailable\" });\n", "")
      .replace("maxLength={MAX_MANUAL_LOCATION_QUERY_LENGTH}", "")
      .replace("metadata: { found: Boolean(location) }", "metadata: {}")
  );

  assert.deepEqual([...permissionErrors, ...screenErrors], [
    "Mobile manual location queries must be bounded.",
    "Mobile location coordinates must be rounded to a stable privacy-aware precision.",
    "Mobile current-location requests must distinguish granted, denied, and unavailable outcomes.",
    "Mobile current-location requests must use foreground permission, balanced accuracy, and avoid reporting native failures as permission denial.",
    "Mobile manual geocoding must normalize bounded queries before provider calls.",
    "Mobile manual location query normalization must trim, collapse whitespace, and reject unsafe or non-searchable input.",
    "Mobile geocoded coordinates must be finite, rounded, and labeled safely before use.",
    "Mobile location coordinate rounding must use the configured precision.",
    "Mobile discovery screen must import the shared text snippet formatter for location labels.",
    "Mobile discovery screen must format selected location labels before rendering.",
    "Mobile discovery screen must explain location value, record denied analytics only for denied permissions, and record unavailable native location separately.",
    "Mobile discovery screen must provide bounded manual location search fallback with analytics."
  ]);
});

test("rejects mobile discovery screens that ignore unreachable network state", () => {
  const errors = validateMobileDiscoveryScreenText(
    sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx").replace(
      "setOffline(isNetworkOffline(state));",
      "setOffline(state.isConnected === false);"
    )
  );

  assert.deepEqual(errors, [
    "Mobile discovery screen must treat disconnected and unreachable NetInfo states as offline through the fail-soft network helper."
  ]);
});

test("validates discovery ranking contract from a root directory", () => {
  assert.deepEqual(validateDiscoveryRankingContract({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-discovery-ranking-contract-"));
  for (const relativePath of [
    "backend/app/core/config.py",
    "backend/app/modules/discovery/discovery_ranking.py",
    "backend/app/modules/discovery/discovery_explanations.py",
    "backend/app/modules/discovery/discovery_service.py",
    "backend/app/modules/discovery/discovery_schemas.py",
    "backend/app/modules/places/places_repository.py",
    "mobile/src/app/_layout.tsx",
    "mobile/src/shared/utils/networkStatus.ts",
    "mobile/src/shared/api/queryRetries.ts",
    "mobile/src/modules/location/location.permissions.ts",
    "mobile/src/modules/discovery/discovery.schemas.ts",
    "mobile/src/modules/discovery/discovery.queries.ts",
    "mobile/src/modules/discovery/discovery.keys.ts",
    "mobile/src/modules/discovery/discoveryCache.ts",
    "mobile/src/modules/preferences/preferences.queries.ts",
    "mobile/src/modules/places/placeCachePolicy.ts",
    "mobile/src/modules/discovery/screens/DiscoveryScreen.tsx"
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
