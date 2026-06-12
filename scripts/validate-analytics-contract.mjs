#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ANALYTICS_EVENT_TYPES = [
  "impression",
  "open_details",
  "save",
  "unsave",
  "directions_tap",
  "share",
  "skip",
  "report",
  "rating_submitted",
  "filter_selected",
  "location_permission_granted",
  "location_permission_denied",
  "location_unavailable",
  "manual_location_search",
  "route_directions_opened",
  "preference_onboarding_completed",
  "preference_onboarding_dismissed",
  "discovery_success",
  "discovery_failure",
  "place_detail_time_spent"
];

const GLOBAL_ONLY_EVENT_TYPES = [
  "filter_selected",
  "location_permission_granted",
  "location_permission_denied",
  "location_unavailable",
  "manual_location_search",
  "route_directions_opened",
  "preference_onboarding_completed",
  "preference_onboarding_dismissed",
  "discovery_success",
  "discovery_failure"
];

if (isMainModule(import.meta.url)) {
  const errors = validateAnalyticsContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`analytics_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("analytics_contract_ok");
}

export function validateAnalyticsContract({ root }) {
  const files = {
    schemas: resolve(root, "backend", "app", "modules", "analytics", "analytics_schemas.py"),
    service: resolve(root, "backend", "app", "modules", "analytics", "analytics_service.py"),
    repository: resolve(root, "backend", "app", "modules", "analytics", "analytics_repository.py"),
    router: resolve(root, "backend", "app", "modules", "analytics", "analytics_router.py"),
    schemaValidation: resolve(root, "backend", "app", "modules", "schema_validation.py"),
    models: resolve(root, "backend", "app", "models.py"),
    mobileAnalytics: resolve(root, "mobile", "src", "modules", "analytics", "analytics.api.ts"),
    placeDetails: resolve(root, "mobile", "src", "modules", "places", "screens", "PlaceDetailsScreen.tsx"),
    personalization: resolve(root, "backend", "app", "modules", "personalization", "personalization_repository.py"),
    trending: resolve(root, "backend", "app", "jobs", "compute_trending.py"),
    cleanup: resolve(root, "backend", "app", "jobs", "cleanup_events.py"),
    scheduler: resolve(root, "backend", "app", "jobs", "scheduler.py"),
    config: resolve(root, "backend", "app", "core", "config.py")
  };
  const labels = {
    schemas: "backend/app/modules/analytics/analytics_schemas.py",
    service: "backend/app/modules/analytics/analytics_service.py",
    repository: "backend/app/modules/analytics/analytics_repository.py",
    router: "backend/app/modules/analytics/analytics_router.py",
    schemaValidation: "backend/app/modules/schema_validation.py",
    models: "backend/app/models.py",
    mobileAnalytics: "mobile/src/modules/analytics/analytics.api.ts",
    placeDetails: "mobile/src/modules/places/screens/PlaceDetailsScreen.tsx",
    personalization: "backend/app/modules/personalization/personalization_repository.py",
    trending: "backend/app/jobs/compute_trending.py",
    cleanup: "backend/app/jobs/cleanup_events.py",
    scheduler: "backend/app/jobs/scheduler.py",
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
    ...validateBackendAnalyticsSchemasText(readFileSync(files.schemas, "utf8")),
    ...validateBackendAnalyticsServiceText(readFileSync(files.service, "utf8")),
    ...validateBackendAnalyticsRepositoryText(readFileSync(files.repository, "utf8")),
    ...validateBackendAnalyticsRouterText(readFileSync(files.router, "utf8")),
    ...validateAnalyticsMetadataValidationText(readFileSync(files.schemaValidation, "utf8")),
    ...validateAnalyticsPersistenceText(readFileSync(files.models, "utf8"), migrationText),
    ...validateMobileAnalyticsText(readFileSync(files.mobileAnalytics, "utf8")),
    ...validateMobilePlaceDetailsAnalyticsText(readFileSync(files.placeDetails, "utf8")),
    ...validatePersonalizationAffinityText(readFileSync(files.personalization, "utf8")),
    ...validateTrendingAnalyticsText(readFileSync(files.trending, "utf8")),
    ...validateAnalyticsRetentionText({
      cleanupText: readFileSync(files.cleanup, "utf8"),
      schedulerText: readFileSync(files.scheduler, "utf8"),
      configText: readFileSync(files.config, "utf8")
    })
  ];
}

export function validateBackendAnalyticsSchemasText(text) {
  const errors = [];

  requirePattern(
    errors,
    text,
    /ANALYTICS_COORDINATE_DECIMALS\s*=\s*3\b/,
    "Backend analytics coordinates must be rounded to 3 decimal places."
  );
  requirePattern(
    errors,
    text,
    /MAX_RATING_EVENT_VALUE\s*=\s*5\b/,
    "Backend analytics rating events must cap submitted rating metadata."
  );
  requirePattern(
    errors,
    text,
    /MAX_PLACE_DETAIL_TIME_SPENT_SECONDS\s*=\s*3\s*\*\s*60\b/,
    "Backend analytics time-spent events must cap duration metadata at the affinity ceiling."
  );
  for (const eventType of ANALYTICS_EVENT_TYPES) {
    requireLiteral(errors, text, eventType, `Backend analytics EventType must include ${eventType}.`);
  }
  for (const eventType of GLOBAL_ONLY_EVENT_TYPES) {
    requireLiteral(
      errors,
      text,
      eventType,
      `Backend analytics global-only event set must include ${eventType}.`
    );
  }

  requireAllPatterns(errors, text, [
    [/class\s+PlaceEventRequest\(StrictModel\):/, "Backend analytics request schema must use StrictModel."],
    [/anonymous_session_id:\s*str\s*\|\s*None\s*=\s*Field\([\s\S]*max_length\s*=\s*MAX_ANONYMOUS_SESSION_ID_LENGTH/, "Backend analytics schema must bound anonymous session ids."],
    [/latitude:\s*float\s*\|\s*None\s*=\s*Field\(\s*default\s*=\s*None\s*,\s*ge\s*=\s*-90\s*,\s*le\s*=\s*90\s*,\s*allow_inf_nan\s*=\s*False\s*\)/, "Backend analytics latitude must reject out-of-range and non-finite values."],
    [/longitude:\s*float\s*\|\s*None\s*=\s*Field\(\s*default\s*=\s*None\s*,\s*ge\s*=\s*-180\s*,\s*le\s*=\s*180\s*,\s*allow_inf_nan\s*=\s*False\s*\)/, "Backend analytics longitude must reject out-of-range and non-finite values."],
    [/return\s+normalize_anonymous_session_id_value\(value\)/, "Backend analytics schema must normalize anonymous session ids through the shared helper."],
    [/return\s+validate_analytics_metadata\(value\)/, "Backend analytics schema must validate metadata through the shared helper."],
    [/return\s+rounded_event_coordinate\(value\)/, "Backend analytics schema must round event coordinates through the shared helper."],
    [/@model_validator\(mode\s*=\s*["']after["']\)[\s\S]*if\s+self\.event_type\s+in\s+GLOBAL_ONLY_EVENT_TYPES:[\s\S]*if\s+self\.place_id\s+is\s+not\s+None:[\s\S]*raise\s+ValueError[\s\S]*if\s+self\.latitude\s+is\s+not\s+None\s+or\s+self\.longitude\s+is\s+not\s+None:[\s\S]*raise\s+ValueError[\s\S]*elif\s+self\.place_id\s+is\s+None:[\s\S]*raise\s+ValueError/, "Backend analytics schema must reject place ids and coordinates on global-only events and require place ids on place-linked events."],
    [/\(self\.latitude\s+is\s+None\)\s*!=\s*\(self\.longitude\s+is\s+None\)[\s\S]*raise\s+ValueError/, "Backend analytics schema must reject partial event coordinate pairs."],
    [/validate_event_metadata_scope\(self\.event_type,\s*self\.metadata\)/, "Backend analytics schema must validate event-specific metadata before persistence."],
    [/return\s+round\(value,\s*ANALYTICS_COORDINATE_DECIMALS\)/, "Backend analytics coordinate helper must use the configured precision."]
  ]);

  requireAllPatterns(errors, text, [
    [
      /def\s+validate_event_metadata_scope\(event_type:\s*EventType,\s*metadata:\s*dict\[str,\s*object\]\)\s*->\s*None:[\s\S]*if\s+event_type\s*==\s*["']rating_submitted["']:[\s\S]*rating\s*=\s*metadata\.get\(["']rating["']\)[\s\S]*min_value\s*=\s*MIN_RATING_EVENT_VALUE[\s\S]*max_value\s*=\s*MAX_RATING_EVENT_VALUE[\s\S]*raise\s+ValueError/,
      "Backend analytics rating events must require bounded rating metadata."
    ],
    [
      /if\s+event_type\s*==\s*["']place_detail_time_spent["']:[\s\S]*duration_seconds\s*=\s*metadata\.get\(["']duration_seconds["']\)[\s\S]*min_value\s*=\s*MIN_PLACE_DETAIL_TIME_SPENT_SECONDS[\s\S]*max_value\s*=\s*MAX_PLACE_DETAIL_TIME_SPENT_SECONDS[\s\S]*raise\s+ValueError/,
      "Backend analytics time-spent events must require bounded duration metadata."
    ],
    [
      /def\s+is_bounded_metadata_number\(value:\s*object,\s*\*,\s*min_value:\s*float,\s*max_value:\s*float\)\s*->\s*bool:[\s\S]*not\s+isinstance\(value,\s*bool\)[\s\S]*isinstance\(value,\s*int\s*\|\s*float\)[\s\S]*isfinite\(value\)[\s\S]*min_value\s*<=\s*float\(value\)\s*<=\s*max_value/,
      "Backend analytics event metadata numbers must reject booleans, non-numbers, non-finite values, and out-of-range values."
    ]
  ]);

  return errors;
}

export function validateBackendAnalyticsServiceText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/return\s+user_role\s*==\s*UserRole\.admin\.value/, "Backend analytics service must classify admin users as internal analytics actors."],
    [/if\s+user_id\s+is\s+None\s+and\s+not\s+request\.anonymous_session_id:[\s\S]*["']anonymous_session_required["']/, "Backend analytics service must require anonymous session ids for unauthenticated events."],
    [/actor\s*=\s*str\(user_id\)\s+if\s+user_id\s+else\s+request\.anonymous_session_id\s+or\s+["']anonymous["']/, "Backend analytics rate-limit identity must use user id or anonymous session id."],
    [/place\s*=\s*str\(request\.place_id\)\s+if\s+request\.place_id\s+else\s+["']global["']/, "Backend analytics rate-limit identity must scope global events separately from place events."],
    [/if\s+is_internal_analytics_actor\(user_role\):[\s\S]*return/, "Backend analytics service must ignore internal admin analytics events."],
    [/if\s+request\.place_id\s+and\s+not\s+await\s+self\.repository\.accepts_place_events\(request\.place_id\):[\s\S]*["']place_not_found["']/, "Backend analytics service must reject events for non-public places."],
    [/if\s+await\s+self\.repository\.has_recent_duplicate_place_event\(user_id\s*=\s*user_id,\s*request\s*=\s*request\):[\s\S]*return/, "Backend analytics service must drop recent duplicate ranking-influencing events before persistence."],
    [/await\s+self\.repository\.record_place_event\(user_id\s*=\s*user_id,\s*request\s*=\s*request\)/, "Backend analytics service must persist accepted events through the repository."],
    [/await\s+self\.repository\.session\.commit\(\)/, "Backend analytics service must commit accepted event writes."]
  ]);

  return errors;
}

export function validateBackendAnalyticsRepositoryText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/return\s+moderation_status\s*==\s*["']approved["']\s+and\s+business_status\s*!=\s*["']CLOSED_PERMANENTLY["']/, "Backend analytics repository must accept events only for approved non-permanently-closed places."],
    [/select\(Place\.moderation_status,\s*Place\.business_status\)\.where\(Place\.id\s*==\s*place_id\)/, "Backend analytics repository must check place moderation and business status before accepting events."],
    [/if\s+place\s+is\s+None:[\s\S]*return\s+False/, "Backend analytics repository must reject events for missing places."],
    [/TRENDING_DEDUPE_EVENT_TYPES\s*=\s*\{[\s\S]*["']save["'][\s\S]*["']directions_tap["'][\s\S]*["']open_details["'][\s\S]*["']share["'][\s\S]*["']rating_submitted["'][\s\S]*\}/, "Backend analytics repository must dedupe trend-counted high-intent events."],
    [/PERSONALIZATION_DEDUPE_EVENT_TYPES\s*=\s*\{[\s\S]*["']skip["'][\s\S]*["']place_detail_time_spent["'][\s\S]*\}/, "Backend analytics repository must dedupe personalization-affinity events."],
    [/DEDUPED_PLACE_EVENT_TYPES\s*=\s*TRENDING_DEDUPE_EVENT_TYPES\s*\|\s*PERSONALIZATION_DEDUPE_EVENT_TYPES/, "Backend analytics repository must combine trending and personalization dedupe sets."],
    [/TRENDING_DUPLICATE_EVENT_WINDOW_MINUTES\s*=\s*10\b/, "Backend analytics repository must keep a bounded duplicate event window."],
    [/def\s+should_dedupe_place_event\(event_type:\s*str\)\s*->\s*bool:[\s\S]*return\s+event_type\s+in\s+DEDUPED_PLACE_EVENT_TYPES/, "Backend analytics repository must expose ranking-influencing duplicate classification."],
    [/async\s+def\s+has_recent_duplicate_place_event\([\s\S]*user_id:\s*UUID\s*\|\s*None[\s\S]*request:\s*PlaceEventRequest[\s\S]*if\s+request\.place_id\s+is\s+None\s+or\s+not\s+should_dedupe_place_event\(request\.event_type\):[\s\S]*return\s+False/, "Backend analytics repository must skip duplicate checks for non-place or non-ranking events."],
    [/select\(UserPlaceEvent\.id\)[\s\S]*UserPlaceEvent\.place_id\s*==\s*request\.place_id[\s\S]*UserPlaceEvent\.event_type\s*==\s*request\.event_type[\s\S]*UserPlaceEvent\.created_at[\s\S]*func\.now\(\)[\s\S]*TRENDING_DUPLICATE_EVENT_WINDOW_MINUTES[\s\S]*\.limit\(1\)/, "Backend analytics repository must look up recent duplicate place events within the duplicate window."],
    [/if\s+user_id\s+is\s+not\s+None:[\s\S]*UserPlaceEvent\.user_id\s*==\s*user_id[\s\S]*else:[\s\S]*UserPlaceEvent\.user_id\.is_\(None\)[\s\S]*UserPlaceEvent\.anonymous_session_id\s*==\s*request\.anonymous_session_id/, "Backend analytics repository must scope duplicate checks by authenticated user or anonymous session."],
    [/return\s+result\.scalar_one_or_none\(\)\s+is\s+not\s+None/, "Backend analytics repository must return true only when a duplicate event exists."],
    [/rounded_latitude\s*=\s*rounded_event_coordinate\(request\.latitude\)/, "Backend analytics repository must round latitude again at persistence time."],
    [/rounded_longitude\s*=\s*rounded_event_coordinate\(request\.longitude\)/, "Backend analytics repository must round longitude again at persistence time."],
    [/anonymous_session_id\s*=\s*anonymous_session_id_for_event\(/, "Backend analytics repository must route anonymous session ids through the privacy helper."],
    [/if\s+user_id\s+is\s+not\s+None:[\s\S]*return\s+None/, "Backend analytics repository must not persist anonymous session ids for authenticated users."],
    [/return\s+anonymous_session_id/, "Backend analytics repository must keep anonymous session ids only for anonymous events."]
  ]);

  return errors;
}

export function validateBackendAnalyticsRouterText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/ANALYTICS_ACTOR_EVENTS_PER_MINUTE_LIMIT\s*=\s*120\b/, "Backend analytics route must cap total actor events per minute."],
    [/ANALYTICS_IMPRESSION_EVENTS_PER_PLACE_MINUTE_LIMIT\s*=\s*60\b/, "Backend analytics route must keep the impression per-place limit."],
    [/ANALYTICS_INTERACTION_EVENTS_PER_PLACE_MINUTE_LIMIT\s*=\s*20\b/, "Backend analytics route must keep the interaction per-place limit."],
    [/ANALYTICS_RATE_LIMIT_WINDOW_SECONDS\s*=\s*60\b/, "Backend analytics route must keep the one-minute rate-limit window constant."],
    [/@router\.post\(\s*["']\/place["']\s*,\s*status_code\s*=\s*204\s*\)/, "Backend analytics route must be a no-content POST /events/place endpoint."],
    [/user\s*=\s*Depends\(optional_user\)/, "Backend analytics route must allow optional authenticated users."],
    [/actor,\s*place\s*=\s*service\.rate_limit_identity\(user_id\s*=\s*user_id,\s*request\s*=\s*request\)/, "Backend analytics route must derive the rate-limit identity before recording events."],
    [/actor_allowed\s*=\s*await\s+check_rate_limit\([\s\S]*key\s*=\s*analytics_actor_rate_limit_key\(actor\s*=\s*actor\)[\s\S]*limit\s*=\s*ANALYTICS_ACTOR_EVENTS_PER_MINUTE_LIMIT[\s\S]*window_seconds\s*=\s*ANALYTICS_RATE_LIMIT_WINDOW_SECONDS[\s\S]*fail_open\s*=\s*False/, "Backend analytics route must apply an actor-wide fail-closed event rate limit before writes."],
    [/if\s+not\s+actor_allowed:[\s\S]*return/, "Backend analytics route must drop over-limit actor event bursts before place-level checks."],
    [/allowed\s*=\s*await\s+check_rate_limit\([\s\S]*key\s*=\s*analytics_rate_limit_key\([\s\S]*limit\s*=\s*analytics_place_event_limit\(request\.event_type\)[\s\S]*window_seconds\s*=\s*ANALYTICS_RATE_LIMIT_WINDOW_SECONDS[\s\S]*fail_open\s*=\s*False/, "Backend analytics route must apply a place-scoped fail-closed event rate limit before writes."],
    [/if\s+event_type\s*==\s*["']impression["']:[\s\S]*return\s+ANALYTICS_IMPRESSION_EVENTS_PER_PLACE_MINUTE_LIMIT[\s\S]*return\s+ANALYTICS_INTERACTION_EVENTS_PER_PLACE_MINUTE_LIMIT/, "Backend analytics route must use stricter per-minute limits for non-impression events."],
    [/fail_open\s*=\s*False/, "Backend analytics rate limits must fail closed when Redis is unavailable."],
    [/if\s+not\s+allowed:[\s\S]*return/, "Backend analytics route must drop over-limit events without writing them."],
    [/await\s+service\.record_place_event\(/, "Backend analytics route must delegate accepted writes to the service."],
    [/def\s+analytics_actor_rate_limit_key\(\*,\s*actor:\s*str\)\s*->\s*str:[\s\S]*actor_hash\s*=\s*sha256\(actor\.encode\(["']utf-8["']\)\)\.hexdigest\(\)\[:20\][\s\S]*return\s+f["']event_actor:\{actor_hash\}["']/, "Backend analytics actor rate-limit keys must hash actor identifiers."],
    [/actor_hash\s*=\s*sha256\(actor\.encode\(["']utf-8["']\)\)\.hexdigest\(\)\[:20\]/, "Backend analytics rate-limit keys must hash actor identifiers."],
    [/place_hash\s*=\s*sha256\(place\.encode\(["']utf-8["']\)\)\.hexdigest\(\)\[:20\]/, "Backend analytics rate-limit keys must hash place identifiers."],
    [/return\s+f["']event:\{event_type\}:\{actor_hash\}:\{place_hash\}["']/, "Backend analytics rate-limit keys must be scoped by event, actor, and place."]
  ]);

  return errors;
}

export function validateAnalyticsMetadataValidationText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/MAX_ANONYMOUS_SESSION_ID_LENGTH\s*=\s*120\b/, "Shared analytics validation must bound anonymous session ids."],
    [/ANONYMOUS_SESSION_ID_PATTERN\s*=\s*re\.compile\(\s*r["']\^\[A-Za-z0-9\._-\]\+\$["']\s*\)/, "Shared analytics validation must keep anonymous session ids key-safe."],
    [/MAX_ANALYTICS_METADATA_KEYS\s*=\s*20\b/, "Shared analytics metadata validation must cap top-level keys."],
    [/MAX_ANALYTICS_METADATA_TOTAL_KEYS\s*=\s*100\b/, "Shared analytics metadata validation must cap total nested keys."],
    [/MAX_ANALYTICS_METADATA_KEY_LENGTH\s*=\s*80\b/, "Shared analytics metadata validation must cap key length."],
    [/MAX_ANALYTICS_METADATA_STRING_LENGTH\s*=\s*500\b/, "Shared analytics metadata validation must cap string values."],
    [/MAX_ANALYTICS_METADATA_ARRAY_LENGTH\s*=\s*25\b/, "Shared analytics metadata validation must cap arrays."],
    [/MAX_ANALYTICS_METADATA_DEPTH\s*=\s*4\b/, "Shared analytics metadata validation must cap nesting depth."],
    [/MAX_ANALYTICS_METADATA_JSON_CHARS\s*=\s*12_000\b/, "Shared analytics metadata validation must cap serialized metadata size."],
    [/if\s+len\(metadata\)\s*>\s*MAX_ANALYTICS_METADATA_KEYS:[\s\S]*raise\s+ValueError/, "Shared analytics metadata validation must reject too many top-level keys."],
    [/total_keys\[0\]\s*\+=\s*len\(metadata\)[\s\S]*if\s+total_keys\[0\]\s*>\s*MAX_ANALYTICS_METADATA_TOTAL_KEYS:[\s\S]*raise\s+ValueError/, "Shared analytics metadata validation must reject too many nested keys."],
    [/if\s+not\s+isinstance\(raw_key,\s*str\):[\s\S]*raise\s+ValueError\(["']metadata keys must be strings["']\)/, "Shared analytics metadata validation must reject non-string keys."],
    [/key\s*=\s*raw_key\.strip\(\)[\s\S]*if\s+not\s+key:[\s\S]*raise\s+ValueError\(["']metadata keys must not be blank["']\)/, "Shared analytics metadata validation must trim and reject blank keys."],
    [/if\s+len\(key\)\s*>\s*MAX_ANALYTICS_METADATA_KEY_LENGTH:[\s\S]*raise\s+ValueError/, "Shared analytics metadata validation must enforce key length."],
    [/if\s+key\s+in\s+normalized:[\s\S]*raise\s+ValueError\(["']metadata keys must be unique after trimming["']\)/, "Shared analytics metadata validation must reject duplicate keys after trimming."],
    [/if\s+depth\s*>\s*MAX_ANALYTICS_METADATA_DEPTH:[\s\S]*raise\s+ValueError/, "Shared analytics metadata validation must reject overly deep metadata."],
    [/if\s+len\(value\)\s*>\s*MAX_ANALYTICS_METADATA_ARRAY_LENGTH:[\s\S]*raise\s+ValueError/, "Shared analytics metadata validation must reject oversized arrays."],
    [/if\s+not\s+isfinite\(value\):[\s\S]*raise\s+ValueError\(["']metadata numbers must be finite["']\)/, "Shared analytics metadata validation must reject non-finite numbers."],
    [/if\s+json_char_length\(normalized\)\s*>\s*MAX_ANALYTICS_METADATA_JSON_CHARS:[\s\S]*raise\s+ValueError/, "Shared analytics metadata validation must reject oversized serialized metadata."]
  ]);

  return errors;
}

export function validateAnalyticsPersistenceText(modelText, migrationText) {
  return [
    ...validateAnalyticsPersistenceSourceText(modelText, "model"),
    ...validateAnalyticsPersistenceSourceText(migrationText, "migration")
  ];
}

export function validateAnalyticsPersistenceSourceText(text, sourceLabel) {
  const errors = [];

  for (const eventType of ANALYTICS_EVENT_TYPES) {
    requireLiteral(
      errors,
      text,
      eventType,
      `Analytics ${sourceLabel} constraints must include ${eventType}.`
    );
  }

  requireAllPatterns(errors, text, [
    [/user_place_events_event_type_ck/, `Analytics ${sourceLabel} must constrain event types.`],
    [/user_place_events_global_event_place_id_null_ck/, `Analytics ${sourceLabel} must prevent place ids on global-only events.`],
    [/user_place_events_global_event_coordinates_null_ck/, `Analytics ${sourceLabel} must prevent coordinates on global-only events.`],
    [/event_type\s+not\s+in\s+\([\s\S]*\)\s+or\s+\(latitude\s+is\s+null\s+and\s+longitude\s+is\s+null\)[\s\S]*user_place_events_global_event_coordinates_null_ck/, `Analytics ${sourceLabel} must enforce null coordinates on global-only events.`],
    [/user_place_events_place_event_place_id_required_ck/, `Analytics ${sourceLabel} must require place ids on place-linked events.`],
    [/user_place_events_anonymous_session_id_format_ck/, `Analytics ${sourceLabel} must constrain anonymous session ids.`],
    [/char_length\(anonymous_session_id\)\s*<=\s*120[\s\S]*anonymous_session_id\s*~\s*["']\^\[A-Za-z0-9\._-\]\+\$["']/, `Analytics ${sourceLabel} must keep anonymous session ids bounded and key-safe.`],
    [/user_place_events_latitude_range_ck/, `Analytics ${sourceLabel} must constrain latitude values.`],
    [/latitude\s+is\s+null\s+or[\s\S]*latitude\s*>=\s*-90[\s\S]*latitude\s*<=\s*90[\s\S]*NaN/, `Analytics ${sourceLabel} must reject invalid latitude values.`],
    [/user_place_events_longitude_range_ck/, `Analytics ${sourceLabel} must constrain longitude values.`],
    [/longitude\s+is\s+null\s+or[\s\S]*longitude\s*>=\s*-180[\s\S]*longitude\s*<=\s*180[\s\S]*NaN/, `Analytics ${sourceLabel} must reject invalid longitude values.`],
    [/user_place_events_coordinate_pair_ck/, `Analytics ${sourceLabel} must reject partial coordinate pairs.`],
    [/\(latitude\s+is\s+null\s+and\s+longitude\s+is\s+null\)[\s\S]*or[\s\S]*\(latitude\s+is\s+not\s+null\s+and\s+longitude\s+is\s+not\s+null\)[\s\S]*user_place_events_coordinate_pair_ck/, `Analytics ${sourceLabel} must enforce all-or-nothing coordinate pairs.`],
    [/user_place_events_metadata_json_object_ck/, `Analytics ${sourceLabel} must require object metadata.`],
    [/jsonb_typeof\(metadata\)\s*=\s*["']object["']/, `Analytics ${sourceLabel} must enforce JSON object metadata.`],
    [/user_place_events_metadata_size_ck/, `Analytics ${sourceLabel} must constrain metadata size.`],
    [/char_length\(metadata::text\)\s*<=\s*12000\b[\s\S]{0,300}user_place_events_metadata_size_ck/, `Analytics ${sourceLabel} must enforce metadata size limit.`],
    [/user_place_events_type_created_idx/, `Analytics ${sourceLabel} must index event type and created_at.`],
    [/user_place_events_created_idx/, `Analytics ${sourceLabel} must index created_at for retention cleanup.`],
    [/user_place_events_user_type_created_idx/, `Analytics ${sourceLabel} must index user event history.`],
    [/user_place_events_place_created_idx/, `Analytics ${sourceLabel} must index place event history.`],
    [/user_place_events_user_place_type_created_idx/, `Analytics ${sourceLabel} must index authenticated duplicate event checks.`],
    [/user_place_events_session_place_type_created_idx/, `Analytics ${sourceLabel} must index anonymous duplicate event checks.`]
  ]);

  for (const eventType of GLOBAL_ONLY_EVENT_TYPES) {
    if (!text.includes(`'${eventType}'`) && !text.includes(`"${eventType}"`)) {
      errors.push(`Analytics ${sourceLabel} global-only constraint must include ${eventType}.`);
    }
  }

  return errors;
}

export function validateMobileAnalyticsText(text) {
  const errors = [];

  for (const eventType of ANALYTICS_EVENT_TYPES) {
    requireLiteral(errors, text, eventType, `Mobile analytics event type must include ${eventType}.`);
  }

  requireAllPatterns(errors, text, [
    [/const\s+anonymousSessionKey\s*=\s*["']anonymous_session_id["']/, "Mobile analytics must persist anonymous session ids under the expected key."],
    [/const\s+anonymousSessionMaxLength\s*=\s*120\b/, "Mobile analytics must bound anonymous session ids."],
    [/const\s+anonymousSessionPattern\s*=\s*\/\^\[A-Za-z0-9\._-\]\+\$\/;/, "Mobile analytics must keep anonymous session ids key-safe."],
    [/const\s+analyticsCoordinateDecimals\s*=\s*3\b/, "Mobile analytics must round coordinates to 3 decimal places."],
    [/const\s+maxAnalyticsMetadataKeys\s*=\s*20\b/, "Mobile analytics must cap metadata keys."],
    [/const\s+maxAnalyticsMetadataTotalKeys\s*=\s*100\b/, "Mobile analytics must cap total metadata keys."],
    [/const\s+maxAnalyticsMetadataKeyLength\s*=\s*80\b/, "Mobile analytics must cap metadata key length."],
    [/const\s+maxAnalyticsMetadataStringLength\s*=\s*500\b/, "Mobile analytics must cap metadata string length."],
    [/const\s+maxAnalyticsMetadataArrayLength\s*=\s*25\b/, "Mobile analytics must cap metadata array length."],
    [/const\s+maxAnalyticsMetadataDepth\s*=\s*4\b/, "Mobile analytics must cap metadata depth."],
    [/const\s+maxAnalyticsMetadataJsonLength\s*=\s*12_000\b/, "Mobile analytics must cap serialized metadata length."],
    [/const\s+globalOnlyPlaceEventTypes\s*=\s*new\s+Set<PlaceEventType>\(\[[\s\S]*["']filter_selected["'][\s\S]*["']location_permission_granted["'][\s\S]*["']location_permission_denied["'][\s\S]*["']location_unavailable["'][\s\S]*["']manual_location_search["'][\s\S]*["']route_directions_opened["'][\s\S]*["']preference_onboarding_completed["'][\s\S]*["']preference_onboarding_dismissed["'][\s\S]*["']discovery_success["'][\s\S]*["']discovery_failure["'][\s\S]*\]\)/, "Mobile analytics must list global-only event types before sending."],
    [/import\s+\{[\s\S]*readLocalString,[\s\S]*writeLocalString[\s\S]*\}\s+from\s+["']@\/shared\/storage\/localStorage["']/, "Mobile analytics must use the shared fail-soft local-storage helpers."],
    [/Crypto\.randomUUID\(\)/, "Mobile analytics must create anonymous session ids with Crypto.randomUUID."],
    [/storeAnonymousSessionId\(normalizedExisting\)/, "Mobile analytics must persist normalized existing anonymous session ids."],
    [/storeAnonymousSessionId\(created\)/, "Mobile analytics must persist newly created anonymous session ids."],
    [/function\s+readStoredAnonymousSessionId\(\)[\s\S]*return\s+readLocalString\(anonymousSessionKey\)/, "Mobile analytics must read stored anonymous session ids through the safe storage helper."],
    [/function\s+storeAnonymousSessionId\(value:\s*string\)[\s\S]*writeLocalString\(anonymousSessionKey,\s*value\)/, "Mobile analytics must persist anonymous session ids through the safe storage helper."],
    [/function\s+createAnonymousSessionId\(\)[\s\S]*try\s*\{[\s\S]*normalizeAnonymousSessionId\(Crypto\.randomUUID\(\)\)[\s\S]*catch\s*\{[\s\S]*return\s+null/, "Mobile analytics must validate generated anonymous session ids and fail soft when generation fails."],
    [/!normalized\s*\|\|[\s\S]*normalized\.length\s*>\s*anonymousSessionMaxLength[\s\S]*!anonymousSessionPattern\.test\(normalized\)/, "Mobile analytics must reject invalid anonymous session ids."],
    [/typeof\s+value\s*!==\s*["']number["'][\s\S]*!Number\.isFinite\(value\)[\s\S]*value\s*<\s*min[\s\S]*value\s*>\s*max/, "Mobile analytics must reject non-finite or out-of-range coordinates."],
    [/Math\.round\(value\s*\*\s*precision\)\s*\/\s*precision/, "Mobile analytics must round coordinates with the configured precision."],
    [/metadataJsonLength\(normalized\)\s*<=\s*maxAnalyticsMetadataJsonLength[\s\S]*:\s*\{\s*truncated:\s*true\s*\}/, "Mobile analytics must truncate oversized metadata payloads before sending."],
    [/Object\.keys\(normalized\)\.length\s*>=\s*maxAnalyticsMetadataKeys/, "Mobile analytics must cap top-level metadata keys."],
    [/totalKeys\.count\s*>=\s*maxAnalyticsMetadataTotalKeys/, "Mobile analytics must cap nested metadata keys."],
    [/const\s+key\s*=\s*rawKey\.trim\(\)[\s\S]*if\s*\(\s*!key\s*\|\|\s*key\.length\s*>\s*maxAnalyticsMetadataKeyLength\s*\)/, "Mobile analytics must trim and bound metadata keys."],
    [/Object\.prototype\.hasOwnProperty\.call\(normalized,\s*key\)/, "Mobile analytics must de-duplicate metadata keys after trimming."],
    [/value\.length\s*<=\s*maxAnalyticsMetadataStringLength\s*\?\s*value\s*:\s*invalidMetadataValue/, "Mobile analytics must drop oversized metadata strings."],
    [/Number\.isFinite\(value\)\s*\?\s*value\s*:\s*invalidMetadataValue/, "Mobile analytics must drop non-finite metadata numbers."],
    [/\.slice\(0,\s*maxAnalyticsMetadataArrayLength\)/, "Mobile analytics must cap metadata arrays."],
    [/Object\.prototype\.toString\.call\(value\)\s*===\s*["']\[object Object\]["']/, "Mobile analytics must only recurse into plain objects."],
    [/const\s+normalizedPlaceId\s*=\s*normalizedEventPlaceId\(input\.placeId,\s*input\.eventType\)[\s\S]*if\s*\(normalizedPlaceId\s*===\s*null\)\s*\{[\s\S]*return\s+Promise\.resolve\(\)/, "Mobile analytics must drop invalid place-linked events before sending."],
    [/apiRequest\(\s*["']\/events\/place["']\s*,\s*z\.undefined\(\)\s*,[\s\S]*allowAnonymousRetry\s*:\s*true/, "Mobile analytics must send events to /events/place with anonymous retry enabled."],
    [/place_id\s*:\s*normalizedPlaceId/, "Mobile analytics must send only normalized event place ids."],
    [/const\s+anonymousSessionId\s*=\s*getAnonymousSessionId\(\)[\s\S]*anonymous_session_id\s*:\s*anonymousSessionId\s*\?\?\s*undefined/, "Mobile analytics must include a safe anonymous session id on event requests."],
    [/const\s+normalizedCoordinates\s*=\s*normalizedEventCoordinates\(\s*input\.latitude,\s*input\.longitude,\s*input\.eventType\s*\)/, "Mobile analytics must normalize coordinates as a pair before sending."],
    [/latitude\s*:\s*normalizedCoordinates\.latitude/, "Mobile analytics must send only pair-normalized latitude."],
    [/longitude\s*:\s*normalizedCoordinates\.longitude/, "Mobile analytics must send only pair-normalized longitude."],
    [/metadata\s*:\s*normalizeAnalyticsMetadata\(input\.metadata\)/, "Mobile analytics must normalize metadata before sending."],
    [/function\s+normalizedEventPlaceId\([\s\S]*placeId:\s*string\s*\|\s*undefined,[\s\S]*eventType:\s*PlaceEventType[\s\S]*globalOnlyPlaceEventTypes\.has\(eventType\)[\s\S]*return\s+undefined[\s\S]*if\s*\(!placeId\)[\s\S]*return\s+null/, "Mobile analytics must drop place ids for global-only events and reject missing place ids for place-linked events before sending."],
    [/optionalUuidValue\(placeId\)[\s\S]*catch\s*\{[\s\S]*return\s+null/, "Mobile analytics must validate place ids through the shared UUID helper and reject invalid place ids before sending."],
    [/function\s+normalizedEventCoordinate\([\s\S]*value:\s*number\s*\|\s*undefined,[\s\S]*eventType:\s*PlaceEventType[\s\S]*globalOnlyPlaceEventTypes\.has\(eventType\)[\s\S]*return\s+undefined[\s\S]*return\s+roundedEventCoordinate\(value,\s*min,\s*max\)/, "Mobile analytics must drop coordinates from global-only events before sending."],
    [/function\s+normalizedEventCoordinates\([\s\S]*latitude:\s*number\s*\|\s*undefined,[\s\S]*longitude:\s*number\s*\|\s*undefined,[\s\S]*eventType:\s*PlaceEventType[\s\S]*const\s+normalizedLatitude\s*=\s*normalizedEventCoordinate\(latitude,\s*eventType,\s*-90,\s*90\)[\s\S]*const\s+normalizedLongitude\s*=\s*normalizedEventCoordinate\(longitude,\s*eventType,\s*-180,\s*180\)[\s\S]*\(normalizedLatitude\s*===\s*undefined\)\s*!==\s*\(normalizedLongitude\s*===\s*undefined\)[\s\S]*return\s+\{\s*latitude:\s*undefined,\s*longitude:\s*undefined\s*\}/, "Mobile analytics must drop partial or invalid coordinate pairs before sending."],
    [/\.catch\(\(\)\s*=>\s*undefined\)/, "Mobile analytics must never break UX when event recording fails."]
  ]);

  return errors;
}

export function validateMobilePlaceDetailsAnalyticsText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{\s*shareNativeText\s*\}\s+from\s+["']@\/shared\/utils\/shareNativeText["']/,
      "Mobile place details must import the shared native share helper."
    ],
    [
      /label=["']Share["'][\s\S]*onPress=\{\(\)\s*=>\s*\{[\s\S]*void\s+sharePlace\(displayPlaceName,\s*directionsUrl,\s*normalizedPlaceId\)/,
      "Mobile place details must expose a share action wired to the current place."
    ],
    [
      /async\s+function\s+sharePlace\(name:\s*string,\s*directionsUrl:\s*string\s*\|\s*null,\s*placeId:\s*string\)[\s\S]*shareNativeText\(directionsUrl\s*\?\s*`\$\{name\}\s+\$\{directionsUrl\}`\s*:\s*name\)/,
      "Mobile place details must share the place name and directions URL when available."
    ],
    [
      /outcome\s*===\s*["']shared["'][\s\S]*recordPlaceEvent\(\{\s*eventType:\s*["']share["'],\s*placeId\s*\}\)/,
      "Mobile place details must record share analytics only after a completed share action."
    ],
    [
      /outcome\s*===\s*["']failed["'][\s\S]*Alert\.alert\(["']Share failed["'],\s*["']This place could not be shared\.["']\)/,
      "Mobile place details must only show share failure feedback for failed native share attempts."
    ],
    [
      /const\s+MAX_PLACE_DETAIL_TIME_SPENT_SECONDS\s*=\s*3\s*\*\s*60\b/,
      "Mobile place-detail analytics must cap time-spent metadata at the implicit-affinity weight ceiling."
    ],
    [
      /const\s+durationSeconds\s*=\s*boundedPlaceDetailTimeSpentSeconds\(openedAt\)/,
      "Mobile place-detail analytics must use the bounded time-spent helper before sending metadata."
    ],
    [
      /eventType:\s*["']place_detail_time_spent["'][\s\S]*metadata:\s*\{\s*duration_seconds:\s*durationSeconds\s*\}/,
      "Mobile place-detail analytics must send bounded duration_seconds metadata."
    ],
    [
      /function\s+boundedPlaceDetailTimeSpentSeconds\(openedAt:\s*number,\s*closedAt\s*=\s*Date\.now\(\)\)/,
      "Mobile place-detail analytics must keep time-spent calculation in a shared helper."
    ],
    [
      /Math\.round\(\(closedAt\s*-\s*openedAt\)\s*\/\s*1000\)/,
      "Mobile place-detail analytics must derive time-spent seconds from open and close timestamps."
    ],
    [
      /!Number\.isFinite\(seconds\)[\s\S]*seconds\s*<\s*1[\s\S]*return\s+1/,
      "Mobile place-detail analytics must reject invalid or negative time-spent values."
    ],
    [
      /Math\.min\(seconds,\s*MAX_PLACE_DETAIL_TIME_SPENT_SECONDS\)/,
      "Mobile place-detail analytics must clamp oversized time-spent values before submission."
    ]
  ]);

  return errors;
}

export function validateTrendingAnalyticsText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/TRENDING_EVENT_WEIGHTS\s*=\s*\{[\s\S]*["']save["']:\s*5[\s\S]*["']directions_tap["']:\s*4[\s\S]*["']share["']:\s*3[\s\S]*["']rating_submitted["']:\s*3[\s\S]*["']open_details["']:\s*2[\s\S]*\}/, "Trending analytics must keep the approved event weights."],
    [/DEFAULT_TRENDING_EVENT_WEIGHT\s*=\s*0\b/, "Trending analytics must default unknown event weights to zero."],
    [/TRENDING_PER_ACTOR_EVENT_HOURLY_CAP\s*=\s*3\b/, "Trending analytics must cap repeated actor events per hour."],
    [/TRENDING_ACTIVITY_WINDOW_DAYS\s*=\s*30\b/, "Trending analytics must use a 30-day activity window."],
    [/where\s+place_id\s+is\s+not\s+null/, "Trending analytics must ignore global events."],
    [/event_type\s+in\s*\([\s\S]*'save'[\s\S]*'directions_tap'[\s\S]*'open_details'[\s\S]*'share'[\s\S]*\)/, "Trending analytics must use only approved positive place events."],
    [/event_type\s*=\s*'rating_submitted'[\s\S]*metadata->>'rating' ~ '\^\[0-9\]\+\(\\\\\.\[0-9\]\+\)\?\$'[\s\S]*\(metadata->>'rating'\)::numeric >= 4[\s\S]*\(metadata->>'rating'\)::numeric <= 5/, "Trending analytics must count only bounded positive ratings."],
    [/date_trunc\('hour',\s*created_at\)\s+as\s+event_hour/, "Trending analytics must bucket repeated actor events by hour."],
    [/coalesce\([\s\S]*user_id::text[\s\S]*nullif\(anonymous_session_id,\s*''\)[\s\S]*'anonymous'[\s\S]*\)\s+as\s+actor_key/, "Trending analytics must cap activity by authenticated or anonymous actor."],
    [/least\([\s\S]*count\(\*\)[\s\S]*cast\(:per_actor_event_cap as bigint\)[\s\S]*\)\s+as\s+capped_event_count/, "Trending analytics must cap repeated actor events before scoring."],
    [/join\s+places\s+p\s+on\s+p\.id\s*=\s*capped_events\.place_id[\s\S]*where\s+p\.moderation_status\s*=\s*'approved'[\s\S]*p\.business_status\s+is\s+distinct\s+from\s+'CLOSED_PERMANENTLY'[\s\S]*group\s+by\s+capped_events\.place_id/, "Trending analytics must score only approved non-permanently-closed places."],
    [/interval '24 hours'[\s\S]*as\s+score_24h[\s\S]*interval '7 days'[\s\S]*as\s+score_7d[\s\S]*as\s+score_30d/, "Trending analytics must compute 24h, 7d, and 30d windows."],
    [/RESET_STALE_TRENDING_SCORES_SQL\s*=\s*["'][\s\S]*score_24h\s*=\s*0[\s\S]*not exists[\s\S]*events\.created_at\s*>=\s*now\(\)/, "Trending analytics must reset stale scores when qualifying events disappear."],
    [/or\s+not\s+exists\s*\([\s\S]*from\s+places\s+p[\s\S]*p\.moderation_status\s*=\s*'approved'[\s\S]*p\.business_status\s+is\s+distinct\s+from\s+'CLOSED_PERMANENTLY'/, "Trending analytics must clear scores for places that are no longer public."],
    [/TRENDING_EVENT_WEIGHTS\.get\(event_type,\s*DEFAULT_TRENDING_EVENT_WEIGHT\)/, "Trending analytics helper must default unknown event weights to zero."],
    [/"per_actor_event_cap"\s*:\s*TRENDING_PER_ACTOR_EVENT_HOURLY_CAP/, "Trending analytics job must pass the actor cap parameter."],
    [/"activity_window_days"\s*:\s*TRENDING_ACTIVITY_WINDOW_DAYS/, "Trending analytics job must pass the activity window parameter."],
    [/await\s+session\.commit\(\)/, "Trending analytics job must commit computed scores."]
  ]);

  return errors;
}

export function validatePersonalizationAffinityText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/RECENT_CATEGORY_AFFINITIES_SQL\s*=\s*["'][\s\S]*with\s+weighted_events\s+as/, "Personalization must derive recent category affinities from weighted analytics events."],
    [/when\s+'save'\s+then\s+5\.0[\s\S]*when\s+'directions_tap'\s+then\s+4\.0[\s\S]*when\s+'share'\s+then\s+3\.0[\s\S]*when\s+'open_details'\s+then\s+1\.5[\s\S]*when\s+'skip'\s+then\s+-3\.0/, "Personalization must keep approved implicit event weights including negative skips."],
    [/when\s+'place_detail_time_spent'\s+then[\s\S]*char_length\(e\.metadata->>'duration_seconds'\)\s+between\s+1\s+and\s+8[\s\S]*e\.metadata->>'duration_seconds'\s+~\s+'\^\[0-9\]\+\(\\\\\.\[0-9\]\+\)\?\$'[\s\S]*::numeric\s*\/\s*60\.0/, "Personalization must bound duration metadata before casting it."],
    [/when\s+'rating_submitted'\s+then[\s\S]*char_length\(e\.metadata->>'rating'\)\s+between\s+1\s+and\s+3[\s\S]*e\.metadata->>'rating'\s+~\s+'\^\[0-9\]\+\(\\\\\.\[0-9\]\+\)\?\$'[\s\S]*\(e\.metadata->>'rating'\)::numeric\s*>=\s*4[\s\S]*\(e\.metadata->>'rating'\)::numeric\s*<=\s*5[\s\S]*then\s+4\.0[\s\S]*\(e\.metadata->>'rating'\)::numeric\s*>=\s*1[\s\S]*\(e\.metadata->>'rating'\)::numeric\s*<=\s*2[\s\S]*then\s+-4\.0/, "Personalization must use bounded positive and negative rating feedback."],
    [/e\.event_type\s+in\s*\([\s\S]*'save'[\s\S]*'directions_tap'[\s\S]*'share'[\s\S]*'open_details'[\s\S]*'skip'[\s\S]*'place_detail_time_spent'[\s\S]*'rating_submitted'[\s\S]*\)/, "Personalization must include all approved implicit event types."],
    [/join\s+places\s+p\s+on\s+p\.id\s*=\s*e\.place_id[\s\S]*where\s+p\.moderation_status\s*=\s*'approved'[\s\S]*p\.business_status\s+is\s+distinct\s+from\s+'CLOSED_PERMANENTLY'/, "Personalization must use only public non-permanently-closed places."],
    [/having\s+sum\(weight\)\s*>\s*0/, "Personalization must suppress net-negative category affinities."],
    [/order\s+by\s+score\s+desc,\s*categories\.category\s+asc[\s\S]*limit\s+:limit/, "Personalization must return bounded deterministic affinity results."]
  ]);

  return errors;
}

export function validateAnalyticsRetentionText({ cleanupText, schedulerText, configText }) {
  const errors = [];

  requireAllPatterns(errors, configText, [
    [/analytics_event_retention_days:\s*int\s*=\s*Field\(\s*default\s*=\s*180\s*,\s*ge\s*=\s*30\s*,\s*le\s*=\s*730\s*\)/, "Analytics retention days must be bounded in settings."],
    [/trending_refresh_interval_minutes:\s*int\s*=\s*Field\(\s*default\s*=\s*30\s*,\s*ge\s*=\s*5\s*,\s*le\s*=\s*1440\s*\)/, "Trending refresh interval must be bounded in settings."],
    [/analytics_cleanup_interval_minutes:\s*int\s*=\s*Field\(\s*default\s*=\s*1440\s*,\s*ge\s*=\s*60\s*,\s*le\s*=\s*10080\s*\)/, "Analytics cleanup interval must be bounded in settings."]
  ]);
  requireAllPatterns(errors, cleanupText, [
    [/ANALYTICS_CLEANUP_BATCH_SIZE\s*=\s*5_000\b/, "Analytics cleanup batch size must be bounded."],
    [/MAX_ANALYTICS_CLEANUP_BATCHES\s*=\s*20\b/, "Analytics cleanup must cap the number of batches per run."],
    [/settings\s*=\s*get_settings\(\)/, "Analytics cleanup must read retention settings at runtime."],
    [/for\s+batch_number\s+in\s+range\(1,\s*MAX_ANALYTICS_CLEANUP_BATCHES\s*\+\s*1\):[\s\S]*batch_size\s*=\s*ANALYTICS_CLEANUP_BATCH_SIZE/, "Analytics cleanup must delete events through bounded batches."],
    [/retention_days\s*=\s*settings\.analytics_event_retention_days/, "Analytics cleanup must pass runtime retention settings into the batch helper."],
    [/"retention_days"\s*:\s*retention_days/, "Analytics cleanup must pass retention_days as a SQL parameter."],
    [/"batch_size"\s*:\s*batch_size/, "Analytics cleanup must pass batch_size as a SQL parameter."],
    [/with\s+expired_events\s+as\s*\([\s\S]*select\s+id[\s\S]*from\s+user_place_events[\s\S]*created_at\s*<\s*now\(\)\s*-\s*\([\s\S]*cast\(:retention_days as integer\)\s*\*\s*interval '1 day'[\s\S]*order\s+by\s+created_at\s+asc[\s\S]*limit\s+cast\(:batch_size as integer\)[\s\S]*for\s+update\s+skip\s+locked/, "Analytics cleanup must lock and skip selected expired rows before deleting a bounded batch."],
    [/delete\s+from\s+user_place_events[\s\S]*using\s+expired_events[\s\S]*where\s+user_place_events\.id\s*=\s*expired_events\.id[\s\S]*select\s+count\(\*\)\s+from\s+deleted_events/, "Analytics cleanup must delete only the selected expired batch and return a count."],
    [/await\s+session\.commit\(\)[\s\S]*if\s+deleted_count\s*<\s*ANALYTICS_CLEANUP_BATCH_SIZE:[\s\S]*break/, "Analytics cleanup must commit each deleted batch and stop after a partial batch."],
    [/logger\.info\(\s*["']analytics_cleanup_started["'][\s\S]*logger\.info\(\s*["']analytics_cleanup_batch_deleted["'][\s\S]*deleted_count\s*=\s*deleted_count[\s\S]*logger\.info\(\s*["']analytics_cleanup_finished["']/, "Analytics cleanup must log cleanup start, batch counts, and finish."],
    [/logger\.warning\(\s*["']analytics_cleanup_batch_limit_reached["'][\s\S]*total_deleted\s*=\s*total_deleted/, "Analytics cleanup must warn when one run reaches the batch cap."]
  ]);
  requireAllPatterns(errors, schedulerText, [
    [/name\s*=\s*["']compute_trending_scores["'][\s\S]*settings\.trending_refresh_interval_minutes\s*\*\s*60[\s\S]*compute_trending_scores\.send/, "Scheduler must enqueue trending score computation on the configured interval."],
    [/name\s*=\s*["']cleanup_old_events["'][\s\S]*settings\.analytics_cleanup_interval_minutes\s*\*\s*60[\s\S]*cleanup_old_events\.send/, "Scheduler must enqueue analytics cleanup on the configured interval."]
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

function requireLiteral(errors, text, literal, message) {
  if (!text.includes(`"${literal}"`) && !text.includes(`'${literal}'`)) {
    errors.push(message);
  }
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
