import { z } from "zod";

import { apiRequest } from "./client";
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  notifyAuthenticationExpired,
  storeTokens
} from "./session";

jest.mock("./session", () => ({
  clearTokens: jest.fn(),
  getAccessToken: jest.fn(),
  getRefreshToken: jest.fn(),
  notifyAuthenticationExpired: jest.fn(),
  storeTokens: jest.fn()
}));

const mockedGetAccessToken = getAccessToken as jest.MockedFunction<typeof getAccessToken>;
const mockedGetRefreshToken = getRefreshToken as jest.MockedFunction<typeof getRefreshToken>;
const mockedStoreTokens = storeTokens as jest.MockedFunction<typeof storeTokens>;
const mockedClearTokens = clearTokens as jest.MockedFunction<typeof clearTokens>;
const mockedNotifyAuthenticationExpired =
  notifyAuthenticationExpired as jest.MockedFunction<typeof notifyAuthenticationExpired>;
const originalFetch = globalThis.fetch;

describe("apiRequest token refresh", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("shares one refresh request across parallel authenticated 401 responses", async () => {
    let accessToken = "a".repeat(32);
    let refreshToken = "b".repeat(32);
    const newAccessToken = "c".repeat(32);
    const newRefreshToken = "d".repeat(32);
    mockedGetAccessToken.mockImplementation(async () => accessToken);
    mockedGetRefreshToken.mockImplementation(async () => refreshToken);
    mockedStoreTokens.mockImplementation(async (tokens) => {
      accessToken = tokens.accessToken;
      refreshToken = tokens.refreshToken;
    });
    let protectedRequestCount = 0;
    const fetchMock = jest.fn(async (url: unknown) => {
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
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      Promise.all([
        apiRequest("/preferences/me", z.object({ ok: z.literal(true) })),
        apiRequest("/preferences/me", z.object({ ok: z.literal(true) }))
      ])
    ).resolves.toEqual([{ ok: true }, { ok: true }]);

    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/auth/refresh"))
    ).toHaveLength(1);
    expect(mockedStoreTokens).toHaveBeenCalledTimes(1);
    expect(accessToken).toBe(newAccessToken);
    expect(refreshToken).toBe(newRefreshToken);
  });

  it("clears the local session when refresh returns an invalid token envelope", async () => {
    mockedGetAccessToken.mockResolvedValue("a".repeat(32));
    mockedGetRefreshToken.mockResolvedValue("b".repeat(32));
    const fetchMock = jest.fn(async (url: unknown) => {
      if (String(url).endsWith("/auth/refresh")) {
        return jsonResponse(200, tokenResponseBody("bad access token", "bad refresh token"));
      }
      return jsonResponse(401, {
        code: "invalid_token",
        message: "Access token is invalid or expired."
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(apiRequest("/preferences/me", z.object({ ok: z.literal(true) }))).rejects.toThrow(
      "Authentication refresh returned an invalid response."
    );

    expect(mockedClearTokens).toHaveBeenCalledTimes(1);
    expect(mockedNotifyAuthenticationExpired).toHaveBeenCalledTimes(1);
    expect(mockedStoreTokens).not.toHaveBeenCalled();
  });
});

function jsonResponse(status: number, body?: unknown): Response {
  return responseWithText(
    status,
    jest.fn(async () => (body === undefined ? "" : JSON.stringify(body))),
    "application/json"
  );
}

function responseWithText(status: number, text: () => Promise<string>, contentType: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: jest.fn((name: string) => (name.toLowerCase() === "content-type" ? contentType : null))
    },
    arrayBuffer: jest.fn(async () => bytesFor(await text())),
    text
  } as unknown as Response;
}

function bytesFor(value: string) {
  return new TextEncoder().encode(value).buffer as ArrayBuffer;
}

function tokenResponseBody(accessToken: string, refreshToken: string) {
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: "bearer",
    user: {
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      email: "traveler@example.com",
      display_name: "Traveler",
      avatar_url: null,
      auth_provider: "email",
      role: "user"
    }
  };
}
