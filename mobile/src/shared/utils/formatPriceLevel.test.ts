import { formatPriceLevel } from "./formatPriceLevel";

describe("formatPriceLevel", () => {
  it("formats provider price-level enums for display", () => {
    expect(formatPriceLevel("PRICE_LEVEL_MODERATE")).toBe("Moderate");
    expect(formatPriceLevel("PRICE_LEVEL_VERY_EXPENSIVE")).toBe("Very Expensive");
    expect(formatPriceLevel(" mid_range ")).toBe("Mid Range");
  });

  it("does not render blank, malformed, or oversized price values", () => {
    expect(formatPriceLevel(null)).toBe("");
    expect(formatPriceLevel("")).toBe("");
    expect(formatPriceLevel("PRICE_LEVEL_")).toBe("");
    expect(formatPriceLevel("$$$")).toBe("");
    expect(formatPriceLevel("x".repeat(81))).toBe("");
  });
});
