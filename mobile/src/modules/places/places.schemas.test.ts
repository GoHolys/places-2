import { placeDetailCacheSchema, placeDetailSchema } from "./places.schemas";

describe("placeDetailSchema", () => {
  it("validates place details with related places", () => {
    const parsed = placeDetailSchema.parse(placeDetailPayload());

    expect(parsed.nearby_related_places).toEqual([]);
    expect(parsed.accessibility_notes).toBe("Step-free entrance.");
    expect(parsed.photos[0]?.attribution_uri).toBe("https://example.com/photographer");
  });

  it("allows local API photo proxy URLs", () => {
    const payload = placeDetailPayload();
    const photo = payload.photos[0];
    if (!photo) {
      throw new Error("Expected place payload to include a photo.");
    }
    const photoUrl = "http://localhost:8000/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/photos/places%2Fplace-ref%2Fphotos%2Fphoto";

    const parsed = placeDetailSchema.parse({
      ...payload,
      photos: [{ ...photo, url: photoUrl }]
    });

    expect(parsed.photos[0]?.url).toBe(photoUrl);
  });

  it("defaults optional enrichment fields for older cached details", () => {
    const {
      accessibility_notes: accessibilityNotes,
      best_for: bestFor,
      family_friendly: familyFriendly,
      rainy_day_friendly: rainyDayFriendly,
      ...legacyPayload
    } = placeDetailPayload();
    expect(accessibilityNotes).toBe("Step-free entrance.");
    expect(bestFor).toEqual(["culture", "photography"]);
    expect(familyFriendly).toBe(true);
    expect(rainyDayFriendly).toBe(true);

    const parsed = placeDetailSchema.parse({
      ...legacyPayload,
      hidden_gem_score: 0.4,
      moderation_status: "approved",
      tourist_quality_score: 0.8
    });

    expect(parsed.best_for).toEqual([]);
    expect(parsed.accessibility_notes).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(parsed, "hidden_gem_score")).toBe(false);
  });

  it("normalizes opening hours to bounded weekday descriptions", () => {
    const parsed = placeDetailSchema.parse({
      ...placeDetailPayload(),
      opening_hours: {
        openNow: true,
        weekdayDescriptions: [
          " Monday: 10:00 AM - 6:00 PM ",
          "x".repeat(161),
          "",
          "Tuesday:\u0000 10:00\tAM\n-\r 6:00 PM",
          "Wednesday: 10:00 AM - 6:00 PM",
          "Thursday: 10:00 AM - 6:00 PM",
          "Friday: 10:00 AM - 6:00 PM",
          "Saturday: 10:00 AM - 6:00 PM",
          "Sunday: 10:00 AM - 6:00 PM",
          "Ignored: 10:00 AM - 6:00 PM"
        ],
        periods: [{ blob: "x".repeat(20_000) }]
      }
    });

    expect(parsed.opening_hours).toEqual({
      openNow: true,
      weekdayDescriptions: [
        "Monday: 10:00 AM - 6:00 PM",
        "Tuesday: 10:00 AM - 6:00 PM",
        "Wednesday: 10:00 AM - 6:00 PM",
        "Thursday: 10:00 AM - 6:00 PM",
        "Friday: 10:00 AM - 6:00 PM",
        "Saturday: 10:00 AM - 6:00 PM",
        "Sunday: 10:00 AM - 6:00 PM"
      ]
    });
  });

  it("normalizes legacy weekday_text opening hours", () => {
    const parsed = placeDetailSchema.parse({
      ...placeDetailPayload(),
      opening_hours: {
        weekday_text: [" Monday: 10:00 AM - 6:00 PM "]
      }
    });

    expect(parsed.opening_hours).toEqual({
      weekdayDescriptions: ["Monday: 10:00 AM - 6:00 PM"]
    });
  });

  it("normalizes enrichment arrays from place details", () => {
    const parsed = placeDetailSchema.parse({
      ...placeDetailPayload(),
      best_for: [" culture ", "Culture", ""],
      practical_notes: [" Book ahead. ", ""]
    });

    expect(parsed.best_for).toEqual(["culture"]);
    expect(parsed.practical_notes).toEqual(["Book ahead."]);
  });

  it("normalizes optional enrichment text from place details", () => {
    const parsed = placeDetailSchema.parse({
      ...placeDetailPayload(),
      name: "  Tel Aviv Museum of Art  ",
      category_labels: [" museum ", "Museum", ""],
      address: "  1 Museum Way  ",
      summary: "  A major art museum.  ",
      tourist_appeal: "  Strong permanent collection.  ",
      price_level: "  PRICE_LEVEL_MODERATE  ",
      best_time_to_visit: "  Morning  ",
      accessibility_notes: "  Step-free entrance.  "
    });

    expect(parsed.name).toBe("Tel Aviv Museum of Art");
    expect(parsed.category_labels).toEqual(["museum"]);
    expect(parsed.address).toBe("1 Museum Way");
    expect(parsed.summary).toBe("A major art museum.");
    expect(parsed.tourist_appeal).toBe("Strong permanent collection.");
    expect(parsed.price_level).toBe("PRICE_LEVEL_MODERATE");
    expect(parsed.best_time_to_visit).toBe("Morning");
    expect(parsed.accessibility_notes).toBe("Step-free entrance.");
  });

  it("rejects invalid detail facts", () => {
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        rating: 6,
        estimated_visit_minutes: 5
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        data_freshness_at: "not-a-date"
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        website_uri: "javascript:alert(1)"
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        website_uri: "https://example.com bad"
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        website_uri: "https://user:password@example.com"
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        website_uri: "http://localhost:8000"
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        website_uri: "https://192.168.1.10"
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        photos: [
          {
            name: "places/photo",
            url: "ftp://example.com/photo.jpg",
            width_px: 1200,
            height_px: 800,
            attribution: null
          }
        ]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        photos: [
          {
            name: "places/photo",
            url: "https://example.com/photo.jpg",
            width_px: 1200,
            height_px: 800,
            attribution: "Provider attribution",
            attribution_uri: "javascript:alert(1)"
          }
        ]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        photos: [
          {
            name: "places/photo",
            url: "https://example.com/photo.jpg",
            width_px: 1200,
            height_px: 800,
            attribution: "Provider attribution",
            attribution_uri: "http://localhost:8000/author"
          }
        ]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        photos: [
          {
            name: "places/photo",
            url: "https://example.com/photo.jpg bad",
            width_px: 1200,
            height_px: 800,
            attribution: null
          }
        ]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        photos: [
          {
            name: "places/photo",
            url: "https://user:password@example.com/photo.jpg",
            width_px: 1200,
            height_px: 800,
            attribution: null
          }
        ]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        phone_number: "javascript:alert(1)"
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({ ...placeDetailPayload(), longitude: Number.POSITIVE_INFINITY })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({ ...placeDetailPayload(), rating: Number.NaN })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        best_for: ["x".repeat(81)]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        practical_notes: ["x".repeat(241)]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        name: "x".repeat(301)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        address: "x".repeat(1001)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        price_level: "x".repeat(81)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        category_labels: ["x".repeat(81)]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        summary: "x".repeat(421)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        tourist_appeal: "x".repeat(701)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        best_time_to_visit: "x".repeat(161)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        accessibility_notes: "x".repeat(1001)
      })
    ).toThrow();
  });

  it("rejects oversized provider arrays in place details", () => {
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        category_labels: Array.from({ length: 51 }, (_, index) => `type_${index}`)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        photos: Array.from({ length: 21 }, (_, index) => ({
          name: `places/place-ref/photos/${index}`,
          url: "https://example.com/photo.jpg",
          width_px: 1200,
          height_px: 800,
          attribution: null
        }))
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        nearby_related_places: Array.from({ length: 6 }, (_, index) => ({
          place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
          name: `Related ${index}`,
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
          photo_attribution: null
        }))
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placeDetailPayload(),
        best_for: Array.from({ length: 13 }, (_, index) => `tag_${index}`)
      })
    ).toThrow();
  });
});

describe("placeDetailCacheSchema", () => {
  it("requires timestamped place detail cache entries", () => {
    const parsed = placeDetailCacheSchema.parse({
      cached_at: 1_778_000_000_000,
      place: placeDetailPayload()
    });

    expect(parsed.cached_at).toBe(1_778_000_000_000);
    expect(parsed.place.name).toBe("Tel Aviv Museum of Art");
    expect(() => placeDetailCacheSchema.parse(placeDetailPayload())).toThrow();
    expect(() =>
      placeDetailCacheSchema.parse({
        cached_at: -1,
        place: placeDetailPayload()
      })
    ).toThrow();
  });
});

function placeDetailPayload() {
  return {
    place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    name: "Tel Aviv Museum of Art",
    category_labels: ["museum"],
    address: "27 Sderot Sha'ul HaMelech",
    latitude: 32.0776,
    longitude: 34.7868,
    distance_meters: null,
    rating: 4.6,
    review_count: 8542,
    price_level: "PRICE_LEVEL_MODERATE",
    opening_hours: { openNow: true },
    is_open_now: true,
    summary: "A major art museum.",
    tourist_appeal: "Strong permanent collection.",
    best_for: ["culture", "photography"],
    best_time_to_visit: null,
    estimated_visit_minutes: 90,
    practical_notes: [],
    family_friendly: true,
    rainy_day_friendly: true,
    accessibility_notes: "Step-free entrance.",
    website_uri: null,
    phone_number: null,
    photos: [
      {
        name: "places/place-ref/photos/photo",
        url: "https://example.com/photo.jpg",
        width_px: 1200,
        height_px: 800,
        attribution: "Museum photographer",
        attribution_uri: "https://example.com/photographer"
      }
    ],
    nearby_related_places: [],
    data_freshness_at: "2026-06-09T00:00:00Z"
  };
}
