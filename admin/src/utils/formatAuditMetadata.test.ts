import { describe, expect, it } from "vitest";

import { formatAuditMetadata } from "./formatAuditMetadata";

describe("formatAuditMetadata", () => {
  it("serializes bounded audit metadata for display", () => {
    expect(formatAuditMetadata({ entity: "place", refreshed: true })).toBe(
      "{\"entity\":\"place\",\"refreshed\":true}"
    );
  });

  it("truncates oversized metadata display strings", () => {
    const formatted = formatAuditMetadata({ value: "x".repeat(2_100) });

    expect(formatted.length).toBe(2_003);
    expect(formatted.endsWith("...")).toBe(true);
  });

  it("returns a stable fallback for unserializable metadata", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(formatAuditMetadata(circular)).toBe("{\"unavailable\":true}");
  });
});
