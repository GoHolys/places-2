#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_SEARCH_FIELDS = [
  "places.id",
  "places.displayName",
  "places.location",
  "places.primaryType",
  "places.types",
  "places.rating",
  "places.userRatingCount",
  "places.priceLevel",
  "places.formattedAddress",
  "places.currentOpeningHours",
  "places.regularOpeningHours",
  "places.businessStatus",
  "places.photos",
  "places.websiteUri",
  "places.nationalPhoneNumber",
  "places.internationalPhoneNumber",
  "places.addressComponents"
];

const REQUIRED_PROVIDER_CATEGORY_MAPPINGS = {
  culture: ["museum", "art_gallery", "historical_landmark", "tourist_attraction"],
  food: ["restaurant", "cafe", "bakery", "bar"],
  nature: ["park", "tourist_attraction"],
  nightlife: ["bar", "night_club"],
  shopping: ["shopping_mall", "store"],
  family: ["amusement_park", "zoo", "aquarium", "park"],
  romantic: ["restaurant", "park", "tourist_attraction"],
  photo_spots: ["tourist_attraction", "historical_landmark", "park"],
  hidden_gems: ["tourist_attraction", "museum", "park", "cafe"],
  rainy_day: ["museum", "art_gallery", "shopping_mall", "cafe"],
  short_visit: ["tourist_attraction", "cafe", "park"]
};

const UNSUPPORTED_PROVIDER_CATEGORY_TYPES = new Set(["garden", "market"]);

if (isMainModule(import.meta.url)) {
  const errors = validateProviderContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`provider_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("provider_contract_ok");
}

export function validateProviderContract({ root }) {
  const files = {
    googleProvider: resolve(root, "backend", "app", "modules", "places", "google_places.py"),
    providerMetrics: resolve(root, "backend", "app", "modules", "places", "provider_metrics.py"),
    placesService: resolve(root, "backend", "app", "modules", "places", "places_service.py"),
    placesSchemas: resolve(root, "backend", "app", "modules", "places", "places_schemas.py"),
    placesProviders: resolve(root, "backend", "app", "modules", "places", "places_providers.py"),
    normalizer: resolve(root, "backend", "app", "modules", "places", "normalizer.py"),
    adminSchemas: resolve(root, "backend", "app", "modules", "admin", "admin_schemas.py"),
    dispatch: resolve(root, "backend", "app", "jobs", "dispatch.py"),
    refreshJob: resolve(root, "backend", "app", "jobs", "refresh_places.py")
  };
  const labels = {
    googleProvider: "backend/app/modules/places/google_places.py",
    providerMetrics: "backend/app/modules/places/provider_metrics.py",
    placesService: "backend/app/modules/places/places_service.py",
    placesSchemas: "backend/app/modules/places/places_schemas.py",
    placesProviders: "backend/app/modules/places/places_providers.py",
    normalizer: "backend/app/modules/places/normalizer.py",
    adminSchemas: "backend/app/modules/admin/admin_schemas.py",
    dispatch: "backend/app/jobs/dispatch.py",
    refreshJob: "backend/app/jobs/refresh_places.py"
  };
  const errors = [];

  for (const [key, path] of Object.entries(files)) {
    if (!existsSync(path)) {
      errors.push(`${labels[key]} is required.`);
    }
  }
  if (errors.length > 0) {
    return errors;
  }

  return [
    ...validateGooglePlacesProviderText(readFileSync(files.googleProvider, "utf8")),
    ...validateProviderMetricsText(readFileSync(files.providerMetrics, "utf8")),
    ...validatePlaceRefreshServiceText(readFileSync(files.placesService, "utf8")),
    ...validatePhotoProxyText(readFileSync(files.placesService, "utf8")),
    ...validateProviderSchemasText(readFileSync(files.placesSchemas, "utf8")),
    ...validatePlaceProviderCategoryText(readFileSync(files.placesProviders, "utf8")),
    ...validateGoogleNormalizerText(readFileSync(files.normalizer, "utf8")),
    ...validateAdminProviderBudgetSchemaText(readFileSync(files.adminSchemas, "utf8")),
    ...validateProviderDispatchText(readFileSync(files.dispatch, "utf8")),
    ...validateProviderRefreshJobText(readFileSync(files.refreshJob, "utf8"))
  ];
}

export function validateGooglePlacesProviderText(text) {
  const errors = [];

  for (const field of REQUIRED_SEARCH_FIELDS) {
    if (!text.includes(`"${field}"`) && !text.includes(`'${field}'`)) {
      errors.push(`Google Places search field mask must include ${field}.`);
    }
  }

  requirePattern(
    errors,
    text,
    /DETAIL_FIELD_MASK\s*=\s*",".join\([\s\S]*field\.removeprefix\(\s*["']places\.["']\s*\)[\s\S]*SEARCH_FIELD_MASK\.split\(\s*["'],["']\s*\)/,
    "Google Places detail field mask must be derived from the search field mask."
  );
  requirePattern(
    errors,
    text,
    /base_url\s*=\s*["']https:\/\/places\.googleapis\.com\/v1["']/,
    "Google Places provider must use the HTTPS v1 API base URL."
  );
  requirePattern(
    errors,
    text,
    /PROVIDER_TIMEOUT\s*=\s*httpx\.Timeout\(\s*10\.0\s*,\s*connect\s*=\s*3\.0\s*\)/,
    "Google Places provider must use a bounded 10s timeout with 3s connect timeout."
  );
  requirePattern(
    errors,
    text,
    /MAX_GOOGLE_PLACES_RESPONSE_BYTES\s*=\s*1\s*\*\s*1024\s*\*\s*1024\b/,
    "Google Places provider must cap provider JSON responses at 1 MiB."
  );
  requireAllPatterns(errors, text, [
    [/settings\.google_places_api_key\s+is\s+None/, "Google Places provider must fail closed when the API key is missing."],
    [/["']provider_not_configured["']/, "Google Places provider must raise provider_not_configured for missing credentials."],
    [/["']X-Goog-Api-Key["']\s*:\s*self\.api_key/, "Google Places provider must send the API key header."],
    [/["']X-Goog-FieldMask["']\s*:\s*field_mask/, "Google Places provider must send field masks with provider calls."],
    [/["']Content-Type["']\s*:\s*["']application\/json["']/, "Google Places provider must send JSON content type."]
  ]);

  if (
    !appearsBefore(
      text,
      'await reserve_provider_call_budget("google_places", self.daily_call_limit)',
      "self.client.stream("
    )
  ) {
    errors.push("Google Places provider must reserve daily call budget before paid HTTP requests.");
  }

  requireAllPatterns(errors, text, [
    [/await\s+record_provider_call\(\s*["']google_places["']\s*,\s*endpoint\s*,\s*response\.status_code\s*\)/, "Google Places provider must record provider response statuses."],
    [/except\s+httpx\.TimeoutException[\s\S]*record_provider_call\(\s*["']google_places["']\s*,\s*endpoint\s*,\s*504\s*\)/, "Google Places provider must record timeout failures as 504."],
    [/except\s+httpx\.HTTPError[\s\S]*record_provider_call\(\s*["']google_places["']\s*,\s*endpoint\s*,\s*502\s*\)/, "Google Places provider must record HTTP failures as 502."],
    [/async\s+with\s+self\.client\.stream\([\s\S]*method,[\s\S]*url,[\s\S]*headers\s*=\s*headers,[\s\S]*json\s*=\s*json,[\s\S]*params\s*=\s*params,[\s\S]*\)\s+as\s+response:/, "Google Places provider must stream provider JSON responses instead of buffering them eagerly."],
    [/self\.client\.stream\([\s\S]*follow_redirects\s*=\s*False[\s\S]*\)\s+as\s+response:/, "Google Places provider must disable automatic redirects for provider JSON requests."],
    [/if\s+response\.status_code\s*>=\s*300:[\s\S]*["']provider_invalid_response["'][\s\S]*Google Places response redirected unexpectedly/, "Google Places provider must reject unexpected provider JSON redirects."],
    [/google_places_json_content_type\(response\.headers\.get\(\s*["']content-type["']\s*\)\)/, "Google Places provider must reject non-JSON provider responses before parsing."],
    [/def\s+google_places_json_content_type\(content_type:\s*str\s*\|\s*None\)\s*->\s*bool:[\s\S]*media_type\s*=\s*content_type\.split\([\s\S]*\.casefold\(\)[\s\S]*media_type\s*==\s*["']application\/json["'][\s\S]*media_type\.endswith\(\s*["']\+json["']\s*\)/, "Google Places provider must expose a strict JSON content-type helper."],
    [/google_places_response_too_large\(response\.headers\.get\(\s*["']content-length["']\s*\)\)/, "Google Places provider must reject oversized provider content-length values."],
    [/content\s*=\s*await\s+read_limited_google_places_response_content\(response\)/, "Google Places provider must read provider JSON through a byte-limited reader."],
    [/async\s+for\s+chunk\s+in\s+response\.aiter_bytes\(\):[\s\S]*google_places_response_too_large\(None,\s*actual_bytes\s*=\s*len\(content\)\)/, "Google Places provider byte reader must enforce the response size while streaming."],
    [/response_text\s*=\s*decode_google_places_json_content\(response\.content\)[\s\S]*payload\s*=\s*json_module\.loads\(response_text\)/, "Google Places provider must decode byte-limited response content before JSON parsing."],
    [/def\s+decode_google_places_json_content\(content:\s*bytes\)\s*->\s*str:[\s\S]*content\.decode\(\s*["']utf-8["']\s*\)[\s\S]*except\s+UnicodeDecodeError\s+as\s+exc:[\s\S]*["']provider_invalid_response["'][\s\S]*Google Places returned non-UTF-8 JSON/, "Google Places provider must reject non-UTF-8 provider JSON bytes."],
    [/places\s*=\s*google_places_search_results\(payload\)/, "Google Places nearby search must parse places through the validated search-results helper."],
    [/return\s+google_places_normalized_search_results\(places\)/, "Google Places nearby search must normalize through the fail-closed search normalizer."],
    [/def\s+google_places_search_results\(payload:\s*Mapping\[str,\s*object\]\)\s*->\s*list\[Mapping\[str,\s*object\]\]:[\s\S]*places\s*=\s*payload\.get\(\s*["']places["']\s*,\s*\[\]\s*\)[\s\S]*if\s+not\s+isinstance\(places,\s*list\):[\s\S]*["']provider_invalid_response["'][\s\S]*Google Places returned invalid search results[\s\S]*for\s+item\s+in\s+places:[\s\S]*if\s+not\s+isinstance\(item,\s*Mapping\):[\s\S]*["']provider_invalid_response["'][\s\S]*Google Places returned invalid search result items[\s\S]*results\.append\(item\)[\s\S]*return\s+results/, "Google Places nearby search must fail closed when the provider returns malformed places data."],
    [/def\s+google_places_normalized_search_results\(\s*places:\s*list\[Mapping\[str,\s*object\]\],[\s\S]*\)\s*->\s*list\[ExternalPlaceResult\]:[\s\S]*for\s+item\s+in\s+places:[\s\S]*result\s*=\s*google_place_to_external\(item\)[\s\S]*if\s+result\s+is\s+None:[\s\S]*["']provider_invalid_response["'][\s\S]*Google Places returned incomplete search result data[\s\S]*normalized\.append\(result\)[\s\S]*return\s+normalized/, "Google Places nearby search must reject unnormalizable provider search result items."],
    [/["']includedTypes["']\s*:\s*request\.included_types/, "Google Places nearby search must send bounded included types."],
    [/["']maxResultCount["']\s*:\s*request\.max_results/, "Google Places nearby search must send bounded max result count."],
    [/["']languageCode["']\s*:\s*request\.language_code/, "Google Places calls must send the normalized language code."],
    [/["']locationRestriction["'][\s\S]*["']circle["'][\s\S]*["']latitude["']\s*:\s*request\.latitude[\s\S]*["']longitude["']\s*:\s*request\.longitude[\s\S]*["']radius["']\s*:\s*request\.radius_meters/, "Google Places nearby search must send bounded location restriction coordinates and radius."],
    [/["']POST["'][\s\S]*places:searchNearby[\s\S]*headers\s*=\s*self\._headers\(\s*SEARCH_FIELD_MASK\s*\)/, "Google Places nearby search must use POST searchNearby with the search field mask."],
    [/google_place_details_url\(\s*self\.base_url\s*,\s*provider_place_id\s*\)/, "Google Places details must build details URLs through the safe URL helper."],
    [/params\s*=\s*\{\s*["']languageCode["']\s*:\s*language_code\s*\}/, "Google Places details must send languageCode as a query parameter."],
    [/headers\s*=\s*self\._headers\(\s*DETAIL_FIELD_MASK\s*\)/, "Google Places details must use the detail field mask."],
    [/quote\(\s*provider_place_id\s*,\s*safe\s*=\s*["']["']\s*\)/, "Google Places details URLs must percent-encode provider place IDs."]
  ]);

  return errors;
}

export function validateProviderMetricsText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/MAX_PROVIDER_METRIC_LABEL_LENGTH\s*=\s*80\b/, "Provider metric labels must be length-bounded."],
    [/PROVIDER_METRIC_LABEL_PATTERN\s*=\s*re\.compile\(\s*r["']\^\[A-Za-z0-9_-\]\+\$["']\s*\)/, "Provider metric labels must be key-safe."],
    [/PROVIDER_BUDGET_RESERVATION_SCRIPT\s*=\s*["'][\s\S]*if raw_value ~= false and current == nil[\s\S]*redis\.call\("DEL", KEYS\[1\]\)[\s\S]*if current < 0[\s\S]*redis\.call\("DEL", KEYS\[1\]\)/, "Provider budget reservation must repair corrupt or negative Redis counters."],
    [/PROVIDER_BUDGET_COUNT_SCRIPT\s*=\s*["'][\s\S]*if raw_value == false[\s\S]*return 0[\s\S]*if current == nil[\s\S]*redis\.call\("DEL", KEYS\[1\]\)[\s\S]*if current < 0[\s\S]*redis\.call\("DEL", KEYS\[1\]\)[\s\S]*redis\.call\("TTL", KEYS\[1\]\)[\s\S]*redis\.call\("EXPIRE", KEYS\[1\], ARGV\[1\]\)/, "Provider budget count reads must repair corrupt counters and maintain TTLs."],
    [/if current >= daily_limit[\s\S]*return \{0, current\}/, "Provider budget reservation must reject exhausted daily budgets without reserving another call."],
    [/redis\.call\("TTL", KEYS\[1\]\)[\s\S]*redis\.call\("EXPIRE", KEYS\[1\], ARGV\[2\]\)/, "Provider budget reservation must maintain expiring daily counters."],
    [/PROVIDER_METRIC_INCREMENT_SCRIPT\s*=\s*["'][\s\S]*if raw_value ~= false and current == nil[\s\S]*if current < 0[\s\S]*redis\.call\("INCR", KEYS\[1\]\)/, "Provider metric increments must repair corrupt counters before incrementing."],
    [/except\s+\(RedisError,\s*ValueError\)\s+as\s+exc:[\s\S]*["']provider_budget_unavailable["']/, "Provider budget checks must fail closed when Redis budget validation fails."],
    [/async\s+def\s+provider_budget_count_today\(provider:\s*str\)\s*->\s*int\s*\|\s*None:[\s\S]*provider_budget_count_result\([\s\S]*redis_client\.eval\([\s\S]*PROVIDER_BUDGET_COUNT_SCRIPT[\s\S]*provider_daily_budget_key\(provider\)[\s\S]*PROVIDER_METRIC_TTL_SECONDS[\s\S]*except\s+\(RedisError,\s*ValueError\)\s+as\s+exc:[\s\S]*provider_budget_count_failed[\s\S]*return\s+None/, "Provider budget count reads must use the repair script and fail unavailable on Redis or parse errors."],
    [/def\s+provider_budget_count_result\(result:\s*object\)\s*->\s*int:[\s\S]*count\s*=\s*int\(result\)[\s\S]*except\s+\(TypeError,\s*ValueError\)\s+as\s+exc:[\s\S]*raise\s+ValueError[\s\S]*if\s+count\s*<\s*0:[\s\S]*raise\s+ValueError/, "Provider budget count parsing must reject malformed or negative Redis results."],
    [/if\s+not\s+reserved:[\s\S]*["']provider_daily_limit_exceeded["']/, "Provider budget checks must fail closed when the daily budget is exhausted."],
    [/provider_daily_budget_key\(\s*provider\s*\)/, "Provider budget checks must use the daily provider budget key."],
    [/key\s*=\s*f["']provider_metrics:\{provider_label\}:\{endpoint_label\}:\{day\}:\{status_label\}["']/, "Provider metrics must write bounded provider, endpoint, day, and status labels."],
    [/async\s+def\s+provider_call_count_today\(provider:\s*str\)\s*->\s*int:[\s\S]*provider_label\s*=\s*provider_metric_label\(provider\)[\s\S]*match\s*=\s*f["']provider_metrics:\{provider_label\}:\*:\{day\}:\*["'][\s\S]*["']provider_metrics_count_failed["'][\s\S]*provider\s*=\s*provider_label/, "Provider metric count reads and failure logs must use bounded provider labels."],
    [/except\s+RedisError\s+as\s+exc:[\s\S]*logger\.warning\(\s*["']provider_metrics_record_failed["'][\s\S]*return/, "Provider metric recording must fail open after logging Redis write failures."],
    [/len\(normalized\)\s*>\s*MAX_PROVIDER_METRIC_LABEL_LENGTH/, "Provider metric label normalization must enforce the max label length."],
    [/PROVIDER_METRIC_LABEL_PATTERN\.fullmatch\(normalized\)\s+is\s+None/, "Provider metric label normalization must reject unsafe labels."],
    [/if\s+isinstance\(value,\s*bool\):[\s\S]*return\s+UNKNOWN_PROVIDER_STATUS_LABEL/, "Provider status labels must reject booleans."],
    [/if\s+status_code\s*<\s*100\s+or\s+status_code\s*>\s*599:[\s\S]*return\s+UNKNOWN_PROVIDER_STATUS_LABEL/, "Provider status labels must only allow HTTP status code ranges."],
    [/return\s+f["']provider_budget:\{provider_label\}:\{metric_day\}["']/, "Provider daily budget keys must be namespaced and day-scoped."]
  ]);

  if (!appearsBefore(text, "if current >= daily_limit", 'redis.call("INCR", KEYS[1])')) {
    errors.push("Provider budget reservation must check the daily limit before incrementing.");
  }

  return errors;
}

export function validatePlaceRefreshServiceText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /async\s+def\s+_fetch_refresh_external_place\([\s\S]*provider_client\s*=\s*GooglePlacesProvider\(\)[\s\S]*external\s*=\s*await\s+provider_client\.get_details\(provider_place_id,\s*language_code\)[\s\S]*finally:\s*\r?\n\s*await\s+close_google_places_provider\(provider_client\)[\s\S]*return\s+external/,
      "Place refresh service must close Google provider clients through the fail-soft close helper after paid details calls."
    ],
    [
      /async\s+def\s+close_google_places_provider\(provider_client:\s*GooglePlacesProvider\)\s*->\s*None:[\s\S]*try:\s*\r?\n\s*await\s+provider_client\.aclose\(\)[\s\S]*except\s+Exception\s+as\s+exc:[\s\S]*google_places_provider_close_failed[\s\S]*error_type\s*=\s*type\(exc\)\.__name__/,
      "Place refresh service provider cleanup must log typed close failures without discarding paid details results."
    ]
  ]);

  return errors;
}

export function validatePhotoProxyText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/ALLOWED_PHOTO_MEDIA_TYPES\s*=\s*\{[\s\S]*["']image\/jpeg["'][\s\S]*["']image\/jpg["'][\s\S]*["']image\/png["'][\s\S]*["']image\/webp["'][\s\S]*\}/, "Photo proxy must allow only expected image media types."],
    [/MAX_PROXY_PHOTO_BYTES\s*=\s*8\s*\*\s*1024\s*\*\s*1024/, "Photo proxy must cap downloaded image bytes at 8 MiB."],
    [/name\s*=\s*safe_provider_photo_name\(photo\.get\(\s*["']name["']\s*\)\)/, "Photo response URLs must be built only from safe provider photo names."],
    [/quote\(\s*name\s*,\s*safe\s*=\s*["']["']\s*\)/, "Public photo URLs must percent-encode provider photo names."],
    [/safe_requested_name\s*=\s*safe_provider_photo_name\(requested_name\)[\s\S]*safe_provider_photo_name\(photo\.get\(\s*["']name["']\s*\)\)\s*==\s*safe_requested_name/, "Photo proxy must only allow photo names already persisted for the place."],
    [/safe_name\s*=\s*safe_provider_photo_name\(photo_name\)[\s\S]*quote\(\s*safe_name\s*,\s*safe\s*=\s*["']\/["']\s*\)[\s\S]*\/media/, "Google photo media URLs must validate names and preserve resource path separators only after validation."],
    [/GOOGLE_PHOTO_REDIRECT_HOST_SUFFIXES\s*=\s*\([\s\S]*["']googleusercontent\.com["'][\s\S]*["']googleapis\.com["'][\s\S]*["']gstatic\.com["'][\s\S]*\)/, "Photo proxy must define explicit Google-owned redirect host suffixes."],
    [/MAX_PHOTO_REDIRECT_URL_CHARS\s*=\s*2048\b/, "Photo proxy must bound provider photo redirect URLs."],
    [/def\s+safe_google_photo_redirect_url[\s\S]*candidate\s*=\s*location\.strip\(\)[\s\S]*MAX_PHOTO_REDIRECT_URL_CHARS[\s\S]*isspace\(\)[\s\S]*urlsplit\(candidate\)[\s\S]*parsed\.scheme[\s\S]*["']https["'][\s\S]*parsed\.username[\s\S]*parsed\.password[\s\S]*hostname\.endswith[\s\S]*GOOGLE_PHOTO_REDIRECT_HOST_SUFFIXES/, "Photo proxy must validate Google photo redirect targets before following them."],
    [/settings\.google_places_api_key\s+is\s+None[\s\S]*["']provider_not_configured["']/, "Photo proxy must fail closed when Google Places credentials are missing."],
    [/if\s+not\s+public_place_is_available\(record\):[\s\S]*["']place_not_found["']/, "Photo proxy must only serve public approved places."],
    [/media_url\s*=\s*google_photo_media_url\(\s*["']https:\/\/places\.googleapis\.com\/v1["']\s*,\s*photo_name\s*\)/, "Photo proxy must build Google media URLs from the HTTPS Places v1 base URL."],
    [/if\s+media_url\s+is\s+None\s+or\s+not\s+photo_name_is_allowed\(record\.photos,\s*photo_name\):[\s\S]*["']photo_not_found["']/, "Photo proxy must reject missing or unpersisted provider photo names."],
    [/client\.stream\(\s*["']GET["']\s*,\s*prepared\.media_url[\s\S]*["']maxWidthPx["']\s*:\s*max_width_px[\s\S]*["']key["']\s*:\s*settings\.google_places_api_key\.get_secret_value\(\)[\s\S]*follow_redirects\s*=\s*False/, "Photo proxy must call Google media endpoint with bounded width, API key, and automatic redirects disabled."],
    [/photo_response_is_redirect\(response\.status_code\)[\s\S]*safe_google_photo_redirect_url[\s\S]*response\.headers\.get\(\s*["']location["']\s*\)[\s\S]*redirect_url\s+is\s+None[\s\S]*["']provider_invalid_response["'][\s\S]*client\.stream[\s\S]*redirect_url[\s\S]*follow_redirects\s*=\s*False[\s\S]*["']photo_media["'][\s\S]*redirected_response\.status_code[\s\S]*read_validated_photo_response[\s\S]*redirected_response/, "Photo proxy must manually validate and fetch Google photo redirects without automatic redirect following."],
    [/record_provider_call\(\s*["']google_places["']\s*,\s*["']photo["']\s*,\s*response\.status_code\s*\)/, "Photo proxy must record provider photo response statuses."],
    [/safe_photo_media_type\(response\.headers\.get\(\s*["']content-type["']\s*\)\)/, "Photo proxy must validate provider photo content type."],
    [/photo_content_too_large\(response\.headers\.get\(\s*["']content-length["']\s*\)\)/, "Photo proxy must reject oversized provider photo content-length values."],
    [/async\s+def\s+read_validated_photo_response\(response:\s*httpx\.Response\)\s*->\s*tuple\[str,\s*bytes\]:[\s\S]*if\s+response\.status_code\s*>=\s*400:[\s\S]*["']provider_error["'][\s\S]*if\s+response\.status_code\s*>=\s*300:[\s\S]*["']provider_invalid_response["'][\s\S]*safe_photo_media_type\(response\.headers\.get\(\s*["']content-type["']\s*\)\)[\s\S]*photo_content_too_large\(response\.headers\.get\(\s*["']content-length["']\s*\)\)[\s\S]*read_limited_photo_content\(response\)/, "Photo proxy must validate final image responses before reading bounded bytes."],
    [/except\s+httpx\.TimeoutException[\s\S]*record_provider_call\(\s*["']google_places["']\s*,\s*["']photo["']\s*,\s*504\s*\)/, "Photo proxy must record timeout failures as 504."],
    [/except\s+httpx\.HTTPError[\s\S]*record_provider_call\(\s*["']google_places["']\s*,\s*["']photo["']\s*,\s*502\s*\)/, "Photo proxy must record HTTP failures as 502."],
    [/async\s+for\s+chunk\s+in\s+response\.aiter_bytes\(\):[\s\S]*photo_content_too_large\(None,\s*actual_bytes\s*=\s*len\(content\)\)/, "Photo proxy byte reader must enforce the max byte cap while streaming."],
    [/if\s+len\(content\)\s*>\s*MAX_PROXY_PHOTO_BYTES:/, "Photo proxy byte reader must enforce the max byte cap after streaming."]
  ]);

  if (
    !appearsBefore(
      text,
      'await reserve_provider_call_budget("google_places", settings.google_places_daily_call_limit)',
      "client.stream("
    )
  ) {
    errors.push("Photo proxy must reserve provider call budget before paid photo media requests.");
  }

  return errors;
}

export function validateProviderRefreshJobText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT\s*=\s*50\b/,
      "Stale Google refresh job must define a safe default batch limit."
    ],
    [
      /def\s+refresh_stale_google_places\(\s*limit:\s*int\s*=\s*DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT,\s*language_code:\s*str\s*=\s*DEFAULT_PROVIDER_REFRESH_LANGUAGE_CODE,\s*\)\s*->\s*None:/,
      "Stale Google refresh actor must use shared safe defaults."
    ],
    [
      /def\s+bounded_stale_refresh_limit\(limit:\s*object\)\s*->\s*int:[\s\S]*if\s+isinstance\(limit,\s*bool\):[\s\S]*return\s+DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT[\s\S]*if\s+isinstance\(limit,\s*int\):[\s\S]*parsed_limit\s*=\s*limit[\s\S]*elif\s+isinstance\(limit,\s*str\):[\s\S]*stripped\s*=\s*limit\.strip\(\)[\s\S]*if\s+not\s+stripped\.isdigit\(\):[\s\S]*return\s+DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT[\s\S]*parsed_limit\s*=\s*int\(stripped\)[\s\S]*else:[\s\S]*return\s+DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT[\s\S]*return\s+min\(max\(parsed_limit,\s*1\),\s*MAX_STALE_GOOGLE_PLACE_REFRESH_LIMIT\)/,
      "Stale Google refresh job must safely bound malformed queued limits."
    ],
    [
      /for\s+provider_place_id\s+in\s+provider_ids:[\s\S]*await\s+repository\.upsert_external_place\(external\)\s*\r?\n\s*await\s+session\.commit\(\)/,
      "Stale Google refresh job must commit each successful provider refresh before the next paid call."
    ],
    [
      /async\s+def\s+_refresh_google_place_by_id\([\s\S]*await\s+repository\.upsert_external_place\(external\)\s*\r?\n\s*await\s+session\.commit\(\)[\s\S]*finally:\s*\r?\n\s*await\s+close_google_places_provider\(provider\)/,
      "Single Google refresh job must commit the successful provider refresh before provider cleanup."
    ],
    [
      /async\s+def\s+_refresh_stale_google_places\([\s\S]*finally:\s*\r?\n\s*await\s+close_google_places_provider\(provider\)/,
      "Stale Google refresh job must close provider clients through the fail-soft close helper."
    ],
    [
      /async\s+def\s+close_google_places_provider\(provider:\s*GooglePlacesProvider\)\s*->\s*None:[\s\S]*try:\s*\r?\n\s*await\s+provider\.aclose\(\)[\s\S]*except\s+Exception\s+as\s+exc:[\s\S]*google_place_refresh_provider_close_failed[\s\S]*error_type\s*=\s*type\(exc\)\.__name__/,
      "Provider refresh jobs must log typed provider close failures without retrying paid work."
    ],
    [
      /provider_refresh_budget_exhausted\(exc\)[\s\S]*google_place_refresh_budget_skipped[\s\S]*return/,
      "Single Google refresh job must skip without retrying when provider budget is exhausted."
    ],
    [
      /from\s+app\.core\.logging\s+import\s+safe_log_text[\s\S]*def\s+refresh_google_place_by_id\(place_id:\s*str,\s*language_code:\s*str\s*=\s*["']en["']\)\s*->\s*None:[\s\S]*parsed_place_id\s*=\s*refresh_place_uuid\(place_id\)[\s\S]*if\s+parsed_place_id\s+is\s+None:[\s\S]*logger\.warning\(\s*["']google_place_refresh_invalid_place_id["'][\s\S]*place_id\s*=\s*refresh_place_log_value\(place_id\)[\s\S]*return[\s\S]*run_async_job\(_refresh_google_place_by_id\(parsed_place_id,\s*language_code\)\)[\s\S]*def\s+refresh_place_log_value\(place_id:\s*object\)\s*->\s*str:[\s\S]*safe_log_text\(place_id\)\s+or\s+["']invalid["']/,
      "Single Google refresh actor must drop malformed place ids before async job execution."
    ],
    [
      /def\s+refresh_place_uuid\(place_id:\s*object\)\s*->\s*UUID\s*\|\s*None:[\s\S]*if\s+not\s+isinstance\(place_id,\s*str\):[\s\S]*return\s+None[\s\S]*try:[\s\S]*return\s+UUID\(place_id\)[\s\S]*except\s+ValueError:[\s\S]*return\s+None/,
      "Single Google refresh actor must parse queued place ids through a fail-closed UUID helper."
    ]
  ]);

  return errors;
}

export function validateProviderDispatchText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/def\s+enqueue_google_place_refresh\(place_id:\s*str,\s*language_code:\s*str\s*=\s*["']en["']\)\s*->\s*None:/, "Google Places dispatch must expose a single-place refresh enqueue helper."],
    [/if\s+get_settings\(\)\.google_places_api_key\s+is\s+None:[\s\S]*return/, "Google Places dispatch must skip enqueueing when Google Places is not configured."],
    [/refresh_google_place_by_id\.send\(place_id,\s*language_code\)/, "Google Places dispatch must enqueue single-place refresh with the requested language."],
    [
      /from\s+app\.jobs\.refresh_places\s+import\s+refresh_google_place_by_id,\s*refresh_place_log_value[\s\S]*def\s+enqueue_google_place_refresh\([\s\S]*except\s+Exception\s+as\s+exc:[\s\S]*logger\.warning\(\s*["']enqueue_google_place_refresh_failed["'](?:(?!def\s)[\s\S])*place_id\s*=\s*refresh_place_log_value\(place_id\)(?:(?!def\s)[\s\S])*error_type\s*=\s*type\(exc\)\.__name__/,
      "Google Places dispatch must log typed enqueue failures with bounded place ids."
    ]
  ]);

  return errors;
}

export function validateAdminProviderBudgetSchemaText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /from\s+pydantic\s+import\s+Field,\s+field_validator,\s+model_validator/,
      "Admin quality metrics schema must import model_validator for provider budget invariants."
    ],
    [
      /class\s+QualityMetricsResponse\(StrictModel\):[\s\S]*@model_validator\(mode\s*=\s*["']after["']\)[\s\S]*def\s+validate_provider_budget_consistency\(self\)\s*->\s*["']QualityMetricsResponse["']:[\s\S]*if\s+self\.google_places_daily_call_limit\s+is\s+None:[\s\S]*if\s+self\.google_places_calls_remaining_today\s+is\s+not\s+None:[\s\S]*raise\s+ValueError[\s\S]*self\.google_places_calls_remaining_today\s+is\s+not\s+None[\s\S]*self\.google_places_calls_remaining_today\s*>\s*self\.google_places_daily_call_limit[\s\S]*raise\s+ValueError/,
      "Admin quality metrics schema must reject inconsistent Google Places budget counts."
    ]
  ]);

  return errors;
}

export function validateProviderSchemasText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/PlaceProvider\s*=\s*Literal\[\s*["']google_places["']\s*,\s*["']foursquare["']\s*,\s*["']internal_curated["']\s*\]/, "Provider schema must enumerate known provider identities."],
    [/MAX_PROVIDER_INCLUDED_TYPES\s*=\s*20\b/, "Provider search included types must be capped."],
    [/MAX_PROVIDER_PHOTOS\s*=\s*20\b/, "Provider photos must be capped."],
    [/MAX_PROVIDER_PHOTO_NAME_LENGTH\s*=\s*512\b/, "Provider photo names must be length-bounded."],
    [/PROVIDER_PHOTO_NAME_PATTERN\s*=\s*re\.compile\(\s*r["']\^places\/\[\^\/\\s\?#\]\+\/photos\/\[\^\/\\s\?#\]\+\$["']\s*\)/, "Provider photo names must match Google Places photo resource names only."],
    [/PROVIDER_SEARCH_COORDINATE_DECIMALS\s*=\s*5\b/, "Provider search coordinates must be rounded to 5 decimal places."],
    [/latitude:\s*float\s*=\s*Field\(\s*ge\s*=\s*-90\s*,\s*le\s*=\s*90\s*,\s*allow_inf_nan\s*=\s*False\s*\)/, "Provider search latitude must reject out-of-range and non-finite values."],
    [/longitude:\s*float\s*=\s*Field\(\s*ge\s*=\s*-180\s*,\s*le\s*=\s*180\s*,\s*allow_inf_nan\s*=\s*False\s*\)/, "Provider search longitude must reject out-of-range and non-finite values."],
    [/radius_meters:\s*int\s*=\s*Field\(\s*ge\s*=\s*50\s*,\s*le\s*=\s*50000\s*\)/, "Provider search radius must be bounded."],
    [/included_types:\s*list\[str\]\s*=\s*Field\([\s\S]*max_length\s*=\s*MAX_PROVIDER_INCLUDED_TYPES/, "Provider search included types must use the max included-type cap."],
    [/max_results:\s*int\s*=\s*Field\(\s*default\s*=\s*20\s*,\s*ge\s*=\s*1\s*,\s*le\s*=\s*20\s*\)/, "Provider search max results must be capped at 20."],
    [/normalize_provider_type_list\(value,\s*max_items\s*=\s*MAX_PROVIDER_INCLUDED_TYPES\)/, "Provider search included types must be normalized with the included-type cap."],
    [/return\s+round\(value,\s*PROVIDER_SEARCH_COORDINATE_DECIMALS\)/, "Provider search coordinates must be rounded through the shared precision helper."],
    [/len\(normalized\)\s*>\s*MAX_PROVIDER_PHOTO_NAME_LENGTH/, "Provider photo-name normalization must enforce the max name length."],
    [/PROVIDER_PHOTO_NAME_PATTERN\.fullmatch\(normalized\)\s+is\s+None/, "Provider photo-name normalization must enforce the resource-name pattern."],
    [/category\s*=\s*re\.sub\(\s*r["']\[\^a-z0-9\]\+["']\s*,\s*["']_["']\s*,\s*item\.strip\(\)\.casefold\(\)\)/, "Provider type normalization must sanitize and case-fold provider categories."],
    [/seen:\s*set\[str\]\s*=\s*set\(\)[\s\S]*or\s+category\s+in\s+seen[\s\S]*seen\.add\(category\)/, "Provider type normalization must de-duplicate categories."],
    [/if\s+len\(normalized\)\s*>=\s*max_items:[\s\S]*break/, "Provider type normalization must cap provider category lists."]
  ]);

  if (
    countMatches(
      text,
      /attribution_uri:\s*str\s*\|\s*None\s*=\s*Field\(\s*default\s*=\s*None,\s*max_length\s*=\s*MAX_HTTP_URL_LENGTH\s*\)/g
    ) < 2
  ) {
    errors.push("Provider photo schemas must expose bounded attribution_uri values.");
  }
  if (
    !/photo_attribution_uri:\s*str\s*\|\s*None\s*=\s*Field\(\s*default\s*=\s*None,\s*max_length\s*=\s*MAX_HTTP_URL_LENGTH\s*\)/.test(
      text
    )
  ) {
    errors.push("Place summaries must expose bounded photo_attribution_uri values.");
  }
  if (
    countMatches(
      text,
      /normalize_public_http_url\(value,\s*field_name\s*=\s*["']photo_attribution_uri["']\)/g
    ) < 3
  ) {
    errors.push("Photo attribution URI fields must validate through public HTTP URL normalization.");
  }
  if (
    countMatches(
      text,
      /normalize_public_http_url\(value,\s*field_name\s*=\s*["']website_uri["']\)/g
    ) < 2
  ) {
    errors.push("Provider website URI fields must validate through public HTTP URL normalization.");
  }

  return errors;
}

export function validatePlaceProviderCategoryText(text) {
  const errors = [];
  const mappings = parseCategoryMappings(text);

  if (mappings === null) {
    return ["Provider category mappings must define CATEGORY_TO_GOOGLE_TYPES."];
  }

  for (const [category, requiredTypes] of Object.entries(REQUIRED_PROVIDER_CATEGORY_MAPPINGS)) {
    const actualTypes = mappings.get(category);
    if (!actualTypes) {
      errors.push(`Provider category mappings must support the ${category} smart filter.`);
      continue;
    }

    for (const requiredType of requiredTypes) {
      if (!actualTypes.includes(requiredType)) {
        errors.push(
          `Provider category mapping for ${category} must include ${requiredType}.`
        );
      }
    }
  }

  const unsupportedTypes = new Set();
  for (const types of mappings.values()) {
    for (const type of types) {
      if (UNSUPPORTED_PROVIDER_CATEGORY_TYPES.has(type)) {
        unsupportedTypes.add(type);
      }
    }
  }
  for (const type of [...unsupportedTypes].sort()) {
    errors.push(`Provider category mappings must not use unsupported Google type ${type}.`);
  }

  requireAllPatterns(errors, text, [
    [/DEFAULT_GOOGLE_TYPES\s*=\s*\[[\s\S]*["']tourist_attraction["'][\s\S]*["']museum["'][\s\S]*["']park["'][\s\S]*["']restaurant["'][\s\S]*["']cafe["'][\s\S]*\]/, "Provider category fallback must include broad tourist default types."],
    [/if\s+not\s+categories:[\s\S]*return\s+DEFAULT_GOOGLE_TYPES\.copy\(\)/, "Provider category expansion must fall back when no categories are selected."],
    [/if\s+provider_type\s+not\s+in\s+included:[\s\S]*included\.append\(provider_type\)/, "Provider category expansion must de-duplicate provider types."],
    [/if\s+not\s+included:[\s\S]*return\s+DEFAULT_GOOGLE_TYPES\.copy\(\)/, "Provider category expansion must fall back when selected categories have no mapping."],
    [/return\s+included\[:10\]/, "Provider category expansion must cap Google included types before paid search."]
  ]);

  return errors;
}

export function validateGoogleNormalizerText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/from\s+math\s+import\s+isfinite/, "Google Places normalizer must import finite-number validation."],
    [/if\s+isinstance\(value,\s*bool\):[\s\S]*return\s+None[\s\S]*isinstance\(value,\s*int\s*\|\s*float\)\s+and\s+isfinite\(value\)/, "Google Places normalizer must reject boolean and non-finite numbers."],
    [/if\s+not\s+name\s+or\s+not\s+provider_place_id\s+or\s+latitude\s+is\s+None\s+or\s+longitude\s+is\s+None:[\s\S]*return\s+None/, "Google Places normalizer must drop results missing identity, name, or coordinates."],
    [/if\s+latitude\s*<\s*-90\s+or\s+latitude\s*>\s*90\s+or\s+longitude\s*<\s*-180\s+or\s+longitude\s*>\s*180:[\s\S]*return\s+None/, "Google Places normalizer must reject out-of-range coordinates."],
    [/not\s+item\.startswith\(\s*["']point_of_interest["']\s*\)/, "Google Places normalizer must filter generic point_of_interest categories."],
    [/photo_name\s*=\s*safe_provider_photo_name\(photo_map\.get\(\s*["']name["']\s*\)\)[\s\S]*if\s+not\s+photo_name:[\s\S]*continue/, "Google Places normalizer must ignore unsafe provider photo names."],
    [/def\s+http_url_text\(value:\s*object\)\s*->\s*str\s*\|\s*None:[\s\S]*safe_public_http_url\(value\)/, "Google Places normalizer must validate provider URLs through public HTTP URL normalization."],
    [/def\s+google_photo_attribution\([\s\S]*http_url_text\(attribution\.get\(\s*["']uri["']\s*\)\)[\s\S]*return\s+display_name,\s*attribution_uri/, "Google Places normalizer must preserve safe photo author attribution URIs."],
    [/attribution,\s*attribution_uri\s*=\s*google_photo_attribution\(photo_map\)[\s\S]*attribution_uri\s*=\s*attribution_uri/, "Google Places normalizer must attach photo attribution URIs to persisted photos."],
    [/if\s+len\(photos\)\s*>=\s*MAX_PROVIDER_PHOTOS:[\s\S]*break/, "Google Places normalizer must cap provider photos."],
    [/website_uri\s*=\s*http_url_text\(raw\.get\(\s*["']websiteUri["']\s*\)\)/, "Google Places normalizer must validate website URLs through public HTTP URL normalization."],
    [/raw_provider_payload\s*=\s*provider_payload_snapshot\(/, "Google Places normalizer must persist only a bounded provider payload snapshot."],
    [/candidate\s*=\s*\{\*\*snapshot,\s*key:\s*value\}[\s\S]*json_char_length\(candidate\)\s*<=\s*MAX_RAW_PROVIDER_PAYLOAD_JSON_CHARS/, "Provider payload snapshots must remain JSON-size bounded."],
    [/def\s+safe_opening_hours\([\s\S]*normalized_weekday_lines[\s\S]*return\s+normalized\s+or\s+None/, "Google Places normalizer must bound and normalize opening hours."],
    [/MAX_OPENING_HOUR_LINES\s*=\s*7\b/, "Opening hours normalization must cap weekday line count."],
    [/MAX_OPENING_HOUR_LINE_LENGTH\s*=\s*160\b/, "Opening hours normalization must cap weekday line length."],
    [/CONTROL_TEXT_PATTERN\s*=\s*re\.compile\(r["']\[\\x00-\\x1f\\x7f\]\+["']\)/, "Google Places normalizer must normalize control characters in provider text."],
    [/WHITESPACE_TEXT_PATTERN\s*=\s*re\.compile\(r["']\\s\+["']\)/, "Google Places normalizer must normalize repeated whitespace in provider text."],
    [/def\s+_text\([\s\S]*WHITESPACE_TEXT_PATTERN\.sub\(\s*["']\s["'],\s*CONTROL_TEXT_PATTERN\.sub\(\s*["']\s["'],\s*value\)\s*\)\.strip\(\)/, "Google Places normalizer must collapse provider text controls and whitespace before persistence."],
    [/except\s+ValidationError:[\s\S]*return\s+None/, "Google Places normalizer must drop provider payloads that fail strict schema validation."]
  ]);

  return errors;
}

function parseCategoryMappings(text) {
  const match = /CATEGORY_TO_GOOGLE_TYPES\s*:\s*dict\[str,\s*list\[str\]\]\s*=\s*\{([\s\S]*?)\n\}/.exec(text);
  if (!match) {
    return null;
  }

  const mappings = new Map();
  const entryPattern = /["']([^"']+)["']\s*:\s*\[([^\]]*)\]/g;
  for (const entry of match[1].matchAll(entryPattern)) {
    const types = [...entry[2].matchAll(/["']([^"']+)["']/g)].map((typeMatch) => typeMatch[1]);
    mappings.set(entry[1], types);
  }
  return mappings;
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

function appearsBefore(text, first, second) {
  const firstIndex = text.indexOf(first);
  const secondIndex = text.indexOf(second);
  return firstIndex >= 0 && secondIndex >= 0 && firstIndex < secondIndex;
}

function countMatches(text, pattern) {
  return [...text.matchAll(pattern)].length;
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
