import * as Crypto from "expo-crypto";

import { apiRequest } from "@/shared/api/client";
import { localStorage } from "@/shared/storage/localStorage";

import {
  getAnonymousSessionId,
  normalizeAnalyticsMetadata,
  normalizeAnonymousSessionId,
  recordPlaceEvent,
  roundedEventCoordinate
} from "./analytics.api";

jest.mock("expo-crypto", () => ({
  randomUUID: jest.fn()
}));

jest.mock("@/shared/storage/localStorage", () => {
  const localStorage = {
    getString: jest.fn(),
    set: jest.fn()
  };
  return {
    localStorage,
    readLocalString: jest.fn((key: string) => {
      try {
        return localStorage.getString(key);
      } catch {
        return undefined;
      }
    }),
    writeLocalString: jest.fn((key: string, value: string) => {
      try {
        localStorage.set(key, value);
        return true;
      } catch {
        return false;
      }
    })
  };
});

jest.mock("@/shared/api/client", () => ({
  apiRequest: jest.fn()
}));

type MockLocalStorage = {
  getString: jest.MockedFunction<(key: string) => string | undefined>;
  set: jest.MockedFunction<(key: string, value: string) => void>;
};

const mockedLocalStorage = localStorage as unknown as MockLocalStorage;
const mockedRandomUuid = Crypto.randomUUID as jest.MockedFunction<typeof Crypto.randomUUID>;
const mockedApiRequest = apiRequest as jest.MockedFunction<typeof apiRequest>;

describe("anonymous session ids", () => {
  beforeEach(() => {
    mockedLocalStorage.getString.mockReset();
    mockedLocalStorage.set.mockReset();
    mockedRandomUuid.mockReset();
    mockedApiRequest.mockReset();
  });

  it("normalizes ids using the backend analytics identifier contract", () => {
    expect(normalizeAnonymousSessionId(" session-123 ")).toBe("session-123");
    expect(normalizeAnonymousSessionId("bad/session")).toBeNull();
    expect(normalizeAnonymousSessionId("a".repeat(121))).toBeNull();
  });

  it("reuses and trims valid stored session ids", () => {
    mockedLocalStorage.getString.mockReturnValue(" session-123 ");

    expect(getAnonymousSessionId()).toBe("session-123");
    expect(mockedLocalStorage.set).toHaveBeenCalledWith(
      "anonymous_session_id",
      "session-123"
    );
  });

  it("replaces invalid stored session ids", () => {
    mockedLocalStorage.getString.mockReturnValue("bad/session");
    mockedRandomUuid.mockReturnValue("8b09097e-857d-4f41-9a0c-53da4ba7fb2c");

    expect(getAnonymousSessionId()).toBe("8b09097e-857d-4f41-9a0c-53da4ba7fb2c");
    expect(mockedLocalStorage.set).toHaveBeenCalledWith(
      "anonymous_session_id",
      "8b09097e-857d-4f41-9a0c-53da4ba7fb2c"
    );
  });

  it("drops analytics session ids when local storage or UUID generation fails", () => {
    mockedLocalStorage.getString.mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    mockedRandomUuid.mockImplementation(() => {
      throw new Error("crypto unavailable");
    });

    expect(getAnonymousSessionId()).toBeNull();
    expect(mockedLocalStorage.set).not.toHaveBeenCalled();
  });

  it("validates generated session ids before persisting them", () => {
    mockedLocalStorage.getString.mockReturnValue(undefined);
    mockedRandomUuid.mockReturnValue("bad/session");

    expect(getAnonymousSessionId()).toBeNull();
    expect(mockedLocalStorage.set).not.toHaveBeenCalled();
  });
});

describe("analytics event payloads", () => {
  beforeEach(() => {
    mockedLocalStorage.getString.mockReset();
    mockedLocalStorage.set.mockReset();
    mockedRandomUuid.mockReset();
    mockedApiRequest.mockReset();
    mockedLocalStorage.getString.mockReturnValue(" session-123 ");
    mockedApiRequest.mockResolvedValue(undefined);
  });

  it("rounds valid event coordinates and drops invalid ones", () => {
    expect(roundedEventCoordinate(32.0853123, -90, 90)).toBe(32.085);
    expect(roundedEventCoordinate(91, -90, 90)).toBeUndefined();
    expect(roundedEventCoordinate(Number.NaN, -90, 90)).toBeUndefined();
  });

  it("normalizes metadata to the backend analytics contract", () => {
    const normalized = normalizeAnalyticsMetadata({
      " source ": "discovery",
      blank: "",
      duplicate: "first",
      " duplicate ": "second",
      oversized: "x".repeat(501),
      nested: {
        filters: ["culture", "food", ...Array.from({ length: 30 }, (_, index) => index)],
        bad: () => undefined
      },
      tooDeep: { a: { b: { c: { d: { e: "drop" } } } } },
      invalidNumber: Number.POSITIVE_INFINITY
    });

    expect(normalized).toEqual({
      source: "discovery",
      blank: "",
      duplicate: "first",
      nested: {
        filters: [
          "culture",
          "food",
          ...Array.from({ length: 23 }, (_, index) => index)
        ]
      }
    });
  });

  it("truncates metadata that remains oversized after structural normalization", () => {
    expect(
      normalizeAnalyticsMetadata({
        arrays: Array.from({ length: 25 }, () => "x".repeat(500))
      })
    ).toEqual({ truncated: true });
  });

  it("sends rounded coordinates and normalized metadata for place-linked events", async () => {
    await recordPlaceEvent({
      eventType: "impression",
      placeId: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      latitude: 32.0853123,
      longitude: 34.7818123,
      metadata: {
        " found ": true,
        oversized: "x".repeat(501)
      }
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/events/place",
      expect.anything(),
      {
        method: "POST",
        allowAnonymousRetry: true,
        body: {
          place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
          event_type: "impression",
          anonymous_session_id: "session-123",
          latitude: 32.085,
          longitude: 34.782,
          metadata: { found: true }
        }
      }
    );
  });

  it("drops partial or invalid coordinate pairs from place-linked events", async () => {
    await recordPlaceEvent({
      eventType: "impression",
      placeId: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      latitude: 32.0853123,
      longitude: 181
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/events/place",
      expect.anything(),
      expect.objectContaining({
        body: expect.objectContaining({
          event_type: "impression",
          latitude: undefined,
          longitude: undefined
        })
      })
    );
  });

  it("drops coordinates from global-only analytics events", async () => {
    await recordPlaceEvent({
      eventType: "manual_location_search",
      latitude: 32.0853123,
      longitude: 34.7818123,
      metadata: { found: true }
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/events/place",
      expect.anything(),
      expect.objectContaining({
        body: expect.objectContaining({
          event_type: "manual_location_search",
          place_id: undefined,
          latitude: undefined,
          longitude: undefined,
          metadata: { found: true }
        })
      })
    );
  });

  it("does not throw when analytics session ids are unavailable", async () => {
    mockedLocalStorage.getString.mockReturnValue(undefined);
    mockedRandomUuid.mockImplementation(() => {
      throw new Error("crypto unavailable");
    });

    await expect(
      recordPlaceEvent({
        eventType: "manual_location_search"
      })
    ).resolves.toBeUndefined();

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/events/place",
      expect.anything(),
      expect.objectContaining({
        body: expect.objectContaining({
          event_type: "manual_location_search",
          anonymous_session_id: undefined
        })
      })
    );
  });

  it("sends preference onboarding analytics events", async () => {
    await recordPlaceEvent({
      eventType: "preference_onboarding_completed",
      metadata: {
        interests_count: 3,
        has_budget: true,
        has_walking: false,
        has_pace: true
      }
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/events/place",
      expect.anything(),
      expect.objectContaining({
        body: expect.objectContaining({
          event_type: "preference_onboarding_completed",
          metadata: {
            interests_count: 3,
            has_budget: true,
            has_walking: false,
            has_pace: true
          }
        })
      })
    );
  });

  it("normalizes valid optional place ids and drops malformed ones", async () => {
    await recordPlaceEvent({
      eventType: "open_details",
      placeId: "8B09097E-857D-4F41-9A0C-53DA4BA7FB2C"
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/events/place",
      expect.anything(),
      expect.objectContaining({
        body: expect.objectContaining({
          place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c"
        })
      })
    );

    mockedApiRequest.mockReset();
    mockedApiRequest.mockResolvedValue(undefined);
    await recordPlaceEvent({
      eventType: "open_details",
      placeId: "not-a-place-id"
    });

    expect(mockedApiRequest).not.toHaveBeenCalled();
  });

  it("drops place ids from global-only analytics events", async () => {
    await recordPlaceEvent({
      eventType: "filter_selected",
      placeId: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      metadata: { has_filters: true }
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/events/place",
      expect.anything(),
      expect.objectContaining({
        body: expect.objectContaining({
          event_type: "filter_selected",
          place_id: undefined
        })
      })
    );
  });
});
