import {
  coordinateCacheKey,
  discoveryFilterSignature,
  discoveryPreferenceSignature,
  nearbyDiscoveryQueryKey
} from "./discovery.keys";

describe("nearbyDiscoveryQueryKey", () => {
  it("scopes discovery results by user id", () => {
    const input = {
      coordinates: { latitude: 32.0853, longitude: 34.7818 },
      filters: { walkable: true }
    };

    expect(nearbyDiscoveryQueryKey("guest-user", input)).not.toEqual(
      nearbyDiscoveryQueryKey("account-user", input)
    );
  });

  it("scopes discovery results by language preference", () => {
    const input = {
      coordinates: { latitude: 32.0853, longitude: 34.7818 },
      filters: { walkable: true }
    };

    expect(nearbyDiscoveryQueryKey("guest-user", { ...input, languageCode: "en" })).not.toEqual(
      nearbyDiscoveryQueryKey("guest-user", { ...input, languageCode: "he" })
    );
  });

  it("scopes discovery results by selected radius", () => {
    const input = {
      coordinates: { latitude: 32.0853, longitude: 34.7818 },
      filters: { open_now: true }
    };

    expect(
      nearbyDiscoveryQueryKey("guest-user", { ...input, radiusMeters: 1000 })
    ).not.toEqual(nearbyDiscoveryQueryKey("guest-user", { ...input, radiusMeters: 5000 }));
    expect(discoveryFilterSignature(input.filters, "en", 1000)).not.toBe(
      discoveryFilterSignature(input.filters, "en", 5000)
    );
  });

  it("scopes discovery results by preference signature", () => {
    const input = {
      coordinates: { latitude: 32.0853, longitude: 34.7818 },
      filters: { walkable: true },
      languageCode: "en"
    };

    expect(
      nearbyDiscoveryQueryKey("guest-user", {
        ...input,
        preferenceSignature: "preferences-a"
      })
    ).not.toEqual(
      nearbyDiscoveryQueryKey("guest-user", {
        ...input,
        preferenceSignature: "preferences-b"
      })
    );
    expect(discoveryFilterSignature(input.filters, "en", 2500, "preferences-a")).not.toBe(
      discoveryFilterSignature(input.filters, "en", 2500, "preferences-b")
    );
  });

  it("normalizes walkable radius scope to the backend cap", () => {
    const filters = { walkable: true };

    expect(discoveryFilterSignature(filters, "en", 5000)).toBe(
      discoveryFilterSignature(filters, "en", 1500)
    );
    expect(
      nearbyDiscoveryQueryKey("guest-user", {
        coordinates: { latitude: 32.0853, longitude: 34.7818 },
        filters,
        radiusMeters: 5000
      })
    ).toEqual(
      nearbyDiscoveryQueryKey("guest-user", {
        coordinates: { latitude: 32.0853, longitude: 34.7818 },
        filters,
        radiusMeters: 1500
      })
    );
  });

  it("normalizes invalid radius values to the default cache signature", () => {
    expect(discoveryFilterSignature({}, "en", 99)).toBe(
      discoveryFilterSignature({}, "en", 2500)
    );
  });

  it("normalizes inactive boolean filters in query keys and cache signatures", () => {
    const coordinates = { latitude: 32.0853, longitude: 34.7818 };
    const inactiveFilters = {
      open_now: false,
      walkable: false,
      budget: null,
      min_rating: null,
      categories: []
    };

    expect(discoveryFilterSignature(inactiveFilters, "en")).toBe(
      discoveryFilterSignature({}, "en")
    );
    expect(
      nearbyDiscoveryQueryKey("guest-user", {
        coordinates,
        filters: inactiveFilters
      })
    ).toEqual(
      nearbyDiscoveryQueryKey("guest-user", {
        coordinates,
        filters: {}
      })
    );
  });

  it("normalizes equivalent language tags for query keys and cache signatures", () => {
    const input = {
      coordinates: { latitude: 32.0853, longitude: 34.7818 },
      filters: { walkable: true }
    };

    expect(
      nearbyDiscoveryQueryKey("guest-user", { ...input, languageCode: " PT_BR " })
    ).toEqual(nearbyDiscoveryQueryKey("guest-user", { ...input, languageCode: "pt-br" }));
    expect(discoveryFilterSignature({ walkable: true }, " PT_BR ")).toBe(
      discoveryFilterSignature({ walkable: true }, "pt-br")
    );
  });

  it("rounds tiny coordinate jitter in query keys", () => {
    const base = {
      coordinates: { latitude: 32.0853001, longitude: 34.7818001 },
      filters: { walkable: true }
    };
    const jittered = {
      coordinates: { latitude: 32.0853002, longitude: 34.7818002 },
      filters: { walkable: true }
    };

    expect(nearbyDiscoveryQueryKey("guest-user", base)).toEqual(
      nearbyDiscoveryQueryKey("guest-user", jittered)
    );
  });

  it("canonicalizes category order for filter signatures", () => {
    expect(
      discoveryFilterSignature({ categories: ["food", "culture", "food"] }, "en")
    ).toBe(discoveryFilterSignature({ categories: ["culture", "food"] }, "en"));
  });

  it("normalizes preference signatures for equivalent preference payloads", () => {
    const left = discoveryPreferenceSignature({
      interests: ["food", "culture"],
      budget_preference: "mid_range",
      walking_preference: "transit_ok",
      travel_pace: "half_day",
      language_code: " PT_BR ",
      accessibility_needs: { second: "B", first: "A" },
      avoided_categories: ["crowds", "queues"],
      food_restrictions: ["vegetarian", "kosher"]
    });
    const right = discoveryPreferenceSignature({
      interests: ["culture", "food"],
      budget_preference: "mid_range",
      walking_preference: "transit_ok",
      travel_pace: "half_day",
      language_code: "pt-br",
      accessibility_needs: { first: "A", second: "B" },
      avoided_categories: ["queues", "crowds"],
      food_restrictions: ["kosher", "vegetarian"]
    });

    expect(left).toBe(right);
    expect(discoveryPreferenceSignature(null)).toBe("preferences:unknown");
  });

  it("uses the offline cache coordinate precision", () => {
    expect(coordinateCacheKey({ latitude: 32.0853, longitude: 34.7818 })).toBe(
      "32.085,34.782"
    );
  });
});
