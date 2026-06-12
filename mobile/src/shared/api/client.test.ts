import { z } from "zod";

import {
  apiRequest,
  apiUrlForPath,
  decodeUtf8ResponseBytes,
  hasJsonResponseContentType,
  hasOversizedJsonResponseLength,
  parseApiErrorEnvelope,
  parseJsonResponseBytes,
  parseJsonResponseText,
  resolveApiBaseUrlFromEnvironment,
  serializeJsonRequestBody,
  shouldClearTokensAfterRefreshFailure
} from "./client";
import { ApiClientError } from "./errors";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("resolveApiBaseUrlFromEnvironment", () => {
  it("uses the local API URL when no development build URL is configured", () => {
    expect(
      resolveApiBaseUrlFromEnvironment({
        configuredValues: [],
        developmentBuild: true
      })
    ).toBe("http://localhost:8000");
  });

  it("ignores Expo config placeholders and uses the first real configured value", () => {
    expect(
      resolveApiBaseUrlFromEnvironment({
        configuredValues: ["${EXPO_PUBLIC_API_BASE_URL}", "https://api.example.com/"],
        developmentBuild: false
      })
    ).toBe("https://api.example.com");
  });

  it("requires a public HTTPS API URL for production mobile builds", () => {
    expect(() =>
      resolveApiBaseUrlFromEnvironment({
        configuredValues: ["http://api.example.com"],
        developmentBuild: false
      })
    ).toThrow("public HTTPS");
    expect(() =>
      resolveApiBaseUrlFromEnvironment({
        configuredValues: ["https://localhost:8000"],
        developmentBuild: false
      })
    ).toThrow("public HTTPS");
    for (const configuredValue of [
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
          configuredValues: [configuredValue],
          developmentBuild: false
        })
      ).toThrow("public HTTPS");
    }
    expect(
      resolveApiBaseUrlFromEnvironment({
        configuredValues: ["https://api.example.com/"],
        developmentBuild: false
      })
    ).toBe("https://api.example.com");
  });

  it("rejects malformed configured API URLs", () => {
    expect(() =>
      resolveApiBaseUrlFromEnvironment({
        configuredValues: ["https://bad host"],
        developmentBuild: true
      })
    ).toThrow("valid HTTP(S)");
    expect(() =>
      resolveApiBaseUrlFromEnvironment({
        configuredValues: ["ftp://api.example.com"],
        developmentBuild: false
      })
    ).toThrow("valid HTTP(S)");
  });

  it("rejects credentialed or at-sign contaminated API URLs", () => {
    for (const configuredValue of [
      "https://user:password@api.example.com",
      "https://api.example.com/@internal"
    ]) {
      expect(() =>
        resolveApiBaseUrlFromEnvironment({
          configuredValues: [configuredValue],
          developmentBuild: false
        })
      ).toThrow("valid HTTP(S)");
    }
  });

  it("rejects path-prefixed API base URLs", () => {
    for (const configuredValue of [
      "https://api.example.com/v1",
      "https://api.example.com/api/"
    ]) {
      expect(() =>
        resolveApiBaseUrlFromEnvironment({
          configuredValues: [configuredValue],
          developmentBuild: false
        })
      ).toThrow("valid HTTP(S)");
    }
  });

  it("requires an explicit API URL for production mobile builds", () => {
    expect(() =>
      resolveApiBaseUrlFromEnvironment({
        configuredValues: ["${EXPO_PUBLIC_API_BASE_URL}"],
        developmentBuild: false
      })
    ).toThrow("required");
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
    expect(apiUrlForPath("/preferences/me?refresh=true")).toBe(
      "http://localhost:8000/preferences/me?refresh=true"
    );
  });

  it("rejects unsafe API paths before fetch", () => {
    for (const path of [
      "preferences/me",
      "//evil.example.com/preferences",
      "https://evil.example.com/preferences",
      "/preferences/me#fragment",
      "/preferences/me bad"
    ]) {
      expect(() => apiUrlForPath(path)).toThrow("relative application path");
    }
  });
});

describe("parseApiErrorEnvelope", () => {
  it("bounds backend error payloads before they reach UI state", () => {
    expect(
      parseApiErrorEnvelope({
        code: "invalid_token",
        message: "  Refresh\n token\u0000is\tinvalid or expired.  "
      })
    ).toEqual({
      code: "invalid_token",
      message: "Refresh token is invalid or expired."
    });
    expect(parseApiErrorEnvelope({ code: "Invalid Token", message: "bad" })).toBeNull();
    expect(parseApiErrorEnvelope({ code: "invalid_token", message: "\n\t\u0000" })).toBeNull();
    expect(
      parseApiErrorEnvelope({ code: "invalid_token", message: "x".repeat(301) })
    ).toBeNull();
  });
});

describe("ApiClientError", () => {
  it("normalizes direct client error constructor inputs", () => {
    const normalized = new ApiClientError(
      "  Request\n failed\u0000now  ",
      429,
      " Rate-Limit "
    );
    const oversized = new ApiClientError("x".repeat(400), 999, " 1 bad ");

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
      get: jest.fn(() => value)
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
      get: jest.fn((name: string) => (name.toLowerCase() === "content-type" ? value : null))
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

describe("apiRequest response validation", () => {
  it("disables automatic redirects for API requests", async () => {
    const fetchMock = jest.fn(async () => jsonResponse(200, { ok: true }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      apiRequest("/preferences/me", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).resolves.toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/preferences/me",
      expect.objectContaining({ redirect: "manual" })
    );
  });

  it("returns a stable timeout error for abort-style fetch failures", async () => {
    const abortError = new Error("aborted");
    abortError.name = "AbortError";
    const fetchMock = jest.fn(async () => {
      throw abortError;
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      apiRequest("/preferences/me", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Request timed out.",
      status: 408,
      code: "request_timeout"
    });
  });

  it("returns a stable network error for non-timeout fetch failures", async () => {
    const fetchMock = jest.fn(async () => {
      throw new Error("offline");
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      apiRequest("/preferences/me", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Network request failed.",
      status: 0,
      code: "network_error"
    });
  });

  it("returns a stable client error for malformed successful responses", async () => {
    const fetchMock = jest.fn(async () => jsonResponse(200, { ok: "not true" }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      apiRequest("/preferences/me", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Invalid server response.",
      status: 200,
      code: "invalid_response"
    });
  });

  it("returns a stable client error for non-JSON successful responses", async () => {
    const body = jest.fn(async () => '{"ok":true}');
    const fetchMock = jest.fn(async () => responseWithText(200, body, "text/html"));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      apiRequest("/preferences/me", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Invalid server response.",
      status: 200,
      code: "invalid_response"
    });
    expect(body).not.toHaveBeenCalled();
  });

  it("returns a stable client error for invalid UTF-8 JSON responses", async () => {
    const fetchMock = jest.fn(async () =>
      responseWithBytes(200, new Uint8Array([0xff]).buffer as ArrayBuffer, "application/json")
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      apiRequest("/preferences/me", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Invalid server response.",
      status: 200,
      code: "invalid_response"
    });
  });

  it("returns a stable client error when JSON response body reads fail", async () => {
    const fetchMock = jest.fn(async () => responseWithBodyReadFailure(200, "application/json"));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      apiRequest("/preferences/me", z.object({ ok: z.literal(true) }), {
        authenticated: false
      })
    ).rejects.toMatchObject({
      message: "Invalid server response.",
      status: 200,
      code: "invalid_response"
    });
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

function responseWithBytes(status: number, bytes: ArrayBuffer, contentType: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: jest.fn((name: string) => (name.toLowerCase() === "content-type" ? contentType : null))
    },
    arrayBuffer: jest.fn(async () => bytes)
  } as unknown as Response;
}

function responseWithBodyReadFailure(status: number, contentType: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: jest.fn((name: string) => (name.toLowerCase() === "content-type" ? contentType : null))
    },
    arrayBuffer: jest.fn(async () => {
      throw new Error("body read failed");
    })
  } as unknown as Response;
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
