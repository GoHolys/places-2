import { ApiClientError } from "@/shared/api/errors";

export const PLACE_DETAIL_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function canUseCachedPlace(error: unknown) {
  return (
    error instanceof ApiClientError &&
    ((error.status === 0 &&
      (error.code === "network_error" || error.code === "request_timeout")) ||
      error.status === 408 ||
      error.status === 429 ||
      error.status >= 500)
  );
}

export function isPlaceDetailCacheFresh(cachedAt: number, nowMs = Date.now()) {
  return (
    Number.isInteger(cachedAt) &&
    cachedAt >= 0 &&
    cachedAt <= nowMs &&
    nowMs - cachedAt <= PLACE_DETAIL_CACHE_MAX_AGE_MS
  );
}
