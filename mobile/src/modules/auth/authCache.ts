import { z } from "zod";

import {
  parseLocalJsonCache,
  stringifyLocalJsonCache
} from "@/shared/storage/jsonCache";
import {
  deleteLocalValue,
  readLocalString,
  writeLocalString
} from "@/shared/storage/localStorage";

import { type User, userSchema } from "./auth.schemas";

export const cachedAuthenticatedUserKey = "auth_cached_user_v1";
export const AUTHENTICATED_USER_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const authenticatedUserCacheSchema = z.object({
  cached_at: z.number().int().nonnegative(),
  user: userSchema
}).strict();

export function cacheAuthenticatedUser(user: User) {
  const serialized = stringifyLocalJsonCache({
    cached_at: Date.now(),
    user
  });
  if (serialized) {
    writeLocalString(cachedAuthenticatedUserKey, serialized);
  }
}

export function readCachedAuthenticatedUser(nowMs = Date.now()): User | null {
  const cached = readLocalString(cachedAuthenticatedUserKey);
  if (!cached) {
    return null;
  }
  try {
    const parsedJson = parseLocalJsonCache(cached);
    if (parsedJson === null) {
      clearCachedAuthenticatedUser();
      return null;
    }
    const parsed = authenticatedUserCacheSchema.parse(parsedJson);
    if (!isAuthenticatedUserCacheFresh(parsed.cached_at, nowMs)) {
      clearCachedAuthenticatedUser();
      return null;
    }
    return parsed.user;
  } catch {
    clearCachedAuthenticatedUser();
    return null;
  }
}

export function clearCachedAuthenticatedUser() {
  deleteLocalValue(cachedAuthenticatedUserKey);
}

export function isAuthenticatedUserCacheFresh(cachedAt: number, nowMs = Date.now()) {
  return (
    Number.isInteger(cachedAt) &&
    cachedAt >= 0 &&
    cachedAt <= nowMs &&
    nowMs - cachedAt <= AUTHENTICATED_USER_CACHE_MAX_AGE_MS
  );
}
