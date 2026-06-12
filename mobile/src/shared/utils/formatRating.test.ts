import { formatRating } from "./formatRating";

describe("formatRating", () => {
  it("formats rating and review count", () => {
    expect(formatRating(4.64, 1540)).toBe("4.6 (1,540)");
    expect(formatRating(4.64, null)).toBe("4.6");
    expect(formatRating(4.64, 1_000_000_000)).toBe("4.6 (999,999,999+)");
  });

  it("does not render invalid rating or review count values", () => {
    expect(formatRating(null, 100)).toBe("No rating");
    expect(formatRating(Number.NaN, 100)).toBe("No rating");
    expect(formatRating(Number.POSITIVE_INFINITY, 100)).toBe("No rating");
    expect(formatRating(6, 100)).toBe("No rating");
    expect(formatRating(4.6, Number.NaN)).toBe("4.6");
    expect(formatRating(4.6, -1)).toBe("4.6");
    expect(formatRating(4.6, 10.5)).toBe("4.6");
    expect(formatRating(4.6, Number.MAX_SAFE_INTEGER + 1)).toBe("4.6");
  });
});
