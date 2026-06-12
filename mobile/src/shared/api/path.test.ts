import { safeUuidValue, uuidPathSegment, uuidValue } from "./path";

describe("UUID path helpers", () => {
  const placeId = "8b09097e-857d-4f41-9a0c-53da4ba7fb2c";

  it("normalizes UUID values before they reach cache keys or path segments", () => {
    expect(uuidValue(placeId.toUpperCase())).toBe(placeId);
    expect(uuidPathSegment(placeId.toUpperCase())).toBe(placeId);
    expect(safeUuidValue(placeId.toUpperCase())).toBe(placeId);
  });

  it("rejects malformed or non-string route values without throwing", () => {
    expect(safeUuidValue("not-a-place-id")).toBeNull();
    expect(safeUuidValue(["8b09097e-857d-4f41-9a0c-53da4ba7fb2c"])).toBeNull();
    expect(safeUuidValue(undefined)).toBeNull();
  });
});
