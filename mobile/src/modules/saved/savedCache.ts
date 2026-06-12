import { ApiClientError } from "@/shared/api/errors";
import { userScopedCacheKey } from "@/shared/storage/cacheKeys";

export const SAVED_PLACES_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const savedCacheKeyPrefix = "saved_places_cache_v2";

export function savedPlacesCacheKey(userId: unknown) {
  return userScopedCacheKey(savedCacheKeyPrefix, userId);
}

export function canUseCachedSavedPlaces(error: unknown) {
  return (
    error instanceof ApiClientError &&
    ((error.status === 0 &&
      (error.code === "network_error" || error.code === "request_timeout")) ||
      error.status === 408 ||
      error.status === 429 ||
      error.status >= 500)
  );
}

export function isSavedPlacesCacheFresh(cachedAt: number, nowMs = Date.now()) {
  return (
    Number.isInteger(cachedAt) &&
    cachedAt >= 0 &&
    cachedAt <= nowMs &&
    nowMs - cachedAt <= SAVED_PLACES_CACHE_MAX_AGE_MS
  );
}
