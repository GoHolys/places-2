import {
  interestOptions,
  preferencesSchema,
  preferencesUpdateSchema
} from "./preferences.schemas";

describe("preferencesSchema", () => {
  it("exposes every plan-defined travel style interest", () => {
    expect(interestOptions).toEqual([
      "culture",
      "food",
      "nightlife",
      "nature",
      "hidden_gems",
      "shopping",
      "family",
      "romantic",
      "budget",
      "photo_spots"
    ]);
  });

  it("validates typed preference payloads", () => {
    const parsed = preferencesSchema.parse({
      interests: ["culture", "food"],
      budget_preference: "budget",
      walking_preference: "nearby_only",
      travel_pace: "quick_stop",
      language_code: "en",
      accessibility_needs: { notes: "Step-free routes" },
      avoided_categories: ["stairs"],
      food_restrictions: ["kosher"]
    });

    expect(parsed.interests).toEqual(["culture", "food"]);
  });

  it("normalizes free-form values like the backend", () => {
    const parsed = preferencesSchema.parse({
      interests: ["culture", "food", "culture"],
      budget_preference: null,
      walking_preference: null,
      travel_pace: null,
      language_code: " PT_BR ",
      accessibility_needs: { " notes ": "  Step-free routes  ", empty: "  " },
      avoided_categories: [" stairs ", "Stairs", ""],
      food_restrictions: [" kosher ", "Kosher", ""]
    });

    expect(parsed).toMatchObject({
      interests: ["culture", "food"],
      language_code: "pt-br",
      accessibility_needs: { notes: "Step-free routes" },
      avoided_categories: ["stairs"],
      food_restrictions: ["kosher"]
    });
  });

  it("rejects unknown interests", () => {
    expect(() =>
      preferencesSchema.parse({
        interests: ["made_up_interest"],
        budget_preference: null,
        walking_preference: null,
        travel_pace: null,
        language_code: "en",
        accessibility_needs: {},
        avoided_categories: [],
        food_restrictions: []
      })
    ).toThrow();
  });

  it("rejects malformed language codes", () => {
    expect(() =>
      preferencesSchema.parse({
        interests: [],
        budget_preference: null,
        walking_preference: null,
        travel_pace: null,
        language_code: "bad/language",
        accessibility_needs: {},
        avoided_categories: [],
        food_restrictions: []
      })
    ).toThrow();
  });

  it("rejects duplicate accessibility keys after trimming", () => {
    expect(() =>
      preferencesSchema.parse({
        interests: [],
        budget_preference: null,
        walking_preference: null,
        travel_pace: null,
        language_code: "en",
        accessibility_needs: { notes: "Step-free routes", " notes ": "Duplicate" },
        avoided_categories: [],
        food_restrictions: []
      })
    ).toThrow();
  });

  it("keeps responses additive but rejects unknown update fields", () => {
    const response = preferencesSchema.parse({
      interests: [],
      budget_preference: null,
      walking_preference: null,
      travel_pace: null,
      language_code: "en",
      accessibility_needs: {},
      avoided_categories: [],
      food_restrictions: [],
      server_added_field: true
    });

    expect(response).not.toHaveProperty("server_added_field");
    expect(() =>
      preferencesUpdateSchema.parse({
        interests: [],
        budget_preference: null,
        walking_preference: null,
        travel_pace: null,
        language_code: "en",
        accessibility_needs: {},
        avoided_categories: [],
        food_restrictions: [],
        server_added_field: true
      })
    ).toThrow();
  });
});
