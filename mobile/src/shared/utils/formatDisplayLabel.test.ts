import { formatDisplayLabel } from "./formatDisplayLabel";

describe("formatDisplayLabel", () => {
  it("formats enum-style and slug-style labels for display", () => {
    expect(formatDisplayLabel("hidden_gems")).toBe("Hidden Gems");
    expect(formatDisplayLabel(" photo-spots ")).toBe("Photo Spots");
    expect(formatDisplayLabel("family friendly")).toBe("Family Friendly");
  });

  it("does not render blank, malformed, or oversized labels", () => {
    expect(formatDisplayLabel(null)).toBe("");
    expect(formatDisplayLabel("")).toBe("");
    expect(formatDisplayLabel("___")).toBe("");
    expect(formatDisplayLabel("x".repeat(81))).toBe("");
  });
});
