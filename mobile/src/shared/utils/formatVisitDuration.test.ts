import { formatVisitDuration } from "./formatVisitDuration";

describe("formatVisitDuration", () => {
  it("formats visit durations as compact hour and minute labels", () => {
    expect(formatVisitDuration(45)).toBe("45 min visit");
    expect(formatVisitDuration(60)).toBe("1 hr visit");
    expect(formatVisitDuration(90)).toBe("1 hr 30 min visit");
  });

  it("does not render invalid visit-duration values", () => {
    expect(formatVisitDuration(null)).toBe("");
    expect(formatVisitDuration(Number.NaN)).toBe("");
    expect(formatVisitDuration(Number.POSITIVE_INFINITY)).toBe("");
    expect(formatVisitDuration(9)).toBe("");
    expect(formatVisitDuration(481)).toBe("");
    expect(formatVisitDuration(10.5)).toBe("");
  });
});
