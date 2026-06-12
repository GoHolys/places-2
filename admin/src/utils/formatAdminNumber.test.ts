import { describe, expect, it } from "vitest";

import { formatAdminDecimal, formatAdminInteger } from "./formatAdminNumber";

describe("formatAdminInteger", () => {
  it("formats non-negative integers with stable grouping", () => {
    expect(formatAdminInteger(0)).toBe("0");
    expect(formatAdminInteger(12345)).toBe("12,345");
  });

  it("rejects invalid integer display values", () => {
    expect(formatAdminInteger(null)).toBe("");
    expect(formatAdminInteger(Number.NaN)).toBe("");
    expect(formatAdminInteger(-1)).toBe("");
    expect(formatAdminInteger(1.5)).toBe("");
  });

  it("caps oversized integer display values", () => {
    expect(formatAdminInteger(1_000_000_000)).toBe("999,999,999+");
  });
});

describe("formatAdminDecimal", () => {
  it("formats non-negative decimal values with one fractional digit", () => {
    expect(formatAdminDecimal(0)).toBe("0.0");
    expect(formatAdminDecimal(12.34)).toBe("12.3");
    expect(formatAdminDecimal(12.35)).toBe("12.4");
  });

  it("rejects invalid decimal display values", () => {
    expect(formatAdminDecimal(undefined)).toBe("");
    expect(formatAdminDecimal(Number.POSITIVE_INFINITY)).toBe("");
    expect(formatAdminDecimal(-1)).toBe("");
  });

  it("caps oversized decimal display values", () => {
    expect(formatAdminDecimal(1_000_000_000)).toBe("999,999,999.0+");
  });
});
