import { localStorage } from "@/shared/storage/localStorage";
import { LOCAL_JSON_CACHE_MAX_CHARS } from "@/shared/storage/jsonCache";

import {
  AUTHENTICATED_USER_CACHE_MAX_AGE_MS,
  cacheAuthenticatedUser,
  cachedAuthenticatedUserKey,
  isAuthenticatedUserCacheFresh,
  readCachedAuthenticatedUser
} from "./authCache";

jest.mock("@/shared/storage/localStorage", () => {
  const localStorage = {
    delete: jest.fn(),
    getString: jest.fn(),
    set: jest.fn()
  };
  return {
    localStorage,
    deleteLocalValue: jest.fn((key: string) => {
      localStorage.delete(key);
      return true;
    }),
    readLocalString: jest.fn((key: string) => localStorage.getString(key)),
    writeLocalString: jest.fn((key: string, value: string) => {
      localStorage.set(key, value);
      return true;
    })
  };
});

type MockLocalStorage = {
  delete: jest.MockedFunction<(key: string) => void>;
  getString: jest.MockedFunction<(key: string) => string | undefined>;
  set: jest.MockedFunction<(key: string, value: string) => void>;
};

const mockedLocalStorage = localStorage as unknown as MockLocalStorage;

const user = {
  id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
  email: "traveler@example.com",
  display_name: "Traveler",
  avatar_url: null,
  auth_provider: "email",
  role: "user"
} as const;

describe("authenticated user cache", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    mockedLocalStorage.delete.mockReset();
    mockedLocalStorage.getString.mockReset();
    mockedLocalStorage.set.mockReset();
  });

  it("stores authenticated users in a timestamped cache envelope", () => {
    jest.spyOn(Date, "now").mockReturnValue(1_778_000_000_000);

    cacheAuthenticatedUser(user);

    expect(mockedLocalStorage.set).toHaveBeenCalledWith(
      cachedAuthenticatedUserKey,
      JSON.stringify({
        cached_at: 1_778_000_000_000,
        user
      })
    );
  });

  it("skips oversized authenticated user cache writes", () => {
    cacheAuthenticatedUser({
      ...user,
      display_name: "x".repeat(LOCAL_JSON_CACHE_MAX_CHARS)
    });

    expect(mockedLocalStorage.set).not.toHaveBeenCalled();
  });

  it("reads fresh authenticated user cache entries", () => {
    mockedLocalStorage.getString.mockReturnValue(
      JSON.stringify({
        cached_at: 1_778_000_000_000,
        user
      })
    );

    expect(readCachedAuthenticatedUser(1_778_000_060_000)).toEqual(user);
    expect(mockedLocalStorage.delete).not.toHaveBeenCalled();
  });

  it("clears expired, future, malformed, and legacy raw user cache entries", () => {
    const invalidPayloads = [
      JSON.stringify({
        cached_at: 1_778_000_000_000 - AUTHENTICATED_USER_CACHE_MAX_AGE_MS - 1,
        user
      }),
      JSON.stringify({
        cached_at: 1_778_000_000_001,
        user
      }),
      "{bad",
      "x".repeat(LOCAL_JSON_CACHE_MAX_CHARS + 1),
      JSON.stringify(user)
    ];

    invalidPayloads.forEach((payload) => {
      mockedLocalStorage.getString.mockReturnValue(payload);
      expect(readCachedAuthenticatedUser(1_778_000_000_000)).toBeNull();
    });

    expect(mockedLocalStorage.delete).toHaveBeenCalledTimes(invalidPayloads.length);
    expect(mockedLocalStorage.delete).toHaveBeenCalledWith(cachedAuthenticatedUserKey);
  });
});

describe("isAuthenticatedUserCacheFresh", () => {
  it("bounds authenticated user cache age", () => {
    const now = 1_778_000_000_000;

    expect(isAuthenticatedUserCacheFresh(now - AUTHENTICATED_USER_CACHE_MAX_AGE_MS, now)).toBe(
      true
    );
    expect(isAuthenticatedUserCacheFresh(now - AUTHENTICATED_USER_CACHE_MAX_AGE_MS - 1, now)).toBe(
      false
    );
    expect(isAuthenticatedUserCacheFresh(now + 1, now)).toBe(false);
  });
});
