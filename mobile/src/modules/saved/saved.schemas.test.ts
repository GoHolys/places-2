import { savedPlacesCacheSchema, savedPlacesSchema } from "./saved.schemas";

describe("savedPlacesSchema", () => {
  it("validates saved places with collection names", () => {
    const parsed = savedPlacesSchema.parse({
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
          reason: null,
          score: null,
          photo_url: null,
          photo_attribution: null,
          collection_name: "want_to_visit"
        }
      ]
    });

    expect(parsed.results[0]?.collection_name).toBe("want_to_visit");
  });

  it("rejects blank collection names", () => {
    expect(() =>
      savedPlacesSchema.parse({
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
            price_level: null,
            is_open_now: true,
            summary: "A major art museum.",
            estimated_visit_minutes: null,
            practical_note: null,
            reason: null,
            score: null,
            photo_url: null,
            photo_attribution: null,
            collection_name: ""
          }
        ]
      })
    ).toThrow();
  });

  it("rejects non-canonical collection names", () => {
    expect(() =>
      savedPlacesSchema.parse({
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
            price_level: null,
            is_open_now: true,
            summary: "A major art museum.",
            estimated_visit_minutes: null,
            practical_note: null,
            reason: null,
            score: null,
            photo_url: null,
            photo_attribution: null,
            collection_name: "Want To Visit"
          }
        ]
      })
    ).toThrow();
  });

  it("rejects overlong canonical collection names", () => {
    expect(() =>
      savedPlacesSchema.parse({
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
            price_level: null,
            is_open_now: true,
            summary: "A major art museum.",
            estimated_visit_minutes: null,
            practical_note: null,
            reason: null,
            score: null,
            photo_url: null,
            photo_attribution: null,
            collection_name: "a".repeat(81)
          }
        ]
      })
    ).toThrow();
  });

  it("rejects oversized saved-place responses", () => {
    const place = {
      place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      name: "Tel Aviv Museum of Art",
      category_labels: ["museum"],
      latitude: 32.0776,
      longitude: 34.7868,
      distance_meters: 420,
      rating: 4.6,
      review_count: 8542,
      price_level: null,
      is_open_now: true,
      summary: "A major art museum.",
      estimated_visit_minutes: null,
      practical_note: null,
      reason: null,
      score: null,
      photo_url: null,
      photo_attribution: null,
      collection_name: "want_to_visit"
    };

    expect(() =>
      savedPlacesSchema.parse({
        results: Array.from({ length: 201 }, () => place)
      })
    ).toThrow();
  });
});

describe("savedPlacesCacheSchema", () => {
  it("requires timestamped saved-place cache entries", () => {
    const parsed = savedPlacesCacheSchema.parse({
      user_id: "550e8400-e29b-41d4-a716-446655440000",
      cached_at: 1_778_000_000_000,
      saved_places: savedPlacesPayload()
    });

    expect(parsed.user_id).toBe("550e8400-e29b-41d4-a716-446655440000");
    expect(parsed.cached_at).toBe(1_778_000_000_000);
    expect(parsed.saved_places.results[0]?.collection_name).toBe("want_to_visit");
    expect(() => savedPlacesCacheSchema.parse(savedPlacesPayload())).toThrow();
    expect(() =>
      savedPlacesCacheSchema.parse({
        user_id: "550e8400-e29b-41d4-a716-446655440000",
        cached_at: -1,
        saved_places: savedPlacesPayload()
      })
    ).toThrow();
    expect(() =>
      savedPlacesCacheSchema.parse({
        user_id: "not-a-user-id",
        cached_at: 1_778_000_000_000,
        saved_places: savedPlacesPayload()
      })
    ).toThrow();
  });
});

function savedPlacesPayload() {
  return {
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
        price_level: null,
        is_open_now: true,
        summary: "A major art museum.",
        estimated_visit_minutes: null,
        practical_note: null,
        reason: null,
        score: null,
        photo_url: null,
        photo_attribution: null,
        collection_name: "want_to_visit"
      }
    ]
  };
}
