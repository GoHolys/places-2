import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateAnalyticsContract,
  validateAnalyticsMetadataValidationText,
  validateAnalyticsPersistenceSourceText,
  validateBackendAnalyticsRepositoryText,
  validateBackendAnalyticsRouterText,
  validateBackendAnalyticsSchemasText,
  validateBackendAnalyticsServiceText,
  validateMobileAnalyticsText,
  validateMobilePlaceDetailsAnalyticsText,
  validatePersonalizationAffinityText,
  validateAnalyticsRetentionText,
  validateTrendingAnalyticsText
} from "./validate-analytics-contract.mjs";

test("accepts the analytics privacy and retention contract", () => {
  assert.deepEqual(validateAnalyticsContract({ root: fixtureRoot() }), []);
});

test("rejects weakened backend analytics schema controls", () => {
  const errors = validateBackendAnalyticsSchemasText(
    sourceText("backend/app/modules/analytics/analytics_schemas.py")
      .replace("ANALYTICS_COORDINATE_DECIMALS = 3", "ANALYTICS_COORDINATE_DECIMALS = 6")
      .replace("        return validate_analytics_metadata(value)\n", "        return value\n")
      .replace("        if self.event_type in GLOBAL_ONLY_EVENT_TYPES:\n", "        if False:\n")
  );

  assert.deepEqual(errors, [
    "Backend analytics coordinates must be rounded to 3 decimal places.",
    "Backend analytics schema must validate metadata through the shared helper.",
    "Backend analytics schema must reject place ids and coordinates on global-only events and require place ids on place-linked events."
  ]);
});

test("rejects weakened backend analytics service and router controls", () => {
  const serviceErrors = validateBackendAnalyticsServiceText(
    sourceText("backend/app/modules/analytics/analytics_service.py")
      .replace("return user_role == UserRole.admin.value", "return False")
      .replace("if user_id is None and not request.anonymous_session_id:", "if False:")
      .replace("not await self.repository.accepts_place_events(request.place_id)", "False")
      .replace(
        "        if await self.repository.has_recent_duplicate_place_event(user_id=user_id, request=request):\n" +
          "            return\n",
        ""
      )
  );
  const routerErrors = validateBackendAnalyticsRouterText(
    sourceText("backend/app/modules/analytics/analytics_router.py")
      .replace("ANALYTICS_ACTOR_EVENTS_PER_MINUTE_LIMIT = 120", "ANALYTICS_ACTOR_EVENTS_PER_MINUTE_LIMIT = 1200")
      .replace(
        "    actor_allowed = await check_rate_limit(\n" +
          "        redis,\n" +
          "        key=analytics_actor_rate_limit_key(actor=actor),\n" +
          "        limit=ANALYTICS_ACTOR_EVENTS_PER_MINUTE_LIMIT,\n" +
          "        window_seconds=ANALYTICS_RATE_LIMIT_WINDOW_SECONDS,\n" +
          "        fail_open=False,\n" +
          "    )\n" +
          "    if not actor_allowed:\n" +
          "        return\n",
        ""
      )
      .replace("return ANALYTICS_INTERACTION_EVENTS_PER_PLACE_MINUTE_LIMIT", "return ANALYTICS_IMPRESSION_EVENTS_PER_PLACE_MINUTE_LIMIT")
      .replace("fail_open=False,", "fail_open=True,")
      .replace("sha256(actor.encode(\"utf-8\")).hexdigest()[:20]", "actor")
  );

  assert.deepEqual(serviceErrors, [
    "Backend analytics service must classify admin users as internal analytics actors.",
    "Backend analytics service must require anonymous session ids for unauthenticated events.",
    "Backend analytics service must reject events for non-public places.",
    "Backend analytics service must drop recent duplicate ranking-influencing events before persistence."
  ]);
  assert.deepEqual(routerErrors, [
    "Backend analytics route must cap total actor events per minute.",
    "Backend analytics route must apply an actor-wide fail-closed event rate limit before writes.",
    "Backend analytics route must drop over-limit actor event bursts before place-level checks.",
    "Backend analytics route must apply a place-scoped fail-closed event rate limit before writes.",
    "Backend analytics route must use stricter per-minute limits for non-impression events.",
    "Backend analytics rate limits must fail closed when Redis is unavailable.",
    "Backend analytics actor rate-limit keys must hash actor identifiers."
  ]);
});

test("rejects weakened backend analytics duplicate suppression", () => {
  const errors = validateBackendAnalyticsRepositoryText(
    sourceText("backend/app/modules/analytics/analytics_repository.py")
      .replace('"rating_submitted",', '"impression",')
      .replace('"place_detail_time_spent",', '"impression",')
      .replace(
        "DEDUPED_PLACE_EVENT_TYPES = TRENDING_DEDUPE_EVENT_TYPES | PERSONALIZATION_DEDUPE_EVENT_TYPES",
        "DEDUPED_PLACE_EVENT_TYPES = TRENDING_DEDUPE_EVENT_TYPES"
      )
      .replace("TRENDING_DUPLICATE_EVENT_WINDOW_MINUTES = 10", "TRENDING_DUPLICATE_EVENT_WINDOW_MINUTES = 60")
      .replace("return event_type in DEDUPED_PLACE_EVENT_TYPES", "return False")
      .replace(
        "UserPlaceEvent.anonymous_session_id == request.anonymous_session_id",
        "UserPlaceEvent.anonymous_session_id.is_(None)"
      )
  );

  assert.deepEqual(errors, [
    "Backend analytics repository must dedupe trend-counted high-intent events.",
    "Backend analytics repository must dedupe personalization-affinity events.",
    "Backend analytics repository must combine trending and personalization dedupe sets.",
    "Backend analytics repository must keep a bounded duplicate event window.",
    "Backend analytics repository must expose ranking-influencing duplicate classification.",
    "Backend analytics repository must scope duplicate checks by authenticated user or anonymous session."
  ]);
});

test("rejects weakened shared metadata validation", () => {
  const errors = validateAnalyticsMetadataValidationText(
    sourceText("backend/app/modules/schema_validation.py")
      .replace("MAX_ANALYTICS_METADATA_JSON_CHARS = 12_000", "MAX_ANALYTICS_METADATA_JSON_CHARS = 120_000")
      .replace("if key in normalized:", "if False:")
      .replace("if not isfinite(value):", "if False:")
  );

  assert.deepEqual(errors, [
    "Shared analytics metadata validation must cap serialized metadata size.",
    "Shared analytics metadata validation must reject duplicate keys after trimming.",
    "Shared analytics metadata validation must reject non-finite numbers."
  ]);
});

test("rejects weakened analytics persistence constraints", () => {
  const errors = validateAnalyticsPersistenceSourceText(
    sourceText("backend/app/models.py")
      .replace("user_place_events_global_event_place_id_null_ck", "user_place_events_global_place_id_drift_ck")
      .replace("user_place_events_global_event_coordinates_null_ck", "user_place_events_global_coordinates_drift_ck")
      .replace("user_place_events_place_event_place_id_required_ck", "user_place_events_place_id_required_drift_ck")
      .replace("user_place_events_coordinate_pair_ck", "user_place_events_coordinate_pair_drift_ck")
      .replace("char_length(metadata::text) <= 12000", "char_length(metadata::text) <= 120000")
      .replace("user_place_events_created_idx", "user_place_events_created_drift_idx")
      .replace("user_place_events_place_created_idx", "user_place_events_place_created_drift_idx")
      .replace(
        "user_place_events_user_place_type_created_idx",
        "user_place_events_user_place_type_created_drift_idx"
      )
      .replace(
        "user_place_events_session_place_type_created_idx",
        "user_place_events_session_place_type_created_drift_idx"
      ),
    "model"
  );

  assert.deepEqual(errors, [
    "Analytics model must prevent place ids on global-only events.",
    "Analytics model must prevent coordinates on global-only events.",
    "Analytics model must enforce null coordinates on global-only events.",
    "Analytics model must require place ids on place-linked events.",
    "Analytics model must reject partial coordinate pairs.",
    "Analytics model must enforce all-or-nothing coordinate pairs.",
    "Analytics model must enforce metadata size limit.",
    "Analytics model must index created_at for retention cleanup.",
    "Analytics model must index place event history.",
    "Analytics model must index authenticated duplicate event checks.",
    "Analytics model must index anonymous duplicate event checks."
  ]);
});

test("rejects weakened mobile analytics normalization", () => {
  const errors = validateMobileAnalyticsText(
    sourceText("mobile/src/modules/analytics/analytics.api.ts")
      .replace("const analyticsCoordinateDecimals = 3;", "const analyticsCoordinateDecimals = 6;")
      .replace(
        "const globalOnlyPlaceEventTypes = new Set<PlaceEventType>([\n" +
          "  \"filter_selected\",\n" +
          "  \"location_permission_granted\",\n" +
          "  \"location_permission_denied\",\n" +
          "  \"location_unavailable\",\n" +
          "  \"manual_location_search\",\n" +
          "  \"route_directions_opened\",\n" +
          "  \"preference_onboarding_completed\",\n" +
          "  \"preference_onboarding_dismissed\",\n" +
          "  \"discovery_success\",\n" +
          "  \"discovery_failure\"\n" +
          "]);\n",
        ""
      )
      .replace(
        "import {\n" +
          "  readLocalString,\n" +
          "  writeLocalString\n" +
          "} from \"@/shared/storage/localStorage\";\n",
        "import { localStorage } from \"@/shared/storage/localStorage\";\n"
      )
      .replace("      storeAnonymousSessionId(normalizedExisting);\n", "      localStorage.set(anonymousSessionKey, normalizedExisting);\n")
      .replace("  storeAnonymousSessionId(created);\n", "  localStorage.set(anonymousSessionKey, created);\n")
      .replace("  const anonymousSessionId = getAnonymousSessionId();\n", "")
      .replace(
        "  const normalizedPlaceId = normalizedEventPlaceId(input.placeId, input.eventType);\n" +
          "  if (normalizedPlaceId === null) {\n" +
          "    return Promise.resolve();\n" +
          "  }\n",
        ""
      )
      .replace("anonymous_session_id: anonymousSessionId ?? undefined,", "anonymous_session_id: undefined,")
      .replace(
        "  if (globalOnlyPlaceEventTypes.has(eventType)) {\n" +
          "    return undefined;\n" +
          "  }\n",
        ""
      )
      .replace(
        "function readStoredAnonymousSessionId() {\n" +
          "  return readLocalString(anonymousSessionKey);\n" +
          "}\n\n",
        "function readStoredAnonymousSessionId() {\n" +
          "  return localStorage.getString(anonymousSessionKey);\n" +
          "}\n\n"
      )
      .replace(
        "function storeAnonymousSessionId(value: string) {\n" +
          "  writeLocalString(anonymousSessionKey, value);\n" +
          "}\n\n",
        "function storeAnonymousSessionId(value: string) {\n" +
          "  localStorage.set(anonymousSessionKey, value);\n" +
          "}\n\n"
      )
      .replace(
        "function createAnonymousSessionId() {\n" +
          "  try {\n" +
          "    return normalizeAnonymousSessionId(Crypto.randomUUID());\n" +
          "  } catch {\n" +
          "    return null;\n" +
          "  }\n" +
          "}\n",
        "function createAnonymousSessionId() {\n" +
          "  return Crypto.randomUUID();\n" +
          "}\n"
      )
      .replace("place_id: normalizedPlaceId,", "place_id: normalizedEventPlaceId(input.placeId),")
      .replace(
        "  const normalizedCoordinates = normalizedEventCoordinates(\n" +
          "    input.latitude,\n" +
          "    input.longitude,\n" +
          "    input.eventType\n" +
          "  );\n",
        ""
      )
      .replace("latitude: normalizedCoordinates.latitude,", "latitude: roundedEventCoordinate(input.latitude, -90, 90),")
      .replace("longitude: normalizedCoordinates.longitude,", "longitude: roundedEventCoordinate(input.longitude, -180, 180),")
      .replace(
        "function normalizedEventCoordinates(\n" +
          "  latitude: number | undefined,\n" +
          "  longitude: number | undefined,\n" +
          "  eventType: PlaceEventType\n" +
          ") {\n" +
          "  const normalizedLatitude = normalizedEventCoordinate(latitude, eventType, -90, 90);\n" +
          "  const normalizedLongitude = normalizedEventCoordinate(longitude, eventType, -180, 180);\n" +
          "  if (\n" +
          "    (normalizedLatitude === undefined) !== (normalizedLongitude === undefined)\n" +
          "  ) {\n" +
          "    return { latitude: undefined, longitude: undefined };\n" +
          "  }\n" +
          "  return { latitude: normalizedLatitude, longitude: normalizedLongitude };\n" +
          "}\n",
        ""
      )
      .replace(
        "function normalizedEventPlaceId(\n" +
          "  placeId: string | undefined,\n" +
          "  eventType: PlaceEventType\n" +
          ") {\n" +
          "  if (globalOnlyPlaceEventTypes.has(eventType)) {\n" +
          "    return undefined;\n" +
          "  }\n" +
          "  if (!placeId) {\n" +
          "    return null;\n" +
          "  }\n",
        "function normalizedEventPlaceId(placeId: string | undefined) {\n"
      )
      .replaceAll(
        "  if (globalOnlyPlaceEventTypes.has(eventType)) {\n" +
          "    return undefined;\n" +
          "  }\n",
        ""
      )
      .replace("return optionalUuidValue(placeId);", "return placeId;")
      .replace(".catch(() => undefined)", "")
  );

  assert.deepEqual(errors, [
    "Mobile analytics must round coordinates to 3 decimal places.",
    "Mobile analytics must list global-only event types before sending.",
    "Mobile analytics must use the shared fail-soft local-storage helpers.",
    "Mobile analytics must persist normalized existing anonymous session ids.",
    "Mobile analytics must persist newly created anonymous session ids.",
    "Mobile analytics must read stored anonymous session ids through the safe storage helper.",
    "Mobile analytics must persist anonymous session ids through the safe storage helper.",
    "Mobile analytics must validate generated anonymous session ids and fail soft when generation fails.",
    "Mobile analytics must drop invalid place-linked events before sending.",
    "Mobile analytics must send only normalized event place ids.",
    "Mobile analytics must include a safe anonymous session id on event requests.",
    "Mobile analytics must normalize coordinates as a pair before sending.",
    "Mobile analytics must send only pair-normalized latitude.",
    "Mobile analytics must send only pair-normalized longitude.",
    "Mobile analytics must drop place ids for global-only events and reject missing place ids for place-linked events before sending.",
    "Mobile analytics must validate place ids through the shared UUID helper and reject invalid place ids before sending.",
    "Mobile analytics must drop coordinates from global-only events before sending.",
    "Mobile analytics must drop partial or invalid coordinate pairs before sending.",
    "Mobile analytics must never break UX when event recording fails."
  ]);
});

test("rejects weakened mobile place-detail time-spent analytics", () => {
  const errors = validateMobilePlaceDetailsAnalyticsText(
    sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace(
        "const MAX_PLACE_DETAIL_TIME_SPENT_SECONDS = 3 * 60;",
        "const MAX_PLACE_DETAIL_TIME_SPENT_SECONDS = 24 * 60 * 60;"
      )
      .replace(
        "const durationSeconds = boundedPlaceDetailTimeSpentSeconds(openedAt);",
        "const durationSeconds = Math.max(1, Math.round((Date.now() - openedAt) / 1000));"
      )
      .replace(
        "metadata: { duration_seconds: durationSeconds }",
        "metadata: { duration_seconds: Math.round((Date.now() - openedAt) / 1000) }"
      )
      .replace(
        "function boundedPlaceDetailTimeSpentSeconds(openedAt: number, closedAt = Date.now())",
        "function boundedPlaceDetailTimeSpentSeconds(openedAt: number)"
      )
      .replace(
        "const seconds = Math.round((closedAt - openedAt) / 1000);",
        "const seconds = Math.round((Date.now() - openedAt) / 1000);"
      )
      .replace("if (!Number.isFinite(seconds) || seconds < 1) {\n    return 1;\n  }\n", "")
      .replace(
        "return Math.min(seconds, MAX_PLACE_DETAIL_TIME_SPENT_SECONDS);",
        "return seconds;"
      )
  );

  assert.deepEqual(errors, [
    "Mobile place-detail analytics must cap time-spent metadata at the implicit-affinity weight ceiling.",
    "Mobile place-detail analytics must use the bounded time-spent helper before sending metadata.",
    "Mobile place-detail analytics must send bounded duration_seconds metadata.",
    "Mobile place-detail analytics must keep time-spent calculation in a shared helper.",
    "Mobile place-detail analytics must derive time-spent seconds from open and close timestamps.",
    "Mobile place-detail analytics must reject invalid or negative time-spent values.",
    "Mobile place-detail analytics must clamp oversized time-spent values before submission."
  ]);
});

test("rejects weakened mobile place-detail sharing", () => {
  const errors = validateMobilePlaceDetailsAnalyticsText(
    sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace('import { shareNativeText } from "@/shared/utils/shareNativeText";\n', "")
      .replace(
        /\s*<Button\s+label="Share"[\s\S]*?style=\{styles\.actionButton\}\s*\/>\r?\n/,
        ""
      )
      .replace("directionsUrl ? `${name} ${directionsUrl}` : name", "name")
      .replace('  if (outcome === "shared") {\n', "  if (true) {\n")
      .replace('  if (outcome === "failed") {\n', "  if (false) {\n")
  );

  assert.deepEqual(errors, [
    "Mobile place details must import the shared native share helper.",
    "Mobile place details must expose a share action wired to the current place.",
    "Mobile place details must share the place name and directions URL when available.",
    "Mobile place details must record share analytics only after a completed share action.",
    "Mobile place details must only show share failure feedback for failed native share attempts."
  ]);
});

test("rejects weakened trending analytics controls", () => {
  const errors = validateTrendingAnalyticsText(
    sourceText("backend/app/jobs/compute_trending.py")
      .replace("TRENDING_PER_ACTOR_EVENT_HOURLY_CAP = 3", "TRENDING_PER_ACTOR_EVENT_HOURLY_CAP = 30")
      .replace("where place_id is not null", "where true")
      .replaceAll("and p.business_status is distinct from 'CLOSED_PERMANENTLY'", "")
  );

  assert.deepEqual(errors, [
    "Trending analytics must cap repeated actor events per hour.",
    "Trending analytics must ignore global events.",
    "Trending analytics must score only approved non-permanently-closed places.",
    "Trending analytics must clear scores for places that are no longer public."
  ]);
});

test("rejects unbounded or unobservable analytics retention cleanup", () => {
  const errors = validateAnalyticsRetentionText({
    cleanupText: sourceText("backend/app/jobs/cleanup_events.py")
      .replace("ANALYTICS_CLEANUP_BATCH_SIZE = 5_000", "ANALYTICS_CLEANUP_BATCH_SIZE = 500_000")
      .replace("MAX_ANALYTICS_CLEANUP_BATCHES = 20", "MAX_ANALYTICS_CLEANUP_BATCHES = 2_000")
      .replace("          limit cast(:batch_size as integer)\n", "")
      .replace("          for update skip locked\n", "")
      .replace("            await session.commit()\n", "")
      .replace("analytics_cleanup_batch_deleted", "analytics_cleanup_batch_done")
      .replace("analytics_cleanup_batch_limit_reached", "analytics_cleanup_batch_cap"),
    schedulerText: sourceText("backend/app/jobs/scheduler.py"),
    configText: sourceText("backend/app/core/config.py")
  });

  assert.deepEqual(errors, [
    "Analytics cleanup batch size must be bounded.",
    "Analytics cleanup must cap the number of batches per run.",
    "Analytics cleanup must lock and skip selected expired rows before deleting a bounded batch.",
    "Analytics cleanup must commit each deleted batch and stop after a partial batch.",
    "Analytics cleanup must log cleanup start, batch counts, and finish.",
    "Analytics cleanup must warn when one run reaches the batch cap."
  ]);
});

test("rejects weakened personalization affinity signals", () => {
  const errors = validatePersonalizationAffinityText(
    sourceText("backend/app/modules/personalization/personalization_repository.py")
      .replace(
        "                      when 'rating_submitted' then\n" +
          "                        case\n" +
          "                          when char_length(e.metadata->>'rating') between 1 and 3\n" +
          "                            and e.metadata->>'rating' ~ '^[0-9]+(\\\\.[0-9]+)?$'\n" +
          "                            and (e.metadata->>'rating')::numeric >= 4\n" +
          "                            and (e.metadata->>'rating')::numeric <= 5\n" +
          "                          then 4.0\n" +
          "                          when char_length(e.metadata->>'rating') between 1 and 3\n" +
          "                            and e.metadata->>'rating' ~ '^[0-9]+(\\\\.[0-9]+)?$'\n" +
          "                            and (e.metadata->>'rating')::numeric >= 1\n" +
          "                            and (e.metadata->>'rating')::numeric <= 2\n" +
          "                          then -4.0\n" +
          "                          else 0.0\n" +
          "                        end\n",
        ""
      )
      .replace(
        "                      'place_detail_time_spent',\n                      'rating_submitted'\n",
        "                      'place_detail_time_spent'\n"
      )
      .replace("char_length(e.metadata->>'duration_seconds') between 1 and 8", "true")
  );

  assert.deepEqual(errors, [
    "Personalization must bound duration metadata before casting it.",
    "Personalization must use bounded positive and negative rating feedback.",
    "Personalization must include all approved implicit event types."
  ]);
});

test("validates analytics contract from a root directory", () => {
  assert.deepEqual(validateAnalyticsContract({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-analytics-contract-"));
  for (const relativePath of [
    "backend/app/modules/analytics/analytics_schemas.py",
    "backend/app/modules/analytics/analytics_service.py",
    "backend/app/modules/analytics/analytics_repository.py",
    "backend/app/modules/analytics/analytics_router.py",
    "backend/app/modules/schema_validation.py",
    "backend/app/models.py",
    "mobile/src/modules/analytics/analytics.api.ts",
    "mobile/src/modules/places/screens/PlaceDetailsScreen.tsx",
    "backend/app/modules/personalization/personalization_repository.py",
    "backend/app/jobs/compute_trending.py",
    "backend/app/jobs/cleanup_events.py",
    "backend/app/jobs/scheduler.py",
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
