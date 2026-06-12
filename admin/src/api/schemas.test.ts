import { describe, expect, it } from "vitest";

import {
  AUTH_DISPLAY_NAME_MAX_LENGTH,
  AUTH_EMAIL_MAX_LENGTH,
  adminPlaceListSchema,
  auditLogsSchema,
  auditLogSchema,
  enrichmentUpdateRequestSchema,
  moderationUpdateRequestSchema,
  placeDetailSchema,
  placeMetadataUpdateRequestSchema,
  qualityMetricsSchema,
  refreshTokenRequestSchema,
  reportsSchema,
  reportSchema,
  reportStatusUpdateRequestSchema,
  staleProviderPlacesSchema,
  staleProviderPlaceSchema,
  tokenResponseSchema,
  trendingPlacesSchema,
  trendingPlaceSchema,
  userSchema
} from "./schemas";

describe("userSchema", () => {
  it("validates known auth providers and roles", () => {
    const user = userSchema.parse({
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      email: "admin@example.com",
      display_name: "Admin",
      avatar_url: null,
      auth_provider: "email",
      role: "admin"
    });

    expect(user.role).toBe("admin");
    expect(() =>
      userSchema.parse({
        ...user,
        role: "owner"
      })
    ).toThrow();
  });

  it("rejects invalid display names", () => {
    const user = {
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      email: "admin@example.com",
      display_name: "Admin",
      avatar_url: null,
      auth_provider: "email",
      role: "admin"
    };

    expect(() => userSchema.parse({ ...user, display_name: "" })).toThrow();
    expect(() => userSchema.parse({ ...user, display_name: " Admin " })).toThrow();
    expect(() =>
      userSchema.parse({ ...user, display_name: "A".repeat(AUTH_DISPLAY_NAME_MAX_LENGTH + 1) })
    ).toThrow();
  });

  it("bounds response emails before storing admin sessions", () => {
    const user = {
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      email: "admin@example.com",
      display_name: "Admin",
      avatar_url: null,
      auth_provider: "email",
      role: "admin"
    };
    const longEmail = `${"a".repeat(AUTH_EMAIL_MAX_LENGTH - "@example.com".length + 1)}@example.com`;

    expect(userSchema.parse(user).email).toBe("admin@example.com");
    expect(() => userSchema.parse({ ...user, email: longEmail })).toThrow();
  });

  it("rejects unsafe avatar URLs", () => {
    const user = {
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      email: "admin@example.com",
      display_name: "Admin",
      avatar_url: "https://example.com/avatar.png",
      auth_provider: "email",
      role: "admin"
    };

    expect(userSchema.parse(user).avatar_url).toBe("https://example.com/avatar.png");
    expect(
      userSchema.parse({ ...user, avatar_url: "HTTPS://example.com/a.png" }).avatar_url
    ).toBe("HTTPS://example.com/a.png");
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "ftp://example.com/a.png" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "javascript:alert(1)" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "https://example.com/a.png bad" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "https://user:password@example.com/a.png" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "http://localhost:8000/a.png" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "https://192.168.1.10/a.png" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "https://bad_host/a.png" })
    ).toThrow();
  });
});

describe("tokenResponseSchema", () => {
  const user = {
    id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    email: "admin@example.com",
    display_name: "Admin",
    avatar_url: null,
    auth_provider: "email",
    role: "admin"
  };

  it("bounds token strings before storing admin sessions", () => {
    const token = "a".repeat(32);

    expect(
      tokenResponseSchema.parse({
        access_token: token,
        refresh_token: token,
        token_type: "bearer",
        user
      }).refresh_token
    ).toBe(token);
    expect(() =>
      tokenResponseSchema.parse({
        access_token: "a".repeat(31),
        refresh_token: token,
        token_type: "bearer",
        user
      })
    ).toThrow();
    expect(() =>
      tokenResponseSchema.parse({
        access_token: `${token}\n`,
        refresh_token: token,
        token_type: "bearer",
        user
      })
    ).toThrow();
    expect(() =>
      tokenResponseSchema.parse({
        access_token: "a".repeat(4097),
        refresh_token: token,
        token_type: "bearer",
        user
      })
    ).toThrow();
  });
});

describe("refreshTokenRequestSchema", () => {
  it("accepts bounded refresh tokens for logout requests", () => {
    const token = "r".repeat(32);

    expect(refreshTokenRequestSchema.parse({ refresh_token: token })).toEqual({
      refresh_token: token
    });
  });

  it("rejects malformed refresh-token request bodies", () => {
    expect(() => refreshTokenRequestSchema.parse({ refresh_token: "bad token" })).toThrow();
    expect(() =>
      refreshTokenRequestSchema.parse({ refresh_token: "r".repeat(32), extra: true })
    ).toThrow();
  });
});

describe("placeDetailSchema", () => {
  it("validates bounded provider and enrichment facts", () => {
    const place = placeDetailSchema.parse({
      ...placePayload(),
      category_labels: [" museum ", "Museum", ""]
    });

    expect(place.name).toBe("Tel Aviv Museum of Art");
    expect(place.category_labels).toEqual(["museum"]);
    expect(place.address).toBe("27 Sderot Sha'ul HaMelech");
    expect(place.rating).toBe(4.7);
    expect(place.photos[0]?.width_px).toBe(1200);
    expect(place.photos[0]?.attribution_uri).toBe("https://example.com/photographer");
  });

  it("allows local API photo proxy URLs", () => {
    const payload = placePayload();
    const photo = payload.photos[0];
    if (!photo) {
      throw new Error("Expected place payload to include a photo.");
    }
    const photoUrl = "http://localhost:8000/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/photos/places%2Fplace-ref%2Fphotos%2Fphoto";

    const place = placeDetailSchema.parse({
      ...payload,
      photos: [{ ...photo, url: photoUrl }]
    });

    expect(place.photos[0]?.url).toBe(photoUrl);
  });

  it("rejects invalid provider and enrichment facts", () => {
    expect(() => placeDetailSchema.parse({ ...placePayload(), rating: 6 })).toThrow();
    expect(() => placeDetailSchema.parse({ ...placePayload(), name: "x".repeat(301) }))
      .toThrow();
    expect(() =>
      placeDetailSchema.parse({ ...placePayload(), address: "x".repeat(1001) })
    ).toThrow();
    expect(() => placeDetailSchema.parse({ ...placePayload(), latitude: 120 })).toThrow();
    expect(() =>
      placeDetailSchema.parse({ ...placePayload(), longitude: Number.POSITIVE_INFINITY })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({ ...placePayload(), rating: Number.NaN })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({ ...placePayload(), data_freshness_at: "not-a-date" })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({ ...placePayload(), estimated_visit_minutes: 5 })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse(invalidPhotoWidthPayload())
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({ ...placePayload(), website_uri: "javascript:alert(1)" })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({ ...placePayload(), website_uri: "https://example.com bad" })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        website_uri: "https://user:password@example.com"
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        website_uri: "http://localhost:8000"
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        website_uri: "https://192.168.1.10"
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse(invalidPhotoUrlPayload())
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse(invalidPhotoAttributionUrlPayload())
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse(invalidPrivatePhotoAttributionUrlPayload())
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({ ...placePayload(), phone_number: "javascript:alert(1)" })
    ).toThrow();
  });

  it("normalizes opening hours to bounded weekday descriptions", () => {
    const parsed = placeDetailSchema.parse({
      ...placePayload(),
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
      ...placePayload(),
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
      ...placePayload(),
      best_for: [" culture ", "Culture", ""],
      practical_notes: [" Book ahead. ", ""]
    });

    expect(parsed.best_for).toEqual(["culture"]);
    expect(parsed.practical_notes).toEqual(["Book ahead."]);
  });

  it("normalizes optional enrichment text from place details", () => {
    const parsed = placeDetailSchema.parse({
      ...placePayload(),
      summary: "  A major art museum.  ",
      tourist_appeal: "  Strong permanent collection.  ",
      price_level: "  PRICE_LEVEL_MODERATE  ",
      best_time_to_visit: "  Morning  ",
      accessibility_notes: "  Step-free entrance.  "
    });

    expect(parsed.summary).toBe("A major art museum.");
    expect(parsed.tourist_appeal).toBe("Strong permanent collection.");
    expect(parsed.price_level).toBe("PRICE_LEVEL_MODERATE");
    expect(parsed.best_time_to_visit).toBe("Morning");
    expect(parsed.accessibility_notes).toBe("Step-free entrance.");
  });

  it("rejects oversized provider arrays", () => {
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        category_labels: Array.from({ length: 51 }, (_, index) => `type_${index}`)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        category_labels: ["x".repeat(81)]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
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
        ...placePayload(),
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
        ...placePayload(),
        editorial_tags: Array.from({ length: 41 }, (_, index) => `tag_${index}`)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        editorial_tags: ["x".repeat(81)]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        best_for: ["x".repeat(81)]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        practical_notes: ["x".repeat(241)]
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        best_for: Array.from({ length: 13 }, (_, index) => `tag_${index}`)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        price_level: "x".repeat(81)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        summary: "x".repeat(421)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        tourist_appeal: "x".repeat(701)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        best_time_to_visit: "x".repeat(161)
      })
    ).toThrow();
    expect(() =>
      placeDetailSchema.parse({
        ...placePayload(),
        accessibility_notes: "x".repeat(1001)
      })
    ).toThrow();
  });
});

describe("admin list response schemas", () => {
  it("rejects oversized admin result arrays", () => {
    expect(() =>
      adminPlaceListSchema.parse({
        results: Array.from({ length: 101 }, () => placePayload())
      })
    ).toThrow();
    expect(() =>
      reportsSchema.parse({
        results: Array.from({ length: 101 }, () => reportPayload())
      })
    ).toThrow();
    expect(() =>
      trendingPlacesSchema.parse({
        results: Array.from({ length: 101 }, () => trendingPayload())
      })
    ).toThrow();
    expect(() =>
      staleProviderPlacesSchema.parse({
        results: Array.from({ length: 101 }, () => staleProviderPayload())
      })
    ).toThrow();
    expect(() =>
      auditLogsSchema.parse({
        results: Array.from({ length: 251 }, () => auditPayload())
      })
    ).toThrow();
  });
});

describe("auditLogSchema", () => {
  it("truncates oversized metadata before rendering", () => {
    const parsed = auditLogSchema.parse({
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      actor_user_id: null,
      action: " place.metadata.update ",
      entity_type: " place ",
      entity_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      metadata: { blob: "x".repeat(13_000) },
      ip_address: " 203.0.113.10 ",
      user_agent: " PlacesAdmin/1.0 ",
      created_at: "2026-06-09T00:00:00Z"
    });

    expect(parsed.metadata).toEqual({ truncated: true });
    expect(parsed.action).toBe("place.metadata.update");
    expect(parsed.entity_type).toBe("place");
    expect(parsed.ip_address).toBe("203.0.113.10");
    expect(parsed.user_agent).toBe("PlacesAdmin/1.0");
    expect(
      auditLogSchema.parse({
        ...parsed,
        ip_address: "2001:db8::1"
      }).ip_address
    ).toBe("2001:db8::1");
    expect(() => auditLogSchema.parse({ ...parsed, action: "Place Moderation" }))
      .toThrow();
    expect(() => auditLogSchema.parse({ ...parsed, entity_type: "place-report" }))
      .toThrow();
    expect(() => auditLogSchema.parse({ ...parsed, ip_address: "api.example.com" }))
      .toThrow();
    expect(() => auditLogSchema.parse({ ...parsed, ip_address: "fe80::1%eth0" }))
      .toThrow();
    expect(() => auditLogSchema.parse({ ...parsed, ip_address: "203.0.113.10 bad" }))
      .toThrow();
    expect(() => auditLogSchema.parse({ ...parsed, user_agent: "a".repeat(513) }))
      .toThrow();
  });
});

describe("reportSchema", () => {
  it("normalizes and bounds report text fields", () => {
    const parsed = reportSchema.parse({
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      place_name: "  Museum  ",
      place_moderation_status: "needs_review",
      reason: "wrong_details",
      description: "  Needs correction.  ",
      status: "open"
    });

    expect(parsed.place_name).toBe("Museum");
    expect(parsed.description).toBe("Needs correction.");
    expect(
      reportSchema.parse({ ...parsed, place_name: "   ", description: "   " })
    ).toMatchObject({ place_name: null, description: null });
    expect(() => reportSchema.parse({ ...parsed, place_name: "x".repeat(301) }))
      .toThrow();
    expect(() => reportSchema.parse({ ...parsed, description: "x".repeat(1001) }))
      .toThrow();
  });
});

describe("admin quality response schemas", () => {
  it("validates optional Google Places daily budget fields", () => {
    const parsed = qualityMetricsSchema.parse({
      open_reports: 0,
      needs_review_places: 0,
      hidden_places: 0,
      stale_provider_places: 0,
      trending_places: 0,
      google_places_calls_today: 3,
      google_places_daily_call_limit: 100,
      google_places_calls_remaining_today: 97
    });

    expect(parsed.google_places_calls_remaining_today).toBe(97);
    expect(() =>
      qualityMetricsSchema.parse({
        ...parsed,
        google_places_daily_call_limit: 0
      })
    ).toThrow();
    expect(() =>
      qualityMetricsSchema.parse({
        ...parsed,
        google_places_calls_remaining_today: -1
      })
    ).toThrow();
    expect(() =>
      qualityMetricsSchema.parse({
        ...parsed,
        google_places_daily_call_limit: null,
        google_places_calls_remaining_today: 1
      })
    ).toThrow();
    expect(() =>
      qualityMetricsSchema.parse({
        ...parsed,
        google_places_daily_call_limit: 100,
        google_places_calls_remaining_today: 101
      })
    ).toThrow();
  });

  it("normalizes trending place text and categories", () => {
    const parsed = trendingPlaceSchema.parse({
      place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      name: "  Museum  ",
      city: "  Tel Aviv  ",
      categories: [" Museum ", "museum", "Photo Spots!"],
      moderation_status: "approved",
      score_24h: 0,
      score_7d: 1,
      score_30d: 2,
      computed_at: "2026-06-09T00:00:00Z",
      data_freshness_at: "2026-06-09T00:00:00Z"
    });

    expect(parsed.name).toBe("Museum");
    expect(parsed.city).toBe("Tel Aviv");
    expect(parsed.categories).toEqual(["museum", "photo_spots"]);
    expect(() => trendingPlaceSchema.parse({ ...parsed, name: "x".repeat(301) }))
      .toThrow();
    expect(() =>
      trendingPlaceSchema.parse({ ...parsed, score_7d: Number.POSITIVE_INFINITY })
    ).toThrow();
  });

  it("normalizes stale-provider place text and provider identity", () => {
    const parsed = staleProviderPlaceSchema.parse({
      place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      name: "  Museum  ",
      city: "  Tel Aviv  ",
      provider_primary: "google_places",
      provider_place_id: "  places/example  ",
      data_freshness_at: "2026-06-09T00:00:00Z"
    });

    expect(parsed.name).toBe("Museum");
    expect(parsed.city).toBe("Tel Aviv");
    expect(parsed.provider_place_id).toBe("places/example");
    expect(() =>
      staleProviderPlaceSchema.parse({ ...parsed, provider_primary: "fake_provider" })
    ).toThrow();
    expect(() =>
      staleProviderPlaceSchema.parse({ ...parsed, provider_place_id: "x".repeat(501) })
    ).toThrow();
  });
});

describe("admin mutation request schemas", () => {
  it("normalizes optional enrichment text and free-form lists", () => {
    const parsed = enrichmentUpdateRequestSchema.parse({
      place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      summary: "  A major art museum.  ",
      tourist_appeal: " ",
      best_for: [" Culture ", "culture", ""],
      practical_notes: [" Book ahead. ", ""],
      estimated_visit_minutes: 90,
      best_time_to_visit: " Morning ",
      hidden_gem_score: null,
      photo_spot_score: 0.8,
      family_friendly: true,
      rainy_day_friendly: null,
      accessibility_notes: "  Step-free entrance.  "
    });

    expect(parsed.summary).toBe("A major art museum.");
    expect(parsed.tourist_appeal).toBeNull();
    expect(parsed.best_for).toEqual(["Culture"]);
    expect(parsed.practical_notes).toEqual(["Book ahead."]);
    expect(parsed.best_time_to_visit).toBe("Morning");
    expect(parsed.accessibility_notes).toBe("Step-free entrance.");
  });

  it("rejects oversized admin enrichment and metadata updates", () => {
    const enrichment = enrichmentRequestPayload();
    expect(() =>
      enrichmentUpdateRequestSchema.parse({
        ...enrichment,
        best_for: Array.from({ length: 13 }, (_, index) => `tag_${index}`)
      })
    ).toThrow();
    expect(() =>
      enrichmentUpdateRequestSchema.parse({
        ...enrichment,
        practical_notes: ["x".repeat(241)]
      })
    ).toThrow();
    expect(() =>
      placeMetadataUpdateRequestSchema.parse({
        editorial_tags: ["x".repeat(81)],
        tourist_quality_score: 0.9,
        safety_score: null
      })
    ).toThrow();
    expect(() =>
      enrichmentUpdateRequestSchema.parse({
        ...enrichment,
        hidden_gem_score: Number.NaN
      })
    ).toThrow();
    expect(() =>
      placeMetadataUpdateRequestSchema.parse({
        editorial_tags: [],
        tourist_quality_score: Number.POSITIVE_INFINITY,
        safety_score: null
      })
    ).toThrow();
  });

  it("rejects unknown admin mutation fields", () => {
    expect(() =>
      moderationUpdateRequestSchema.parse({
        moderation_status: "approved",
        reviewed_by: "admin"
      })
    ).toThrow();
    expect(() =>
      enrichmentUpdateRequestSchema.parse({
        ...enrichmentRequestPayload(),
        moderation_status: "approved"
      })
    ).toThrow();
    expect(() =>
      placeMetadataUpdateRequestSchema.parse({
        editorial_tags: [],
        tourist_quality_score: 0.9,
        safety_score: null,
        hidden_gem_score: 1
      })
    ).toThrow();
    expect(() =>
      reportStatusUpdateRequestSchema.parse({
        status: "resolved",
        resolution_note: "Fixed"
      })
    ).toThrow();
  });
});

function invalidPhotoWidthPayload() {
  const payload = placePayload();
  const photo = payload.photos[0];
  if (!photo) {
    throw new Error("Expected place payload to include a photo.");
  }
  return {
    ...payload,
    photos: [{ ...photo, width_px: 0 }]
  };
}

function invalidPhotoUrlPayload() {
  const payload = placePayload();
  const photo = payload.photos[0];
  if (!photo) {
    throw new Error("Expected place payload to include a photo.");
  }
  return {
    ...payload,
    photos: [{ ...photo, url: "ftp://example.com/photo.jpg" }]
  };
}

function invalidPhotoAttributionUrlPayload() {
  const payload = placePayload();
  const photo = payload.photos[0];
  if (!photo) {
    throw new Error("Expected place payload to include a photo.");
  }
  return {
    ...payload,
    photos: [{ ...photo, attribution_uri: "javascript:alert(1)" }]
  };
}

function invalidPrivatePhotoAttributionUrlPayload() {
  const payload = placePayload();
  const photo = payload.photos[0];
  if (!photo) {
    throw new Error("Expected place payload to include a photo.");
  }
  return {
    ...payload,
    photos: [{ ...photo, attribution_uri: "http://localhost:8000/author" }]
  };
}

function placePayload() {
  return {
    place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    name: " Tel Aviv Museum of Art ",
    category_labels: ["museum"],
    address: " 27 Sderot Sha'ul HaMelech ",
    latitude: 32.0776,
    longitude: 34.7868,
    distance_meters: 450,
    rating: 4.7,
    review_count: 8500,
    price_level: null,
    opening_hours: { openNow: true },
    is_open_now: true,
    summary: "A major art museum.",
    tourist_appeal: "Strong permanent collection.",
    best_for: ["culture"],
    best_time_to_visit: "Morning",
    estimated_visit_minutes: 90,
    practical_notes: ["Book ahead."],
    hidden_gem_score: 0.4,
    photo_spot_score: 0.8,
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
    moderation_status: "approved",
    editorial_tags: ["culture"],
    tourist_quality_score: 0.9,
    safety_score: 0.95,
    nearby_related_places: [],
    data_freshness_at: "2026-06-09T00:00:00Z"
  };
}

function enrichmentRequestPayload() {
  return {
    place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    summary: "A major art museum.",
    tourist_appeal: "Strong permanent collection.",
    best_for: ["culture"],
    practical_notes: ["Book ahead."],
    estimated_visit_minutes: 90,
    best_time_to_visit: "Morning",
    hidden_gem_score: 0.4,
    photo_spot_score: 0.8,
    family_friendly: true,
    rainy_day_friendly: true,
    accessibility_notes: "Step-free entrance."
  };
}

function reportPayload() {
  return {
    id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    place_name: "Museum",
    place_moderation_status: "needs_review",
    reason: "wrong_details",
    description: "Needs correction.",
    status: "open"
  };
}

function trendingPayload() {
  return {
    place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    name: "Museum",
    city: "Tel Aviv",
    categories: ["museum"],
    moderation_status: "approved",
    score_24h: 0,
    score_7d: 1,
    score_30d: 2,
    computed_at: "2026-06-09T00:00:00Z",
    data_freshness_at: "2026-06-09T00:00:00Z"
  };
}

function staleProviderPayload() {
  return {
    place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    name: "Museum",
    city: "Tel Aviv",
    provider_primary: "google_places",
    provider_place_id: "places/example",
    data_freshness_at: "2026-06-09T00:00:00Z"
  };
}

function auditPayload() {
  return {
    id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    actor_user_id: null,
    action: "place.metadata.update",
    entity_type: "place",
    entity_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    metadata: {},
    ip_address: null,
    user_agent: null,
    created_at: "2026-06-09T00:00:00Z"
  };
}
