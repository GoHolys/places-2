import {
  canUseCachedDiscovery,
  clearDiscoveryResponseCaches,
  DISCOVERY_CACHE_MAX_AGE_MS,
  discoveryCacheKeyPrefix,
  isDiscoveryCacheFresh
} from "./discoveryCache";
import { ApiClientError } from "@/shared/api/errors";
import { localStorage } from "@/shared/storage/localStorage";

jest.mock("@/shared/storage/localStorage", () => {
  const localStorage = {
    delete: jest.fn(),
    getAllKeys: jest.fn()
  };
  return {
    localStorage,
    deleteLocalValue: jest.fn((key: string) => {
      localStorage.delete(key);
      return true;
    }),
    readLocalKeys: jest.fn(() => localStorage.getAllKeys())
  };
});

type MockLocalStorage = {
  delete: jest.MockedFunction<(key: string) => void>;
  getAllKeys: jest.MockedFunction<() => string[]>;
};

const mockedLocalStorage = localStorage as unknown as MockLocalStorage;

describe("canUseCachedDiscovery", () => {
  it("uses cached discovery for recoverable transport and service failures", () => {
    expect(canUseCachedDiscovery(new ApiClientError("offline", 0, "network_error"))).toBe(
      true
    );
    expect(
      canUseCachedDiscovery(new ApiClientError("timeout", 408, "request_timeout"))
    ).toBe(true);
    expect(
      canUseCachedDiscovery(new ApiClientError("rate limited", 429, "rate_limit"))
    ).toBe(true);
    expect(
      canUseCachedDiscovery(new ApiClientError("server error", 503, "unavailable"))
    ).toBe(true);
  });

  it("does not hide auth, request, or schema failures behind stale cache", () => {
    expect(
      canUseCachedDiscovery(new ApiClientError("unauthorized", 401, "invalid_token"))
    ).toBe(false);
    expect(
      canUseCachedDiscovery(new ApiClientError("bad request", 400, "invalid_request"))
    ).toBe(false);
    expect(
      canUseCachedDiscovery(
        new ApiClientError("invalid request body", 0, "invalid_request_body")
      )
    ).toBe(false);
    expect(canUseCachedDiscovery(new Error("schema mismatch"))).toBe(false);
  });
});

describe("isDiscoveryCacheFresh", () => {
  it("accepts cache entries within the discovery cache age limit", () => {
    expect(isDiscoveryCacheFresh(10_000, 10_000 + DISCOVERY_CACHE_MAX_AGE_MS)).toBe(
      true
    );
  });

  it("rejects expired or future cache entries", () => {
    expect(
      isDiscoveryCacheFresh(10_000, 10_001 + DISCOVERY_CACHE_MAX_AGE_MS)
    ).toBe(false);
    expect(isDiscoveryCacheFresh(10_001, 10_000)).toBe(false);
  });

  it("rejects invalid timestamp values", () => {
    expect(isDiscoveryCacheFresh(-1, 10_000)).toBe(false);
    expect(isDiscoveryCacheFresh(10_000.5, 20_000)).toBe(false);
  });
});

describe("clearDiscoveryResponseCaches", () => {
  beforeEach(() => {
    mockedLocalStorage.delete.mockReset();
    mockedLocalStorage.getAllKeys.mockReset();
  });

  it("clears current and legacy discovery response caches only", () => {
    mockedLocalStorage.getAllKeys.mockReturnValue([
      "last_discovery_response_v3:user-1",
      "last_discovery_response_v4:user-1",
      "last_discovery_response_v5:user-1",
      `${discoveryCacheKeyPrefix}:user-1`,
      "place_detail_abc"
    ]);

    clearDiscoveryResponseCaches();

    expect(mockedLocalStorage.delete.mock.calls.map(([key]) => key).sort()).toEqual([
      "last_discovery_response_v3:user-1",
      "last_discovery_response_v4:user-1",
      "last_discovery_response_v5:user-1",
      `${discoveryCacheKeyPrefix}:user-1`
    ]);
  });
});
