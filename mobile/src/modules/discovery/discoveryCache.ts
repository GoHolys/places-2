import { ApiClientError } from "@/shared/api/errors";
import {
  deleteLocalValue,
  readLocalKeys
} from "@/shared/storage/localStorage";

export const DISCOVERY_CACHE_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7;
export const discoveryCacheKeyPrefix = "last_discovery_response_v6";
export const discoveryCacheKeyPrefixes = [
  "last_discovery_response_v3:",
  "last_discovery_response_v4:",
  "last_discovery_response_v5:",
  "last_discovery_response_v6:"
] as const;

export function isDiscoveryCacheFresh(cachedAt: number, nowMs = Date.now()) {
  return (
    Number.isInteger(cachedAt) &&
    cachedAt >= 0 &&
    cachedAt <= nowMs &&
    nowMs - cachedAt <= DISCOVERY_CACHE_MAX_AGE_MS
  );
}

export function canUseCachedDiscovery(error: unknown) {
  return (
    error instanceof ApiClientError &&
    ((error.status === 0 &&
      (error.code === "network_error" || error.code === "request_timeout")) ||
      error.status === 408 ||
      error.status === 429 ||
      error.status >= 500)
  );
}

export function clearDiscoveryResponseCaches() {
  readLocalKeys().forEach((key) => {
    if (discoveryCacheKeyPrefixes.some((prefix) => key.startsWith(prefix))) {
      deleteLocalValue(key);
    }
  });
}
