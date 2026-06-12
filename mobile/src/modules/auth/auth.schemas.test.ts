import {
  AUTH_DISPLAY_NAME_MAX_LENGTH,
  AUTH_EMAIL_MAX_LENGTH,
  refreshTokenRequestSchema,
  tokenResponseSchema,
  userSchema
} from "./auth.schemas";

describe("userSchema", () => {
  it("validates known auth providers and roles", () => {
    const user = userSchema.parse({
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      email: "traveler@example.com",
      display_name: "Traveler",
      avatar_url: null,
      auth_provider: "email",
      role: "user"
    });

    expect(user.auth_provider).toBe("email");
    expect(() =>
      userSchema.parse({
        ...user,
        auth_provider: "unknown"
      })
    ).toThrow();
  });

  it("rejects invalid display names", () => {
    const user = {
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      email: "traveler@example.com",
      display_name: "Traveler",
      avatar_url: null,
      auth_provider: "email",
      role: "user"
    };

    expect(() => userSchema.parse({ ...user, display_name: "" })).toThrow();
    expect(() => userSchema.parse({ ...user, display_name: " Traveler " })).toThrow();
    expect(() =>
      userSchema.parse({ ...user, display_name: "A".repeat(AUTH_DISPLAY_NAME_MAX_LENGTH + 1) })
    ).toThrow();
  });

  it("bounds response emails before caching or rendering", () => {
    const user = {
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      email: "traveler@example.com",
      display_name: "Traveler",
      avatar_url: null,
      auth_provider: "email",
      role: "user"
    };
    const longEmail = `${"a".repeat(AUTH_EMAIL_MAX_LENGTH - "@example.com".length + 1)}@example.com`;

    expect(userSchema.parse(user).email).toBe("traveler@example.com");
    expect(() => userSchema.parse({ ...user, email: longEmail })).toThrow();
  });

  it("rejects unsafe avatar URLs", () => {
    const user = {
      id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
      email: "traveler@example.com",
      display_name: "Traveler",
      avatar_url: "https://example.com/avatar.png",
      auth_provider: "email",
      role: "user"
    };

    expect(userSchema.parse(user).avatar_url).toBe("https://example.com/avatar.png");
    expect(
      userSchema.parse({ ...user, avatar_url: "HTTPS://example.com/a.png" }).avatar_url
    ).toBe("HTTPS://example.com/a.png");
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "ftp://example.com/a.png" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "javascript:alert(1)" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "https://example.com/a.png bad" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "https://user:password@example.com/a.png" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "http://localhost:8000/a.png" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "https://192.168.1.10/a.png" })
    ).toThrow();
    expect(() =>
      userSchema.parse({ ...user, avatar_url: "https://bad_host/a.png" })
    ).toThrow();
  });
});

describe("tokenResponseSchema", () => {
  const user = {
    id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
    email: "traveler@example.com",
    display_name: "Traveler",
    avatar_url: null,
    auth_provider: "email",
    role: "user"
  };

  it("bounds token strings before storing sessions", () => {
    const token = "a".repeat(32);

    expect(
      tokenResponseSchema.parse({
        access_token: token,
        refresh_token: token,
        token_type: "bearer",
        user
      }).access_token
    ).toBe(token);
    expect(() =>
      tokenResponseSchema.parse({
        access_token: "a".repeat(31),
        refresh_token: token,
        token_type: "bearer",
        user
      })
    ).toThrow();
    expect(() =>
      tokenResponseSchema.parse({
        access_token: ` ${token} `,
        refresh_token: token,
        token_type: "bearer",
        user
      })
    ).toThrow();
    expect(() =>
      tokenResponseSchema.parse({
        access_token: "a".repeat(4097),
        refresh_token: token,
        token_type: "bearer",
        user
      })
    ).toThrow();
  });
});

describe("refreshTokenRequestSchema", () => {
  it("accepts bounded refresh tokens for logout and refresh-style requests", () => {
    const token = "r".repeat(32);

    expect(refreshTokenRequestSchema.parse({ refresh_token: token })).toEqual({
      refresh_token: token
    });
  });

  it("rejects malformed refresh-token request bodies", () => {
    expect(() => refreshTokenRequestSchema.parse({ refresh_token: "bad token" })).toThrow();
    expect(() =>
      refreshTokenRequestSchema.parse({ refresh_token: "r".repeat(32), extra: true })
    ).toThrow();
  });
});
