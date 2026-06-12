import { ApiClientError } from "@/shared/api/errors";

import {
  SAVED_PLACES_CACHE_MAX_AGE_MS,
  canUseCachedSavedPlaces,
  isSavedPlacesCacheFresh,
  savedPlacesCacheKey
} from "./savedCache";

describe("savedPlacesCacheKey", () => {
  it("scopes persisted saved-place caches by user id", () => {
    const userId = "550e8400-e29b-41d4-a716-446655440000";

    expect(savedPlacesCacheKey(userId.toUpperCase())).toBe(
      `saved_places_cache_v2:${userId}`
    );
    expect(savedPlacesCacheKey("not-a-user-id")).toBeNull();
    expect(savedPlacesCacheKey(null)).toBeNull();
  });
});

describe("canUseCachedSavedPlaces", () => {
  it("uses cached saved places for recoverable transport and service failures", () => {
    expect(canUseCachedSavedPlaces(new ApiClientError("offline", 0, "network_error"))).toBe(
      true
    );
    expect(
      canUseCachedSavedPlaces(new ApiClientError("timeout", 0, "request_timeout"))
    ).toBe(true);
    expect(
      canUseCachedSavedPlaces(new ApiClientError("rate limited", 429, "rate_limit"))
    ).toBe(true);
    expect(
      canUseCachedSavedPlaces(new ApiClientError("server error", 503, "unavailable"))
    ).toBe(true);
  });

  it("does not hide auth, not-found, or schema failures behind stale cache", () => {
    expect(
      canUseCachedSavedPlaces(new ApiClientError("unauthorized", 401, "invalid_token"))
    ).toBe(false);
    expect(
      canUseCachedSavedPlaces(new ApiClientError("forbidden", 403, "forbidden"))
    ).toBe(false);
    expect(
      canUseCachedSavedPlaces(
        new ApiClientError("invalid request body", 0, "invalid_request_body")
      )
    ).toBe(false);
    expect(canUseCachedSavedPlaces(new Error("schema mismatch"))).toBe(false);
  });
});

describe("isSavedPlacesCacheFresh", () => {
  it("accepts cache entries within the saved places cache age limit", () => {
    const now = 1_778_000_000_000;

    expect(isSavedPlacesCacheFresh(now - SAVED_PLACES_CACHE_MAX_AGE_MS, now)).toBe(true);
    expect(isSavedPlacesCacheFresh(now - 60_000, now)).toBe(true);
  });

  it("rejects expired or future cache entries", () => {
    const now = 1_778_000_000_000;

    expect(isSavedPlacesCacheFresh(now - SAVED_PLACES_CACHE_MAX_AGE_MS - 1, now)).toBe(
      false
    );
    expect(isSavedPlacesCacheFresh(now + 1, now)).toBe(false);
  });

  it("rejects invalid timestamp values", () => {
    const now = 1_778_000_000_000;

    expect(isSavedPlacesCacheFresh(-1, now)).toBe(false);
    expect(isSavedPlacesCacheFresh(now - 0.5, now)).toBe(false);
  });
});
