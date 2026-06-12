import * as SecureStore from "expo-secure-store";

const accessTokenKey = "access_token";
const refreshTokenKey = "refresh_token";
const maxAuthTokenLength = 4096;

const authenticationExpiredListeners = new Set<() => void>();

export async function getAccessToken() {
  return getStoredAuthToken(accessTokenKey);
}

export async function getRefreshToken() {
  return getStoredAuthToken(refreshTokenKey);
}

export async function storeTokens(input: { accessToken: string; refreshToken: string }) {
  if (!isSafeAuthToken(input.accessToken) || !isSafeAuthToken(input.refreshToken)) {
    throw new Error("Invalid auth token.");
  }
  const storedAccessToken = await writeSecureStoreItem(accessTokenKey, input.accessToken);
  const storedRefreshToken =
    storedAccessToken && await writeSecureStoreItem(refreshTokenKey, input.refreshToken);
  if (!storedAccessToken || !storedRefreshToken) {
    await clearTokens();
    throw new Error("Auth session could not be stored.");
  }
}

export async function clearTokens() {
  await removeSecureStoreItem(accessTokenKey);
  await removeSecureStoreItem(refreshTokenKey);
}

export function subscribeAuthenticationExpired(listener: () => void) {
  authenticationExpiredListeners.add(listener);
  return () => {
    authenticationExpiredListeners.delete(listener);
  };
}

export function notifyAuthenticationExpired() {
  authenticationExpiredListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Keep notifying other session observers even if one UI subscriber fails.
    }
  });
}

async function getStoredAuthToken(key: string) {
  const token = await readSecureStoreItem(key);
  if (token === null) {
    return null;
  }
  if (!isSafeAuthToken(token)) {
    await removeSecureStoreItem(key);
    return null;
  }
  return token;
}

async function readSecureStoreItem(key: string) {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function writeSecureStoreItem(key: string, value: string) {
  try {
    await SecureStore.setItemAsync(key, value);
    return true;
  } catch {
    return false;
  }
}

async function removeSecureStoreItem(key: string) {
  try {
    await SecureStore.deleteItemAsync(key);
    return true;
  } catch {
    return false;
  }
}

export function isSafeAuthToken(value: unknown) {
  return (
    typeof value === "string" &&
    value.length >= 32 &&
    value.length <= maxAuthTokenLength &&
    value === value.trim() &&
    !/\s/.test(value)
  );
}
