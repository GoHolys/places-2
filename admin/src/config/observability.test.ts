import { describe, expect, it } from "vitest";

import { resolveSentryDsnFromEnvironment } from "./observability";

describe("resolveSentryDsnFromEnvironment", () => {
  it("normalizes configured HTTPS Sentry DSNs", () => {
    expect(resolveSentryDsnFromEnvironment(" https://public@example.com/1 ")).toBe(
      "https://public@example.com/1"
    );
  });

  it("allows missing Sentry configuration", () => {
    expect(resolveSentryDsnFromEnvironment(undefined)).toBeNull();
    expect(resolveSentryDsnFromEnvironment("")).toBeNull();
    expect(resolveSentryDsnFromEnvironment("${VITE_SENTRY_DSN}")).toBeNull();
  });

  it("rejects malformed or insecure Sentry DSNs", () => {
    expect(() => resolveSentryDsnFromEnvironment("http://example.com/1")).toThrow(
      "HTTPS"
    );
    expect(() => resolveSentryDsnFromEnvironment("https://bad host/1")).toThrow(
      "HTTPS"
    );
    expect(() =>
      resolveSentryDsnFromEnvironment("https://public:secret@example.com/1")
    ).toThrow("HTTPS");
  });
});
