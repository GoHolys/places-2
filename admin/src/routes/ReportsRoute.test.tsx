import { describe, expect, it } from "vitest";

import { formatDisplayLabel } from "../utils/formatDisplayLabel";

describe("formatDisplayLabel", () => {
  it("formats report and moderation statuses for operators", () => {
    expect(formatDisplayLabel("wrong_hours")).toBe("Wrong Hours");
    expect(formatDisplayLabel("needs_review")).toBe("Needs Review");
    expect(formatDisplayLabel(" google_places ")).toBe("Google Places");
  });

  it("suppresses blank, malformed, and oversized labels", () => {
    expect(formatDisplayLabel(null)).toBe("");
    expect(formatDisplayLabel("")).toBe("");
    expect(formatDisplayLabel("___")).toBe("");
    expect(formatDisplayLabel("x".repeat(81))).toBe("");
  });
});
