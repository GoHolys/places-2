import { apiRequest } from "@/shared/api/client";

import {
  REPORT_DESCRIPTION_MAX_LENGTH,
  fetchPlace,
  reportPlace,
  reportPlaceRequestSchema
} from "./places.api";

jest.mock("@/shared/api/client", () => ({
  apiRequest: jest.fn()
}));

const mockedApiRequest = apiRequest as jest.MockedFunction<typeof apiRequest>;
const placeId = "8b09097e-857d-4f41-9a0c-53da4ba7fb2c";

describe("fetchPlace", () => {
  beforeEach(() => {
    mockedApiRequest.mockReset();
  });

  it("validates place ids before building detail paths", () => {
    void fetchPlace(placeId.toUpperCase());

    expect(mockedApiRequest).toHaveBeenCalledWith(
      `/places/${placeId}`,
      expect.anything()
    );

    mockedApiRequest.mockReset();
    expect(() => fetchPlace("not-a-place-id")).toThrow();
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });
});

describe("reportPlace", () => {
  beforeEach(() => {
    mockedApiRequest.mockReset();
  });

  it("normalizes report descriptions before sending", () => {
    void reportPlace(placeId, "wrong_details", "  Details need correction.  ");

    expect(mockedApiRequest).toHaveBeenCalledWith(
      `/places/${placeId}/report`,
      expect.anything(),
      {
        method: "POST",
        allowAnonymousRetry: true,
        body: {
          reason: "wrong_details",
          description: "Details need correction."
        }
      }
    );
  });

  it("omits blank descriptions", () => {
    void reportPlace(placeId, "other", "   ");

    expect(mockedApiRequest).toHaveBeenCalledWith(
      `/places/${placeId}/report`,
      expect.anything(),
      {
        method: "POST",
        allowAnonymousRetry: true,
        body: {
          reason: "other",
          description: undefined
        }
      }
    );
  });

  it("rejects oversized descriptions before sending", () => {
    expect(() =>
      reportPlace(placeId, "wrong_details", "x".repeat(REPORT_DESCRIPTION_MAX_LENGTH + 1))
    ).toThrow();

    expect(mockedApiRequest).not.toHaveBeenCalled();
  });

  it("rejects invalid place ids before sending reports", () => {
    expect(() => reportPlace("not-a-place-id", "wrong_details")).toThrow();

    expect(mockedApiRequest).not.toHaveBeenCalled();
  });

  it("rejects unknown report request body fields", () => {
    expect(() =>
      reportPlaceRequestSchema.parse({
        reason: "wrong_details",
        description: "Needs correction.",
        status: "resolved"
      })
    ).toThrow();
  });
});
