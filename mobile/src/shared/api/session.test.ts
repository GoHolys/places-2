import * as SecureStore from "expo-secure-store";

import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  isSafeAuthToken,
  notifyAuthenticationExpired,
  subscribeAuthenticationExpired,
  storeTokens
} from "./session";

jest.mock("expo-secure-store", () => ({
  deleteItemAsync: jest.fn(),
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn()
}));

const mockedSecureStore = SecureStore as jest.Mocked<typeof SecureStore>;

describe("auth session token storage", () => {
  beforeEach(() => {
    mockedSecureStore.deleteItemAsync.mockReset();
    mockedSecureStore.getItemAsync.mockReset();
    mockedSecureStore.setItemAsync.mockReset();
  });

  it("returns only bounded non-whitespace auth tokens", async () => {
    const token = "a".repeat(32);
    mockedSecureStore.getItemAsync.mockResolvedValueOnce(token);

    await expect(getAccessToken()).resolves.toBe(token);
    expect(isSafeAuthToken(token)).toBe(true);
    expect(isSafeAuthToken(` ${token}`)).toBe(false);
    expect(isSafeAuthToken("a".repeat(31))).toBe(false);
    expect(isSafeAuthToken("a".repeat(4097))).toBe(false);
  });

  it("deletes corrupted stored tokens before use", async () => {
    mockedSecureStore.getItemAsync.mockResolvedValueOnce("bad token");

    await expect(getRefreshToken()).resolves.toBeNull();
    expect(mockedSecureStore.deleteItemAsync).toHaveBeenCalledWith("refresh_token");
  });

  it("fails closed when secure token reads throw", async () => {
    mockedSecureStore.getItemAsync.mockRejectedValueOnce(new Error("secure store unavailable"));

    await expect(getAccessToken()).resolves.toBeNull();
    expect(mockedSecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it("returns null for corrupted tokens even when cleanup fails", async () => {
    mockedSecureStore.getItemAsync.mockResolvedValueOnce("bad token");
    mockedSecureStore.deleteItemAsync.mockRejectedValueOnce(new Error("delete failed"));

    await expect(getRefreshToken()).resolves.toBeNull();
    expect(mockedSecureStore.deleteItemAsync).toHaveBeenCalledWith("refresh_token");
  });

  it("rejects invalid tokens before writing them to secure storage", async () => {
    await expect(
      storeTokens({ accessToken: "bad token", refreshToken: "a".repeat(32) })
    ).rejects.toThrow("Invalid auth token.");
    expect(mockedSecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it("clears partial tokens and reports a stable error when secure storage writes fail", async () => {
    const accessToken = "a".repeat(32);
    const refreshToken = "b".repeat(32);
    mockedSecureStore.setItemAsync.mockImplementation(async (key) => {
      if (key === "refresh_token") {
        throw new Error("secure store quota");
      }
    });

    await expect(storeTokens({ accessToken, refreshToken })).rejects.toThrow(
      "Auth session could not be stored."
    );
    expect(mockedSecureStore.setItemAsync).toHaveBeenCalledWith("access_token", accessToken);
    expect(mockedSecureStore.setItemAsync).toHaveBeenCalledWith("refresh_token", refreshToken);
    expect(mockedSecureStore.deleteItemAsync.mock.calls.map(([key]) => key).sort()).toEqual([
      "access_token",
      "refresh_token"
    ]);
  });

  it("ignores secure storage delete failures when clearing tokens", async () => {
    mockedSecureStore.deleteItemAsync.mockRejectedValue(new Error("delete failed"));

    await expect(clearTokens()).resolves.toBeUndefined();
    expect(mockedSecureStore.deleteItemAsync.mock.calls.map(([key]) => key).sort()).toEqual([
      "access_token",
      "refresh_token"
    ]);
  });

  it("keeps notifying auth-expired listeners when one listener fails", () => {
    const firstListener = jest.fn(() => {
      throw new Error("listener failed");
    });
    const secondListener = jest.fn();
    const unsubscribeFirst = subscribeAuthenticationExpired(firstListener);
    const unsubscribeSecond = subscribeAuthenticationExpired(secondListener);

    try {
      expect(() => notifyAuthenticationExpired()).not.toThrow();
      expect(firstListener).toHaveBeenCalledTimes(1);
      expect(secondListener).toHaveBeenCalledTimes(1);
    } finally {
      unsubscribeFirst();
      unsubscribeSecond();
    }
  });
});
