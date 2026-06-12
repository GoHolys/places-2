#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateDiscoveryRankingContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`discovery_ranking_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("discovery_ranking_contract_ok");
}

export function validateDiscoveryRankingContract({ root }) {
  const files = {
    config: resolve(root, "backend", "app", "core", "config.py"),
    ranking: resolve(root, "backend", "app", "modules", "discovery", "discovery_ranking.py"),
    explanations: resolve(root, "backend", "app", "modules", "discovery", "discovery_explanations.py"),
    service: resolve(root, "backend", "app", "modules", "discovery", "discovery_service.py"),
    schemas: resolve(root, "backend", "app", "modules", "discovery", "discovery_schemas.py"),
    placesRepository: resolve(root, "backend", "app", "modules", "places", "places_repository.py"),
    mobileLocationPermissions: resolve(root, "mobile", "src", "modules", "location", "location.permissions.ts"),
    mobileDiscoverySchemas: resolve(root, "mobile", "src", "modules", "discovery", "discovery.schemas.ts"),
    mobileRootLayout: resolve(root, "mobile", "src", "app", "_layout.tsx"),
    mobileNetworkStatus: resolve(root, "mobile", "src", "shared", "utils", "networkStatus.ts"),
    mobileQueryRetries: resolve(root, "mobile", "src", "shared", "api", "queryRetries.ts"),
    mobileDiscoveryCache: resolve(root, "mobile", "src", "modules", "discovery", "discoveryCache.ts"),
    mobileDiscoveryKeys: resolve(root, "mobile", "src", "modules", "discovery", "discovery.keys.ts"),
    mobileDiscoveryQueries: resolve(root, "mobile", "src", "modules", "discovery", "discovery.queries.ts"),
    mobilePreferencesQueries: resolve(
      root,
      "mobile",
      "src",
      "modules",
      "preferences",
      "preferences.queries.ts"
    ),
    mobilePlaceCachePolicy: resolve(root, "mobile", "src", "modules", "places", "placeCachePolicy.ts"),
    mobileDiscoveryScreen: resolve(root, "mobile", "src", "modules", "discovery", "screens", "DiscoveryScreen.tsx")
  };
  const labels = {
    config: "backend/app/core/config.py",
    ranking: "backend/app/modules/discovery/discovery_ranking.py",
    explanations: "backend/app/modules/discovery/discovery_explanations.py",
    service: "backend/app/modules/discovery/discovery_service.py",
    schemas: "backend/app/modules/discovery/discovery_schemas.py",
    placesRepository: "backend/app/modules/places/places_repository.py",
    mobileLocationPermissions: "mobile/src/modules/location/location.permissions.ts",
    mobileDiscoverySchemas: "mobile/src/modules/discovery/discovery.schemas.ts",
    mobileRootLayout: "mobile/src/app/_layout.tsx",
    mobileNetworkStatus: "mobile/src/shared/utils/networkStatus.ts",
    mobileQueryRetries: "mobile/src/shared/api/queryRetries.ts",
    mobileDiscoveryCache: "mobile/src/modules/discovery/discoveryCache.ts",
    mobileDiscoveryKeys: "mobile/src/modules/discovery/discovery.keys.ts",
    mobileDiscoveryQueries: "mobile/src/modules/discovery/discovery.queries.ts",
    mobilePreferencesQueries: "mobile/src/modules/preferences/preferences.queries.ts",
    mobilePlaceCachePolicy: "mobile/src/modules/places/placeCachePolicy.ts",
    mobileDiscoveryScreen: "mobile/src/modules/discovery/screens/DiscoveryScreen.tsx"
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
    ...validateDiscoveryConfigText(readFileSync(files.config, "utf8")),
    ...validateDiscoveryRankingText(readFileSync(files.ranking, "utf8")),
    ...validateDiscoveryExplanationText(readFileSync(files.explanations, "utf8")),
    ...validateDiscoveryServiceText(readFileSync(files.service, "utf8")),
    ...validateDiscoverySchemasText(readFileSync(files.schemas, "utf8")),
    ...validatePlacesRepositoryDiscoveryText(readFileSync(files.placesRepository, "utf8")),
    ...validateMobileDiscoverySchemasText(readFileSync(files.mobileDiscoverySchemas, "utf8")),
    ...validateMobileLocationPermissionsText(readFileSync(files.mobileLocationPermissions, "utf8")),
    ...validateMobileNetworkStatusText(readFileSync(files.mobileNetworkStatus, "utf8")),
    ...validateMobileQueryRetriesText(readFileSync(files.mobileQueryRetries, "utf8")),
    ...validateMobileQueryOnlineManagerText(readFileSync(files.mobileRootLayout, "utf8")),
    ...validateMobileDiscoveryCacheText(readFileSync(files.mobileDiscoveryCache, "utf8")),
    ...validateMobileDiscoveryKeysText(readFileSync(files.mobileDiscoveryKeys, "utf8")),
    ...validateMobileDiscoveryQueriesText(readFileSync(files.mobileDiscoveryQueries, "utf8")),
    ...validateMobilePreferencesQueriesText(readFileSync(files.mobilePreferencesQueries, "utf8")),
    ...validateMobilePlaceCachePolicyText(readFileSync(files.mobilePlaceCachePolicy, "utf8")),
    ...validateMobileDiscoveryScreenText(readFileSync(files.mobileDiscoveryScreen, "utf8"))
  ];
}

export function validateDiscoveryConfigText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /discovery_cache_ttl_seconds:\s*int\s*=\s*Field\(\s*default\s*=\s*300\s*,\s*ge\s*=\s*30\s*,\s*le\s*=\s*3600\s*\)/,
      "Discovery cache TTL seconds must be bounded in settings."
    ],
    [
      /provider_stale_after_hours:\s*int\s*=\s*Field\(\s*default\s*=\s*72\s*,\s*ge\s*=\s*1\s*,\s*le\s*=\s*720\s*\)/,
      "Provider stale-after hours must be bounded in settings."
    ]
  ]);

  return errors;
}

export function validateMobileQueryRetriesText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{\s*ApiClientError\s*\}\s+from\s+["']\.\/errors["']/,
      "Mobile query retries must classify API client failures explicitly."
    ],
    [
      /export\s+const\s+mobileQueryRetryLimit\s*=\s*2\b/,
      "Mobile query retry helper must keep retry attempts explicitly bounded."
    ],
    [
      /const\s+mobileQueryRetryDelayMaxMs\s*=\s*30_000\b[\s\S]*export\s+function\s+mobileQueryRetryDelay\(attemptIndex:\s*number\)[\s\S]*Math\.min\(1000\s*\*\s*2\s*\*\*\s*attemptIndex,\s*mobileQueryRetryDelayMaxMs\)/,
      "Mobile query retry helper must use capped exponential backoff."
    ],
    [
      /export\s+function\s+shouldRetryMobileQuery\(failureCount:\s*number,\s*error:\s*unknown\)[\s\S]*failureCount\s*<\s*mobileQueryRetryLimit[\s\S]*isRecoverableApiClientError\(error\)/,
      "Mobile query retry helper must stop after the bounded retry limit."
    ],
    [
      /function\s+isRecoverableApiClientError\(error:\s*unknown\)[\s\S]*error\s+instanceof\s+ApiClientError[\s\S]*error\.status\s*===\s*0[\s\S]*error\.code\s*===\s*["']network_error["'][\s\S]*error\.code\s*===\s*["']request_timeout["'][\s\S]*error\.status\s*===\s*408[\s\S]*error\.status\s*===\s*429[\s\S]*error\.status\s*>=\s*500/,
      "Mobile query retry helper must retry only recoverable transport, timeout, rate-limit, and server failures while excluding local client validation errors."
    ]
  ]);

  return errors;
}

export function validateMobileQueryOnlineManagerText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{[\s\S]*isNetworkOnline[\s\S]*subscribeToNetworkStatus[\s\S]*\}\s+from\s+["']@\/shared\/utils\/networkStatus["']/,
      "Mobile root layout must import the shared fail-soft network status helpers."
    ],
    [
      /import\s+\{[\s\S]*onlineManager[\s\S]*\}\s+from\s+["']@tanstack\/react-query["']/,
      "Mobile root layout must import TanStack Query onlineManager."
    ],
    [
      /onlineManager\.setEventListener\(\(setOnline\)\s*=>\s*subscribeToNetworkStatus\(\(state\)\s*=>\s*\{[\s\S]*setOnline\(isNetworkOnline\(state\)\)[\s\S]*\}\)\s*\)/,
      "Mobile root layout must bridge fail-soft network online state into TanStack Query."
    ],
    [
      /import\s+\{[\s\S]*mobileQueryRetryDelay[\s\S]*shouldRetryMobileQuery[\s\S]*\}\s+from\s+["']@\/shared\/api\/queryRetries["']/,
      "Mobile root layout must import shared query retry helpers."
    ],
    [
      /new\s+QueryClient\(\{[\s\S]*defaultOptions:\s*\{[\s\S]*queries:\s*\{[\s\S]*retry:\s*shouldRetryMobileQuery[\s\S]*retryDelay:\s*mobileQueryRetryDelay[\s\S]*mutations:\s*\{[\s\S]*retry:\s*false/,
      "Mobile root layout must configure recoverable-only query retries and non-retried mutations."
    ]
  ]);

  return errors;
}

export function validateMobileNetworkStatusText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+NetInfo,\s*\{\s*type\s+NetInfoState\s*\}\s+from\s+["']@react-native-community\/netinfo["']/,
      "Mobile network status helper must own the native NetInfo dependency."
    ],
    [
      /export\s+function\s+subscribeToNetworkStatus\(\s*onStatusChange:\s*\(state:\s*NetInfoState\)\s*=>\s*void\s*\):\s*\(\)\s*=>\s*void\s*\{[\s\S]*try\s*\{[\s\S]*return\s+NetInfo\.addEventListener\(onStatusChange\)[\s\S]*\}\s*catch\s*\{[\s\S]*return\s+\(\)\s*=>\s*undefined/,
      "Mobile network status helper must fail soft when native NetInfo subscription fails."
    ],
    [
      /export\s+function\s+isNetworkOnline\(state:\s*NetworkReachabilityState\)[\s\S]*state\.isConnected\s*!==\s*false\s*&&\s*state\.isInternetReachable\s*!==\s*false/,
      "Mobile network status helper must treat only explicit disconnected or unreachable states as offline for query online status."
    ],
    [
      /export\s+function\s+isNetworkOffline\(state:\s*NetworkReachabilityState\)[\s\S]*state\.isConnected\s*===\s*false\s*\|\|\s*state\.isInternetReachable\s*===\s*false/,
      "Mobile network status helper must treat disconnected and unreachable states as offline."
    ]
  ]);

  return errors;
}

export function validateMobileDiscoveryQueriesText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{\s*shouldRetryMobileQuery\s*\}\s+from\s+["']@\/shared\/api\/queryRetries["']/,
      "Mobile discovery queries must import the shared query retry policy."
    ],
    [
      /retry:\s*shouldRetryMobileQuery/,
      "Mobile discovery queries must retry only recoverable API failures."
    ]
  ]);

  if (/retry:\s*[0-9]+/.test(text)) {
    errors.push("Mobile discovery queries must not use numeric retries for all errors.");
  }

  return errors;
}

export function validateMobileDiscoveryKeysText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{\s*type\s+Preferences\s*\}\s+from\s+["']\.\.\/preferences\/preferences\.schemas["']/,
      "Mobile discovery keys must receive the normalized preferences type."
    ],
    [
      /const\s+defaultPreferenceSignature\s*=\s*["']preferences:unknown["']/,
      "Mobile discovery keys must define a stable unknown-preferences signature."
    ],
    [
      /const\s+cacheCoordinatePrecision\s*=\s*3\b/,
      "Mobile discovery offline cache coordinates must be coarsened to 3 decimal places."
    ],
    [
      /export\s+function\s+coordinateCacheKey\(coordinates:\s*\{\s*latitude:\s*number;\s*longitude:\s*number\s*\}\)[\s\S]*coordinates\.latitude\.toFixed\(cacheCoordinatePrecision\)[\s\S]*coordinates\.longitude\.toFixed\(\s*cacheCoordinatePrecision\s*\)/,
      "Mobile discovery local cache location keys must use the coarse coordinate precision."
    ],
    [
      /discoveryFilterSignature\([\s\S]*preferenceSignature\?:\s*string[\s\S]*preference_signature:\s*safeDiscoveryPreferenceSignature\(preferenceSignature\)/,
      "Mobile discovery cache signatures must include the normalized preference signature."
    ],
    [
      /export\s+function\s+discoveryPreferenceSignature\(preferences:\s*Preferences\s*\|\s*null\s*\|\s*undefined\)[\s\S]*accessibility_needs:\s*stableStringRecord\(preferences\.accessibility_needs\)[\s\S]*avoided_categories:\s*\[\.\.\.preferences\.avoided_categories\]\.sort\(\)[\s\S]*budget_preference:\s*preferences\.budget_preference[\s\S]*food_restrictions:\s*\[\.\.\.preferences\.food_restrictions\]\.sort\(\)[\s\S]*interests:\s*\[\.\.\.preferences\.interests\]\.sort\(\)[\s\S]*language_code:\s*safeDiscoveryLanguageCode\(preferences\.language_code\)[\s\S]*travel_pace:\s*preferences\.travel_pace[\s\S]*walking_preference:\s*preferences\.walking_preference/,
      "Mobile discovery preference signatures must include every preference field that can affect ranking or language."
    ],
    [
      /preferenceSignature:\s*safeDiscoveryPreferenceSignature\(input\.preferenceSignature\)/,
      "Mobile discovery query keys must include the normalized preference signature."
    ],
    [
      /function\s+safeDiscoveryPreferenceSignature\(value:\s*string\s*\|\s*undefined\)[\s\S]*normalized\.length\s*>\s*0[\s\S]*normalized\.length\s*<=\s*2_000[\s\S]*defaultPreferenceSignature/,
      "Mobile discovery preference signatures must be bounded and have a stable fallback."
    ],
    [
      /function\s+stableStringRecord\(values:\s*Record<string,\s*string>\)[\s\S]*Object\.entries\(values\)\.sort/,
      "Mobile discovery preference signatures must canonicalize accessibility-need key order."
    ]
  ]);

  return errors;
}

export function validateMobilePreferencesQueriesText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{\s*clearDiscoveryResponseCaches\s*\}\s+from\s+["']@\/modules\/discovery\/discoveryCache["']/,
      "Mobile preference updates must import discovery cache eviction."
    ],
    [
      /onSuccess:\s*\(data\)\s*=>\s*\{[\s\S]*queryClient\.setQueryData\(userPreferencesQueryKey\(userId\),\s*data\)[\s\S]*clearDiscoveryResponseCaches\(\)[\s\S]*queryClient\.invalidateQueries\(\{\s*queryKey:\s*discoveryQueryKey\s*\}\)/,
      "Mobile preference updates must clear persisted discovery caches before invalidating discovery queries."
    ]
  ]);

  return errors;
}

export function validateMobilePlaceCachePolicyText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{\s*ApiClientError\s*\}\s+from\s+["']@\/shared\/api\/errors["']/,
      "Mobile place-detail cache fallback must classify API client failures explicitly."
    ],
    [
      /export\s+const\s+PLACE_DETAIL_CACHE_MAX_AGE_MS\s*=\s*7\s*\*\s*24\s*\*\s*60\s*\*\s*60\s*\*\s*1000/,
      "Mobile place-detail cache must expire after 7 days."
    ],
    [
      /export\s+function\s+canUseCachedPlace\(error:\s*unknown\)[\s\S]*error\s+instanceof\s+ApiClientError[\s\S]*error\.status\s*===\s*0[\s\S]*error\.code\s*===\s*["']network_error["'][\s\S]*error\.code\s*===\s*["']request_timeout["'][\s\S]*error\.status\s*===\s*408[\s\S]*error\.status\s*===\s*429[\s\S]*error\.status\s*>=\s*500/,
      "Mobile place-detail cache fallback must be limited to recoverable transport, timeout, rate-limit, and service failures while excluding local client validation errors."
    ],
    [
      /Number\.isInteger\(cachedAt\)[\s\S]*cachedAt\s*>=\s*0[\s\S]*cachedAt\s*<=\s*nowMs[\s\S]*nowMs\s*-\s*cachedAt\s*<=\s*PLACE_DETAIL_CACHE_MAX_AGE_MS/,
      "Mobile place-detail cache freshness must reject invalid, future, and expired timestamps."
    ]
  ]);

  return errors;
}

export function validateDiscoveryRankingText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/@dataclass\(frozen=True\)[\s\S]*class\s+RankingPreferences:[\s\S]*interests:\s*list\[str\][\s\S]*budget_preference:\s*str\s*\|\s*None[\s\S]*walking_preference:\s*str\s*\|\s*None[\s\S]*travel_pace:\s*str\s*\|\s*None[\s\S]*implicit_interests:\s*list\[str\][\s\S]*avoided_categories:\s*list\[str\][\s\S]*accessibility_needs:\s*dict\[str,\s*str\][\s\S]*food_restrictions:\s*list\[str\]/, "Ranking preferences must include explicit, implicit, budget, walking, travel-pace, avoided, accessibility, and food-restriction inputs."],
    [/@dataclass\(frozen=True\)[\s\S]*class\s+RankedPlace:[\s\S]*place:\s*PlaceRecord[\s\S]*score:\s*float[\s\S]*components:\s*dict\[str,\s*float\]/, "Ranked places must preserve component scores for explanations/debugging."],
    [/def\s+clamp\(value:\s*float,\s*low:\s*float\s*=\s*0\.0,\s*high:\s*float\s*=\s*1\.0\)\s*->\s*float:[\s\S]*return\s+min\(high,\s*max\(low,\s*value\)\)/, "Ranking scores must be clamped to the 0-1 range."],
    [/if\s+distance_meters\s+is\s+None:[\s\S]*return\s+0\.4/, "Distance scoring must handle unknown distances conservatively."],
    [/distance_meters\s*<=\s*500[\s\S]*base\s*=\s*1\.0[\s\S]*distance_meters\s*<=\s*1500[\s\S]*base\s*=\s*0\.82[\s\S]*distance_meters\s*<=\s*3000[\s\S]*base\s*=\s*0\.58[\s\S]*distance_meters\s*<=\s*8000[\s\S]*base\s*=\s*0\.34[\s\S]*base\s*=\s*0\.18/, "Distance scoring must use the tourist-distance curve."],
    [/walking_preference\s*==\s*["']nearby_only["']\s+and\s+distance_meters\s*>\s*1500[\s\S]*base\s*\*=\s*0\.55/, "Distance scoring must penalize non-walkable results for nearby-only users."],
    [/walking_preference\s*==\s*["']taxi_ok["']\s+and\s+distance_meters\s*>\s*3000[\s\S]*base\s*\+=\s*0\.12/, "Distance scoring must soften distance penalties for taxi-ok users."],
    [/OPEN_REPORT_COUNT_PENALTY\s*=\s*0\.06[\s\S]*OPEN_REPORT_COUNT_PENALTY_CAP\s*=\s*0\.18/, "Quality scoring must define a bounded open-report penalty."],
    [/PROVIDER_CONFIDENCE_SCORES\s*=\s*\{[\s\S]*["']google_places["']:\s*0\.92[\s\S]*["']foursquare["']:\s*0\.84[\s\S]*["']internal_curated["']:\s*0\.78[\s\S]*\}[\s\S]*DEFAULT_PROVIDER_CONFIDENCE_SCORE\s*=\s*0\.5[\s\S]*ADMIN_REVIEWED_QUALITY_BOOST\s*=\s*0\.08/, "Quality scoring must define bounded provider-confidence and admin-review signals."],
    [/rating_component\s*=\s*\(\(place\.rating\s+or\s+3\.5\)\s*-\s*3\.0\)\s*\/\s*2\.0[\s\S]*review_component\s*=\s*clamp\(log10\(max\(place\.review_count\s+or\s+1,\s*1\)\)\s*\/\s*4\.0\)[\s\S]*photo_component\s*=\s*0\.12\s+if\s+place\.photos\s+else\s+0\.0[\s\S]*editorial_component\s*=\s*place\.tourist_quality_score\s+or\s+0\.0[\s\S]*provider_component\s*=\s*provider_confidence_score\(place\)\s*\*\s*0\.08[\s\S]*admin_review_component\s*=\s*\([\s\S]*ADMIN_REVIEWED_QUALITY_BOOST\s+if\s+place\.enrichment_reviewed_by_admin\s+else\s+0\.0[\s\S]*moderation_component\s*=\s*-0\.25\s+if\s+place\.moderation_status\s*!=\s*["']approved["']\s+else\s+0\.0[\s\S]*report_component\s*=\s*-min\(\s*place\.open_report_count\s*\*\s*OPEN_REPORT_COUNT_PENALTY,\s*OPEN_REPORT_COUNT_PENALTY_CAP,\s*\)[\s\S]*\+\s*provider_component[\s\S]*\+\s*admin_review_component[\s\S]*\+\s*moderation_component[\s\S]*\+\s*report_component/, "Quality scoring must use rating, review count, photos, editorial quality, provider confidence, admin review, moderation, and open-report signals."],
    [/def\s+provider_confidence_score\(place:\s*PlaceRecord\)\s*->\s*float:[\s\S]*PROVIDER_CONFIDENCE_SCORES\.get\([\s\S]*place\.provider_primary[\s\S]*DEFAULT_PROVIDER_CONFIDENCE_SCORE[\s\S]*\)/, "Provider confidence scoring must use the normalized provider identity."],
    [/LOW_REVIEW_COUNT_PENALTY_THRESHOLD\s*=\s*10[\s\S]*LOW_REVIEW_COUNT_PENALTY\s*=\s*0\.08/, "Quality scoring must define a conservative few-review penalty."],
    [/thin_review_penalty\s*=\s*-LOW_REVIEW_COUNT_PENALTY\s+if\s+has_weak_review_support\(place\)\s+else\s+0\.0[\s\S]*\+\s*thin_review_penalty/, "Quality scoring must downgrade weak review support."],
    [/IMPORTANT_TOURIST_CATEGORIES\s*=\s*\{[\s\S]*["']tourist_attraction["'][\s\S]*["']historical_landmark["'][\s\S]*["']landmark["'][\s\S]*["']museum["'][\s\S]*["']art_gallery["'][\s\S]*["']park["'][\s\S]*\}/, "Tourist relevance must define important tourist categories."],
    [/GENERIC_TOURIST_RELEVANCE_BASE\s*=\s*0\.28[\s\S]*CURATED_TOURIST_RELEVANCE_BASE\s*=\s*0\.45/, "Tourist relevance must define a lower generic baseline."],
    [/TOURIST_CONTEXT_CATEGORIES\s*=\s*IMPORTANT_TOURIST_CATEGORIES\s*\|\s*\{[\s\S]*["']restaurant["'][\s\S]*["']cafe["'][\s\S]*["']shopping_mall["'][\s\S]*["']church["'][\s\S]*["']synagogue["'][\s\S]*["']mosque["'][\s\S]*\}/, "Tourist relevance must include core tourist-context place types."],
    [/curated_tags\s*=\s*len\([\s\S]*["']culture["'][\s\S]*["']photo_spots["'][\s\S]*["']hidden_gems["'][\s\S]*["']family["'][\s\S]*["']romantic["'][\s\S]*\)/, "Tourist relevance must include curated editorial tags."],
    [/category_hits\s*=\s*len\(TOURIST_CONTEXT_CATEGORIES\.intersection\(place\.category_labels\)\)[\s\S]*base\s*=\s*\([\s\S]*CURATED_TOURIST_RELEVANCE_BASE[\s\S]*if\s+category_hits\s+or\s+curated_tags\s+or\s+enrichment[\s\S]*else\s+GENERIC_TOURIST_RELEVANCE_BASE[\s\S]*return\s+clamp\(base\s*\+\s*category_hits\s*\*\s*0\.12\s*\+\s*curated_tags\s*\*\s*0\.08\s*\+\s*enrichment\)/, "Tourist relevance must downgrade generic uncurated places while preserving category, curated-tag, and enrichment signals."],
    [/CLOSING_SOON_MINUTES\s*=\s*90[\s\S]*OPENING_SOON_MINUTES\s*=\s*120[\s\S]*OPENING_MUCH_LATER_MINUTES\s*=\s*360/, "Open-now scoring must define closing-soon and opening-later thresholds."],
    [/if\s+place\.business_status\s*==\s*["']CLOSED_TEMPORARILY["']:[\s\S]*return\s+0\.02/, "Open-now scoring must strongly downgrade temporarily closed places."],
    [/def\s+open_now_score\(place:\s*PlaceRecord,\s*\*,\s*now:\s*datetime\s*\|\s*None\s*=\s*None\)\s*->\s*float:[\s\S]*if\s+value\s+is\s+True:[\s\S]*minutes_until_closing\(place\.opening_hours,\s*now\s*=\s*now\)[\s\S]*return\s+0\.62[\s\S]*return\s+1\.0[\s\S]*if\s+value\s+is\s+False:[\s\S]*minutes_until_next_opening\(place\.opening_hours,\s*now\s*=\s*now\)[\s\S]*return\s+0\.35[\s\S]*return\s+0\.08[\s\S]*return\s+0\.15[\s\S]*return\s+0\.55/, "Open-now scoring must distinguish open, closing-soon, opening-soon, opening-later, closed, and unknown hours."],
    [/def\s+minutes_until_closing[\s\S]*start\s*==\s*0\s+and\s+end\s*==\s*24\s*\*\s*60[\s\S]*return\s+None/, "Open-now scoring must not treat 24-hour places as closing soon near midnight."],
    [/def\s+opening_ranges_for_weekday[\s\S]*weekdayDescriptions[\s\S]*WEEKDAY_NAMES[\s\S]*opening_ranges_from_text/, "Open-now scoring must parse only bounded weekday-description opening-hour data."],
    [/def\s+opening_ranges_from_text\(schedule:\s*str\)\s*->\s*list\[tuple\[int,\s*int\]\]:[\s\S]*open 24 hours[\s\S]*TIME_PATTERN/, "Opening-hour parsing must support common bounded schedule text without raw provider period blobs."],
    [/explicit_interests\s*=\s*set\(preferences\.interests\)[\s\S]*implicit_interests\s*=\s*set\(preferences\.implicit_interests\)\s*-\s*explicit_interests[\s\S]*interest_matches[\s\S]*implicit_matches/, "Preference scoring must use explicit interests before smaller implicit boosts."],
    [/signals\s*=\s*set\(place\.category_labels\)\.union\(place\.editorial_tags,\s*place\.best_for\)/, "Preference scoring must include best-for metadata signals."],
    [/budget_preference\s*==\s*["']free["'][\s\S]*PRICE_LEVEL_FREE[\s\S]*budget_preference\s*==\s*["']budget["'][\s\S]*PRICE_LEVEL_INEXPENSIVE/, "Preference scoring must include free and budget price-level boosts."],
    [/def\s+travel_pace_match_score\(place:\s*PlaceRecord,\s*preferences:\s*RankingPreferences\)\s*->\s*float:[\s\S]*preferences\.travel_pace[\s\S]*place\.estimated_visit_minutes[\s\S]*["']quick_stop["'][\s\S]*minutes\s*<=\s*60[\s\S]*["']half_day["'][\s\S]*60\s*<=\s*minutes\s*<=\s*180[\s\S]*["']full_day["'][\s\S]*minutes\s*>=\s*120/, "Ranking must match travel pace against estimated visit duration."],
    [/if\s+travel_pace_match_score\(place,\s*preferences\)\s*>\s*0:[\s\S]*score\s*\+=\s*0\.10/, "Preference scoring must boost matching travel pace without filtering unknown durations."],
    [/preferences\.accessibility_needs\s+and\s+place\.accessibility_notes[\s\S]*score\s*\+=\s*0\.10/, "Preference scoring must boost documented accessibility matches."],
    [/if\s+matches_food_restriction\(place,\s*preferences\):[\s\S]*score\s*\+=\s*0\.12/, "Preference scoring must boost explicit food-restriction metadata matches."],
    [/FOOD_RESTRICTION_ALIASES\s*=\s*\{[\s\S]*["']vegetarian["'][\s\S]*["']vegan["'][\s\S]*["']gluten_free["'][\s\S]*["']kosher["'][\s\S]*["']halal["'][\s\S]*\}/, "Food-restriction aliases must cover supported dietary preferences."],
    [/def\s+matches_food_restriction\(place:\s*PlaceRecord,\s*preferences:\s*RankingPreferences\)\s*->\s*bool:[\s\S]*preferences\.food_restrictions[\s\S]*place\.category_labels[\s\S]*place\.editorial_tags[\s\S]*place\.best_for[\s\S]*FOOD_RESTRICTION_ALIASES/, "Ranking must match food restrictions only against canonicalized explicit place metadata."],
    [/def\s+matches_avoided_category[\s\S]*canonical_signal[\s\S]*preferences\.avoided_categories[\s\S]*signals\.intersection\(avoided\)/, "Ranking must filter avoided categories using canonicalized signals."],
    [/LOW_QUALITY_RATING_THRESHOLD\s*=\s*3\.2[\s\S]*LOW_QUALITY_MIN_REVIEW_COUNT\s*=\s*20[\s\S]*HIDDEN_GEM_EXCEPTION_THRESHOLD\s*=\s*0\.65/, "Ranking must define conservative low-quality filtering thresholds."],
    [/def\s+is_low_quality_non_landmark\(place:\s*PlaceRecord\)\s*->\s*bool:[\s\S]*place\.rating\s+is\s+None[\s\S]*place\.rating\s*>=\s*LOW_QUALITY_RATING_THRESHOLD[\s\S]*place\.review_count\s*<\s*LOW_QUALITY_MIN_REVIEW_COUNT[\s\S]*IMPORTANT_TOURIST_CATEGORIES\.intersection\(place\.category_labels\)[\s\S]*place\.hidden_gem_score[\s\S]*HIDDEN_GEM_EXCEPTION_THRESHOLD/, "Ranking must filter established low-rated non-landmarks while preserving important landmarks and hidden gems."],
    [/def\s+has_weak_review_support\(place:\s*PlaceRecord\)\s*->\s*bool:[\s\S]*place\.review_count\s+is\s+None[\s\S]*place\.review_count\s*>=\s*LOW_REVIEW_COUNT_PENALTY_THRESHOLD[\s\S]*place\.hidden_gem_score[\s\S]*HIDDEN_GEM_EXCEPTION_THRESHOLD/, "Quality scoring must preserve hidden-gem exceptions for few-review penalties."],
    [/trending_score_7d/, "Popularity scoring must include recent trending engagement."],
    [/if\s+place\.business_status\s*==\s*["']CLOSED_PERMANENTLY["']:[\s\S]*continue/, "Ranking must exclude permanently closed places."],
    [/if\s+open_now_required\s+and\s+place\.business_status\s*==\s*["']CLOSED_TEMPORARILY["']:[\s\S]*continue/, "Ranking must exclude temporarily closed places from open-now requests."],
    [/if\s+is_low_quality_non_landmark\(place\):[\s\S]*continue/, "Ranking must exclude established low-rated non-landmarks."],
    [/if\s+matches_avoided_category\(place,\s*preferences\):[\s\S]*continue/, "Ranking must exclude avoided categories."],
    [/if\s+open_now_required\s+and\s+is_open_now\(place\.opening_hours\)\s+is\s+not\s+True:[\s\S]*continue/, "Ranking must require known-open status when open_now is requested."],
    [/if\s+min_rating\s+is\s+not\s+None:[\s\S]*place\.rating\s+is\s+None\s+or\s+place\.rating\s*<\s*min_rating[\s\S]*continue/, "Ranking must enforce min_rating filters."],
    [/components\s*=\s*\{[\s\S]*["']quality_score["'][\s\S]*["']tourist_relevance_score["'][\s\S]*["']distance_score["'][\s\S]*["']open_now_score["'][\s\S]*["']preference_match_score["'][\s\S]*["']travel_pace_match_score["'][\s\S]*["']food_restriction_match_score["'][\s\S]*["']popularity_score["'][\s\S]*["']novelty_score["'][\s\S]*["']diversity_score["'][\s\S]*\}/, "Ranking must expose all score components, including travel-pace and food-restriction matches for explanations."],
    [/quality_score["']\]\s*\*\s*0\.28[\s\S]*tourist_relevance_score["']\]\s*\*\s*0\.22[\s\S]*distance_score["']\]\s*\*\s*0\.14[\s\S]*open_now_score["']\]\s*\*\s*0\.10[\s\S]*preference_match_score["']\]\s*\*\s*0\.14[\s\S]*popularity_score["']\]\s*\*\s*0\.06[\s\S]*novelty_score["']\]\s*\*\s*0\.03[\s\S]*diversity_score["']\]\s*\*\s*0\.03/, "Ranking must preserve the deterministic weighted scoring formula."],
    [/score\s*=\s*round\(clamp\(base\),\s*4\)/, "Ranking must round base scores to stable precision."],
    [/scored\.sort\(key\s*=\s*lambda\s+item:\s*item\.score,\s*reverse\s*=\s*True\)/, "Ranking must sort candidates by descending score before diversity pass."],
    [/novelty\s*=\s*novelty_score\(item\.place,\s*seen_categories\)[\s\S]*diversity\s*=\s*0\.9\s+if\s+novelty\s*>\s*0\.5\s+else\s+0\.35/, "Ranking must apply a category diversity adjustment."],
    [/diversified\.sort\(key\s*=\s*lambda\s+item:\s*item\.score,\s*reverse\s*=\s*True\)[\s\S]*return\s+diversified\[:limit\]/, "Ranking must return only the requested limit after diversity scoring."]
  ]);

  return errors;
}

export function validateDiscoveryExplanationText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/record\.rating\s+and\s+record\.rating\s*>=\s*4\.5[\s\S]*parts\.append\(["']highly rated["']\)/, "Recommendation reasons must mention high ratings."],
    [/record\.distance_meters\s+is\s+not\s+None\s+and\s+record\.distance_meters\s*<=\s*800[\s\S]*parts\.append\(["']close to you["']\)/, "Recommendation reasons must mention nearby places."],
    [/is_open_now\(record\.opening_hours\)\s+is\s+True[\s\S]*parts\.append\(["']open now["']\)/, "Recommendation reasons must mention open-now status."],
    [/set\(record\.category_labels\)\.intersection\(interests\)[\s\S]*matches your interest in/, "Recommendation reasons must mention matched interests."],
    [/record\.photo_spot_score\s+and\s+record\.photo_spot_score\s*>=\s*0\.7[\s\S]*good for photos/, "Recommendation reasons must mention strong photo spots."],
    [/record\.rainy_day_friendly[\s\S]*works well on a rainy day/, "Recommendation reasons must mention rainy-day suitability."],
    [/def\s+recommendation_reason\([\s\S]*interests:\s*list\[str\][\s\S]*food_restrictions:\s*list\[str\]\s*\|\s*None\s*=\s*None[\s\S]*travel_pace:\s*str\s*\|\s*None\s*=\s*None/, "Recommendation reasons must receive food restrictions and travel pace separately from interests."],
    [/ranked\.components\.get\(["']travel_pace_match_score["'],\s*0\.0\)\s*>\s*0\s+and\s+travel_pace[\s\S]*travel_pace_label\(travel_pace\)[\s\S]*fits your[\s\S]*pace/, "Recommendation reasons must explain travel-pace matches."],
    [/def\s+travel_pace_label\(travel_pace:\s*str\)\s*->\s*str\s*\|\s*None:[\s\S]*["']quick_stop["'][\s\S]*["']quick stop["'][\s\S]*["']half_day["'][\s\S]*["']half-day["'][\s\S]*["']full_day["'][\s\S]*["']full-day["']/, "Recommendation travel-pace explanations must use user-facing labels."],
    [/ranked\.components\.get\(["']food_restriction_match_score["'],\s*0\.0\)\s*>\s*0[\s\S]*matched_food_restriction\(record,\s*food_restrictions\s+or\s+\[\]\)[\s\S]*fits your/, "Recommendation reasons must explain explicit food-restriction matches."],
    [/def\s+matched_food_restriction\(record,\s*food_restrictions:\s*list\[str\]\)\s*->\s*str\s*\|\s*None:[\s\S]*FOOD_RESTRICTION_ALIASES/, "Recommendation food explanations must use supported aliases and not general interests."],
    [/if\s+not\s+parts:[\s\S]*strong tourist relevance nearby/, "Recommendation reasons must include a fallback reason."],
    [/return\s+", "\.join\(parts\)\.capitalize\(\)\s*\+\s*["']\.["']/, "Recommendation reasons must be user-facing sentences."]
  ]);

  return errors;
}

export function validateDiscoveryServiceText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/DISCOVERY_CACHE_VERSION\s*=\s*["']v4["']/, "Discovery cache version must be bumped for report-sensitive ranking semantics."],
    [/MAX_DISCOVERY_CACHE_CHARS\s*=\s*1_000_000\b/, "Discovery Redis cache payloads must keep a 1 MB text cap."],
    [/filters_hash\s*=\s*sha256\([\s\S]*json\.dumps\(request\.filters\.model_dump\(mode\s*=\s*["']json["']\),\s*sort_keys\s*=\s*True\)/, "Discovery cache key must hash canonicalized filters."],
    [/audience_part\s*=\s*["']authenticated["']\s+if\s+user_id\s+else\s+["']guest["']/, "Discovery cache key must avoid user-derived identifiers while separating authenticated and guest cache audiences."],
    [/radius_meters\s*=\s*effective_radius_meters\(request\)/, "Discovery cache key must include the effective radius."],
    [/preferences_part\s*=\s*preferences_cache_token\(preferences\)[\s\S]*implicit_part\s*=\s*implicit_preferences_cache_token\(implicit_affinities\)/, "Discovery cache key must include explicit and implicit preference tokens."],
    [/report_signal_token:\s*str[\s\S]*f["']discovery:\{encode_geohash\(request\.latitude,\s*request\.longitude\)\}:[\s\S]*\{radius_meters\}:\{filters_hash\}:\{request\.language_code\}:\{DISCOVERY_CACHE_VERSION\}:[\s\S]*\{audience_part\}:\{preferences_part\}:\{implicit_part\}:\{report_signal_token\}/, "Discovery cache key must include location, radius, filters, language, audience, preferences, and report-signal versioning."],
    [/report_signal_token\s*=\s*await\s+self\.places_repository\.discovery_report_cache_token\(\)[\s\S]*self\.cache_key\([\s\S]*report_signal_token/, "Discovery cache reads must be keyed by current report-signal state."],
    [/response\s*=\s*DiscoveryNearbyResponse\.model_validate\(data\)[\s\S]*if\s+response\.stale:[\s\S]*await\s+cache_delete\(self\.redis,\s*cache_key\)[\s\S]*else:[\s\S]*return\s+response\.model_copy\(update\s*=\s*\{\s*["']source["']\s*:\s*["']cache["']\s*\}\)/, "Discovery cache reads must validate response shape, delete stale payloads, and mark cache source."],
    [/except\s+\(json\.JSONDecodeError,\s*ValidationError\):[\s\S]*await\s+cache_delete\(self\.redis,\s*cache_key\)/, "Discovery cache must delete invalid cached payloads."],
    [/async\s+def\s+cache_get\(redis:\s*Redis,\s*key:\s*str\)\s*->\s*str\s*\|\s*None:[\s\S]*value\s*=\s*await\s+redis\.get\(key\)[\s\S]*decoded\s*=\s*decode_cached_value\(value\)[\s\S]*if\s+value\s+is\s+not\s+None\s+and\s+decoded\s+is\s+None:[\s\S]*await\s+cache_delete\(redis,\s*key\)[\s\S]*return\s+decoded/, "Discovery cache must delete present but undecodable Redis payloads."],
    [/def\s+decode_cached_value\(value:\s*object\)\s*->\s*str\s*\|\s*None:[\s\S]*isinstance\(value,\s*str\)[\s\S]*if\s+not\s+value:[\s\S]*discovery_cache_payload_too_large\(value\)[\s\S]*isinstance\(value,\s*bytes\)[\s\S]*if\s+not\s+value:[\s\S]*discovery_cache_payload_too_large\(value\)[\s\S]*value\.decode\(["']utf-8["']\)/, "Discovery cache reads must reject empty or oversized cached strings and bytes before JSON parsing."],
    [/def\s+discovery_cache_payload_too_large\(value:\s*object\)\s*->\s*bool:[\s\S]*isinstance\(value,\s*\(str,\s*bytes\)\)[\s\S]*len\(value\)\s*>\s*MAX_DISCOVERY_CACHE_CHARS/, "Discovery cache payload size checks must cover strings and bytes."],
    [/RankingPreferences\([\s\S]*interests\s*=\s*preferences_row\.interests\s+if\s+preferences_row\s+else\s+\[\][\s\S]*budget_preference\s*=\s*request\.filters\.budget[\s\S]*walking_preference\s*=\s*["']nearby_only["'][\s\S]*travel_pace\s*=\s*preferences_row\.travel_pace\s+if\s+preferences_row\s+else\s+None[\s\S]*implicit_interests\s*=\s*\[affinity\.category\s+for\s+affinity\s+in\s+implicit_affinities\][\s\S]*avoided_categories\s*=\s*preferences_row\.avoided_categories[\s\S]*accessibility_needs\s*=\s*preferences_row\.accessibility_needs[\s\S]*food_restrictions\s*=\s*preferences_row\.food_restrictions/, "Discovery service must map user preferences and implicit affinities into ranking preferences."],
    [/query_limit\s*=\s*max\(request\.limit\s*\*\s*3,\s*30\)/, "Discovery service must over-fetch candidates before ranking."],
    [/db_categories\s*=\s*expanded_database_categories\(request\.filters\.categories\)/, "Discovery service must expand database categories before querying."],
    [/if\s+len\(records\)\s*<\s*request\.limit\s+or\s+records_have_stale_provider_data\(/, "Discovery service must refresh provider data when coverage is low or stale."],
    [/SearchNearbyPlacesInput\([\s\S]*latitude\s*=\s*request\.latitude[\s\S]*longitude\s*=\s*request\.longitude[\s\S]*radius_meters\s*=\s*radius_meters[\s\S]*included_types\s*=\s*included_google_types\(request\.filters\.categories\)[\s\S]*open_now\s*=\s*request\.filters\.open_now[\s\S]*max_results\s*=\s*min\(20,\s*max\(request\.limit,\s*10\)\)/, "Discovery service must call providers with bounded normalized search input."],
    [/finally:\s*\r?\n\s*await\s+close_search_provider\(provider\)/, "Discovery service must close provider clients through the fail-soft close helper."],
    [/async\s+def\s+close_search_provider\(provider:\s*PlacesSearchProvider\)\s*->\s*None:[\s\S]*try:\s*\r?\n\s*await\s+provider\.aclose\(\)[\s\S]*except\s+Exception\s+as\s+exc:[\s\S]*places_provider_close_failed[\s\S]*error_type\s*=\s*type\(exc\)\.__name__/, "Discovery service provider cleanup must log typed close failures without discarding paid results."],
    [/await\s+self\.places_repository\.upsert_external_places\(external\)[\s\S]*await\s+self\.places_repository\.session\.flush\(\)/, "Discovery service must flush provider-backed place writes before re-querying."],
    [/enqueue_missing_place_enrichment\(limit\s*=\s*min\(25,\s*len\(external\)\)\)/, "Discovery service must enqueue bounded AI enrichment for refreshed provider places."],
    [/except\s+ApiError\s+as\s+exc:[\s\S]*if\s+not\s+records:[\s\S]*raise\s+exc[\s\S]*provider_failed\s*=\s*True/, "Discovery service must fail only when provider fallback has no database records."],
    [/records\s*=\s*filter_records_by_budget\(records,\s*request\.filters\.budget\)[\s\S]*records\s*=\s*filter_records_by_tourist_attributes\(records,\s*request\.filters\.categories\)[\s\S]*ranked\s*=\s*rank_places\(/, "Discovery service must apply budget/tourist filters before ranking."],
    [/open_now_required\s*=\s*request\.filters\.open_now\s+is\s+True[\s\S]*min_rating\s*=\s*request\.filters\.min_rating[\s\S]*limit\s*=\s*request\.limit/, "Discovery service must pass request filters into ranking."],
    [/response\.score\s*=\s*item\.score[\s\S]*response\.reason\s*=\s*recommendation_reason\(\s*item,\s*preferences\.interests,\s*preferences\.food_restrictions,\s*preferences\.travel_pace,\s*\)/, "Discovery service must attach ranking score and recommendation reason to each result."],
    [/source\s*=\s*["']database_provider_refreshed["']\s+if\s+refreshed\s+else\s+["']database["']/, "Discovery service must report provider refresh source."],
    [/if\s+provider_data_written:[\s\S]*await\s+self\.places_repository\.session\.commit\(\)/, "Discovery service must commit provider writes before caching refreshed results."],
    [/if\s+not\s+provider_failed:[\s\S]*await\s+cache_setex\([\s\S]*response\.model_dump_json\(\)/, "Discovery service must cache only non-stale discovery responses."],
    [/async\s+def\s+cache_setex\([\s\S]*value:\s*str[\s\S]*discovery_cache_payload_too_large\(value\)[\s\S]*discovery_cache_set_skipped[\s\S]*return[\s\S]*await\s+redis\.setex\(key,\s*ttl_seconds,\s*value\)/, "Discovery cache writes must skip oversized payloads before writing Redis."],
    [/if\s+request\.filters\.walkable\s+is\s+True:[\s\S]*return\s+min\(request\.radius_meters,\s*1500\)/, "Discovery effective radius must cap walkable searches at 1500 meters."],
    [/payload\s*=\s*\{[\s\S]*["']travel_pace["']:\s*preferences\.travel_pace[\s\S]*\}/, "Discovery preference cache token must include travel pace."],
    [/return\s+sha256\(json\.dumps\(payload,\s*sort_keys\s*=\s*True\)\.encode\(["']utf-8["']\)\)\.hexdigest\(\)\[:12\]/, "Discovery preference tokens must hash canonicalized preference payloads."],
    [/return\s+sha256\(json\.dumps\(payload,\s*sort_keys\s*=\s*True\)\.encode\(["']utf-8["']\)\)\.hexdigest\(\)\[:12\]/, "Discovery implicit preference tokens must hash canonicalized affinity payloads."],
    [/if\s+request\.filters\.walkable\s+is\s+True:[\s\S]*return\s+min\(request\.radius_meters,\s*1500\)/, "Discovery service must use the same walkable cap for cache and provider queries."],
    [/TOURIST_ATTRIBUTE_FILTERS\s*=\s*\{[\s\S]*["']hidden_gems["'][\s\S]*["']photo_spots["'][\s\S]*["']family["'][\s\S]*["']rainy_day["'][\s\S]*["']romantic["'][\s\S]*["']short_visit["'][\s\S]*\}/, "Discovery service must support tourist attribute filters."],
    [/record\.hidden_gem_score[\s\S]*record\.photo_spot_score[\s\S]*record\.family_friendly[\s\S]*record\.rainy_day_friendly[\s\S]*["']romantic["'][\s\S]*estimated_visit_minutes/, "Discovery tourist attribute filtering must use enrichment and metadata signals."]
  ]);

  if (
    !appearsBefore(
      text,
      "await self.places_repository.session.commit()",
      "enqueue_missing_place_enrichment(limit=min(25, len(external)))"
    )
  ) {
    errors.push("Discovery service must enqueue AI enrichment only after provider writes commit.");
  }

  return errors;
}

export function validateDiscoverySchemasText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/MAX_DISCOVERY_CATEGORIES\s*=\s*12\b/, "Discovery filters must cap category count."],
    [/MAX_DISCOVERY_RESULTS\s*=\s*50\b/, "Discovery responses must cap result count."],
    [/DISCOVERY_COORDINATE_DECIMALS\s*=\s*5\b/, "Discovery coordinates must be rounded to 5 decimal places."],
    [/class\s+DiscoveryFilters\(StrictModel\):/, "Discovery filters must use StrictModel."],
    [/categories:\s*list\[str\]\s*=\s*Field\(default_factory\s*=\s*list,\s*max_length\s*=\s*MAX_DISCOVERY_CATEGORIES\)/, "Discovery filters must cap categories at schema boundary."],
    [/budget:\s*Literal\[\s*["']free["']\s*,\s*["']budget["']\s*,\s*["']mid_range["']\s*,\s*["']premium["']\s*\]\s*\|\s*None/, "Discovery filters must restrict budget values."],
    [/min_rating:\s*float\s*\|\s*None\s*=\s*Field\(default\s*=\s*None,\s*ge\s*=\s*0,\s*le\s*=\s*5,\s*allow_inf_nan\s*=\s*False\)/, "Discovery filters must reject invalid min_rating values."],
    [/@field_validator\(["']open_now["'],\s*["']walkable["']\)[\s\S]*def\s+normalize_inactive_boolean_filters\(cls,\s*value:\s*bool\s*\|\s*None\)\s*->\s*bool\s*\|\s*None:[\s\S]*return\s+True\s+if\s+value\s+is\s+True\s+else\s+None/, "Discovery filters must canonicalize inactive boolean filters."],
    [/slug\s*=\s*re\.sub\(r["']\[\^a-z0-9\]\+["'],\s*["']_["'],\s*category\.casefold\(\)\)\.strip\(["']_["']\)/, "Discovery categories must be slug-normalized."],
    [/if\s+len\(canonical\)\s*>\s*MAX_DISCOVERY_CATEGORIES:[\s\S]*raise\s+ValueError/, "Discovery categories must reject over-limit canonical values."],
    [/return\s+sorted\(canonical\)/, "Discovery categories must be sorted for stable cache signatures."],
    [/latitude:\s*float\s*=\s*Field\(ge\s*=\s*-90,\s*le\s*=\s*90,\s*allow_inf_nan\s*=\s*False\)/, "Discovery request latitude must reject out-of-range and non-finite values."],
    [/longitude:\s*float\s*=\s*Field\(ge\s*=\s*-180,\s*le\s*=\s*180,\s*allow_inf_nan\s*=\s*False\)/, "Discovery request longitude must reject out-of-range and non-finite values."],
    [/radius_meters:\s*int\s*=\s*Field\(default\s*=\s*2500,\s*ge\s*=\s*100,\s*le\s*=\s*50000\)/, "Discovery request radius must be bounded."],
    [/limit:\s*int\s*=\s*Field\(default\s*=\s*30,\s*ge\s*=\s*1,\s*le\s*=\s*50\)/, "Discovery request limit must be bounded."],
    [/return\s+normalize_anonymous_session_id_value\(value\)/, "Discovery request must normalize anonymous session ids."],
    [/return\s+normalize_language_code_value\(value\)/, "Discovery request must normalize language codes."],
    [/return\s+rounded_discovery_coordinate\(value\)/, "Discovery request must round coordinates through a shared helper."],
    [/results:\s*list\[PlaceSummaryResponse\]\s*=\s*Field\(max_length\s*=\s*MAX_DISCOVERY_RESULTS\)/, "Discovery response must cap result count."],
    [/source:\s*Literal\[\s*["']cache["']\s*,\s*["']database["']\s*,\s*["']database_provider_refreshed["']\s*\]/, "Discovery response source must be explicit."],
    [/return\s+round\(value,\s*DISCOVERY_COORDINATE_DECIMALS\)/, "Discovery coordinate helper must use configured precision."]
  ]);

  return errors;
}

export function validateMobileDiscoverySchemasText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+maxDiscoveryCacheLocationKeyLength\s*=\s*16\b/,
      "Mobile discovery cache location keys must be bounded to coarse coordinate length."
    ],
    [
      /const\s+maxDiscoveryCacheSignatureLength\s*=\s*4_000\b/,
      "Mobile discovery cache filter signatures must keep a bounded length."
    ],
    [
      /const\s+discoveryCacheLocationKeyPattern\s*=\s*\/\^-\?\\d\{1,2\}\\\.\\d\{3\},-\?\\d\{1,3\}\\\.\\d\{3\}\$\/;/,
      "Mobile discovery cache location keys must require three-decimal latitude and longitude strings."
    ],
    [
      /const\s+discoveryCacheLocationKeySchema\s*=\s*z[\s\S]*\.max\(maxDiscoveryCacheLocationKeyLength\)[\s\S]*\.regex\(discoveryCacheLocationKeyPattern\)[\s\S]*\.refine\(isDiscoveryCacheLocationKeyInRange\)/,
      "Mobile discovery cache location keys must be length-bounded, coarse, and range checked."
    ],
    [
      /location_key:\s*discoveryCacheLocationKeySchema/,
      "Mobile discovery cache schema must use the bounded coarse location key."
    ],
    [
      /filters_signature:\s*z\.string\(\)\.min\(1\)\.max\(maxDiscoveryCacheSignatureLength\)/,
      "Mobile discovery cache schema must bound filter signatures."
    ],
    [
      /function\s+isDiscoveryCacheLocationKeyInRange\(value:\s*string\)[\s\S]*const\s+\[latitude,\s*longitude\]\s*=\s*value\.split\(["'],["']\)\.map\(Number\)[\s\S]*Number\.isFinite\(latitude\)[\s\S]*Number\.isFinite\(longitude\)[\s\S]*latitude\s*>=\s*-90[\s\S]*latitude\s*<=\s*90[\s\S]*longitude\s*>=\s*-180[\s\S]*longitude\s*<=\s*180/,
      "Mobile discovery cache location keys must reject out-of-range coordinates."
    ]
  ]);

  return errors;
}

export function validatePlacesRepositoryDiscoveryText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/REPORT_SIGNAL_CACHE_TOKEN_SQL\s*=\s*["'][\s\S]*count\(\*\)\s+filter\s*\(\s*where\s+status\s*=\s*["']open["']\s*\)[\s\S]*max\(created_at\)[\s\S]*max\(resolved_at\)[\s\S]*from\s+place_reports/, "Place repository must derive discovery cache tokens from mutable report state."],
    [/@dataclass\(frozen=True\)[\s\S]*class\s+PlaceRecord:[\s\S]*moderation_status:\s*str[\s\S]*trending_score_7d:\s*float[\s\S]*open_report_count:\s*int\s*=\s*0[\s\S]*enrichment_reviewed_by_admin:\s*bool\s*=\s*False/, "Place records must expose unresolved report counts and admin-review state for ranking."],
    [/open_report_count\s*=\s*_int\(mapping\.get\(["']open_report_count["']\)\)\s+or\s+0/, "Place records must map missing open-report counts safely."],
    [/enrichment_reviewed_by_admin\s*=\s*mapping\.get\(["']enrichment_reviewed_by_admin["']\)\s+is\s+True/, "Place records must map admin-reviewed enrichment state safely."],
    [/async\s+def\s+discovery_report_cache_token\(self\)\s*->\s*str:[\s\S]*REPORT_SIGNAL_CACHE_TOKEN_SQL[\s\S]*reports:\{_int\(mapping\.get\(["']open_report_count["']\)\)\s+or\s+0\}[\s\S]*latest_report_created_at[\s\S]*latest_report_resolved_at/, "Place repository must expose a stable report-state token for discovery cache keys."]
  ]);

  const openReportSelects = text.match(/coalesce\(r\.open_report_count,\s*0\)::integer\s+as\s+open_report_count/g) ?? [];
  if (openReportSelects.length < 2) {
    errors.push("Place repository must expose open-report counts for detail and nearby discovery queries.");
  }
  const reviewedByAdminSelects = text.match(/coalesce\(e\.reviewed_by_admin,\s*false\)\s+as\s+enrichment_reviewed_by_admin/g) ?? [];
  if (reviewedByAdminSelects.length < 2) {
    errors.push("Place repository must expose admin-reviewed enrichment state for detail and nearby discovery queries.");
  }

  const openReportJoins = text.match(
    /left join\s*\(\s*select\s+place_id,\s*count\(\*\)::integer\s+as\s+open_report_count\s+from\s+place_reports\s+where\s+status\s*=\s*["']open["']\s+group\s+by\s+place_id\s*\)\s*r\s+on\s+r\.place_id\s*=\s*p\.id/g
  ) ?? [];
  if (openReportJoins.length < 2) {
    errors.push("Place repository must count only unresolved place reports for detail and nearby discovery queries.");
  }

  return errors;
}

export function validateMobileDiscoveryCacheText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/import\s+\{\s*ApiClientError\s*\}\s+from\s+["']@\/shared\/api\/errors["']/, "Mobile discovery cache policy must classify API client failures explicitly."],
    [/export\s+const\s+discoveryCacheKeyPrefix\s*=\s*["']last_discovery_response_v6["']/, "Mobile discovery cache prefix must be versioned for current report-sensitive ranking semantics."],
    [/export\s+const\s+discoveryCacheKeyPrefixes\s*=\s*\[[\s\S]*["']last_discovery_response_v3:["'][\s\S]*["']last_discovery_response_v4:["'][\s\S]*["']last_discovery_response_v5:["'][\s\S]*["']last_discovery_response_v6:["'][\s\S]*\]/, "Mobile discovery cache cleanup must include legacy and current discovery cache prefixes."],
    [/export\s+function\s+canUseCachedDiscovery\(error:\s*unknown\)[\s\S]*error\s+instanceof\s+ApiClientError[\s\S]*error\.status\s*===\s*0[\s\S]*error\.code\s*===\s*["']network_error["'][\s\S]*error\.code\s*===\s*["']request_timeout["'][\s\S]*error\.status\s*===\s*408[\s\S]*error\.status\s*===\s*429[\s\S]*error\.status\s*>=\s*500/, "Mobile discovery cache fallback must be limited to recoverable transport, timeout, rate-limit, and service failures while excluding local client validation errors."],
    [/export\s+function\s+clearDiscoveryResponseCaches\(\)[\s\S]*readLocalKeys\(\)\.forEach[\s\S]*key\.startsWith\(prefix\)[\s\S]*deleteLocalValue\(key\)/, "Mobile report flows must be able to clear cached discovery responses."]
  ]);

  return errors;
}

export function validateMobileLocationPermissionsText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/MAX_MANUAL_LOCATION_QUERY_LENGTH\s*=\s*120\b/, "Mobile manual location queries must be bounded."],
    [/LOCATION_COORDINATE_DECIMALS\s*=\s*5\b/, "Mobile location coordinates must be rounded to a stable privacy-aware precision."],
    [/export\s+type\s+CurrentLocationResult\s*=[\s\S]*status:\s*["']granted["'][\s\S]*coordinates:\s*Coordinates[\s\S]*status:\s*["']denied["'][\s\S]*status:\s*["']unavailable["']/, "Mobile current-location requests must distinguish granted, denied, and unavailable outcomes."],
    [/Location\.requestForegroundPermissionsAsync\(\)[\s\S]*permission\.status\s*!==\s*["']granted["'][\s\S]*return\s+\{\s*status:\s*["']denied["']\s*\}[\s\S]*Location\.getCurrentPositionAsync\(\{[\s\S]*accuracy:\s*Location\.Accuracy\.Balanced[\s\S]*coordinatesFromLocationCandidate\(location\.coords,\s*["']Near me["']\)[\s\S]*coordinates\s*\?\s*\{\s*status:\s*["']granted["'],\s*coordinates\s*\}\s*:\s*\{\s*status:\s*["']unavailable["']\s*\}[\s\S]*catch\s*\{[\s\S]*return\s+\{\s*status:\s*["']unavailable["']\s*\}/, "Mobile current-location requests must use foreground permission, balanced accuracy, and avoid reporting native failures as permission denial."],
    [/const\s+trimmedQuery\s*=\s*normalizeManualLocationQuery\(query\)[\s\S]*if\s*\(!trimmedQuery\)[\s\S]*return\s+null[\s\S]*Location\.geocodeAsync\(trimmedQuery\)[\s\S]*coordinatesFromLocationCandidate\(first,\s*trimmedQuery\)/, "Mobile manual geocoding must normalize bounded queries before provider calls."],
    [/const\s+normalizedQuery\s*=\s*query\.trim\(\)\.replace\(\/\\s\+\/g,\s*["']\s["']\)[\s\S]*!normalizedQuery[\s\S]*normalizedQuery\.length\s*>\s*MAX_MANUAL_LOCATION_QUERY_LENGTH[\s\S]*unsafeManualLocationQueryPattern\.test\(normalizedQuery\)[\s\S]*urlLikeManualLocationQueryPattern\.test\(normalizedQuery\)[\s\S]*!searchableManualLocationQueryPattern\.test\(normalizedQuery\)[\s\S]*return\s+normalizedQuery/, "Mobile manual location query normalization must trim, collapse whitespace, and reject unsafe or non-searchable input."],
    [/candidate\s*===\s*undefined[\s\S]*coordinateInRange\(candidate\.latitude,\s*-90,\s*90\)[\s\S]*coordinateInRange\(candidate\.longitude,\s*-180,\s*180\)[\s\S]*latitude:\s*roundLocationCoordinate\(candidate\.latitude\)[\s\S]*longitude:\s*roundLocationCoordinate\(candidate\.longitude\)[\s\S]*label:\s*normalizeLocationLabel\(label\)/, "Mobile geocoded coordinates must be finite, rounded, and labeled safely before use."],
    [/Number\.isFinite\(value\)\s*&&\s*value\s*>=\s*minimum\s*&&\s*value\s*<=\s*maximum/, "Mobile coordinate range checks must reject non-finite values."],
    [/return\s+Number\(value\.toFixed\(LOCATION_COORDINATE_DECIMALS\)\)/, "Mobile location coordinate rounding must use the configured precision."]
  ]);

  return errors;
}

export function validateMobileDiscoveryScreenText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/import\s+\{[\s\S]*canUseCachedDiscovery[\s\S]*discoveryCacheKeyPrefix[\s\S]*isDiscoveryCacheFresh[\s\S]*\}\s+from\s+["']\.\.\/discoveryCache["']/, "Mobile discovery screen must use the shared discovery cache policy and versioned prefix."],
    [/import\s+\{[\s\S]*discoveryFilterSignature[\s\S]*discoveryPreferenceSignature[\s\S]*\}\s+from\s+["']\.\.\/discovery\.keys["']/, "Mobile discovery screen must import preference-aware discovery key helpers."],
    [/import\s+\{\s*formatTextSnippet\s*\}\s+from\s+["']@\/shared\/utils\/formatTextSnippet["']/, "Mobile discovery screen must import the shared text snippet formatter for location labels."],
    [/userScopedCacheKey\(discoveryCacheKeyPrefix,\s*userId\)/, "Mobile discovery screen must scope the shared discovery cache prefix by user."],
    [/const\s+preferenceSignature\s*=\s*useMemo\([\s\S]*discoveryPreferenceSignature\(preferences\.data\)[\s\S]*\[preferences\.data\]/, "Mobile discovery screen must derive a stable preference signature from current preferences."],
    [/coordinates[\s\S]*\?\s*\{\s*coordinates,\s*filters,\s*languageCode,\s*preferenceSignature,\s*radiusMeters\s*\}[\s\S]*\[coordinates,\s*filters,\s*languageCode,\s*preferenceSignature,\s*radiusMeters\]/, "Mobile discovery screen must include preference signatures in discovery query inputs."],
    [/filtersSignature:\s*discoveryFilterSignature\([\s\S]*filters,[\s\S]*languageCode,[\s\S]*radiusMeters,[\s\S]*preferenceSignature[\s\S]*\)[\s\S]*\[coordinates,\s*filters,\s*languageCode,\s*preferenceSignature,\s*radiusMeters\]/, "Mobile discovery screen must include preference signatures in persisted discovery cache signatures."],
    [/const\s+usingCachedDiscovery\s*=\s*Boolean\([\s\S]*!discovery\.data[\s\S]*cached[\s\S]*discovery\.isLoading\s*\|\|\s*canUseCachedDiscovery\(discovery\.error\)[\s\S]*\)[\s\S]*const\s+data\s*=\s*discovery\.data\s*\?\?\s*\(usingCachedDiscovery\s*\?\s*cached\s*:\s*null\)[\s\S]*const\s+showingCachedData\s*=\s*usingCachedDiscovery/, "Mobile discovery screen must only show cached discovery while loading or after recoverable failures."],
    [/const\s+successKey\s*=\s*\[[\s\S]*discovery\.data\.source[\s\S]*discovery\.data\.stale[\s\S]*discovery\.data\.results\.length[\s\S]*\]\.join\(["']:["']\)[\s\S]*eventType:\s*["']discovery_success["'][\s\S]*metadata:\s*\{[\s\S]*source:\s*discovery\.data\.source[\s\S]*stale:\s*discovery\.data\.stale/, "Mobile discovery success analytics must include stale status and dedupe stale/non-stale responses separately."],
    [/const\s+failureKey\s*=\s*\[[\s\S]*coordinateCacheKey\(coordinates\),[\s\S]*discoveryFilterSignature\(filters,\s*languageCode,\s*radiusMeters,\s*preferenceSignature\)[\s\S]*\]\.join\(["']:["']\)[\s\S]*lastDiscoveryFailureKey\.current\s*=\s*failureKey[\s\S]*eventType:\s*["']discovery_failure["'][\s\S]*\[\s*cached,\s*coordinates,\s*discovery\.isError,\s*filters,\s*languageCode,\s*preferenceSignature,\s*radiusMeters\s*\]/, "Mobile discovery failure analytics must dedupe using the same coarse location and preference-aware discovery signature."],
    [/location_key:\s*discoveryCacheContext\.locationKey/, "Mobile discovery persisted cache must store the coarse location key instead of raw coordinates."],
    [/const\s+showingStaleData\s*=\s*Boolean\(data\?\.stale\)[\s\S]*\{showingStaleData\s*\?\s*\([\s\S]*Results may be stale\./, "Mobile discovery screen must show stale notices for live and cached stale discovery responses."],
    [/const\s+displayLocationLabel\s*=\s*formatTextSnippet\(coordinates\?\.label\)\s*\|\|\s*["']Choose a location["'][\s\S]*\{displayLocationLabel\}/, "Mobile discovery screen must format selected location labels before rendering."],
    [/const\s+cachedDiscoveryResult\s*=\s*useMemo\([\s\S]*readCachedDiscovery\(currentDiscoveryCacheKey,\s*discoveryCacheContext\)[\s\S]*const\s+cached\s*=\s*cachedDiscoveryResult\.response/, "Mobile discovery screen must read cached discovery through a bounded cache-result helper."],
    [/if\s*\(cachedDiscoveryResult\.cacheKeyToDelete\)\s*\{[\s\S]*deleteLocalValue\(cachedDiscoveryResult\.cacheKeyToDelete\)[\s\S]*setCacheVersion\(\(version\)\s*=>\s*version\s*\+\s*1\)/, "Mobile discovery screen must delete malformed or expired local discovery cache entries through the safe storage helper."],
    [/writeLocalString\(currentDiscoveryCacheKey,\s*serialized\)[\s\S]*setCacheVersion\(\(version\)\s*=>\s*version\s*\+\s*1\)/, "Mobile discovery screen must persist discovery cache entries through the safe storage helper."],
    [/type\s+CachedDiscoveryRead\s*=\s*\{[\s\S]*response:\s*DiscoveryResponse\s*\|\s*null[\s\S]*cacheKeyToDelete:\s*string\s*\|\s*null[\s\S]*function\s+readCachedDiscovery\([\s\S]*const\s+value\s*=\s*readLocalString\(cacheKey\)[\s\S]*parseLocalJsonCache\(value\)[\s\S]*cacheKeyToDelete:\s*cacheKey[\s\S]*isDiscoveryCacheFresh\(parsed\.cached_at\)[\s\S]*cacheKeyToDelete:\s*cacheKey[\s\S]*parsed\.location_key\s*!==\s*context\.locationKey[\s\S]*cacheKeyToDelete:\s*null[\s\S]*return\s+\{\s*response:\s*parsed\.response,\s*cacheKeyToDelete:\s*null\s*\}/, "Mobile discovery cache reads must use safe storage reads and delete malformed or expired payloads without deleting location/filter mismatches."],
    [/Find the best places around you\.[\s\S]*Location stays private and is used for distance and nearby search\.[\s\S]*const\s+locationResult\s*=\s*await\s+requestCurrentLocation\(\)[\s\S]*locationResult\.status\s*===\s*["']granted["'][\s\S]*setCoordinates\(locationResult\.coordinates\)[\s\S]*eventType:\s*["']location_permission_granted["'][\s\S]*locationResult\.status\s*===\s*["']denied["'][\s\S]*setPermissionDenied\(true\)[\s\S]*eventType:\s*["']location_permission_denied["'][\s\S]*eventType:\s*["']location_unavailable["'][\s\S]*Alert\.alert\(\s*["']Location unavailable["'],\s*["']Try again or search a nearby city or landmark\.["']\s*\)/, "Mobile discovery screen must explain location value, record denied analytics only for denied permissions, and record unavailable native location separately."],
    [/import\s+\{[\s\S]*isNetworkOffline[\s\S]*subscribeToNetworkStatus[\s\S]*\}\s+from\s+["']@\/shared\/utils\/networkStatus["'][\s\S]*subscribeToNetworkStatus\(\(state\)\s*=>\s*\{[\s\S]*setOffline\(isNetworkOffline\(state\)\)[\s\S]*\}\)/, "Mobile discovery screen must treat disconnected and unreachable NetInfo states as offline through the fail-soft network helper."],
    [/\{permissionDenied\s*\|\|\s*!coordinates\s*\?\s*\([\s\S]*maxLength=\{MAX_MANUAL_LOCATION_QUERY_LENGTH\}[\s\S]*geocodeLocation\(trimmedQuery\)[\s\S]*eventType:\s*["']manual_location_search["'][\s\S]*metadata:\s*\{\s*found:\s*Boolean\(location\)\s*\}[\s\S]*setCoordinates\(location\)/, "Mobile discovery screen must provide bounded manual location search fallback with analytics."]
  ]);

  return errors;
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

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
