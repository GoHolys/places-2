import { safeUuidValue } from "@/shared/api/path";

const cachePrefixPattern = /^[a-z][a-z0-9_:-]{0,80}$/;

export function userScopedCacheKey(prefix: string, userId: unknown) {
  if (!cachePrefixPattern.test(prefix)) {
    throw new Error("Cache key prefix must be a bounded storage-safe identifier.");
  }
  const normalizedUserId = safeUuidValue(userId);
  return normalizedUserId ? `${prefix}:${normalizedUserId}` : null;
}
