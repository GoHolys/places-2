import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateBackendSavedRepositoryText,
  validateBackendSavedSchemasText,
  validateBackendSavedServiceText,
  validateItineraryContract,
  validateMapsText,
  validateRoutePlanningText,
  validateSavedPlaceMutationsText,
  validateSavedPlacesCacheText,
  validateSavedPlacesSchemasText,
  validateSavedPlacesScreenText
} from "./validate-itinerary-contract.mjs";

test("accepts the Smart Itinerary Lite contract", () => {
  assert.deepEqual(validateItineraryContract({ root: fixtureRoot() }), []);
});

test("rejects weakened route estimate bounds and warnings", () => {
  const errors = validateRoutePlanningText(
    sourceText("mobile/src/modules/saved/routePlanning.ts")
      .replace("export const MAX_ROUTE_STOPS = 8;", "export const MAX_ROUTE_STOPS = 80;")
      .replace("const validPlaces = places.filter(validRoutePoint);", "const validPlaces = [...places];")
      .replace(
        "closedCount: orderedPlaces.filter((place) => place.is_open_now === false).length,",
        "closedCount: 0,"
      )
      .replace("limited: validPlaces.length > MAX_ROUTE_STOPS,", "limited: false,")
  );

  assert.deepEqual(errors, [
    "Route planning must cap itinerary stops at 8.",
    "Route estimates must drop invalid saved-place coordinates before ordering.",
    "Route estimates must count stops that may be closed now.",
    "Route estimates must flag when valid saved places exceed the route stop cap."
  ]);
});

test("rejects weakened route ordering and directions URL creation", () => {
  const errors = validateRoutePlanningText(
    sourceText("mobile/src/modules/saved/routePlanning.ts")
      .replace(
        "const orderedPlaces = orderRoute(validPlaces, safeOrigin, MAX_ROUTE_STOPS);",
        "const orderedPlaces = validPlaces.slice(0, MAX_ROUTE_STOPS);"
      )
      .replace("directionsUrl: walkingDirectionsUrl,", "directionsUrl: null,")
      .replace("const [next] = remaining.splice(nearestIndex, 1);", "const [next] = remaining.splice(0, 1);")
  );

  assert.deepEqual(errors, [
    "Route estimates must order valid stops before applying the stop cap.",
    "Route estimates must expose walking and transit URLs while keeping walking as the default directions URL.",
    "Route ordering must choose the nearest next stop deterministically."
  ]);
});

test("rejects weakened route travel-time input bounds", () => {
  const errors = validateRoutePlanningText(
    sourceText("mobile/src/modules/saved/routePlanning.ts")
      .replace("!Number.isFinite(metersPerMinute) ||\n    ", "")
      .replace("bufferMinutes < 0 ||\n    !Number.isFinite(bufferMinutes)", "false")
      .replace("Math.ceil(distanceMeters / metersPerMinute) + Math.ceil(bufferMinutes)", "Math.ceil(distanceMeters / metersPerMinute) + bufferMinutes")
  );

  assert.deepEqual(errors, [
    "Route travel-time estimates must reject invalid speeds and buffers and apply optional buffers deterministically."
  ]);
});

test("rejects weakened saved places route UI flow", () => {
  const errors = validateSavedPlacesScreenText(
    sourceText("mobile/src/modules/saved/screens/SavedPlacesScreen.tsx")
      .replace("routeResults.length >= 2", "routeResults.length >= 1")
      .replace("const seen = new Set<string>();", "const seen = null;")
      .replace("estimate.closedCount > 0", "false")
      .replace("void recordPlaceEvent({ eventType: \"route_directions_opened\", metadata });", "")
  );

  assert.deepEqual(errors, [
    "Saved places must only offer route planning when at least two stops are available.",
    "Saved route planning must deduplicate repeated saved collections by place id.",
    "Saved route planning must warn about stop limits and closed saved places.",
    "Saved route planning must open directions through the safe native URL helper and track successful route directions opens."
  ]);
});

test("rejects backend saved schemas without canonical response collection names", () => {
  const errors = validateBackendSavedSchemasText(
    sourceText("backend/app/modules/saved/saved_schemas.py")
      .replace("COLLECTION_NAME_PATTERN = r\"^[a-z0-9]+(_[a-z0-9]+)*$\"\n", "")
      .replace("        pattern=COLLECTION_NAME_PATTERN,\n", "")
      .replace(
        "    collection_name: str = Field(\n" +
          "        min_length=1,\n" +
          "        max_length=MAX_COLLECTION_NAME_LENGTH,\n" +
          "        pattern=COLLECTION_NAME_PATTERN,\n" +
          "    )\n",
        "    collection_name: str\n"
      )
  );

  assert.deepEqual(errors, [
    "Backend saved-place schemas must define the canonical collection-name pattern.",
    "Backend save-place requests must normalize then enforce canonical collection names.",
    "Backend saved-place responses must enforce canonical bounded collection names."
  ]);
});

test("rejects saved repository without joined public place record reads", () => {
  const errors = validateBackendSavedRepositoryText(
    sourceText("backend/app/modules/saved/saved_repository.py")
      .replaceAll("list_saved_place_records", "list_saved_items")
      .replace("def saved_place_records_query", "def saved_place_ids_query")
  );

  assert.deepEqual(errors, [
    "Backend saved repository must expose joined saved PlaceRecord rows with collection names.",
    "Backend saved repository must fetch saved public PlaceRecord summaries with one joined, bounded query."
  ]);
});

test("rejects saved repository queries that do not filter public places before limits", () => {
  const errors = validateBackendSavedRepositoryText(
    sourceText("backend/app/modules/saved/saved_repository.py")
      .replace("join places p on p.id = s.place_id", "left join places p on p.id = s.place_id")
      .replace("          and p.moderation_status = 'approved'\n", "")
      .replace("          and p.business_status is distinct from 'CLOSED_PERMANENTLY'\n", "")
  );

  assert.deepEqual(errors, [
    "Backend saved repository must fetch saved public PlaceRecord summaries with one joined, bounded query."
  ]);
});

test("rejects saved listing service per-place lookups", () => {
  const errors = validateBackendSavedServiceText(
    sourceText("backend/app/modules/saved/saved_service.py")
      .replace(
        "saved_items = await self.repository.list_saved_place_records(user_id, limit=limit)",
        "saved_items = await self.repository.list_saved_items(user_id, limit=limit)"
      )
      .replace(
        "for record, collection_name in saved_items:\n" +
          "            if public_place_is_available(record):\n" +
          "                summary = summary_response(record)",
        "for place_id, collection_name in saved_items:\n" +
          "            record = await self.repository.places.get_place_by_id(place_id)\n" +
          "            if public_place_is_available(record):\n" +
          "                summary = summary_response(record)"
      )
  );

  assert.deepEqual(errors, [
    "Backend saved listing must format summaries from joined saved PlaceRecord rows.",
    "Backend saved listing must not perform per-place lookups after fetching saved rows."
  ]);
});

test("rejects weakened saved route travel-time display bounds", () => {
  const errors = validateSavedPlacesScreenText(
    sourceText("mobile/src/modules/saved/screens/SavedPlacesScreen.tsx")
      .replace("const MAX_ROUTE_TRAVEL_MINUTES_DISPLAY = 24 * 60;\n", "")
      .replace("!Number.isFinite(minutes) || ", "")
      .replace("!Number.isInteger(minutes) || ", "")
      .replace("minutes <= 0", "false")
      .replace("minutes > MAX_ROUTE_TRAVEL_MINUTES_DISPLAY", "false")
      .replace("return \"over 24 hr\";", "return `about ${minutes} min`;")
      .replace("const hours = Math.floor(minutes / 60);", "const hours = minutes / 60;")
  );

  assert.deepEqual(errors, [
    "Saved route planning must cap displayed travel-time estimates.",
    "Saved route planning must not render invalid travel-time estimates.",
    "Saved route planning must cap oversized travel-time labels.",
    "Saved route planning must format short and long travel estimates."
  ]);
});

test("rejects unbounded saved collection labels", () => {
  const errors = validateSavedPlacesScreenText(
    sourceText("mobile/src/modules/saved/screens/SavedPlacesScreen.tsx")
      .replace("<Text numberOfLines={1} style={styles.collection}>", "<Text style={styles.collection}>")
      .replace(
        "      <Text\n" +
          "        numberOfLines={1}\n" +
          "        style={[styles.collectionTabLabel, selected && styles.collectionTabLabelSelected]}\n" +
          "      >",
        "      <Text style={[styles.collectionTabLabel, selected && styles.collectionTabLabelSelected]}>"
      )
  );

  assert.deepEqual(errors, [
    "Saved places screen must bound saved collection row labels.",
    "Saved places screen must bound collection tab labels."
  ]);
});

test("rejects weakened saved places offline cache fallback", () => {
  const cacheErrors = validateSavedPlacesCacheText(
    sourceText("mobile/src/modules/saved/savedCache.ts")
      .replace("error instanceof ApiClientError &&", "true &&")
      .replace(
        "((error.status === 0 &&\n" +
          "      (error.code === \"network_error\" || error.code === \"request_timeout\")) ||\n" +
          "      error.status === 408 ||\n" +
          "      error.status === 429 ||\n" +
          "      error.status >= 500)",
        "true"
      )
  );
  const screenErrors = validateSavedPlacesScreenText(
    sourceText("mobile/src/modules/saved/screens/SavedPlacesScreen.tsx")
      .replace('import { safeUuidValue } from "@/shared/api/path";\n', "")
      .replace("  const cacheUserId = safeUuidValue(userId);\n", "")
      .replace("  const cacheKey = savedPlacesCacheKey(cacheUserId);", "  const cacheKey = savedPlacesCacheKey(userId);")
      .replace(
        "    () => (cacheKey && cacheUserId ? readCachedSavedPlaces(cacheKey, cacheUserId) : null),\n" +
          "    [cacheKey, cacheUserId]\n",
        "    () => (cacheKey ? readCachedSavedPlaces(cacheKey) : null),\n" +
          "    [cacheKey]\n"
      )
      .replace("    if (saved.data && cacheKey && cacheUserId) {", "    if (saved.data && cacheKey) {")
      .replace("        user_id: cacheUserId,\n", "")
      .replace("  }, [cacheKey, cacheUserId, saved.data]);", "  }, [cacheKey, saved.data]);")
      .replace(
        "function readCachedSavedPlaces(cacheKey: string, userId: string): CachedSavedPlacesRead {",
        "function readCachedSavedPlaces(cacheKey: string): CachedSavedPlacesRead {"
      )
      .replace(
        "    if (parsed.user_id !== userId) {\n" +
          "      return { savedPlaces: null, cacheKeyToDelete: cacheKey };\n" +
          "    }\n",
        ""
      )
      .replace("saved.isLoading || canUseCachedSavedPlaces(saved.error)", "true")
      .replace(
        "const data = saved.data ?? (usingCachedSavedPlaces ? cachedSavedPlaces : null);",
        "const data = saved.data ?? cachedSavedPlaces;"
      )
      .replace(
        "import {\n" +
          "  deleteLocalValue,\n" +
          "  readLocalString,\n" +
          "  writeLocalString\n" +
          "} from \"@/shared/storage/localStorage\";\n",
        "import { localStorage } from \"@/shared/storage/localStorage\";\n"
      )
      .replace("        writeLocalString(cacheKey, serialized);", "        localStorage.set(cacheKey, serialized);")
      .replace(
        "      deleteLocalValue(cachedSavedPlacesResult.cacheKeyToDelete);",
        "      localStorage.delete(cachedSavedPlacesResult.cacheKeyToDelete);"
      )
      .replace("  const value = readLocalString(cacheKey);", "  const value = localStorage.getString(cacheKey);")
  );

  assert.deepEqual([...cacheErrors, ...screenErrors], [
    "Saved places cache fallback must be limited to recoverable transport and service failures while excluding local client validation errors.",
    "Saved places screen must normalize the active user id before cache reads and writes.",
    "Saved places screen must use the shared saved-place cache key.",
    "Saved places screen must pass the active user id into saved-cache reads.",
    "Saved places screen must only show cached saved data while refreshing or after recoverable errors.",
    "Saved places screen must import safe local-storage helpers.",
    "Saved places screen must persist saved-place cache entries through the safe storage helper.",
    "Saved places screen must persist the active user id inside saved-place cache payloads.",
    "Saved places screen must delete malformed saved-place cache entries through the safe storage helper.",
    "Saved places screen must read saved-place cache entries through the safe storage helper.",
    "Saved places screen must reject cached saved-place entries whose user id does not match the active user."
  ]);
});

test("rejects saved-place cache schemas without user identity", () => {
  const errors = validateSavedPlacesSchemasText(
    sourceText("mobile/src/modules/saved/saved.schemas.ts").replace(
      "  user_id: z.string().uuid(),\n",
      ""
    )
  );

  assert.deepEqual(errors, [
    "Saved places cache schema must include the active user id with strict cache payload validation."
  ]);
});

test("rejects saved mutations that keep stale persisted saved caches", () => {
  const errors = validateSavedPlaceMutationsText(
    sourceText("mobile/src/modules/saved/saved.mutations.ts")
      .replace("import { deleteLocalValue } from \"@/shared/storage/localStorage\";\n", "")
      .replace("import { savedPlacesCacheKey } from \"./savedCache\";\n", "")
      .replace("      evictSavedPlacesCache(userId);\n", "")
      .replace("      evictSavedPlacesCache(userId);\n", "")
      .replace(
        "function evictSavedPlacesCache(userId: string | null) {\n" +
          "  const cacheKey = savedPlacesCacheKey(userId);\n" +
          "  if (cacheKey) {\n" +
          "    deleteLocalValue(cacheKey);\n" +
          "  }\n" +
          "}\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Saved-place mutations must evict persisted saved-place caches through the safe storage helper.",
    "Saved-place mutations must use the shared saved-place cache key.",
    "Save-place mutations must evict the current user's persisted saved cache before invalidating saved-place queries.",
    "Unsave-place mutations must evict the current user's persisted saved cache before invalidating saved-place queries.",
    "Saved-place cache eviction must tolerate missing users and delete only the shared user-scoped cache key."
  ]);
});

test("rejects weakened Google Maps route URL safety", () => {
  const errors = validateMapsText(
    sourceText("mobile/src/shared/utils/maps.ts")
      .replace("export const MAX_GOOGLE_MAPS_ROUTE_POINTS = 10;", "export const MAX_GOOGLE_MAPS_ROUTE_POINTS = 50;")
      .replace("const validPoints = boundedRoutePoints(points.filter(validMapPoint));", "const validPoints = boundedRoutePoints(points);")
      .replace('travelmode: options.travelMode ?? "walking"', 'travelmode: "driving"')
      .replace(
        "return [...points.slice(0, MAX_GOOGLE_MAPS_ROUTE_POINTS - 1), destination];",
        "return [...points.slice(0, MAX_GOOGLE_MAPS_ROUTE_POINTS)];"
      )
  );

  assert.deepEqual(errors, [
    "Google Maps directions URLs must cap route points at the supported limit.",
    "Multi-stop directions URLs must drop invalid points and require a destination.",
    "Multi-stop directions URLs must build Google Maps URLs with walking as the default travel mode.",
    "Route point bounding must preserve the final destination."
  ]);
});

test("validates itinerary contract from a root directory", () => {
  assert.deepEqual(validateItineraryContract({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-itinerary-contract-"));
  for (const relativePath of [
    "backend/app/modules/saved/saved_repository.py",
    "backend/app/modules/saved/saved_schemas.py",
    "backend/app/modules/saved/saved_service.py",
    "mobile/src/modules/saved/routePlanning.ts",
    "mobile/src/modules/saved/savedCache.ts",
    "mobile/src/modules/saved/saved.schemas.ts",
    "mobile/src/modules/saved/saved.mutations.ts",
    "mobile/src/modules/saved/screens/SavedPlacesScreen.tsx",
    "mobile/src/shared/utils/maps.ts"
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
