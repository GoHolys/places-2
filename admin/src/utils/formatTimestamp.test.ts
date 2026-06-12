import { describe, expect, it } from "vitest";

import { formatAdminDate, formatAdminDateTime } from "./formatTimestamp";

describe("formatAdminDateTime", () => {
  it("formats offset timestamps as bounded UTC admin labels", () => {
    expect(formatAdminDateTime("2026-06-09T16:45:00+03:00")).toBe(
      "09 Jun 2026, 13:45 UTC"
    );
    expect(formatAdminDate("2026-06-09T16:45:00+03:00")).toBe("09 Jun 2026");
  });

  it("returns blank for missing, malformed, or oversized timestamp values", () => {
    expect(formatAdminDateTime(null)).toBe("");
    expect(formatAdminDateTime("")).toBe("");
    expect(formatAdminDateTime("not-a-date")).toBe("");
    expect(formatAdminDateTime("2026-06-09")).toBe("");
    expect(formatAdminDateTime("2026-06-09T16:45:00")).toBe("");
    expect(formatAdminDateTime("2026-06-09T00:00:00Z".repeat(4))).toBe("");
  });
});
