import {
  LOCAL_JSON_CACHE_MAX_CHARS,
  parseLocalJsonCache,
  stringifyLocalJsonCache
} from "./jsonCache";

describe("local JSON cache helpers", () => {
  it("parses bounded JSON cache payloads", () => {
    expect(parseLocalJsonCache('{"cached":true}')).toEqual({ cached: true });
    expect(parseLocalJsonCache("{bad")).toBeNull();
    expect(parseLocalJsonCache(undefined)).toBeNull();
  });

  it("rejects oversized cache payloads before parsing", () => {
    const oversized = "x".repeat(LOCAL_JSON_CACHE_MAX_CHARS + 1);

    expect(parseLocalJsonCache(oversized)).toBeNull();
  });

  it("stringifies only bounded cache payloads", () => {
    expect(stringifyLocalJsonCache({ cached: true })).toBe('{"cached":true}');
    expect(stringifyLocalJsonCache({ value: "x".repeat(LOCAL_JSON_CACHE_MAX_CHARS) }))
      .toBeNull();
  });

  it("returns null for unserializable cache payloads", () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;

    expect(stringifyLocalJsonCache(circular)).toBeNull();
  });
});
