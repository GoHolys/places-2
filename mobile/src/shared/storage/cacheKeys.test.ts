import { userScopedCacheKey } from "./cacheKeys";

describe("userScopedCacheKey", () => {
  const userId = "8b09097e-857d-4f41-9a0c-53da4ba7fb2c";

  it("builds bounded user-scoped cache keys from normalized UUIDs", () => {
    expect(userScopedCacheKey("saved_places_cache_v2", userId.toUpperCase())).toBe(
      `saved_places_cache_v2:${userId}`
    );
  });

  it("opts out of cache keys for malformed user ids", () => {
    expect(userScopedCacheKey("saved_places_cache_v2", "not-a-user-id")).toBeNull();
    expect(userScopedCacheKey("saved_places_cache_v2", [userId])).toBeNull();
  });

  it("rejects unsafe cache prefixes", () => {
    expect(() => userScopedCacheKey("saved places", userId)).toThrow("Cache key prefix");
    expect(() => userScopedCacheKey("x".repeat(82), userId)).toThrow("Cache key prefix");
  });
});
