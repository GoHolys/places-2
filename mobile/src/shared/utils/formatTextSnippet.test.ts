import { formatTextSnippet } from "./formatTextSnippet";

describe("formatTextSnippet", () => {
  it("trims text and drops blank values", () => {
    expect(formatTextSnippet("  Museum Plaza  ")).toBe("Museum Plaza");
    expect(formatTextSnippet("Museum\n\t Plaza\u0000 entrance")).toBe(
      "Museum Plaza entrance"
    );
    expect(formatTextSnippet("   ")).toBe("");
    expect(formatTextSnippet(null)).toBe("");
  });

  it("truncates oversized text without preserving trailing whitespace", () => {
    expect(formatTextSnippet(`${"x".repeat(239)}  y`)).toBe(`${"x".repeat(239)}...`);
  });
});
