import { apiRequest } from "@/shared/api/client";

import type { Coordinates } from "../location/location.store";
import {
  canonicalDiscoveryFilters,
  defaultDiscoveryRadiusMeters,
  discoveryCoordinatesSchema,
  discoveryLanguageCodeSchema,
  discoveryLimitSchema,
  discoveryRadiusMetersSchema,
  discoveryResponseSchema
} from "./discovery.schemas";
import type { DiscoveryFilters } from "./discovery.schemas";

export type NearbyDiscoveryInput = {
  coordinates: Coordinates;
  filters: DiscoveryFilters;
  languageCode?: string;
  limit?: number;
  preferenceSignature?: string;
  radiusMeters?: number;
};

export function fetchNearbyDiscovery({
  coordinates,
  filters,
  languageCode = "en",
  limit = 30,
  radiusMeters = defaultDiscoveryRadiusMeters
}: NearbyDiscoveryInput) {
  const parsedCoordinates = discoveryCoordinatesSchema.parse(coordinates);
  const parsedFilters = canonicalDiscoveryFilters(filters);
  const parsedLimit = discoveryLimitSchema.parse(limit);
  const parsedRadiusMeters = discoveryRadiusMetersSchema.parse(radiusMeters);
  const normalizedLanguageCode = discoveryLanguageCodeSchema.parse(languageCode);
  const effectiveRadiusMeters =
    parsedFilters.walkable === true ? Math.min(parsedRadiusMeters, 1500) : parsedRadiusMeters;
  return apiRequest("/discovery/nearby", discoveryResponseSchema, {
    method: "POST",
    allowAnonymousRetry: true,
    body: {
      latitude: parsedCoordinates.latitude,
      longitude: parsedCoordinates.longitude,
      radius_meters: effectiveRadiusMeters,
      filters: parsedFilters,
      limit: parsedLimit,
      language_code: normalizedLanguageCode
    }
  });
}
