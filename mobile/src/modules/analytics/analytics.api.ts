import * as Crypto from "expo-crypto";
import { z } from "zod";

import { apiRequest } from "@/shared/api/client";
import { optionalUuidValue } from "@/shared/api/path";
import {
  readLocalString,
  writeLocalString
} from "@/shared/storage/localStorage";

type PlaceEventType =
  | "impression"
  | "open_details"
  | "save"
  | "unsave"
  | "directions_tap"
  | "share"
  | "skip"
  | "report"
  | "rating_submitted"
  | "filter_selected"
  | "location_permission_granted"
  | "location_permission_denied"
  | "location_unavailable"
  | "manual_location_search"
  | "route_directions_opened"
  | "preference_onboarding_completed"
  | "preference_onboarding_dismissed"
  | "discovery_success"
  | "discovery_failure"
  | "place_detail_time_spent";

const anonymousSessionKey = "anonymous_session_id";
const anonymousSessionMaxLength = 120;
const anonymousSessionPattern = /^[A-Za-z0-9._-]+$/;
const analyticsCoordinateDecimals = 3;
const maxAnalyticsMetadataKeys = 20;
const maxAnalyticsMetadataTotalKeys = 100;
const maxAnalyticsMetadataKeyLength = 80;
const maxAnalyticsMetadataStringLength = 500;
const maxAnalyticsMetadataArrayLength = 25;
const maxAnalyticsMetadataDepth = 4;
const maxAnalyticsMetadataJsonLength = 12_000;
const invalidMetadataValue = Symbol("invalid_metadata_value");
const globalOnlyPlaceEventTypes = new Set<PlaceEventType>([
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
]);

type AnalyticsMetadataValue =
  | null
  | boolean
  | number
  | string
  | AnalyticsMetadataValue[]
  | { [key: string]: AnalyticsMetadataValue };

export function getAnonymousSessionId() {
  const existing = readStoredAnonymousSessionId();
  const normalizedExisting = normalizeAnonymousSessionId(existing);
  if (normalizedExisting) {
    if (normalizedExisting !== existing) {
      storeAnonymousSessionId(normalizedExisting);
    }
    return normalizedExisting;
  }
  const created = createAnonymousSessionId();
  if (!created) {
    return null;
  }
  storeAnonymousSessionId(created);
  return created;
}

export function normalizeAnonymousSessionId(value: string | undefined) {
  const normalized = value?.trim();
  if (
    !normalized ||
    normalized.length > anonymousSessionMaxLength ||
    !anonymousSessionPattern.test(normalized)
  ) {
    return null;
  }
  return normalized;
}

export function roundedEventCoordinate(
  value: number | undefined,
  min: number,
  max: number
) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    return undefined;
  }
  const precision = 10 ** analyticsCoordinateDecimals;
  return Math.round(value * precision) / precision;
}

export function normalizeAnalyticsMetadata(metadata: Record<string, unknown> | undefined) {
  if (!metadata) {
    return {};
  }
  const totalKeys = { count: 0 };
  const normalized = normalizeMetadataObject(metadata, 0, totalKeys);
  return metadataJsonLength(normalized) <= maxAnalyticsMetadataJsonLength
    ? normalized
    : { truncated: true };
}

export function recordPlaceEvent(input: {
  eventType: PlaceEventType;
  placeId?: string;
  metadata?: Record<string, unknown>;
  latitude?: number;
  longitude?: number;
}): Promise<void> {
  const anonymousSessionId = getAnonymousSessionId();
  const normalizedPlaceId = normalizedEventPlaceId(input.placeId, input.eventType);
  if (normalizedPlaceId === null) {
    return Promise.resolve();
  }
  const normalizedCoordinates = normalizedEventCoordinates(
    input.latitude,
    input.longitude,
    input.eventType
  );
  return apiRequest("/events/place", z.undefined(), {
    method: "POST",
    allowAnonymousRetry: true,
    body: {
      place_id: normalizedPlaceId,
      event_type: input.eventType,
      anonymous_session_id: anonymousSessionId ?? undefined,
      latitude: normalizedCoordinates.latitude,
      longitude: normalizedCoordinates.longitude,
      metadata: normalizeAnalyticsMetadata(input.metadata)
    }
  }).catch(() => undefined);
}

function readStoredAnonymousSessionId() {
  return readLocalString(anonymousSessionKey);
}

function storeAnonymousSessionId(value: string) {
  writeLocalString(anonymousSessionKey, value);
}

function createAnonymousSessionId() {
  try {
    return normalizeAnonymousSessionId(Crypto.randomUUID());
  } catch {
    return null;
  }
}

function normalizedEventPlaceId(
  placeId: string | undefined,
  eventType: PlaceEventType
) {
  if (globalOnlyPlaceEventTypes.has(eventType)) {
    return undefined;
  }
  if (!placeId) {
    return null;
  }
  try {
    return optionalUuidValue(placeId);
  } catch {
    return null;
  }
}

function normalizedEventCoordinate(
  value: number | undefined,
  eventType: PlaceEventType,
  min: number,
  max: number
) {
  if (globalOnlyPlaceEventTypes.has(eventType)) {
    return undefined;
  }
  return roundedEventCoordinate(value, min, max);
}

function normalizedEventCoordinates(
  latitude: number | undefined,
  longitude: number | undefined,
  eventType: PlaceEventType
) {
  const normalizedLatitude = normalizedEventCoordinate(latitude, eventType, -90, 90);
  const normalizedLongitude = normalizedEventCoordinate(longitude, eventType, -180, 180);
  if (
    (normalizedLatitude === undefined) !== (normalizedLongitude === undefined)
  ) {
    return { latitude: undefined, longitude: undefined };
  }
  return { latitude: normalizedLatitude, longitude: normalizedLongitude };
}

function normalizeMetadataObject(
  metadata: Record<string, unknown>,
  depth: number,
  totalKeys: { count: number }
): Record<string, AnalyticsMetadataValue> {
  const normalized: Record<string, AnalyticsMetadataValue> = {};
  for (const [rawKey, rawValue] of Object.entries(metadata)) {
    if (Object.keys(normalized).length >= maxAnalyticsMetadataKeys) {
      break;
    }
    if (totalKeys.count >= maxAnalyticsMetadataTotalKeys) {
      break;
    }
    const key = rawKey.trim();
    if (!key || key.length > maxAnalyticsMetadataKeyLength) {
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(normalized, key)) {
      continue;
    }
    const value = normalizeMetadataValue(rawValue, depth + 1, totalKeys);
    if (value === invalidMetadataValue) {
      continue;
    }
    normalized[key] = value;
    totalKeys.count += 1;
  }
  return normalized;
}

function normalizeMetadataValue(
  value: unknown,
  depth: number,
  totalKeys: { count: number }
): AnalyticsMetadataValue | typeof invalidMetadataValue {
  if (depth > maxAnalyticsMetadataDepth) {
    return invalidMetadataValue;
  }
  if (value === null || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    return value.length <= maxAnalyticsMetadataStringLength ? value : invalidMetadataValue;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : invalidMetadataValue;
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, maxAnalyticsMetadataArrayLength)
      .map((item) => normalizeMetadataValue(item, depth + 1, totalKeys))
      .filter((item): item is AnalyticsMetadataValue => item !== invalidMetadataValue);
  }
  if (isPlainRecord(value)) {
    const normalized = normalizeMetadataObject(value, depth, totalKeys);
    return Object.keys(normalized).length > 0 ? normalized : invalidMetadataValue;
  }
  return invalidMetadataValue;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Object.prototype.toString.call(value) === "[object Object]";
}

function metadataJsonLength(value: object) {
  try {
    return JSON.stringify(value).length;
  } catch {
    return maxAnalyticsMetadataJsonLength + 1;
  }
}
