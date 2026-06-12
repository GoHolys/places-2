import { normalizeCollectionName, requireCollectionName } from "./collectionNames";

describe("normalizeCollectionName", () => {
  it("matches the backend saved collection slug contract", () => {
    expect(normalizeCollectionName(" Want   To Visit ")).toBe("want_to_visit");
    expect(normalizeCollectionName("R&D / Cafe Day")).toBe("r_d_cafe_day");
    expect(normalizeCollectionName("Trip__Day  One")).toBe("trip_day_one");
  });

  it("rejects blank, punctuation-only, and overlong canonical names", () => {
    expect(normalizeCollectionName(" ")).toBeNull();
    expect(normalizeCollectionName("!!!")).toBeNull();
    expect(normalizeCollectionName("a".repeat(81))).toBeNull();
    expect(() => requireCollectionName("!!!")).toThrow();
  });
});
