import { apiRequest } from "@/shared/api/client";

import { savePlace, savePlaceRequestSchema, unsavePlace } from "./saved.api";

jest.mock("@/shared/api/client", () => ({
  apiRequest: jest.fn()
}));

const mockedApiRequest = apiRequest as jest.MockedFunction<typeof apiRequest>;

describe("saved API collection names", () => {
  beforeEach(() => {
    mockedApiRequest.mockReset();
  });

  it("canonicalizes collection names before saving", () => {
    savePlace("8B09097E-857D-4F41-9A0C-53DA4BA7FB2C", "R&D / Cafe Day");

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/saved-places",
      expect.anything(),
      {
        method: "POST",
        body: {
          place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
          collection_name: "r_d_cafe_day"
        }
      }
    );
  });

  it("canonicalizes collection names before unsaving one collection", () => {
    unsavePlace("8b09097e-857d-4f41-9a0c-53da4ba7fb2c", "Today List");

    expect(mockedApiRequest).toHaveBeenCalledWith(
      "/saved-places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c?collection_name=today_list",
      expect.anything(),
      { method: "DELETE" }
    );
  });

  it("rejects invalid explicit collection names", () => {
    expect(() => savePlace("8b09097e-857d-4f41-9a0c-53da4ba7fb2c", "!!!")).toThrow();
    expect(() => unsavePlace("8b09097e-857d-4f41-9a0c-53da4ba7fb2c", "")).toThrow();
  });

  it("rejects invalid place ids before saved-place requests", () => {
    expect(() => savePlace("not-a-place-id", "favorites")).toThrow();
    expect(() => unsavePlace("not-a-place-id", "favorites")).toThrow();

    expect(mockedApiRequest).not.toHaveBeenCalled();
  });

  it("rejects unknown saved-place request body fields", () => {
    expect(() =>
      savePlaceRequestSchema.parse({
        place_id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
        collection_name: "favorites",
        owner_role: "admin"
      })
    ).toThrow();
  });
});
