import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateMobilePlaceReportText,
  validatePlaceReportContract,
  validatePlaceReportRepositoryText,
  validatePlaceReportServiceText
} from "./validate-place-report-contract.mjs";

test("accepts the public place report review contract", () => {
  assert.deepEqual(validatePlaceReportContract({ root: fixtureRoot() }), []);
});

test("rejects weakened report threshold moderation handling", () => {
  const errors = validatePlaceReportRepositoryText(
    sourceText("backend/app/modules/places/places_repository.py")
      .replace("def report_review_threshold_reached(existing_open_count: int, threshold: int = 2) -> bool:", "def report_review_threshold_reached(existing_open_count: int, threshold: int = 10) -> bool:")
      .replace(
        "        await self.session.execute(\n" +
          "            select(Place.id).where(Place.id == place_id).with_for_update()\n" +
          "        )\n",
        ""
      )
      .replace(
        "                    moderation_status=ModerationStatus.needs_review.value,\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Place reports must mark review threshold on the second open report by default.",
    "Place report creation must row-lock the place before counting open reports.",
    "Place report threshold must mark the place as needs_review and touch updated_at.",
    "Place report creation must lock the place before evaluating report thresholds."
  ]);
});

test("rejects weakened report service safety and refresh handling", () => {
  const errors = validatePlaceReportServiceText(
    sourceText("backend/app/modules/places/places_service.py")
      .replace("if not public_place_is_available(place):", "if False:")
      .replace(" and place.provider_primary == \"google_places\"", "")
      .replace("        await self.repository.session.commit()\n", "")
  );

  assert.deepEqual(errors, [
    "Public report service must reject non-public places before writing reports.",
    "Public report service must enqueue Google Places refresh when review threshold is reached.",
    "Public report service must commit report writes inside the service.",
    "Public report service must enqueue provider refresh only after report writes commit."
  ]);
});

test("rejects report services that enqueue provider refresh before commit", () => {
  const errors = validatePlaceReportServiceText(
    sourceText("backend/app/modules/places/places_service.py").replace(
      "        await self.repository.session.commit()\n" +
        "        if review_threshold_reached and place.provider_primary == \"google_places\":\n" +
        "            enqueue_google_place_refresh(str(place.place_id))\n",
      "        if review_threshold_reached and place.provider_primary == \"google_places\":\n" +
        "            enqueue_google_place_refresh(str(place.place_id))\n" +
        "        await self.repository.session.commit()\n"
    )
  );

  assert.deepEqual(errors, [
    "Public report service must enqueue provider refresh only after report writes commit."
  ]);
});

test("rejects mobile report flows that keep stale discovery caches", () => {
  const errors = validateMobilePlaceReportText({
    placeDetailsText: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace("  const queryClient = useQueryClient();\n", "")
      .replace("                  clearDiscoveryResponseCaches();\n", "")
      .replace(
        "                  deleteLocalValue(placeDetailCacheKey(normalizedPlaceId));\n",
        ""
      )
      .replace(
        "                  await Promise.all([\n" +
          "                    queryClient.invalidateQueries({ queryKey: discoveryQueryKey }),\n" +
          "                    queryClient.invalidateQueries({ queryKey: placeQueryKey(normalizedPlaceId) })\n" +
          "                  ]);\n",
        ""
      ),
    discoveryCacheText: sourceText("mobile/src/modules/discovery/discoveryCache.ts").replace(
      "export function clearDiscoveryResponseCaches() {\n" +
        "  readLocalKeys().forEach((key) => {\n" +
        "    if (discoveryCacheKeyPrefixes.some((prefix) => key.startsWith(prefix))) {\n" +
        "      deleteLocalValue(key);\n" +
        "    }\n" +
        "  });\n" +
        "}\n",
      ""
    )
  });

  assert.deepEqual(errors, [
    "Mobile discovery cache must expose report-safe cache clearing.",
    "Mobile place reports must access the query client.",
    "Mobile place reports must evict reported place details and invalidate discovery/place-detail results after successful reports."
  ]);
});

test("rejects weakened place-detail cache storage helpers", () => {
  const errors = validateMobilePlaceReportText({
    placeDetailsText: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace(
        "import {\n" +
          "  deleteLocalValue,\n" +
          "  readLocalString,\n" +
          "  writeLocalString\n" +
          "} from \"@/shared/storage/localStorage\";\n",
        "import { localStorage } from \"@/shared/storage/localStorage\";\n"
      )
      .replace(
        "        writeLocalString(placeDetailCacheKey(normalizedPlaceId), serialized);",
        "        localStorage.set(placeDetailCacheKey(normalizedPlaceId), serialized);"
      )
      .replace(
        "      deleteLocalValue(cachedPlaceResult.cacheKeyToDelete);",
        "      localStorage.delete(cachedPlaceResult.cacheKeyToDelete);"
      )
      .replace("  const value = readLocalString(cacheKey);", "  const value = localStorage.getString(cacheKey);"),
    discoveryCacheText: sourceText("mobile/src/modules/discovery/discoveryCache.ts")
  });

  assert.deepEqual(errors, [
    "Mobile place details must import safe local-storage helpers for detail cache entries.",
    "Mobile place details must persist place-detail cache entries through the safe storage helper.",
    "Mobile place details must delete malformed place-detail cache entries through the safe storage helper.",
    "Mobile place details must read place-detail cache entries through the safe storage helper."
  ]);
});

test("rejects place-detail caches without matching place ids", () => {
  const errors = validateMobilePlaceReportText({
    placeDetailsText: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace(
        "    if (parsed.place.place_id !== placeId) {\n" +
          "      return { place: null, cacheKeyToDelete: cacheKey };\n" +
          "    }\n",
        ""
      ),
    discoveryCacheText: sourceText("mobile/src/modules/discovery/discoveryCache.ts")
  });

  assert.deepEqual(errors, [
    "Mobile place details must reject cached place-detail entries whose place id does not match the cache key."
  ]);
});

test("rejects unbounded mobile report descriptions", () => {
  const errors = validateMobilePlaceReportText({
    placeDetailsText: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace("  REPORT_DESCRIPTION_MAX_LENGTH,\n", "")
      .replace(
        "onChangeText={(value) => setReportDescription(boundedReportDescription(value))}",
        "onChangeText={setReportDescription}"
      )
      .replace("              maxLength={REPORT_DESCRIPTION_MAX_LENGTH}\n", "")
      .replace(
        "function boundedReportDescription(value: string) {\n" +
          "  return value.slice(0, REPORT_DESCRIPTION_MAX_LENGTH);\n" +
          "}\n\n",
        ""
      ),
    discoveryCacheText: sourceText("mobile/src/modules/discovery/discoveryCache.ts")
  });

  assert.deepEqual(errors, [
    "Mobile place reports must import the shared report description bound.",
    "Mobile place reports must cap report description text before storing state.",
    "Mobile place reports must bound report description draft text with the shared limit."
  ]);
});

test("validates place report contract from a root directory", () => {
  assert.deepEqual(validatePlaceReportContract({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-report-contract-"));
  for (const relativePath of [
    "backend/app/modules/places/places_repository.py",
    "backend/app/modules/places/places_service.py",
    "mobile/src/modules/places/screens/PlaceDetailsScreen.tsx",
    "mobile/src/modules/discovery/discoveryCache.ts"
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
