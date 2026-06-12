import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import { createElement, type ReactNode } from "react";

import {
  discoveryQueryKey,
  nearbyDiscoveryQueryKey
} from "@/modules/discovery/discovery.keys";
import { clearDiscoveryResponseCaches } from "@/modules/discovery/discoveryCache";

import { updatePreferences } from "./preferences.api";
import {
  userPreferencesQueryKey,
  useUpdatePreferences
} from "./preferences.queries";
import { type Preferences } from "./preferences.schemas";

jest.mock("./preferences.api", () => ({
  updatePreferences: jest.fn()
}));

jest.mock("@/modules/discovery/discoveryCache", () => ({
  clearDiscoveryResponseCaches: jest.fn()
}));

const mockedUpdatePreferences = updatePreferences as jest.MockedFunction<
  typeof updatePreferences
>;
const mockedClearDiscoveryResponseCaches =
  clearDiscoveryResponseCaches as jest.MockedFunction<typeof clearDiscoveryResponseCaches>;

describe("useUpdatePreferences", () => {
  beforeEach(() => {
    mockedUpdatePreferences.mockReset();
    mockedClearDiscoveryResponseCaches.mockReset();
  });

  it("scopes preferences by user id", () => {
    expect(userPreferencesQueryKey("guest-user")).not.toEqual(
      userPreferencesQueryKey("account-user")
    );
  });

  it("updates preference cache and invalidates discovery results", async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false }
      }
    });
    const userId = "user-1";
    const discoveryKey = nearbyDiscoveryQueryKey(
      userId,
      {
        coordinates: { latitude: 32.0853, longitude: 34.7818 },
        filters: { walkable: true }
      }
    );
    const preferences = preferencePayload();

    queryClient.setQueryData(discoveryKey, { results: [] });
    mockedUpdatePreferences.mockResolvedValue(preferences);

    const { result } = renderHook(() => useUpdatePreferences(userId), {
      wrapper: createWrapper(queryClient)
    });

    await act(async () => {
      await result.current.mutateAsync(preferences);
    });

    expect(mockedUpdatePreferences).toHaveBeenCalledWith(preferences);
    expect(queryClient.getQueryData(userPreferencesQueryKey(userId))).toEqual(preferences);
    expect(mockedClearDiscoveryResponseCaches).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryState(discoveryKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(discoveryQueryKey)).toBeUndefined();
  });
});

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

function preferencePayload(): Preferences {
  return {
    interests: ["culture", "food"],
    budget_preference: "mid_range",
    walking_preference: "transit_ok",
    travel_pace: "half_day",
    language_code: "en",
    accessibility_needs: { notes: "Step-free routes" },
    avoided_categories: ["crowds"],
    food_restrictions: ["vegetarian"]
  };
}
