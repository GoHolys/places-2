import {
  canonicalDiscoveryFilters,
  discoveryCacheSchema,
  discoveryCoordinatesSchema,
  discoveryFiltersSchema,
  discoveryRadiusMetersSchema,
  discoveryResponseSchema
} from "./discovery.schemas";

describe("discoveryResponseSchema", () => {
  it("validates backend discovery responses", () => {
    const parsed = discoveryResponseSchema.parse({
      source: "database",
      stale: false,
      results: [
        {
          place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
          name: "Tel Aviv Museum of Art",
          category_labels: ["museum"],
          latitude: 32.0776,
          longitude: 34.7868,
          distance_meters: 420,
          rating: 4.6,
          review_count: 8542,
          price_level: "PRICE_LEVEL_MODERATE",
          is_open_now: true,
          summary: "A major art museum.",
          estimated_visit_minutes: 90,
          practical_note: "Book tickets ahead.",
          reason: "Highly rated and close to you.",
          score: 0.91,
          photo_url: null,
          photo_attribution: "Museum photographer",
          photo_attribution_uri: "https://example.com/photographer"
        }
      ]
    });

    expect(parsed.results[0]?.name).toBe("Tel Aviv Museum of Art");
    expect(parsed.results[0]?.photo_attribution_uri).toBe("https://example.com/photographer");
  });

  it("normalizes bounded card text fields", () => {
    const parsed = discoveryResponseSchema.parse({
      source: "database",
      stale: false,
      results: [
        {
          ...placeSummaryPayload(),
          name: "  Tel Aviv Museum of Art  ",
          category_labels: [" museum ", "Museum", ""],
          price_level: "  PRICE_LEVEL_MODERATE  ",
          summary: "  A major art museum.  ",
          practical_note: "  Book ahead.  ",
          reason: "  Highly rated and close to you.  "
        }
      ]
    });

    expect(parsed.results[0]?.name).toBe("Tel Aviv Museum of Art");
    expect(parsed.results[0]?.category_labels).toEqual(["museum"]);
    expect(parsed.results[0]?.price_level).toBe("PRICE_LEVEL_MODERATE");
    expect(parsed.results[0]?.summary).toBe("A major art museum.");
    expect(parsed.results[0]?.practical_note).toBe("Book ahead.");
    expect(parsed.results[0]?.reason).toBe("Highly rated and close to you.");
  });

  it("rejects oversized discovery responses", () => {
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: Array.from({ length: 51 }, () => placeSummaryPayload())
      })
    ).toThrow();
  });

  it("rejects non-finite discovery result numbers", () => {
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [{ ...placeSummaryPayload(), latitude: Number.NaN }]
      })
    ).toThrow();
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [{ ...placeSummaryPayload(), score: Number.POSITIVE_INFINITY }]
      })
    ).toThrow();
  });
});

describe("discoveryFiltersSchema", () => {
  it("normalizes categories and validates rating bounds", () => {
    const parsed = discoveryFiltersSchema.parse({
      categories: [" Food ", "Culture", "Photo Spots!", "food"],
      min_rating: 4.5
    });

    expect(parsed.categories).toEqual(["culture", "food", "photo_spots"]);
    expect(() => discoveryFiltersSchema.parse({ min_rating: 6 })).toThrow();
    expect(() => discoveryFiltersSchema.parse({ min_rating: Number.NaN })).toThrow();
  });

  it("canonicalizes inactive boolean and empty filters", () => {
    expect(
      canonicalDiscoveryFilters({
        open_now: false,
        walkable: false,
        budget: null,
        min_rating: null,
        categories: []
      })
    ).toEqual({});
    expect(canonicalDiscoveryFilters({ open_now: true, walkable: true })).toEqual({
      open_now: true,
      walkable: true
    });
  });

  it("rejects unknown request fields", () => {
    expect(() =>
      discoveryCoordinatesSchema.parse({ latitude: 32.0853, longitude: 34.7818, label: "home" })
    ).toThrow();
    expect(() => discoveryFiltersSchema.parse({ categories: ["food"], sort: "distance" }))
      .toThrow();
  });
});

describe("discoveryRadiusMetersSchema", () => {
  it("matches backend radius request bounds", () => {
    expect(discoveryRadiusMetersSchema.parse(2500)).toBe(2500);
    expect(() => discoveryRadiusMetersSchema.parse(99)).toThrow();
    expect(() => discoveryRadiusMetersSchema.parse(50001)).toThrow();
    expect(() => discoveryRadiusMetersSchema.parse(1500.5)).toThrow();
  });
});

describe("discoveryCacheSchema", () => {
  it("requires a cache timestamp for offline discovery results", () => {
    expect(
      discoveryCacheSchema.parse({
        location_key: "32.078,34.787",
        filters_signature: "{}",
        cached_at: 1_778_000_000_000,
        response: {
          source: "database",
          stale: false,
          results: []
        }
      }).cached_at
    ).toBe(1_778_000_000_000);

    expect(() =>
      discoveryCacheSchema.parse({
        location_key: "32.078,34.787",
        filters_signature: "{}",
        response: {
          source: "database",
          stale: false,
          results: []
        }
      })
    ).toThrow();
  });

  it("rejects precise, out-of-range, and oversized cache metadata", () => {
    expect(() =>
      discoveryCacheSchema.parse({
        location_key: "32.0781,34.7871",
        filters_signature: "{}",
        cached_at: 1,
        response: { source: "database", stale: false, results: [] }
      })
    ).toThrow();
    expect(() =>
      discoveryCacheSchema.parse({
        location_key: "91.000,34.787",
        filters_signature: "{}",
        cached_at: 1,
        response: { source: "database", stale: false, results: [] }
      })
    ).toThrow();
    expect(() =>
      discoveryCacheSchema.parse({
        location_key: "32.078,34.787",
        filters_signature: "x".repeat(4_001),
        cached_at: 1,
        response: { source: "database", stale: false, results: [] }
      })
    ).toThrow();
  });
});

describe("placeSummarySchema", () => {
  it("rejects invalid provider facts", () => {
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [
          {
            place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
            name: "Invalid",
            category_labels: [],
            latitude: 32,
            longitude: 34,
            distance_meters: -1,
            rating: 6,
            review_count: -2,
            price_level: null,
            is_open_now: null,
            summary: null,
            estimated_visit_minutes: null,
            practical_note: null,
            reason: null,
            score: null,
            photo_url: null,
            photo_attribution: null
          }
        ]
      })
    ).toThrow();
  });

  it("rejects oversized card text fields", () => {
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [{ ...placeSummaryPayload(), name: "x".repeat(301) }]
      })
    ).toThrow();
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [{ ...placeSummaryPayload(), price_level: "x".repeat(81) }]
      })
    ).toThrow();
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [{ ...placeSummaryPayload(), category_labels: ["x".repeat(81)] }]
      })
    ).toThrow();
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [{ ...placeSummaryPayload(), summary: "x".repeat(421) }]
      })
    ).toThrow();
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [{ ...placeSummaryPayload(), practical_note: "x".repeat(241) }]
      })
    ).toThrow();
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [{ ...placeSummaryPayload(), reason: "x".repeat(301) }]
      })
    ).toThrow();
  });

  it("rejects recommendation scores outside backend bounds", () => {
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [
          {
            place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
            name: "Invalid score",
            category_labels: [],
            latitude: 32,
            longitude: 34,
            distance_meters: 10,
            rating: null,
            review_count: null,
            price_level: null,
            is_open_now: null,
            summary: null,
            estimated_visit_minutes: null,
            practical_note: null,
            reason: null,
            score: 1.1,
            photo_url: null,
            photo_attribution: null
          }
        ]
      })
    ).toThrow();
  });

  it("rejects oversized category and attribution arrays from API responses", () => {
    expect(() =>
      discoveryResponseSchema.parse({
        source: "database",
        stale: false,
        results: [
          {
            place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
            name: "Invalid categories",
            category_labels: Array.from({ length: 51 }, (_, index) => `type_${index}`),
            latitude: 32,
            longitude: 34,
            distance_meters: 10,
            rating: null,
            review_count: null,
            price_level: null,
            is_open_now: null,
            summary: null,
            estimated_visit_minutes: null,
            practical_note: null,
            reason: null,
            score: null,
            photo_url: null,
            photo_attribution: null
          }
        ]
      })
    ).toThrow();
    const payload = discoveryPayloadWithPhotoUrl(null);
    const result = payload.results[0];
    if (!result) {
      throw new Error("Expected discovery payload to include a result.");
    }
    expect(() =>
      discoveryResponseSchema.parse({
        ...payload,
        results: [{ ...result, photo_attribution: "A".repeat(501) }]
      })
    ).toThrow();
  });

  it("rejects non-http photo URLs", () => {
    expect(() => discoveryResponseSchema.parse(discoveryPayloadWithPhotoUrl("javascript:alert(1)")))
      .toThrow();
    expect(() =>
      discoveryResponseSchema.parse(discoveryPayloadWithPhotoUrl("https://example.com/p.jpg bad"))
    ).toThrow();
    expect(() =>
      discoveryResponseSchema.parse(
        discoveryPayloadWithPhotoUrl("https://user:password@example.com/p.jpg")
      )
    ).toThrow();
    expect(() =>
      discoveryResponseSchema.parse(
        discoveryPayloadWithPhotoUrl("http://localhost:8000/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/photos/places%2Fplace-ref%2Fphotos%2Fphoto")
      )
    ).not.toThrow();
    expect(() => {
      const payload = discoveryPayloadWithPhotoUrl("https://example.com/p.jpg");
      const result = payload.results[0];
      if (!result) {
        throw new Error("Expected discovery payload to include a result.");
      }
      discoveryResponseSchema.parse({
        ...payload,
        results: [{ ...result, photo_attribution_uri: "javascript:alert(1)" }]
      });
    }).toThrow();
    expect(() => {
      const payload = discoveryPayloadWithPhotoUrl("https://example.com/p.jpg");
      const result = payload.results[0];
      if (!result) {
        throw new Error("Expected discovery payload to include a result.");
      }
      discoveryResponseSchema.parse({
        ...payload,
        results: [{ ...result, photo_attribution_uri: "http://localhost:8000/author" }]
      });
    }).toThrow();
    expect(() => {
      const payload = discoveryPayloadWithPhotoUrl("https://example.com/p.jpg");
      const result = payload.results[0];
      if (!result) {
        throw new Error("Expected discovery payload to include a result.");
      }
      discoveryResponseSchema.parse({
        ...payload,
        results: [{ ...result, photo_attribution_uri: "https://192.168.1.10/author" }]
      });
    }).toThrow();
  });
});

function discoveryPayloadWithPhotoUrl(photoUrl: string | null) {
  return {
    source: "database",
    stale: false,
    results: [
      {
        place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
        name: "Invalid photo URL",
        category_labels: [],
        latitude: 32,
        longitude: 34,
        distance_meters: 10,
        rating: null,
        review_count: null,
        price_level: null,
        is_open_now: null,
        summary: null,
        estimated_visit_minutes: null,
        practical_note: null,
        reason: null,
        score: null,
        photo_url: photoUrl,
        photo_attribution: null,
        photo_attribution_uri: null
      }
    ]
  };
}

function placeSummaryPayload() {
  return {
    place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    name: "Tel Aviv Museum of Art",
    category_labels: ["museum"],
    latitude: 32,
    longitude: 34,
    distance_meters: 10,
    rating: null,
    review_count: null,
    price_level: null,
    is_open_now: null,
    summary: null,
    estimated_visit_minutes: null,
    practical_note: null,
    reason: null,
    score: null,
    photo_url: null,
    photo_attribution: null,
    photo_attribution_uri: null
  };
}
