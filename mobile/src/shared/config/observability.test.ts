import { resolveSentryDsnFromEnvironment } from "./observability";

describe("resolveSentryDsnFromEnvironment", () => {
  it("uses the first configured HTTPS Sentry DSN", () => {
    expect(
      resolveSentryDsnFromEnvironment([
        "${EXPO_PUBLIC_SENTRY_DSN}",
        " https://public@example.com/1 "
      ])
    ).toBe("https://public@example.com/1");
  });

  it("allows missing Sentry configuration", () => {
    expect(resolveSentryDsnFromEnvironment([])).toBeNull();
    expect(resolveSentryDsnFromEnvironment(["${EXPO_PUBLIC_SENTRY_DSN}"])).toBeNull();
  });

  it("rejects malformed or insecure Sentry DSNs", () => {
    expect(() => resolveSentryDsnFromEnvironment(["http://example.com/1"])).toThrow(
      "HTTPS"
    );
    expect(() => resolveSentryDsnFromEnvironment(["https://bad host/1"])).toThrow(
      "HTTPS"
    );
    expect(() =>
      resolveSentryDsnFromEnvironment(["https://public:secret@example.com/1"])
    ).toThrow("HTTPS");
  });
});
