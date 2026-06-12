import { ApiClientError } from "@/shared/api/errors";

import {
  PLACE_DETAIL_CACHE_MAX_AGE_MS,
  canUseCachedPlace,
  isPlaceDetailCacheFresh
} from "./placeCachePolicy";

describe("canUseCachedPlace", () => {
  it("uses cached details for recoverable transport and service failures", () => {
    expect(canUseCachedPlace(new ApiClientError("offline", 0, "network_error"))).toBe(true);
    expect(canUseCachedPlace(new ApiClientError("timeout", 0, "request_timeout"))).toBe(true);
    expect(canUseCachedPlace(new ApiClientError("rate limited", 429, "rate_limit"))).toBe(true);
    expect(canUseCachedPlace(new ApiClientError("server error", 503, "unavailable"))).toBe(true);
  });

  it("does not hide auth, not-found, or schema failures behind stale cache", () => {
    expect(
      canUseCachedPlace(new ApiClientError("unauthorized", 401, "invalid_token"))
    ).toBe(false);
    expect(
      canUseCachedPlace(new ApiClientError("not found", 404, "place_not_found"))
    ).toBe(false);
    expect(
      canUseCachedPlace(
        new ApiClientError("invalid request body", 0, "invalid_request_body")
      )
    ).toBe(false);
    expect(canUseCachedPlace(new Error("schema mismatch"))).toBe(false);
  });
});

describe("isPlaceDetailCacheFresh", () => {
  it("accepts cache entries within the place detail cache age limit", () => {
    const now = 1_778_000_000_000;

    expect(isPlaceDetailCacheFresh(now - PLACE_DETAIL_CACHE_MAX_AGE_MS, now)).toBe(true);
    expect(isPlaceDetailCacheFresh(now - 60_000, now)).toBe(true);
  });

  it("rejects expired or future cache entries", () => {
    const now = 1_778_000_000_000;

    expect(isPlaceDetailCacheFresh(now - PLACE_DETAIL_CACHE_MAX_AGE_MS - 1, now)).toBe(false);
    expect(isPlaceDetailCacheFresh(now + 1, now)).toBe(false);
  });

  it("rejects invalid timestamp values", () => {
    const now = 1_778_000_000_000;

    expect(isPlaceDetailCacheFresh(-1, now)).toBe(false);
    expect(isPlaceDetailCacheFresh(now - 0.5, now)).toBe(false);
  });
});
