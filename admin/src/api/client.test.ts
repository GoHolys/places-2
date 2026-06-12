import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  adminAccessTokenKey,
  adminRefreshTokenKey,
  ApiError,
  apiUrlForPath,
  apiRequest,
  clearAdminSession,
  clearStoredAdminTokens,
  decodeUtf8ResponseBytes,
  getStoredAdminAccessToken,
  getStoredAdminRefreshToken,
  hasStoredAdminAccessToken,
  hasJsonResponseContentType,
  hasOversizedJsonResponseLength,
  parseApiErrorEnvelope,
  parseJsonResponseBytes,
  parseJsonResponseText,
  resolveApiBaseUrlFromEnvironment,
  safeStoredAuthToken,
  serializeJsonRequestBody,
  shouldClearTokensAfterRefreshFailure,
  storeAdminTokens,
  subscribeToAdminAuthExpired
} from "./client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveApiBaseUrlFromEnvironment", () => {
  it("allows the local Docker admin build to target the local API", () => {
    expect(
      resolveApiBaseUrlFromEnvironment({
        configuredBaseUrl: "http://localhost:8000/",
        environment: "local",
        productionBuild: true
      })
    ).toBe("http://localhost:8000");
  });

  it("requires a public HTTPS API URL for production", () => {
    expect(() =>
      resolveApiBaseUrlFromEnvironment({
        configuredBaseUrl: "http://localhost:8000",
        environment: "production",
        productionBuild: true
      })
    ).toThrow("public HTTPS");
    expect(() =>
      resolveApiBaseUrlFromEnvironment({
        configuredBaseUrl: "http://api.example.com",
        environment: "production",
        productionBuild: true
      })
    ).toThrow("public HTTPS");
    for (const configuredBaseUrl of [
      "https://10.0.0.5",
      "https://172.16.0.5",
      "https://192.168.1.10",
      "https://169.254.1.10",
      "https://[::1]",
      "https://[fd00::1]",
      "https://[fe80::1]",
      "https://bad_host",
      "https://-api.example.com",
      "https://api-.example.com",
      "https://api..example.com",
      "https://example"
    ]) {
      expect(() =>
        resolveApiBaseUrlFromEnvironment({
          configuredBaseUrl,
          environment: "production",
          productionBuild: true
        })
      ).toThrow("public HTTPS");
    }
    expect(
      resolveApiBaseUrlFromEnvironment({
        configuredBaseUrl: "https://api.example.com/",
        environment: "production",
        productionBuild: true
      })
    ).toBe("https://api.example.com");
  });

  it("rejects non-HTTPS staging builds unless they are explicitly local", () => {
    expect(() =>
      resolveApiBaseUrlFromEnvironment({
        configuredBaseUrl: "http://staging.example.com",
        environment: "staging",
        productionBuild: true
      })
    ).toThrow("HTTPS");
  });

  it("rejects malformed configured API URLs", () => {
    expect(() =>
      resolveApiBaseUrlFromEnvironment({
        configuredBaseUrl: "https://bad host",
        environment: "local",
        productionBuild: false
      })
    ).toThrow("valid HTTP(S)");
    expect(() =>
      resolveApiBaseUrlFromEnvironment({
        configuredBaseUrl: "ftp://api.example.com",
        environment: "production",
        productionBuild: true
      })
    ).toThrow("valid HTTP(S)");
  });

  it("rejects credentialed or at-sign contaminated API URLs", () => {
    for (const configuredBaseUrl of [
      "https://user:password@api.example.com",
      "https://api.example.com/@internal"
    ]) {
      expect(() =>
        resolveApiBaseUrlFromEnvironment({
          configuredBaseUrl,
          environment: "production",
          productionBuild: true
        })
      ).toThrow("valid HTTP(S)");
    }
  });

  it("rejects path-prefixed API base URLs", () => {
    for (const configuredBaseUrl of [
      "https://api.example.com/v1",
      "https://api.example.com/api/"
    ]) {
      expect(() =>
        resolveApiBaseUrlFromEnvironment({
          configuredBaseUrl,
          environment: "production",
          productionBuild: true
        })
      ).toThrow("valid HTTP(S)");
    }
  });
});

describe("shouldClearTokensAfterRefreshFailure", () => {
  it("only clears tokens when refresh is rejected as an auth failure", () => {
    expect(shouldClearTokensAfterRefreshFailure(401)).toBe(true);
    expect(shouldClearTokensAfterRefreshFailure(403)).toBe(true);
    expect(shouldClearTokensAfterRefreshFailure(429)).toBe(false);
    expect(shouldClearTokensAfterRefreshFailure(500)).toBe(false);
  });
});

describe("apiUrlForPath", () => {
  it("accepts relative API paths with query strings", () => {
    expect(apiUrlForPath("/admin/quality?refresh=true")).toBe(
      "http://localhost:8000/admin/quality?refresh=true"
    );
  });

  it("rejects unsafe API paths before fetch", () => {
    for (const path of [
      "admin/quality",
      "//evil.example.com/admin",
      "https://evil.example.com/admin",
      "/admin/quality#fragment",
      "/admin/quality bad"
    ]) {
      expect(() => apiUrlForPath(path)).toThrow("relative application path");
    }
  });
});

describe("parseApiErrorEnvelope", () => {
  it("bounds backend error payloads before they reach admin UI state", () => {
    expect(
      parseApiErrorEnvelope({
        code: "admin_required",
        message: "  Admin\n access\u0000is\trequired.  "
      })
    ).toEqual({
      code: "admin_required",
      message: "Admin access is required."
    });
    expect(parseApiErrorEnvelope({ code: "Admin Required", message: "bad" })).toBeNull();
    expect(parseApiErrorEnvelope({ code: "admin_required", message: "\n\t\u0000" })).toBeNull();
    expect(
      parseApiErrorEnvelope({ code: "admin_required", message: "x".repeat(301) })
    ).toBeNull();
  });
});

describe("ApiError", () => {
  it("normalizes direct admin client error constructor inputs", () => {
    const normalized = new ApiError("  Request\n failed\u0000now  ", 429, " Rate-Limit ");
    const oversized = new ApiError("x".repeat(400), 999, " 1 bad ");

    expect(normalized).toMatchObject({
      message: "Request failed now",
      status: 429,
      code: "rate_limit"
    });
    expect(oversized.message).toBe("x".repeat(300));
    expect(oversized.status).toBe(0);
    expect(oversized.code).toBe("client_error");
  });
});

describe("parseJsonResponseText", () => {
  it("ignores empty, malformed, and oversized JSON response bodies", () => {
    expect(parseJsonResponseText('{"ok":true}')).toEqual({ ok: true });
    expect(parseJsonResponseText("")).toBeUndefined();
    expect(parseJsonResponseText("{bad")).toBeUndefined();
    expect(parseJsonResponseText("x".repeat(1_000_001))).toBeUndefined();
  });
});

describe("parseJsonResponseBytes", () => {
  it("rejects empty, oversized, malformed, and invalid UTF-8 JSON bytes", () => {
    expect(parseJsonResponseBytes(bytesFor('{"ok":true}'))).toEqual({ ok: true });
    expect(parseJsonResponseBytes(new ArrayBuffer(0))).toBeUndefined();
    expect(parseJsonResponseBytes(bytesFor("{bad"))).toBeUndefined();
    expect(parseJsonResponseBytes(bytesFor("x".repeat(1_000_001)))).toBeUndefined();
    expect(parseJsonResponseBytes(new Uint8Array([0xff]).buffer as ArrayBuffer)).toBeUndefined();
  });

  it("uses a fatal UTF-8 fallback when TextDecoder is unavailable", () => {
    withTextDecoderUnavailable(() => {
      expect(decodeUtf8ResponseBytes(bytesFor(JSON.stringify({ value: "\u00e9" })))).toBe(
        '{"value":"\u00e9"}'
      );
      expect(parseJsonResponseBytes(bytesFor(JSON.stringify({ value: "\u00e9" })))).toEqual({
        value: "\u00e9"
      });
      expect(parseJsonResponseBytes(new Uint8Array([0xc0, 0x80]).buffer as ArrayBuffer)).toBeUndefined();
      expect(parseJsonResponseBytes(new Uint8Array([0xed, 0xa0, 0x80]).buffer as ArrayBuffer)).toBeUndefined();
    });
  });

  it("uses the fatal UTF-8 fallback when TextDecoder ignores the fatal option", () => {
    withNonFatalTextDecoder(() => {
      expect(parseJsonResponseBytes(bytesFor(JSON.stringify({ value: "ok" })))).toEqual({
        value: "ok"
      });
      expect(parseJsonResponseBytes(new Uint8Array([0xc0, 0x80]).buffer as ArrayBuffer)).toBeUndefined();
    });
  });
});

describe("hasOversizedJsonResponseLength", () => {
  it("rejects declared oversized JSON responses before body parsing", () => {
    const headers = (value: string | null) => ({
      get: vi.fn(() => value)
    });

    expect(hasOversizedJsonResponseLength(headers("1000001"))).toBe(true);
    expect(hasOversizedJsonResponseLength(headers("1000000"))).toBe(false);
    expect(hasOversizedJsonResponseLength(headers("not-a-number"))).toBe(false);
    expect(hasOversizedJsonResponseLength(headers(null))).toBe(false);
  });
});

describe("hasJsonResponseContentType", () => {
  it("accepts JSON media types and rejects non-JSON responses", () => {
    const headers = (value: string | null) => ({
      get: vi.fn((name: string) => (name.toLowerCase() === "content-type" ? value : null))
    });

    expect(hasJsonResponseContentType(headers("application/json"))).toBe(true);
    expect(hasJsonResponseContentType(headers("application/json; charset=utf-8"))).toBe(true);
    expect(hasJsonResponseContentType(headers("application/problem+json"))).toBe(true);
    expect(hasJsonResponseContentType(headers("text/html"))).toBe(false);
    expect(hasJsonResponseContentType(headers(null))).toBe(false);
  });
});

describe("serializeJsonRequestBody", () => {
  it("bounds and validates JSON request bodies before fetch", () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;

    expect(serializeJsonRequestBody({ ok: true })).toBe('{"ok":true}');
    expect(serializeJsonRequestBody(undefined)).toBeUndefined();
    expect(() => serializeJsonRequestBody({ blob: "x".repeat(1_000_000) })).toThrow(
      "Request body is too large."
    );
    expect(() => serializeJsonRequestBody(circular)).toThrow(
      "Request body could not be serialized."
    );
  });
});

describe("safeStoredAuthToken", () => {
  it("rejects corrupted legacy tokens before reuse", () => {
    const token = "a".repeat(32);

    expect(safeStoredAuthToken(token)).toBe(token);
    expect(safeStoredAuthToken(` ${token}`)).toBeNull();
    expect(safeStoredAuthToken("a".repeat(31))).toBeNull();
    expect(safeStoredAuthToken("a".repeat(4097))).toBeNull();
  });
});

describe("stored admin token readers", () => {
  it("returns valid stored tokens through the shared token boundary", () => {
    const accessToken = "a".repeat(32);
    const refreshToken = "b".repeat(32);
    const storage = {
      getItem: vi.fn((key: string) =>
        key === adminAccessTokenKey ? accessToken : refreshToken
      ),
      removeItem: vi.fn()
    };

    expect(getStoredAdminAccessToken(storage)).toBe(accessToken);
    expect(getStoredAdminRefreshToken(storage)).toBe(refreshToken);
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it("removes corrupted stored tokens before returning them", () => {
    const storage = {
      getItem: vi.fn((key: string) =>
        key === adminAccessTokenKey ? "bad access token" : "bad refresh token"
      ),
      removeItem: vi.fn()
    };

    expect(getStoredAdminAccessToken(storage)).toBeNull();
    expect(getStoredAdminRefreshToken(storage)).toBeNull();
    expect(storage.removeItem.mock.calls.map(([key]) => key).sort()).toEqual([
      adminAccessTokenKey,
      adminRefreshTokenKey
    ]);
  });

  it("fails closed when browser token reads throw", () => {
    const storage = {
      getItem: vi.fn(() => {
        throw new Error("storage blocked");
      }),
      removeItem: vi.fn()
    };

    expect(getStoredAdminAccessToken(storage)).toBeNull();
    expect(getStoredAdminRefreshToken(storage)).toBeNull();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it("fails closed when browser token storage access throws", () => {
    vi.stubGlobal("window", blockedLocalStorageWindow());

    expect(getStoredAdminAccessToken()).toBeNull();
    expect(getStoredAdminRefreshToken()).toBeNull();
  });
});

describe("hasStoredAdminAccessToken", () => {
  it("requires valid access and refresh tokens for initial admin shell state", () => {
    const accessToken = "a".repeat(32);
    const refreshToken = "b".repeat(32);
    const validStorage = {
      getItem: vi.fn((key: string) =>
        key === adminAccessTokenKey ? accessToken : refreshToken
      ),
      removeItem: vi.fn()
    };

    expect(hasStoredAdminAccessToken(validStorage)).toBe(true);
    expect(validStorage.getItem).toHaveBeenCalledWith(adminAccessTokenKey);
    expect(validStorage.getItem).toHaveBeenCalledWith(adminRefreshTokenKey);
    expect(validStorage.removeItem).not.toHaveBeenCalled();
  });

  it("clears corrupted legacy tokens before admin shell render", () => {
    const invalidStorage = {
      getItem: vi.fn((key: string) =>
        key === adminAccessTokenKey ? "a".repeat(32) : "bad token"
      ),
      removeItem: vi.fn()
    };

    expect(hasStoredAdminAccessToken(invalidStorage)).toBe(false);
    expect(invalidStorage.removeItem.mock.calls.map(([key]) => key).sort()).toEqual([
      adminAccessTokenKey,
      adminRefreshTokenKey
    ]);
  });

  it("clears the shell state without throwing when browser token storage is unavailable", () => {
    const blockedStorage = {
      getItem: vi.fn(() => {
        throw new Error("storage blocked");
      }),
      removeItem: vi.fn(() => {
        throw new Error("storage blocked");
      })
    };

    expect(hasStoredAdminAccessToken(blockedStorage)).toBe(false);
    expect(blockedStorage.removeItem.mock.calls.map(([key]) => key).sort()).toEqual([
      adminAccessTokenKey,
      adminRefreshTokenKey
    ]);
  });

  it("fails closed when the browser token storage object is unavailable", () => {
    vi.stubGlobal("window", blockedLocalStorageWindow());

    expect(hasStoredAdminAccessToken()).toBe(false);
  });
});

describe("storeAdminTokens", () => {
  it("validates and stores both admin credentials together", () => {
    const storage = {
      removeItem: vi.fn(),
      setItem: vi.fn()
    };
    const accessToken = "a".repeat(32);
    const refreshToken = "b".repeat(32);

    storeAdminTokens({ accessToken, refreshToken }, storage);

    expect(storage.setItem).toHaveBeenCalledWith(adminAccessTokenKey, accessToken);
    expect(storage.setItem).toHaveBeenCalledWith(adminRefreshTokenKey, refreshToken);
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it("clears both admin credentials when either token is invalid", () => {
    const storage = {
      removeItem: vi.fn(),
      setItem: vi.fn()
    };

    expect(() =>
      storeAdminTokens({ accessToken: "a".repeat(32), refreshToken: "bad token" }, storage)
    ).toThrow("Invalid admin session.");
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem.mock.calls.map(([key]) => key).sort()).toEqual([
      adminAccessTokenKey,
      adminRefreshTokenKey
    ]);
  });

  it("clears partial credentials and reports a stable error when token storage fails", () => {
    const storage = {
      removeItem: vi.fn(),
      setItem: vi.fn((key: string) => {
        if (key === adminRefreshTokenKey) {
          throw new Error("quota exceeded");
        }
      })
    };
    const accessToken = "a".repeat(32);
    const refreshToken = "b".repeat(32);

    expect(() => storeAdminTokens({ accessToken, refreshToken }, storage)).toThrow(
      "Admin session could not be stored."
    );
    expect(storage.setItem).toHaveBeenCalledWith(adminAccessTokenKey, accessToken);
    expect(storage.setItem).toHaveBeenCalledWith(adminRefreshTokenKey, refreshToken);
    expect(storage.removeItem.mock.calls.map(([key]) => key).sort()).toEqual([
      adminAccessTokenKey,
      adminRefreshTokenKey
    ]);
  });

  it("reports a stable error when browser token storage access fails", () => {
    const accessToken = "a".repeat(32);
    const refreshToken = "b".repeat(32);
    vi.stubGlobal("window", blockedLocalStorageWindow());

    expect(() => storeAdminTokens({ accessToken, refreshToken })).toThrow(
      "Admin session could not be stored."
    );
  });
});

describe("clearStoredAdminTokens", () => {
  it("removes both admin credentials from storage", () => {
    const storage = { removeItem: vi.fn() };

    clearStoredAdminTokens(storage);

    expect(storage.removeItem.mock.calls.map(([key]) => key).sort()).toEqual([
      adminAccessTokenKey,
      adminRefreshTokenKey
    ]);
  });

  it("ignores browser storage removal failures", () => {
    const storage = {
      removeItem: vi.fn(() => {
        throw new Error("storage blocked");
      })
    };

    expect(() => clearStoredAdminTokens(storage)).not.toThrow();
    expect(storage.removeItem.mock.calls.map(([key]) => key).sort()).toEqual([
      adminAccessTokenKey,
      adminRefreshTokenKey
    ]);
  });

  it("does not throw when the browser token storage object is unavailable", () => {
    vi.stubGlobal("window", blockedLocalStorageWindow());

    expect(() => clearStoredAdminTokens()).not.toThrow();
  });
});

describe("clearAdminSession", () => {
  it("clears stored tokens even when the auth-expired browser event cannot be sent", () => {
    const storage = new Map<string, string>([
      [adminAccessTokenKey, "a".repeat(32)],
      [adminRefreshTokenKey, "b".repeat(32)]
    ]);
    const localStorageMock = {
      removeItem: vi.fn((key: string) => {
        storage.delete(key);
      })
    };
    const dispatchEvent = vi.fn(() => {
      throw new Error("event dispatch blocked");
    });

    vi.stubGlobal("localStorage", localStorageMock);
    vi.stubGlobal("window", { dispatchEvent });

    expect(() => clearAdminSession()).not.toThrow();

    expect(storage.size).toBe(0);
    expect(localStorageMock.removeItem.mock.calls.map(([key]) => key).sort()).toEqual([
      adminAccessTokenKey,
      adminRefreshTokenKey
    ]);
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
  });

  it("still sends the auth-expired event when browser token storage access fails", () => {
    const dispatchEvent = vi.fn();

    vi.stubGlobal("window", blockedLocalStorageWindow(dispatchEvent));

    expect(() => clearAdminSession()).not.toThrow();
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
  });
});

describe("subscribeToAdminAuthExpired", () => {
  it("subscribes and unsubscribes through the admin auth-expired event", () => {
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    const listener = vi.fn();

    vi.stubGlobal("window", { addEventListener, removeEventListener });

    const unsubscribe = subscribeToAdminAuthExpired(listener);
    unsubscribe();

    expect(addEventListener).toHaveBeenCalledWith("admin-auth-expired", listener);
    expect(removeEventListener).toHaveBeenCalledWith("admin-auth-expired", listener);
  });

  it("fails soft when browser auth-expired listener registration throws", () => {
    const addEventListener = vi.fn(() => {
      throw new Error("listener blocked");
    });
    const removeEventListener = vi.fn();

    vi.stubGlobal("window", { addEventListener, removeEventListener });

    const unsubscribe = subscribeToAdminAuthExpired(vi.fn());

    expect(() => unsubscribe()).not.toThrow();
    expect(removeEventListener).not.toHaveBeenCalled();
  });

  it("fails soft when browser auth-expired listener cleanup throws", () => {
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn(() => {
      throw new Error("cleanup blocked");
    });

    vi.stubGlobal("window", { addEventListener, removeEventListener });

    const unsubscribe = subscribeToAdminAuthExpired(vi.fn());

    expect(() => unsubscribe()).not.toThrow();
  });
});

describe("apiRequest response validation", () => {
  it("disables automatic redirects for admin API requests", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/admin/quality", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).resolves.toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/admin/quality",
      expect.objectContaining({ redirect: "manual" })
    );
  });

  it("returns a stable admin timeout error for abort-style fetch failures", async () => {
    const abortError = new Error("aborted");
    abortError.name = "AbortError";
    const fetchMock = vi.fn(async () => {
      throw abortError;
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/admin/quality", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Request timed out.",
      status: 408,
      code: "request_timeout"
    });
  });

  it("returns a stable admin network error for non-timeout fetch failures", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/admin/quality", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Network request failed.",
      status: 0,
      code: "network_error"
    });
  });

  it("returns a stable admin API error for malformed successful responses", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { ok: "not true" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/admin/quality", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Invalid server response.",
      status: 200,
      code: "invalid_response"
    });
  });

  it("returns a stable admin API error for non-JSON successful responses", async () => {
    const body = vi.fn(async () => '{"ok":true}');
    const fetchMock = vi.fn(async () => responseWithText(200, body, "text/html"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/admin/quality", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Invalid server response.",
      status: 200,
      code: "invalid_response"
    });
    expect(body).not.toHaveBeenCalled();
  });

  it("returns a stable admin API error for invalid UTF-8 JSON responses", async () => {
    const fetchMock = vi.fn(async () =>
      responseWithBytes(200, new Uint8Array([0xff]).buffer as ArrayBuffer, "application/json")
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/admin/quality", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Invalid server response.",
      status: 200,
      code: "invalid_response"
    });
  });

  it("returns a stable admin API error when JSON response body reads fail", async () => {
    const fetchMock = vi.fn(async () => responseWithBodyReadFailure(200, "application/json"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/admin/quality", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Invalid server response.",
      status: 200,
      code: "invalid_response"
    });
  });
});

describe("apiRequest token refresh", () => {
  it("shares one refresh request across parallel authenticated 401 responses", async () => {
    const oldAccessToken = "a".repeat(32);
    const oldRefreshToken = "b".repeat(32);
    const newAccessToken = "c".repeat(32);
    const newRefreshToken = "d".repeat(32);
    const storage = new Map<string, string>([
      [adminAccessTokenKey, oldAccessToken],
      [adminRefreshTokenKey, oldRefreshToken]
    ]);
    const localStorageMock = {
      getItem: vi.fn((key: string) => storage.get(key) ?? null),
      removeItem: vi.fn((key: string) => {
        storage.delete(key);
      }),
      setItem: vi.fn((key: string, value: string) => {
        storage.set(key, value);
      })
    };
    let protectedRequestCount = 0;
    const fetchMock = vi.fn(async (url: unknown) => {
      if (String(url).endsWith("/auth/refresh")) {
        return jsonResponse(200, tokenResponseBody(newAccessToken, newRefreshToken));
      }
      protectedRequestCount += 1;
      if (protectedRequestCount <= 2) {
        return jsonResponse(401, {
          code: "invalid_token",
          message: "Access token is invalid or expired."
        });
      }
      return jsonResponse(200, { ok: true });
    });

    vi.stubGlobal("localStorage", localStorageMock);
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      Promise.all([
        apiRequest("/admin/quality", z.object({ ok: z.literal(true) })),
        apiRequest("/admin/quality", z.object({ ok: z.literal(true) }))
      ])
    ).resolves.toEqual([{ ok: true }, { ok: true }]);

    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/auth/refresh"))
    ).toHaveLength(1);
    expect(localStorageMock.setItem).toHaveBeenCalledWith(adminAccessTokenKey, newAccessToken);
    expect(localStorageMock.setItem).toHaveBeenCalledWith(adminRefreshTokenKey, newRefreshToken);
  });

  it("clears the admin session when refresh returns an invalid token envelope", async () => {
    const storage = new Map<string, string>([
      [adminAccessTokenKey, "a".repeat(32)],
      [adminRefreshTokenKey, "b".repeat(32)]
    ]);
    const localStorageMock = {
      getItem: vi.fn((key: string) => storage.get(key) ?? null),
      removeItem: vi.fn((key: string) => {
        storage.delete(key);
      }),
      setItem: vi.fn((key: string, value: string) => {
        storage.set(key, value);
      })
    };
    const dispatchEvent = vi.fn();
    const fetchMock = vi.fn(async (url: unknown) => {
      if (String(url).endsWith("/auth/refresh")) {
        return jsonResponse(200, tokenResponseBody("bad access token", "bad refresh token"));
      }
      return jsonResponse(401, {
        code: "invalid_token",
        message: "Access token is invalid or expired."
      });
    });

    vi.stubGlobal("localStorage", localStorageMock);
    vi.stubGlobal("window", { dispatchEvent });
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/admin/quality", z.object({ ok: z.literal(true) }))).rejects.toThrow(
      "Authentication refresh returned an invalid response."
    );

    expect(localStorageMock.removeItem.mock.calls.map(([key]) => key).sort()).toEqual([
      adminAccessTokenKey,
      adminRefreshTokenKey
    ]);
    expect(localStorageMock.setItem).not.toHaveBeenCalled();
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
  });
});

function jsonResponse(status: number, body?: unknown): Response {
  return responseWithText(
    status,
    vi.fn(async () => (body === undefined ? "" : JSON.stringify(body))),
    "application/json"
  );
}

function responseWithText(status: number, text: () => Promise<string>, contentType: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: vi.fn((name: string) => (name.toLowerCase() === "content-type" ? contentType : null))
    },
    arrayBuffer: vi.fn(async () => bytesFor(await text())),
    text
  } as unknown as Response;
}

function responseWithBytes(status: number, bytes: ArrayBuffer, contentType: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: vi.fn((name: string) => (name.toLowerCase() === "content-type" ? contentType : null))
    },
    arrayBuffer: vi.fn(async () => bytes)
  } as unknown as Response;
}

function responseWithBodyReadFailure(status: number, contentType: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: vi.fn((name: string) => (name.toLowerCase() === "content-type" ? contentType : null))
    },
    arrayBuffer: vi.fn(async () => {
      throw new Error("body read failed");
    })
  } as unknown as Response;
}

function tokenResponseBody(accessToken: string, refreshToken: string) {
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: "bearer",
    user: {
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      email: "admin@example.com",
      display_name: "Admin",
      avatar_url: null,
      auth_provider: "email",
      role: "admin"
    }
  };
}

function blockedLocalStorageWindow(dispatchEvent: ReturnType<typeof vi.fn> = vi.fn()) {
  return {
    dispatchEvent,
    get localStorage() {
      throw new Error("storage blocked");
    }
  };
}

function bytesFor(value: string) {
  return new TextEncoder().encode(value).buffer as ArrayBuffer;
}

function withTextDecoderUnavailable(callback: () => void) {
  withTextDecoderImplementation(undefined, callback);
}

function withNonFatalTextDecoder(callback: () => void) {
  class NonFatalTextDecoder {
    decode() {
      return "\ufffd";
    }
  }
  withTextDecoderImplementation(NonFatalTextDecoder, callback);
}

function withTextDecoderImplementation(value: unknown, callback: () => void) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "TextDecoder");
  Object.defineProperty(globalThis, "TextDecoder", {
    configurable: true,
    value
  });
  try {
    callback();
  } finally {
    if (descriptor) {
      Object.defineProperty(globalThis, "TextDecoder", descriptor);
    } else {
      delete (globalThis as { TextDecoder?: unknown }).TextDecoder;
    }
  }
}
