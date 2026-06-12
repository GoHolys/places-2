import { Share } from "react-native";

export const MAX_NATIVE_SHARE_MESSAGE_LENGTH = 500;

export type NativeShareOutcome = "shared" | "dismissed" | "failed";

export async function shareNativeText(message: string): Promise<NativeShareOutcome> {
  const normalizedMessage = normalizeNativeShareMessage(message);
  if (!normalizedMessage) {
    return "failed";
  }
  try {
    const result = await Share.share({ message: normalizedMessage });
    return result.action === Share.dismissedAction ? "dismissed" : "shared";
  } catch {
    return "failed";
  }
}

export function normalizeNativeShareMessage(message: string) {
  const normalized = message
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized ? normalized.slice(0, MAX_NATIVE_SHARE_MESSAGE_LENGTH) : null;
}
