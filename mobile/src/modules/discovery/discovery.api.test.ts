import { apiRequest } from "@/shared/api/client";

import { fetchNearbyDiscovery } from "./discovery.api";

jest.mock("@/shared/api/client", () => ({
  apiRequest: jest.fn()
}));

const mockedApiRequest = apiRequest as jest.MockedFunction<typeof apiRequest>;

describe("fetchNearbyDiscovery", () => {
  beforeEach(() => {
    mockedApiRequest.mockReset();
  });

  it("normalizes and bounds discovery request fields before sending", () => {
    void fetchNearbyDiscovery({
      coordinates: { latitude: 32.08531234, longitude: 34.78181234 },
      filters: {
        walkable: true,
        categories: [" Food ", "food", "Art Museum!"],
        min_rating: 4.5
      },
      languageCode: " PT_BR ",
      limit: 50,
      radiusMeters: 5000
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/discovery/nearby",
      expect.anything(),
      {
        method: "POST",
        allowAnonymousRetry: true,
        body: {
          latitude: 32.08531,
          longitude: 34.78181,
          radius_meters: 1500,
          filters: {
            walkable: true,
            categories: ["art_museum", "food"],
            min_rating: 4.5
          },
          limit: 50,
          language_code: "pt-br"
        }
      }
    );
  });

  it("sends the selected discovery radius when walkable is not active", () => {
    void fetchNearbyDiscovery({
      coordinates: { latitude: 32.0853, longitude: 34.7818 },
      filters: { open_now: true },
      radiusMeters: 5000
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/discovery/nearby",
      expect.anything(),
      expect.objectContaining({
        body: expect.objectContaining({
          radius_meters: 5000
        })
      })
    );
  });

  it("omits inactive filters before sending discovery requests", () => {
    void fetchNearbyDiscovery({
      coordinates: { latitude: 32.0853, longitude: 34.7818 },
      filters: {
        open_now: false,
        walkable: false,
        budget: null,
        min_rating: null,
        categories: []
      }
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/discovery/nearby",
      expect.anything(),
      expect.objectContaining({
        body: expect.objectContaining({
          filters: {}
        })
      })
    );
  });

  it("rejects invalid coordinates, limits, language codes, and radii before sending", () => {
    const input = {
      coordinates: { latitude: 32.0853, longitude: 34.7818 },
      filters: {},
      languageCode: "en",
      limit: 30
    };

    expect(() =>
      fetchNearbyDiscovery({
        ...input,
        coordinates: { latitude: 91, longitude: 34.7818 }
      })
    ).toThrow();
    expect(() => fetchNearbyDiscovery({ ...input, limit: 51 })).toThrow();
    expect(() => fetchNearbyDiscovery({ ...input, languageCode: "bad/language" })).toThrow();
    expect(() => fetchNearbyDiscovery({ ...input, radiusMeters: 99 })).toThrow();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });
});
