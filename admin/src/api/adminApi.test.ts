import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiRequest } from "./client";
import {
  login,
  logout,
  normalizeAdminPlaceFilters,
  refreshPlace,
  updateModeration,
  updateEnrichment,
  updatePlaceMetadata,
  updateReport
} from "./adminApi";
import { maxAdminCityLength, maxProviderCategoryLength } from "./schemas";

vi.mock("./client", () => ({
  apiRequest: vi.fn()
}));

const mockedApiRequest = vi.mocked(apiRequest);

beforeEach(() => {
  mockedApiRequest.mockReset();
});

describe("normalizeAdminPlaceFilters", () => {
  it("trims city filters and canonicalizes category filters", () => {
    expect(
      normalizeAdminPlaceFilters({
        status: "needs_review",
        city: "  Tel Aviv  ",
        category: " Art Museum! "
      })
    ).toEqual({
      status: "needs_review",
      city: "Tel Aviv",
      category: "art_museum"
    });
  });

  it("omits inactive filters", () => {
    expect(
      normalizeAdminPlaceFilters({
        status: "",
        city: "   ",
        category: "!!!"
      })
    ).toEqual({});
  });

  it("rejects oversized place-list filters before building a request", () => {
    expect(() =>
      normalizeAdminPlaceFilters({ city: "x".repeat(maxAdminCityLength + 1) })
    ).toThrow();
    expect(() =>
      normalizeAdminPlaceFilters({
        category: "x".repeat(maxProviderCategoryLength + 1)
      })
    ).toThrow();
  });
});

describe("admin login", () => {
  it("normalizes login email before sending credentials", () => {
    login(" Admin@Example.COM ", "correct horse battery staple");

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/auth/login",
      expect.anything(),
      {
        method: "POST",
        authenticated: false,
        body: {
          email: "admin@example.com",
          password: "correct horse battery staple"
        }
      }
    );
  });

  it("rejects invalid login input before sending a request", () => {
    expect(() => login("not-an-email", "correct horse battery staple")).toThrow();
    expect(() => login("admin@example.com", "")).toThrow();

    expect(mockedApiRequest).not.toHaveBeenCalled();
  });
});

describe("admin logout", () => {
  it("sends bounded refresh-token logout requests anonymously", () => {
    const refreshToken = "r".repeat(32);

    logout(refreshToken);

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/auth/logout",
      expect.anything(),
      {
        method: "POST",
        authenticated: false,
        body: {
          refresh_token: refreshToken
        }
      }
    );
  });

  it("rejects malformed refresh-token logout requests before sending", () => {
    expect(() => logout("bad token")).toThrow();

    expect(mockedApiRequest).not.toHaveBeenCalled();
  });
});

describe("admin place mutations", () => {
  it("validates place ids before moderation and refresh paths", () => {
    updateModeration("8B09097E-857D-4F41-9A0C-53DA4BA7FB2C", "approved");

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/admin/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/moderation",
      expect.anything(),
      {
        method: "PUT",
        body: { moderation_status: "approved" }
      }
    );

    mockedApiRequest.mockReset();
    refreshPlace("8B09097E-857D-4F41-9A0C-53DA4BA7FB2C");

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/refresh",
      expect.anything(),
      { method: "POST" }
    );

    mockedApiRequest.mockReset();
    expect(() => updateModeration("not-a-place-id", "approved")).toThrow();
    expect(() => refreshPlace("not-a-place-id")).toThrow();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });

  it("normalizes enrichment update payloads before sending", () => {
    updateEnrichment({
      placeId: "8B09097E-857D-4F41-9A0C-53DA4BA7FB2C",
      summary: "  A major art museum.  ",
      touristAppeal: "  Strong permanent collection.  ",
      bestFor: [" Culture ", "culture", ""],
      practicalNotes: [" Book ahead. ", "", "Use the side entrance."],
      estimatedVisitMinutes: 90,
      bestTimeToVisit: "  Morning  ",
      hiddenGemScore: 0.4,
      photoSpotScore: 0.8,
      familyFriendly: true,
      rainyDayFriendly: null,
      accessibilityNotes: "  Step-free entrance.  "
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/admin/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/enrichment",
      expect.anything(),
      {
        method: "PUT",
        body: {
          place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
          summary: "A major art museum.",
          tourist_appeal: "Strong permanent collection.",
          best_for: ["Culture"],
          practical_notes: ["Book ahead.", "Use the side entrance."],
          estimated_visit_minutes: 90,
          best_time_to_visit: "Morning",
          hidden_gem_score: 0.4,
          photo_spot_score: 0.8,
          family_friendly: true,
          rainy_day_friendly: null,
          accessibility_notes: "Step-free entrance."
        }
      }
    );
  });

  it("normalizes metadata update payloads before sending", () => {
    updatePlaceMetadata({
      placeId: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      editorialTags: [" Culture ", "culture", "", "Rainy day"],
      touristQualityScore: 0.9,
      safetyScore: null
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/admin/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/metadata",
      expect.anything(),
      {
        method: "PUT",
        body: {
          editorial_tags: ["Culture", "Rainy day"],
          tourist_quality_score: 0.9,
          safety_score: null
        }
      }
    );
  });

  it("rejects invalid place ids before admin place mutations", () => {
    expect(() =>
      updateEnrichment({
        placeId: "not-a-place-id",
        summary: "",
        touristAppeal: "",
        bestFor: [],
        practicalNotes: [],
        estimatedVisitMinutes: null,
        bestTimeToVisit: "",
        hiddenGemScore: null,
        photoSpotScore: null,
        familyFriendly: null,
        rainyDayFriendly: null,
        accessibilityNotes: ""
      })
    ).toThrow();
    expect(() =>
      updatePlaceMetadata({
        placeId: "not-a-place-id",
        editorialTags: [],
        touristQualityScore: null,
        safetyScore: null
      })
    ).toThrow();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });
});

describe("admin report mutations", () => {
  it("validates report ids before status update paths", () => {
    updateReport("8B09097E-857D-4F41-9A0C-53DA4BA7FB2C", "resolved");

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/admin/reports/8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      expect.anything(),
      {
        method: "PUT",
        body: { status: "resolved" }
      }
    );

    mockedApiRequest.mockReset();
    expect(() => updateReport("not-a-report-id", "resolved")).toThrow();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });
});
