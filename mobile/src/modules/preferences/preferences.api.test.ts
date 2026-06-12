import { apiRequest } from "@/shared/api/client";

import { updatePreferences } from "./preferences.api";

jest.mock("@/shared/api/client", () => ({
  apiRequest: jest.fn()
}));

const mockedApiRequest = apiRequest as jest.MockedFunction<typeof apiRequest>;

describe("preferences API", () => {
  beforeEach(() => {
    mockedApiRequest.mockReset();
  });

  it("normalizes preference payloads before updating", () => {
    void updatePreferences({
      interests: ["culture", "food", "culture"],
      budget_preference: "mid_range",
      walking_preference: "transit_ok",
      travel_pace: "half_day",
      language_code: " HE ",
      accessibility_needs: { " notes ": "  Step-free routes  ", empty: " " },
      avoided_categories: [" stairs ", "Stairs", ""],
      food_restrictions: [" kosher ", "Kosher", ""]
    });

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/preferences/me",
      expect.anything(),
      {
        method: "PUT",
        body: {
          interests: ["culture", "food"],
          budget_preference: "mid_range",
          walking_preference: "transit_ok",
          travel_pace: "half_day",
          language_code: "he",
          accessibility_needs: { notes: "Step-free routes" },
          avoided_categories: ["stairs"],
          food_restrictions: ["kosher"]
        }
      }
    );
  });
});
