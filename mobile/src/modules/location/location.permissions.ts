import * as Location from "expo-location";

import { type Coordinates } from "./location.store";

export const MAX_MANUAL_LOCATION_QUERY_LENGTH = 120;
export const LOCATION_COORDINATE_DECIMALS = 5;

const unsafeManualLocationQueryPattern = /[\u0000-\u001F\u007F<>{}\\[\]|^`$*]/u;
const urlLikeManualLocationQueryPattern = /^[a-z][a-z0-9+.-]*:(?!\s)/i;
const searchableManualLocationQueryPattern = /[\p{L}\p{N}]/u;

type GeocodeCandidate = {
  latitude: number;
  longitude: number;
};

export type CurrentLocationResult =
  | { status: "granted"; coordinates: Coordinates }
  | { status: "denied" }
  | { status: "unavailable" };

export async function requestCurrentLocation(): Promise<CurrentLocationResult> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      return { status: "denied" };
    }
    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced
    });
    const coordinates = coordinatesFromLocationCandidate(location.coords, "Near me");
    return coordinates ? { status: "granted", coordinates } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function geocodeLocation(query: string): Promise<Coordinates | null> {
  const trimmedQuery = normalizeManualLocationQuery(query);
  if (!trimmedQuery) {
    return null;
  }
  try {
    const results = await Location.geocodeAsync(trimmedQuery);
    const first = results[0];
    return coordinatesFromLocationCandidate(first, trimmedQuery);
  } catch {
    return null;
  }
}

export function normalizeManualLocationQuery(query: string): string | null {
  const normalizedQuery = query.trim().replace(/\s+/g, " ");
  if (
    !normalizedQuery ||
    normalizedQuery.length > MAX_MANUAL_LOCATION_QUERY_LENGTH ||
    unsafeManualLocationQueryPattern.test(normalizedQuery) ||
    urlLikeManualLocationQueryPattern.test(normalizedQuery) ||
    !searchableManualLocationQueryPattern.test(normalizedQuery)
  ) {
    return null;
  }
  return normalizedQuery;
}

export function coordinatesFromLocationCandidate(
  candidate: GeocodeCandidate | undefined,
  label: string
): Coordinates | null {
  if (
    candidate === undefined ||
    !coordinateInRange(candidate.latitude, -90, 90) ||
    !coordinateInRange(candidate.longitude, -180, 180)
  ) {
    return null;
  }
  return {
    latitude: roundLocationCoordinate(candidate.latitude),
    longitude: roundLocationCoordinate(candidate.longitude),
    label: normalizeLocationLabel(label)
  };
}

function normalizeLocationLabel(label: string) {
  return normalizeManualLocationQuery(label) ?? "Selected location";
}

function coordinateInRange(value: number, minimum: number, maximum: number) {
  return Number.isFinite(value) && value >= minimum && value <= maximum;
}

function roundLocationCoordinate(value: number) {
  return Number(value.toFixed(LOCATION_COORDINATE_DECIMALS));
}
