#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validatePlaceReportContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`place_report_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("place_report_contract_ok");
}

export function validatePlaceReportContract({ root }) {
  const files = {
    repository: resolve(root, "backend", "app", "modules", "places", "places_repository.py"),
    service: resolve(root, "backend", "app", "modules", "places", "places_service.py"),
    mobilePlaceDetails: resolve(root, "mobile", "src", "modules", "places", "screens", "PlaceDetailsScreen.tsx"),
    mobileDiscoveryCache: resolve(root, "mobile", "src", "modules", "discovery", "discoveryCache.ts")
  };
  const labels = {
    repository: "backend/app/modules/places/places_repository.py",
    service: "backend/app/modules/places/places_service.py",
    mobilePlaceDetails: "mobile/src/modules/places/screens/PlaceDetailsScreen.tsx",
    mobileDiscoveryCache: "mobile/src/modules/discovery/discoveryCache.ts"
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
    ...validatePlaceReportRepositoryText(readFileSync(files.repository, "utf8")),
    ...validatePlaceReportServiceText(readFileSync(files.service, "utf8")),
    ...validateMobilePlaceReportText({
      placeDetailsText: readFileSync(files.mobilePlaceDetails, "utf8"),
      discoveryCacheText: readFileSync(files.mobileDiscoveryCache, "utf8")
    })
  ];
}

export function validatePlaceReportRepositoryText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/def\s+report_review_threshold_reached\(existing_open_count:\s*int,\s*threshold:\s*int\s*=\s*2\)\s*->\s*bool:[\s\S]*return\s+existing_open_count\s*\+\s*1\s*>=\s*threshold/, "Place reports must mark review threshold on the second open report by default."],
    [/select\(Place\.id\)\.where\(Place\.id\s*==\s*place_id\)\.with_for_update\(\)/, "Place report creation must row-lock the place before counting open reports."],
    [/select\(func\.count\(PlaceReport\.id\)\)\.where\([\s\S]*PlaceReport\.place_id\s*==\s*place_id[\s\S]*PlaceReport\.status\s*==\s*["']open["'][\s\S]*\)/, "Place report creation must count existing open reports for the same place."],
    [/report\s*=\s*PlaceReport\([\s\S]*user_id\s*=\s*user_id[\s\S]*place_id\s*=\s*place_id[\s\S]*reason\s*=\s*request\.reason[\s\S]*description\s*=\s*request\.description[\s\S]*\)/, "Place report creation must persist user, place, reason, and description."],
    [/review_threshold_reached\s*=\s*report_review_threshold_reached\(\s*existing_open_count\s*=\s*int\(existing_open_count\s+or\s+0\)\s*\)/, "Place report creation must evaluate the review threshold from current open report count."],
    [/if\s+review_threshold_reached:[\s\S]*update\(Place\)[\s\S]*\.where\(Place\.id\s*==\s*place_id\)[\s\S]*moderation_status\s*=\s*ModerationStatus\.needs_review\.value[\s\S]*updated_at\s*=\s*func\.now\(\)/, "Place report threshold must mark the place as needs_review and touch updated_at."],
    [/await\s+self\.session\.flush\(\)[\s\S]*return\s+report,\s*review_threshold_reached/, "Place report creation must flush and return whether the threshold was reached."]
  ]);

  if (
    !appearsBefore(
      text,
      "select(Place.id).where(Place.id == place_id).with_for_update()",
      "existing_open_count = await self.session.scalar("
    )
  ) {
    errors.push("Place report creation must lock the place before evaluating report thresholds.");
  }

  return errors;
}

export function validatePlaceReportServiceText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/place\s*=\s*await\s+self\.repository\.get_place_by_id\(place_id\)[\s\S]*if\s+not\s+public_place_is_available\(place\):[\s\S]*raise\s+ApiError\(404,\s*["']place_not_found["']/, "Public report service must reject non-public places before writing reports."],
    [/_,\s*review_threshold_reached\s*=\s*await\s+self\.repository\.create_report\([\s\S]*place_id\s*=\s*place_id[\s\S]*user_id\s*=\s*user_id[\s\S]*request\s*=\s*request[\s\S]*\)/, "Public report service must create reports through the repository boundary."],
    [/if\s+review_threshold_reached\s+and\s+place\.provider_primary\s*==\s*["']google_places["']:[\s\S]*enqueue_google_place_refresh\(str\(place\.place_id\)\)/, "Public report service must enqueue Google Places refresh when review threshold is reached."],
    [/async\s+def\s+report\([\s\S]*await\s+self\.repository\.session\.commit\(\)[\s\S]*async\s+def\s+refresh/, "Public report service must commit report writes inside the service."]
  ]);

  if (
    !appearsBefore(
      text,
      "await self.repository.session.commit()",
      "enqueue_google_place_refresh(str(place.place_id))"
    )
  ) {
    errors.push("Public report service must enqueue provider refresh only after report writes commit.");
  }

  return errors;
}

export function validateMobilePlaceReportText({ placeDetailsText, discoveryCacheText }) {
  const errors = [];

  requireAllPatterns(errors, discoveryCacheText, [
    [/export\s+function\s+clearDiscoveryResponseCaches\(\)[\s\S]*readLocalKeys\(\)\.forEach[\s\S]*key\.startsWith\(prefix\)[\s\S]*deleteLocalValue\(key\)/, "Mobile discovery cache must expose report-safe cache clearing."]
  ]);
  requireAllPatterns(errors, placeDetailsText, [
    [/useQueryClient\(\)/, "Mobile place reports must access the query client."],
    [/clearDiscoveryResponseCaches/, "Mobile place reports must clear persisted discovery caches after successful reports."],
    [/discoveryQueryKey/, "Mobile place reports must know the discovery query key."],
    [/placeQueryKey/, "Mobile place reports must know the place-detail query key."],
    [/import\s+\{[\s\S]*deleteLocalValue,[\s\S]*readLocalString,[\s\S]*writeLocalString[\s\S]*\}\s+from\s+["']@\/shared\/storage\/localStorage["']/, "Mobile place details must import safe local-storage helpers for detail cache entries."],
    [/writeLocalString\(placeDetailCacheKey\(normalizedPlaceId\),\s*serialized\)/, "Mobile place details must persist place-detail cache entries through the safe storage helper."],
    [/deleteLocalValue\(cachedPlaceResult\.cacheKeyToDelete\)/, "Mobile place details must delete malformed place-detail cache entries through the safe storage helper."],
    [/function\s+readCachedPlace\(placeId:\s*string\):\s*CachedPlaceRead\s*\{[\s\S]*const\s+cacheKey\s*=\s*placeDetailCacheKey\(placeId\)[\s\S]*const\s+value\s*=\s*readLocalString\(cacheKey\)[\s\S]*parseLocalJsonCache\(value\)[\s\S]*placeDetailCacheSchema\.parse\(parsedJson\)[\s\S]*isPlaceDetailCacheFresh\(parsed\.cached_at\)/, "Mobile place details must read place-detail cache entries through the safe storage helper."],
    [/if\s*\(\s*parsed\.place\.place_id\s*!==\s*placeId\s*\)\s*\{[\s\S]*return\s+\{\s*place:\s*null,\s*cacheKeyToDelete:\s*cacheKey\s*\}/, "Mobile place details must reject cached place-detail entries whose place id does not match the cache key."],
    [/import\s+\{[\s\S]*REPORT_DESCRIPTION_MAX_LENGTH,[\s\S]*reportPlace,[\s\S]*\}\s+from\s+["']\.\.\/places\.api["']/, "Mobile place reports must import the shared report description bound."],
    [/onChangeText=\{\(value\)\s*=>\s*setReportDescription\(boundedReportDescription\(value\)\)\}[\s\S]*maxLength=\{REPORT_DESCRIPTION_MAX_LENGTH\}/, "Mobile place reports must cap report description text before storing state."],
    [/await\s+reportPlace\([\s\S]*clearDiscoveryResponseCaches\(\)[\s\S]*deleteLocalValue\(placeDetailCacheKey\(normalizedPlaceId\)\)[\s\S]*queryClient\.invalidateQueries\(\{\s*queryKey:\s*discoveryQueryKey\s*\}\)[\s\S]*queryClient\.invalidateQueries\(\{\s*queryKey:\s*placeQueryKey\(normalizedPlaceId\)\s*\}\)/, "Mobile place reports must evict reported place details and invalidate discovery/place-detail results after successful reports."],
    [/function\s+boundedReportDescription\(value:\s*string\)[\s\S]*return\s+value\.slice\(0,\s*REPORT_DESCRIPTION_MAX_LENGTH\)/, "Mobile place reports must bound report description draft text with the shared limit."]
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
