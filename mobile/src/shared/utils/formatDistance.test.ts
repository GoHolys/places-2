import { formatDistance } from "./formatDistance";

describe("formatDistance", () => {
  it("formats meters and kilometers", () => {
    expect(formatDistance(450)).toBe("450 m");
    expect(formatDistance(1650)).toBe("1.6 km");
  });

  it("does not render invalid distance values", () => {
    expect(formatDistance(null)).toBe("");
    expect(formatDistance(Number.NaN)).toBe("");
    expect(formatDistance(Number.POSITIVE_INFINITY)).toBe("");
    expect(formatDistance(-1)).toBe("");
  });
});
