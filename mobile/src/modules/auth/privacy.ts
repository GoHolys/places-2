import {
  clearLocalValues,
  deleteLocalValue,
  readLocalKeys
} from "@/shared/storage/localStorage";

import { deleteAccount } from "./auth.api";
import { cachedAuthenticatedUserKey } from "./authCache";

const localSessionKeys = ["anonymous_session_id", cachedAuthenticatedUserKey];
const sessionCachePrefixes = [
  "last_discovery_response_v3:",
  "last_discovery_response_v4:",
  "last_discovery_response_v5:",
  "last_discovery_response_v6:",
  "place_detail_",
  "preferences_onboarding_dismissed_v2:",
  "preferences_onboarding_dismissed_v3:",
  "saved_places_cache_v2:"
];

export function clearLocalUserData() {
  clearLocalValues();
}

export function clearLocalSessionCaches() {
  readLocalKeys().forEach((key) => {
    if (localSessionKeys.includes(key) || keyHasPrefix(key, sessionCachePrefixes)) {
      deleteLocalValue(key);
    }
  });
}

export async function deleteCurrentAccountData(input: {
  clearSession: () => Promise<void>;
  ensureGuestSession: () => Promise<unknown>;
}) {
  await deleteAccount();
  clearLocalUserData();
  await input.clearSession();
  await input.ensureGuestSession();
}

function keyHasPrefix(key: string, prefixes: string[]) {
  return prefixes.some((prefix) => key.startsWith(prefix));
}
