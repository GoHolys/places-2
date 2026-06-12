import { type NearbyDiscoveryInput } from "./discovery.api";
import { type Preferences } from "../preferences/preferences.schemas";
import {
  canonicalDiscoveryFilters,
  safeDiscoveryLanguageCode,
  safeDiscoveryRadiusMeters,
  type DiscoveryFilters
} from "./discovery.schemas";

export const discoveryQueryKey = ["discovery"] as const;
const queryCoordinatePrecision = 5;
const cacheCoordinatePrecision = 3;
const defaultPreferenceSignature = "preferences:unknown";

export function nearbyDiscoveryQueryKey(
  userId: string | null,
  input: NearbyDiscoveryInput | null
) {
  return [...discoveryQueryKey, userId, stableNearbyDiscoveryInput(input)] as const;
}

export function discoveryFilterSignature(
  filters: DiscoveryFilters,
  languageCode: string,
  radiusMeters?: number,
  preferenceSignature?: string
) {
  return JSON.stringify({
    ...stableDiscoveryFilters(filters),
    language_code: safeDiscoveryLanguageCode(languageCode),
    preference_signature: safeDiscoveryPreferenceSignature(preferenceSignature),
    radius_meters: effectiveDiscoveryRadiusMeters(filters, radiusMeters)
  });
}

export function coordinateCacheKey(coordinates: { latitude: number; longitude: number }) {
  return `${coordinates.latitude.toFixed(cacheCoordinatePrecision)},${coordinates.longitude.toFixed(
    cacheCoordinatePrecision
  )}`;
}

export function discoveryPreferenceSignature(preferences: Preferences | null | undefined) {
  if (!preferences) {
    return defaultPreferenceSignature;
  }
  return JSON.stringify({
    accessibility_needs: stableStringRecord(preferences.accessibility_needs),
    avoided_categories: [...preferences.avoided_categories].sort(),
    budget_preference: preferences.budget_preference,
    food_restrictions: [...preferences.food_restrictions].sort(),
    interests: [...preferences.interests].sort(),
    language_code: safeDiscoveryLanguageCode(preferences.language_code),
    travel_pace: preferences.travel_pace,
    walking_preference: preferences.walking_preference
  });
}

function stableNearbyDiscoveryInput(input: NearbyDiscoveryInput | null) {
  if (!input) {
    return null;
  }
  return {
    coordinates: {
      latitude: roundCoordinate(input.coordinates.latitude, queryCoordinatePrecision),
      longitude: roundCoordinate(input.coordinates.longitude, queryCoordinatePrecision)
    },
    filters: stableDiscoveryFilters(input.filters),
    languageCode: safeDiscoveryLanguageCode(input.languageCode),
    limit: input.limit ?? 30,
    preferenceSignature: safeDiscoveryPreferenceSignature(input.preferenceSignature),
    radiusMeters: effectiveDiscoveryRadiusMeters(input.filters, input.radiusMeters)
  };
}

function stableDiscoveryFilters(filters: DiscoveryFilters) {
  const canonical = canonicalDiscoveryFilters(filters);
  return {
    open_now: canonical.open_now ?? null,
    budget: canonical.budget ?? null,
    min_rating: canonical.min_rating ?? null,
    walkable: canonical.walkable ?? null,
    categories: canonical.categories ?? []
  };
}

function roundCoordinate(value: number, precision: number) {
  return Number(value.toFixed(precision));
}

function safeDiscoveryPreferenceSignature(value: string | undefined) {
  const normalized = value?.trim() ?? "";
  return normalized.length > 0 && normalized.length <= 2_000
    ? normalized
    : defaultPreferenceSignature;
}

function stableStringRecord(values: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(values).sort(([left], [right]) => left.localeCompare(right))
  );
}

function effectiveDiscoveryRadiusMeters(filters: DiscoveryFilters, radiusMeters?: number) {
  const safeRadiusMeters = safeDiscoveryRadiusMeters(radiusMeters);
  const canonical = canonicalDiscoveryFilters(filters);
  return canonical.walkable === true ? Math.min(safeRadiusMeters, 1500) : safeRadiusMeters;
}
