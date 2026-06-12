#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateItineraryContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`itinerary_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("itinerary_contract_ok");
}

export function validateItineraryContract({ root }) {
  const files = {
    backendSavedRepository: resolve(
      root,
      "backend",
      "app",
      "modules",
      "saved",
      "saved_repository.py"
    ),
    backendSavedSchemas: resolve(root, "backend", "app", "modules", "saved", "saved_schemas.py"),
    backendSavedService: resolve(root, "backend", "app", "modules", "saved", "saved_service.py"),
    routePlanning: resolve(root, "mobile", "src", "modules", "saved", "routePlanning.ts"),
    savedCache: resolve(root, "mobile", "src", "modules", "saved", "savedCache.ts"),
    savedSchemas: resolve(root, "mobile", "src", "modules", "saved", "saved.schemas.ts"),
    savedMutations: resolve(
      root,
      "mobile",
      "src",
      "modules",
      "saved",
      "saved.mutations.ts"
    ),
    savedScreen: resolve(
      root,
      "mobile",
      "src",
      "modules",
      "saved",
      "screens",
      "SavedPlacesScreen.tsx"
    ),
    maps: resolve(root, "mobile", "src", "shared", "utils", "maps.ts")
  };
  const labels = {
    backendSavedRepository: "backend/app/modules/saved/saved_repository.py",
    backendSavedSchemas: "backend/app/modules/saved/saved_schemas.py",
    backendSavedService: "backend/app/modules/saved/saved_service.py",
    routePlanning: "mobile/src/modules/saved/routePlanning.ts",
    savedCache: "mobile/src/modules/saved/savedCache.ts",
    savedSchemas: "mobile/src/modules/saved/saved.schemas.ts",
    savedMutations: "mobile/src/modules/saved/saved.mutations.ts",
    savedScreen: "mobile/src/modules/saved/screens/SavedPlacesScreen.tsx",
    maps: "mobile/src/shared/utils/maps.ts"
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
    ...validateBackendSavedRepositoryText(readFileSync(files.backendSavedRepository, "utf8")),
    ...validateBackendSavedSchemasText(readFileSync(files.backendSavedSchemas, "utf8")),
    ...validateBackendSavedServiceText(readFileSync(files.backendSavedService, "utf8")),
    ...validateRoutePlanningText(readFileSync(files.routePlanning, "utf8")),
    ...validateSavedPlacesCacheText(readFileSync(files.savedCache, "utf8")),
    ...validateSavedPlacesSchemasText(readFileSync(files.savedSchemas, "utf8")),
    ...validateSavedPlaceMutationsText(readFileSync(files.savedMutations, "utf8")),
    ...validateSavedPlacesScreenText(readFileSync(files.savedScreen, "utf8")),
    ...validateMapsText(readFileSync(files.maps, "utf8"))
  ];
}

export function validateBackendSavedSchemasText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /COLLECTION_NAME_PATTERN\s*=\s*r["']\^\[a-z0-9\]\+\(_\[a-z0-9\]\+\)\*\$["']/,
      "Backend saved-place schemas must define the canonical collection-name pattern."
    ],
    [
      /class\s+SavePlaceRequest\(StrictModel\):[\s\S]*collection_name:\s*str\s*=\s*Field\([\s\S]*max_length\s*=\s*MAX_COLLECTION_NAME_LENGTH[\s\S]*pattern\s*=\s*COLLECTION_NAME_PATTERN[\s\S]*@field_validator\(["']collection_name["'],\s*mode\s*=\s*["']before["']\)/,
      "Backend save-place requests must normalize then enforce canonical collection names."
    ],
    [
      /class\s+SavedPlaceSummaryResponse\(PlaceSummaryResponse\):[\s\S]*collection_name:\s*str\s*=\s*Field\([\s\S]*min_length\s*=\s*1[\s\S]*max_length\s*=\s*MAX_COLLECTION_NAME_LENGTH[\s\S]*pattern\s*=\s*COLLECTION_NAME_PATTERN[\s\S]*\)/,
      "Backend saved-place responses must enforce canonical bounded collection names."
    ]
  ]);

  return errors;
}

export function validateBackendSavedRepositoryText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /from\s+app\.modules\.places\.places_repository\s+import\s+\([\s\S]*PlaceRecord[\s\S]*PlacesRepository[\s\S]*place_record_from_mapping[\s\S]*\)/,
      "Backend saved repository must reuse the shared PlaceRecord mapper for saved-place list responses."
    ],
    [
      /async\s+def\s+list_saved_place_records\([\s\S]*\)\s*->\s*list\[tuple\[PlaceRecord,\s*str\]\]:[\s\S]*saved_place_records_query\(user_id,\s*limit=limit\)[\s\S]*return\s+\[[\s\S]*place_record_from_mapping\(row\)[\s\S]*row\["collection_name"\][\s\S]*for\s+row\s+in\s+rows\.mappings\(\)\.all\(\)/,
      "Backend saved repository must expose joined saved PlaceRecord rows with collection names."
    ],
    [
      /def\s+saved_place_records_query\(user_id:\s*UUID,\s*\*,\s*limit:\s*int\):[\s\S]*select[\s\S]*s\.collection_name[\s\S]*p\.id as place_id[\s\S]*null::integer as distance_meters[\s\S]*coalesce\(t\.score_7d,\s*0\) as trending_score_7d[\s\S]*coalesce\(r\.open_report_count,\s*0\)::integer as open_report_count[\s\S]*coalesce\(e\.reviewed_by_admin,\s*false\) as enrichment_reviewed_by_admin[\s\S]*from saved_places s[\s\S]*join places p on p\.id = s\.place_id[\s\S]*left join place_enrichments e on e\.place_id = p\.id[\s\S]*left join place_trending_scores t on t\.place_id = p\.id[\s\S]*place_reports[\s\S]*s\.user_id = :user_id[\s\S]*p\.moderation_status = 'approved'[\s\S]*p\.business_status is distinct from 'CLOSED_PERMANENTLY'[\s\S]*order by s\.created_at desc[\s\S]*limit :limit[\s\S]*\.bindparams\(user_id=user_id,\s*limit=limit\)/,
      "Backend saved repository must fetch saved public PlaceRecord summaries with one joined, bounded query."
    ]
  ]);

  return errors;
}

export function validateBackendSavedServiceText(text) {
  const errors = [];
  const listSavedText =
    text.match(/async\s+def\s+list_saved\([\s\S]*?(?=\n    async\s+def\s+\w+\(|\nclass\s+\w+|\s*$)/)?.[0] ?? "";

  requireAllPatterns(errors, text, [
    [
      /async\s+def\s+list_saved\([\s\S]*saved_items\s*=\s*await\s+self\.repository\.list_saved_place_records\(user_id,\s*limit=limit\)[\s\S]*for\s+record,\s*collection_name\s+in\s+saved_items:[\s\S]*summary_response\(record\)[\s\S]*SavedPlaceSummaryResponse\([\s\S]*collection_name=collection_name/,
      "Backend saved listing must format summaries from joined saved PlaceRecord rows."
    ]
  ]);

  if (/get_place_by_id|list_saved_items/.test(listSavedText)) {
    errors.push("Backend saved listing must not perform per-place lookups after fetching saved rows.");
  }

  return errors;
}

export function validateRoutePlanningText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /googleMapsMultiStopDirectionsUrl[\s\S]*validMapPoint[\s\S]*type\s+MapPoint/,
      "Route planning must use shared map URL and coordinate validation helpers."
    ],
    [/export\s+const\s+MAX_ROUTE_STOPS\s*=\s*8\b/, "Route planning must cap itinerary stops at 8."],
    [
      /const\s+WALKING_METERS_PER_MINUTE\s*=\s*80\b/,
      "Route planning must use a conservative walking-time estimate."
    ],
    [
      /const\s+TRANSIT_METERS_PER_MINUTE\s*=\s*250\b[\s\S]*const\s+TRANSIT_BOARDING_BUFFER_MINUTES\s*=\s*8\b/,
      "Route planning must use a conservative transit-time estimate with boarding buffer."
    ],
    [
      /export\s+type\s+RouteEstimate[\s\S]*orderedPlaces:\s*T\[\][\s\S]*distanceMeters:\s*number[\s\S]*walkingMinutes:\s*number[\s\S]*transitMinutes:\s*number[\s\S]*closedCount:\s*number[\s\S]*limited:\s*boolean[\s\S]*directionsUrl:\s*string\s*\|\s*null[\s\S]*walkingDirectionsUrl:\s*string\s*\|\s*null[\s\S]*transitDirectionsUrl:\s*string\s*\|\s*null/,
      "Route estimates must expose ordered stops, distance, walking/transit time, closure count, limit state, and directions URLs."
    ],
    [
      /const\s+safeOrigin\s*=\s*validRoutePoint\(origin\)\s*\?\s*origin\s*:\s*null/,
      "Route estimates must validate the current-location origin before use."
    ],
    [
      /const\s+validPlaces\s*=\s*places\.filter\(validRoutePoint\)/,
      "Route estimates must drop invalid saved-place coordinates before ordering."
    ],
    [
      /const\s+orderedPlaces\s*=\s*orderRoute\(validPlaces,\s*safeOrigin,\s*MAX_ROUTE_STOPS\)/,
      "Route estimates must order valid stops before applying the stop cap."
    ],
    [
      /const\s+distanceMeters\s*=\s*totalRouteDistanceMeters\(orderedPlaces,\s*safeOrigin\)/,
      "Route estimates must include the current-location leg in distance estimates."
    ],
    [
      /const\s+walkingDirectionsUrl\s*=\s*googleMapsMultiStopDirectionsUrl\(orderedPlaces,\s*\{[\s\S]*origin:\s*safeOrigin,[\s\S]*travelMode:\s*["']walking["'][\s\S]*\}\)/,
      "Route estimates must build a walking Google Maps directions URL."
    ],
    [
      /const\s+transitDirectionsUrl\s*=\s*googleMapsMultiStopDirectionsUrl\(orderedPlaces,\s*\{[\s\S]*origin:\s*safeOrigin,[\s\S]*travelMode:\s*["']transit["'][\s\S]*\}\)/,
      "Route estimates must build a transit Google Maps directions URL."
    ],
    [
      /walkingMinutes:\s*estimatedTravelMinutes\(distanceMeters,\s*WALKING_METERS_PER_MINUTE\)/,
      "Route estimates must round walking time through the shared travel-time helper."
    ],
    [
      /transitMinutes:\s*estimatedTravelMinutes\([\s\S]*distanceMeters,[\s\S]*TRANSIT_METERS_PER_MINUTE,[\s\S]*TRANSIT_BOARDING_BUFFER_MINUTES[\s\S]*\)/,
      "Route estimates must include a conservative transit-time estimate."
    ],
    [
      /closedCount:\s*orderedPlaces\.filter\(\(place\)\s*=>\s*place\.is_open_now\s*===\s*false\)\.length/,
      "Route estimates must count stops that may be closed now."
    ],
    [
      /limited:\s*validPlaces\.length\s*>\s*MAX_ROUTE_STOPS/,
      "Route estimates must flag when valid saved places exceed the route stop cap."
    ],
    [
      /directionsUrl:\s*walkingDirectionsUrl,[\s\S]*walkingDirectionsUrl,[\s\S]*transitDirectionsUrl/,
      "Route estimates must expose walking and transit URLs while keeping walking as the default directions URL."
    ],
    [/if\s*\(maxStops\s*<=\s*0\)[\s\S]*return\s+\[\]/, "Route ordering must return no stops for non-positive caps."],
    [
      /const\s+remaining\s*=\s*places\.filter\(validRoutePoint\)[\s\S]*let\s+current:\s*RoutePoint\s*\|\s*undefined\s*=\s*validRoutePoint\(origin\)\s*\?\s*origin\s*:\s*undefined/,
      "Route ordering must validate candidate stops and optional origin."
    ],
    [
      /if\s*\(!current\)[\s\S]*const\s+first\s*=\s*remaining\.shift\(\)[\s\S]*ordered\.push\(first\)[\s\S]*current\s*=\s*first/,
      "Route ordering must use the first valid stop as a fallback origin."
    ],
    [
      /haversineMeters\([\s\S]*current\.latitude[\s\S]*current\.longitude[\s\S]*candidate\.latitude[\s\S]*candidate\.longitude[\s\S]*\)[\s\S]*nearestIndex\s*=\s*index[\s\S]*remaining\.splice\(nearestIndex,\s*1\)/,
      "Route ordering must choose the nearest next stop deterministically."
    ],
    [
      /validRoutePoint\(origin\)\s*&&\s*safePlaces\[0\][\s\S]*haversineMeters\([\s\S]*origin\.latitude[\s\S]*origin\.longitude[\s\S]*safePlaces\[0\]\.latitude[\s\S]*safePlaces\[0\]\.longitude/,
      "Route distance must include the origin-to-first-stop leg."
    ],
    [
      /safePlaces\.slice\(1\)\.reduce\([\s\S]*const\s+previous\s*=\s*safePlaces\[index\][\s\S]*haversineMeters\(previous\.latitude,\s*previous\.longitude,\s*place\.latitude,\s*place\.longitude\)/,
      "Route distance must sum each ordered stop-to-stop leg."
    ],
    [
      /return\s+validMapPoint\(point\)/,
      "Route coordinate validation must delegate to the shared map-point guard."
    ],
    [
      /export\s+function\s+estimatedTravelMinutes\([\s\S]*distanceMeters:\s*number,[\s\S]*metersPerMinute:\s*number,[\s\S]*bufferMinutes\s*=\s*0[\s\S]*distanceMeters\s*<=\s*0[\s\S]*!Number\.isFinite\(distanceMeters\)[\s\S]*metersPerMinute\s*<=\s*0[\s\S]*!Number\.isFinite\(metersPerMinute\)[\s\S]*bufferMinutes\s*<\s*0[\s\S]*!Number\.isFinite\(bufferMinutes\)[\s\S]*return\s+0[\s\S]*Math\.ceil\(distanceMeters\s*\/\s*metersPerMinute\)\s*\+\s*Math\.ceil\(bufferMinutes\)/,
      "Route travel-time estimates must reject invalid speeds and buffers and apply optional buffers deterministically."
    ]
  ]);

  return errors;
}

export function validateSavedPlacesCacheText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{\s*ApiClientError\s*\}\s+from\s+["']@\/shared\/api\/errors["']/,
      "Saved places cache fallback must use the shared API error type."
    ],
    [
      /import\s+\{\s*userScopedCacheKey\s*\}\s+from\s+["']@\/shared\/storage\/cacheKeys["']/,
      "Saved places cache keys must use the shared user-scoped cache-key helper."
    ],
    [
      /export\s+const\s+SAVED_PLACES_CACHE_MAX_AGE_MS\s*=\s*7\s*\*\s*24\s*\*\s*60\s*\*\s*60\s*\*\s*1000/,
      "Saved places cache must expire after 7 days."
    ],
    [
      /export\s+const\s+savedCacheKeyPrefix\s*=\s*["']saved_places_cache_v2["'][\s\S]*export\s+function\s+savedPlacesCacheKey\(userId:\s*unknown\)[\s\S]*return\s+userScopedCacheKey\(savedCacheKeyPrefix,\s*userId\)/,
      "Saved places cache keys must be shared by saved screens and saved mutations."
    ],
    [
      /export\s+function\s+canUseCachedSavedPlaces\(error:\s*unknown\)[\s\S]*error\s+instanceof\s+ApiClientError[\s\S]*error\.status\s*===\s*0[\s\S]*error\.code\s*===\s*["']network_error["'][\s\S]*error\.code\s*===\s*["']request_timeout["'][\s\S]*error\.status\s*===\s*408[\s\S]*error\.status\s*===\s*429[\s\S]*error\.status\s*>=\s*500/,
      "Saved places cache fallback must be limited to recoverable transport and service failures while excluding local client validation errors."
    ],
    [
      /Number\.isInteger\(cachedAt\)[\s\S]*cachedAt\s*>=\s*0[\s\S]*cachedAt\s*<=\s*nowMs[\s\S]*nowMs\s*-\s*cachedAt\s*<=\s*SAVED_PLACES_CACHE_MAX_AGE_MS/,
      "Saved places cache freshness must reject invalid, future, and expired timestamps."
    ]
  ]);

  return errors;
}

export function validateSavedPlacesSchemasText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /export\s+const\s+savedPlacesCacheSchema\s*=\s*z\.object\(\{[\s\S]*user_id:\s*z\.string\(\)\.uuid\(\)[\s\S]*cached_at:\s*z\.number\(\)\.int\(\)\.nonnegative\(\)[\s\S]*saved_places:\s*savedPlacesSchema[\s\S]*\}\)\.strict\(\)/,
      "Saved places cache schema must include the active user id with strict cache payload validation."
    ]
  ]);

  return errors;
}

export function validateSavedPlaceMutationsText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{\s*useAuthStore\s*\}\s+from\s+["']@\/modules\/auth\/auth\.store["']/,
      "Saved-place mutations must read the current user before cache eviction."
    ],
    [
      /import\s+\{\s*deleteLocalValue\s*\}\s+from\s+["']@\/shared\/storage\/localStorage["']/,
      "Saved-place mutations must evict persisted saved-place caches through the safe storage helper."
    ],
    [
      /import\s+\{\s*savedPlacesCacheKey\s*\}\s+from\s+["']\.\/savedCache["']/,
      "Saved-place mutations must use the shared saved-place cache key."
    ],
    [
      /import\s+\{\s*userSavedPlacesQueryKey\s*\}\s+from\s+["']\.\/saved\.queries["']/,
      "Saved-place mutations must invalidate the user-scoped saved-place query key."
    ],
    [
      /const\s+userId\s*=\s*useAuthStore\(\(state\)\s*=>\s*state\.user\?\.id\s*\?\?\s*null\)[\s\S]*mutationFn:\s*\(input:\s*SavePlaceInput\)[\s\S]*onSuccess:\s*\(\)\s*=>\s*\{[\s\S]*evictSavedPlacesCache\(userId\)[\s\S]*queryClient\.invalidateQueries\(\{\s*queryKey:\s*userSavedPlacesQueryKey\(userId\)\s*\}\)/,
      "Save-place mutations must evict the current user's persisted saved cache before invalidating saved-place queries."
    ],
    [
      /const\s+userId\s*=\s*useAuthStore\(\(state\)\s*=>\s*state\.user\?\.id\s*\?\?\s*null\)[\s\S]*mutationFn:\s*\(input:\s*UnsavePlaceInput\)[\s\S]*onSuccess:\s*\(\)\s*=>\s*\{[\s\S]*evictSavedPlacesCache\(userId\)[\s\S]*queryClient\.invalidateQueries\(\{\s*queryKey:\s*userSavedPlacesQueryKey\(userId\)\s*\}\)/,
      "Unsave-place mutations must evict the current user's persisted saved cache before invalidating saved-place queries."
    ],
    [
      /function\s+evictSavedPlacesCache\(userId:\s*string\s*\|\s*null\)[\s\S]*const\s+cacheKey\s*=\s*savedPlacesCacheKey\(userId\)[\s\S]*if\s*\(cacheKey\)\s*\{[\s\S]*deleteLocalValue\(cacheKey\)/,
      "Saved-place cache eviction must tolerate missing users and delete only the shared user-scoped cache key."
    ]
  ]);

  return errors;
}

export function validateSavedPlacesScreenText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{[\s\S]*canUseCachedSavedPlaces,[\s\S]*isSavedPlacesCacheFresh,[\s\S]*savedPlacesCacheKey[\s\S]*\}\s+from\s+["']\.\.\/savedCache["']/,
      "Saved places screen must use the shared saved-cache policy."
    ],
    [
      /import\s+\{\s*safeUuidValue\s*\}\s+from\s+["']@\/shared\/api\/path["']/,
      "Saved places screen must normalize the active user id before cache reads and writes."
    ],
    [
      /const\s+cacheUserId\s*=\s*safeUuidValue\(userId\)[\s\S]*const\s+cacheKey\s*=\s*savedPlacesCacheKey\(cacheUserId\)/,
      "Saved places screen must use the shared saved-place cache key."
    ],
    [
      /readCachedSavedPlaces\(cacheKey,\s*cacheUserId\)/,
      "Saved places screen must pass the active user id into saved-cache reads."
    ],
    [
      /const\s+usingCachedSavedPlaces\s*=\s*Boolean\([\s\S]*!saved\.data[\s\S]*cachedSavedPlaces[\s\S]*saved\.isLoading\s*\|\|\s*canUseCachedSavedPlaces\(saved\.error\)[\s\S]*\)[\s\S]*const\s+data\s*=\s*saved\.data\s*\?\?\s*\(usingCachedSavedPlaces\s*\?\s*cachedSavedPlaces\s*:\s*null\)[\s\S]*const\s+showingCachedData\s*=\s*usingCachedSavedPlaces/,
      "Saved places screen must only show cached saved data while refreshing or after recoverable errors."
    ],
    [
      /Showing saved places from this device\./,
      "Saved places screen must label cached offline saved data."
    ],
    [
      /import\s+\{[\s\S]*deleteLocalValue,[\s\S]*readLocalString,[\s\S]*writeLocalString[\s\S]*\}\s+from\s+["']@\/shared\/storage\/localStorage["']/,
      "Saved places screen must import safe local-storage helpers."
    ],
    [
      /writeLocalString\(cacheKey,\s*serialized\)/,
      "Saved places screen must persist saved-place cache entries through the safe storage helper."
    ],
    [
      /user_id:\s*cacheUserId/,
      "Saved places screen must persist the active user id inside saved-place cache payloads."
    ],
    [
      /deleteLocalValue\(cachedSavedPlacesResult\.cacheKeyToDelete\)/,
      "Saved places screen must delete malformed saved-place cache entries through the safe storage helper."
    ],
    [
      /function\s+readCachedSavedPlaces\(cacheKey:\s*string,\s*userId:\s*string\):\s*CachedSavedPlacesRead\s*\{[\s\S]*const\s+value\s*=\s*readLocalString\(cacheKey\)[\s\S]*parseLocalJsonCache\(value\)[\s\S]*savedPlacesCacheSchema\.parse\(parsedJson\)[\s\S]*isSavedPlacesCacheFresh\(parsed\.cached_at\)/,
      "Saved places screen must read saved-place cache entries through the safe storage helper."
    ],
    [
      /if\s*\(\s*parsed\.user_id\s*!==\s*userId\s*\)\s*\{[\s\S]*return\s+\{\s*savedPlaces:\s*null,\s*cacheKeyToDelete:\s*cacheKey\s*\}/,
      "Saved places screen must reject cached saved-place entries whose user id does not match the active user."
    ],
    [
      /import\s+\{\s*createRouteEstimate,\s*MAX_ROUTE_STOPS\s*\}\s+from\s+["']\.\.\/routePlanning["']/,
      "Saved places must use the shared route-planning helpers."
    ],
    [
      /const\s+routeResults\s*=\s*useMemo\(\(\)\s*=>\s*uniqueRoutePlaces\(filteredResults\),\s*\[filteredResults\]\)/,
      "Saved places must deduplicate stops before route planning."
    ],
    [
      /routeResults\.length\s*>=\s*2[\s\S]*label=["']Plan route["'][\s\S]*openRoute\(routeResults,\s*coordinates\)/,
      "Saved places must only offer route planning when at least two stops are available."
    ],
    [
      /function\s+uniqueRoutePlaces[\s\S]*const\s+seen\s*=\s*new\s+Set<string>\(\)[\s\S]*seen\.has\(place\.place_id\)[\s\S]*seen\.add\(place\.place_id\)/,
      "Saved route planning must deduplicate repeated saved collections by place id."
    ],
    [
      /const\s+estimate\s*=\s*createRouteEstimate\(places,\s*origin\)[\s\S]*if\s*\(!estimate\.directionsUrl\)[\s\S]*["']Route unavailable["'][\s\S]*valid coordinates/,
      "Saved route planning must fail clearly when no valid directions URL can be built."
    ],
    [
      /estimate\.limited[\s\S]*nearest\s+\$\{MAX_ROUTE_STOPS\}\s+saved places[\s\S]*estimate\.closedCount\s*>\s*0[\s\S]*may be closed right now/,
      "Saved route planning must warn about stop limits and closed saved places."
    ],
    [
      /formatDistance\(estimate\.distanceMeters\)[\s\S]*formatTravelMinutes\(estimate\.walkingMinutes\)[\s\S]*formatTravelMinutes\(estimate\.transitMinutes\)[\s\S]*Alert\.alert\(["']Route estimate["']/,
      "Saved route planning must show distance plus walking and transit estimates before opening maps."
    ],
    [
      /text:\s*["']Open Walking["'][\s\S]*openRouteDirections\(estimate\.walkingDirectionsUrl,\s*\{[\s\S]*route_place_count:\s*estimate\.orderedPlaces\.length[\s\S]*limited:\s*estimate\.limited[\s\S]*closed_count:\s*estimate\.closedCount,[\s\S]*route_travel_mode:\s*["']walking["']/,
      "Saved route planning must pass bounded walking-route metadata when opening maps."
    ],
    [
      /text:\s*["']Open Transit["'][\s\S]*openRouteDirections\(estimate\.transitDirectionsUrl,\s*\{[\s\S]*route_place_count:\s*estimate\.orderedPlaces\.length[\s\S]*limited:\s*estimate\.limited[\s\S]*closed_count:\s*estimate\.closedCount,[\s\S]*route_travel_mode:\s*["']transit["']/,
      "Saved route planning must pass bounded transit-route metadata when opening maps."
    ],
    [
      /await\s+openNativeUrl\(directionsUrl,\s*["']maps["']\)[\s\S]*recordPlaceEvent\(\{\s*eventType:\s*["']route_directions_opened["'],\s*metadata\s*\}\)/,
      "Saved route planning must open directions through the safe native URL helper and track successful route directions opens."
    ],
    [
      /const\s+MAX_ROUTE_TRAVEL_MINUTES_DISPLAY\s*=\s*24\s*\*\s*60\b/,
      "Saved route planning must cap displayed travel-time estimates."
    ],
    [
      /function\s+formatTravelMinutes\(minutes:\s*number\)[\s\S]*!Number\.isFinite\(minutes\)[\s\S]*!Number\.isInteger\(minutes\)[\s\S]*minutes\s*<=\s*0[\s\S]*return\s+["']unavailable["']/,
      "Saved route planning must not render invalid travel-time estimates."
    ],
    [
      /minutes\s*>\s*MAX_ROUTE_TRAVEL_MINUTES_DISPLAY[\s\S]*return\s+["']over 24 hr["']/,
      "Saved route planning must cap oversized travel-time labels."
    ],
    [
      /function\s+formatTravelMinutes[\s\S]*if\s*\(minutes\s*<\s*60\)[\s\S]*about \$\{minutes\} min[\s\S]*const\s+hours\s*=\s*Math\.floor\(minutes\s*\/\s*60\)[\s\S]*const\s+remainingMinutes\s*=\s*minutes\s*%\s*60[\s\S]*about \$\{hours\} hr/,
      "Saved route planning must format short and long travel estimates."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{styles\.collection\}>[\s\S]*formatCollectionName\(item\.collection_name\)/,
      "Saved places screen must bound saved collection row labels."
    ],
    [
      /<Text\s+numberOfLines=\{1\}[\s\S]*style=\{\[styles\.collectionTabLabel,[\s\S]*\{label\}\s+\{count\}/,
      "Saved places screen must bound collection tab labels."
    ]
  ]);

  return errors;
}

export function validateMapsText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /export\s+const\s+MAX_GOOGLE_MAPS_ROUTE_POINTS\s*=\s*10\b/,
      "Google Maps directions URLs must cap route points at the supported limit."
    ],
    [
      /const\s+GOOGLE_MAPS_COORDINATE_DECIMALS\s*=\s*6\b/,
      "Google Maps directions URLs must round coordinates to stable precision."
    ],
    [
      /Number\.isFinite\(point\.latitude\)[\s\S]*Number\.isFinite\(point\.longitude\)[\s\S]*point\.latitude\s*>=\s*-90[\s\S]*point\.latitude\s*<=\s*90[\s\S]*point\.longitude\s*>=\s*-180[\s\S]*point\.longitude\s*<=\s*180/,
      "Map-point validation must reject non-finite and out-of-range coordinates."
    ],
    [
      /if\s*\(!validMapPoint\(destination\)\)[\s\S]*return\s+null[\s\S]*return\s+googleMapsMultiStopDirectionsUrl\(\[destination\],\s*options\)/,
      "Single-stop directions URLs must reject invalid destinations and delegate to the multi-stop builder."
    ],
    [
      /const\s+validPoints\s*=\s*boundedRoutePoints\(points\.filter\(validMapPoint\)\)[\s\S]*const\s+destination\s*=\s*validPoints\.at\(-1\)[\s\S]*if\s*\(!destination\)[\s\S]*return\s+null/,
      "Multi-stop directions URLs must drop invalid points and require a destination."
    ],
    [
      /new\s+URLSearchParams\(\{[\s\S]*api:\s*["']1["'][\s\S]*destination:\s*coordinatePair\(destination\)[\s\S]*travelmode:\s*options\.travelMode\s*\?\?\s*["']walking["']/,
      "Multi-stop directions URLs must build Google Maps URLs with walking as the default travel mode."
    ],
    [
      /if\s*\(validMapPoint\(options\.origin\)\)[\s\S]*params\.set\(["']origin["'],\s*coordinatePair\(options\.origin\)\)/,
      "Multi-stop directions URLs must include only valid origins."
    ],
    [
      /const\s+waypoints\s*=\s*validPoints\.slice\(0,\s*-1\)\.map\(coordinatePair\)\.join\(["']\|["']\)[\s\S]*params\.set\(["']waypoints["'],\s*waypoints\)/,
      "Multi-stop directions URLs must encode intermediate stops as waypoints."
    ],
    [
      /return\s+`https:\/\/www\.google\.com\/maps\/dir\/\?\$\{params\.toString\(\)\}`/,
      "Multi-stop directions URLs must use the canonical Google Maps directions endpoint."
    ],
    [
      /return\s+\[\.\.\.points\.slice\(0,\s*MAX_GOOGLE_MAPS_ROUTE_POINTS\s*-\s*1\),\s*destination\]/,
      "Route point bounding must preserve the final destination."
    ],
    [
      /Number\(value\.toFixed\(GOOGLE_MAPS_COORDINATE_DECIMALS\)\)[\s\S]*Object\.is\(rounded,\s*-0\)\s*\?\s*0\s*:\s*rounded/,
      "Coordinate formatting must round deterministically and avoid negative zero."
    ]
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

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
