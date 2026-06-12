import { describe, expect, it } from "vitest";

import { formatAdminTextSnippet } from "./formatAdminText";

describe("formatAdminTextSnippet", () => {
  it("trims and returns bounded text unchanged", () => {
    expect(formatAdminTextSnippet("  Needs a clearer entrance note.  ")).toBe(
      "Needs a clearer entrance note."
    );
    expect(formatAdminTextSnippet("Needs\n\tclearer\u0000entrance notes.")).toBe(
      "Needs clearer entrance notes."
    );
  });

  it("returns blank for missing or blank text", () => {
    expect(formatAdminTextSnippet(null)).toBe("");
    expect(formatAdminTextSnippet("   ")).toBe("");
  });

  it("truncates oversized text snippets", () => {
    const formatted = formatAdminTextSnippet(`${"x".repeat(260)}   `);

    expect(formatted).toBe(`${"x".repeat(240)}...`);
  });
});
