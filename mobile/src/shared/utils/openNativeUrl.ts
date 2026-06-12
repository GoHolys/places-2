import { Linking } from "react-native";

export type NativeUrlKind = "http" | "maps" | "phone";

export async function openNativeUrl(
  url: string | null | undefined,
  kind: NativeUrlKind
) {
  const normalizedUrl = normalizeNativeUrl(url);
  if (!normalizedUrl || !isAllowedNativeUrl(normalizedUrl, kind)) {
    return false;
  }
  try {
    const canOpen = await Linking.canOpenURL(normalizedUrl);
    if (!canOpen) {
      return false;
    }
    await Linking.openURL(normalizedUrl);
    return true;
  } catch {
    return false;
  }
}

function normalizeNativeUrl(url: string | null | undefined) {
  return typeof url === "string" ? url.trim() : null;
}

function isAllowedNativeUrl(url: string, kind: NativeUrlKind) {
  if (kind === "phone") {
    return /^tel:\+?\d{3,20}$/i.test(url);
  }
  if (kind === "maps") {
    return /^https:\/\/www\.google\.com\/maps\/dir\/\?[^@\s]*$/i.test(url);
  }
  return isPublicHttpNativeUrl(url);
}

function isPublicHttpNativeUrl(url: string) {
  if (/[@\s]/.test(url)) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password &&
      isPublicNativeHostname(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function isPublicNativeHostname(hostname: string) {
  const normalized = hostname.trim().toLowerCase().replace(/^\[(.*)\]$/, "$1");
  if (!normalized || normalized === "localhost" || normalized.endsWith(".localhost")) {
    return false;
  }
  if (isIpv4Address(normalized)) {
    return !isPrivateIpv4Address(normalized);
  }
  if (normalized.includes(":")) {
    return !isPrivateIpv6Address(normalized);
  }
  return isValidDnsHostname(normalized);
}

function isIpv4Address(hostname: string) {
  const parts = hostname.split(".");
  return (
    parts.length === 4 &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255)
  );
}

function isPrivateIpv4Address(hostname: string) {
  const [first = 0, second = 0] = hostname.split(".").map((part) => Number(part));
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

function isPrivateIpv6Address(hostname: string) {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "::1" ||
    normalized.startsWith("::ffff:") ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb") ||
    normalized.startsWith("2001:db8:")
  );
}

function isValidDnsHostname(hostname: string) {
  if (hostname.length > 253 || !hostname.includes(".")) {
    return false;
  }
  return hostname.split(".").every(isValidDnsLabel);
}

function isValidDnsLabel(label: string) {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
}
