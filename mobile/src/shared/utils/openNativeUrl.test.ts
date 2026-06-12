import { Linking } from "react-native";

import { openNativeUrl } from "./openNativeUrl";

jest.mock("react-native", () => ({
  Linking: {
    canOpenURL: jest.fn(),
    openURL: jest.fn()
  }
}));

const mockedLinking = Linking as jest.Mocked<typeof Linking>;

describe("openNativeUrl", () => {
  beforeEach(() => {
    mockedLinking.canOpenURL.mockReset();
    mockedLinking.openURL.mockReset();
  });

  it("opens safe HTTP URLs only after native capability checks", async () => {
    mockedLinking.canOpenURL.mockResolvedValueOnce(true);
    mockedLinking.openURL.mockResolvedValueOnce(undefined);

    await expect(openNativeUrl(" https://example.com/place ", "http")).resolves.toBe(true);

    expect(mockedLinking.canOpenURL).toHaveBeenCalledWith("https://example.com/place");
    expect(mockedLinking.openURL).toHaveBeenCalledWith("https://example.com/place");
  });

  it("rejects unsafe URLs before calling native APIs", async () => {
    await expect(openNativeUrl("https://user:password@example.com", "http")).resolves.toBe(false);
    await expect(openNativeUrl("https://localhost/place", "http")).resolves.toBe(false);
    await expect(openNativeUrl("https://192.168.1.10/place", "http")).resolves.toBe(false);
    await expect(openNativeUrl("https://[::1]/place", "http")).resolves.toBe(false);
    await expect(openNativeUrl("https://bad_host/place", "http")).resolves.toBe(false);
    await expect(openNativeUrl("https://evil.example.com/maps/dir/?api=1", "maps")).resolves.toBe(false);
    await expect(openNativeUrl("tel:12", "phone")).resolves.toBe(false);

    expect(mockedLinking.canOpenURL).not.toHaveBeenCalled();
    expect(mockedLinking.openURL).not.toHaveBeenCalled();
  });

  it("fails soft when native URL checks or opens fail", async () => {
    mockedLinking.canOpenURL
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error("native unavailable"))
      .mockResolvedValueOnce(true);
    mockedLinking.openURL.mockRejectedValueOnce(new Error("open failed"));

    await expect(
      openNativeUrl("https://www.google.com/maps/dir/?api=1&destination=1%2C2", "maps")
    ).resolves.toBe(false);
    await expect(openNativeUrl("https://example.com", "http")).resolves.toBe(false);
    await expect(openNativeUrl("tel:+1234567890", "phone")).resolves.toBe(false);
  });
});
