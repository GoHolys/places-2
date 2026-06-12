import { localStorage } from "@/shared/storage/localStorage";

import { clearLocalSessionCaches } from "./privacy";

jest.mock("@/shared/storage/localStorage", () => {
  const localStorage = {
    clearAll: jest.fn(),
    delete: jest.fn(),
    getAllKeys: jest.fn()
  };
  return {
    localStorage,
    clearLocalValues: jest.fn(() => {
      localStorage.clearAll();
      return true;
    }),
    deleteLocalValue: jest.fn((key: string) => {
      localStorage.delete(key);
      return true;
    }),
    readLocalKeys: jest.fn(() => localStorage.getAllKeys())
  };
});

jest.mock("./auth.api", () => ({
  deleteAccount: jest.fn()
}));

type MockLocalStorage = {
  clearAll: jest.MockedFunction<() => void>;
  delete: jest.MockedFunction<(key: string) => void>;
  getAllKeys: jest.MockedFunction<() => string[]>;
};

const mockedLocalStorage = localStorage as unknown as MockLocalStorage;

describe("clearLocalSessionCaches", () => {
  beforeEach(() => {
    mockedLocalStorage.clearAll.mockReset();
    mockedLocalStorage.delete.mockReset();
    mockedLocalStorage.getAllKeys.mockReset();
  });

  it("clears current and legacy per-session cache prefixes", () => {
    mockedLocalStorage.getAllKeys.mockReturnValue([
      "anonymous_session_id",
      "last_discovery_response_v3:user-1",
      "last_discovery_response_v4:user-1",
      "last_discovery_response_v5:user-1",
      "last_discovery_response_v6:user-1",
      "place_detail_abc",
      "preferences_onboarding_dismissed_v2:user-1",
      "preferences_onboarding_dismissed_v3:user-1",
      "saved_places_cache_v2:user-1",
      "auth_cached_user_v1"
    ]);

    clearLocalSessionCaches();

    expect(mockedLocalStorage.delete.mock.calls.map(([key]) => key).sort()).toEqual([
      "anonymous_session_id",
      "auth_cached_user_v1",
      "last_discovery_response_v3:user-1",
      "last_discovery_response_v4:user-1",
      "last_discovery_response_v5:user-1",
      "last_discovery_response_v6:user-1",
      "place_detail_abc",
      "preferences_onboarding_dismissed_v2:user-1",
      "preferences_onboarding_dismissed_v3:user-1",
      "saved_places_cache_v2:user-1"
    ]);
  });
});
