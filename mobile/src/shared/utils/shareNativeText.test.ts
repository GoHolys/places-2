import { Share } from "react-native";

import {
  MAX_NATIVE_SHARE_MESSAGE_LENGTH,
  normalizeNativeShareMessage,
  shareNativeText
} from "./shareNativeText";

jest.mock("react-native", () => ({
  Share: {
    dismissedAction: "dismissedAction",
    sharedAction: "sharedAction",
    share: jest.fn()
  }
}));

const mockedShare = Share.share as jest.MockedFunction<typeof Share.share>;

describe("shareNativeText", () => {
  beforeEach(() => {
    mockedShare.mockReset();
  });

  it("normalizes and bounds share messages", () => {
    expect(normalizeNativeShareMessage("  Place\n\t name  ")).toBe("Place name");
    expect(normalizeNativeShareMessage("\u0000\t")).toBeNull();
    expect(normalizeNativeShareMessage("x".repeat(600))).toHaveLength(
      MAX_NATIVE_SHARE_MESSAGE_LENGTH
    );
  });

  it("reports completed and dismissed native share outcomes", async () => {
    mockedShare
      .mockResolvedValueOnce({ action: Share.sharedAction })
      .mockResolvedValueOnce({ action: Share.dismissedAction });

    await expect(shareNativeText("Place https://maps.example")).resolves.toBe("shared");
    await expect(shareNativeText("Place")).resolves.toBe("dismissed");
  });

  it("fails soft for blank messages and native share failures", async () => {
    mockedShare.mockRejectedValueOnce(new Error("share failed"));

    await expect(shareNativeText("   ")).resolves.toBe("failed");
    await expect(shareNativeText("Place")).resolves.toBe("failed");
  });
});
