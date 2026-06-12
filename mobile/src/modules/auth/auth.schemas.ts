import { z } from "zod";

const httpUrlPattern = /^https?:\/\/[^/@\s?#][^@\s]*$/i;
export const AUTH_EMAIL_MAX_LENGTH = 320;
export const AUTH_DISPLAY_NAME_MAX_LENGTH = 120;
export const AUTH_PASSWORD_MAX_LENGTH = 128;
const maxJwtLength = 4096;
const displayNameSchema = z
  .string()
  .min(1)
  .max(AUTH_DISPLAY_NAME_MAX_LENGTH)
  .refine((value) => value === value.trim());
const httpUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine((value) => httpUrlPattern.test(value));
const publicHttpUrlSchema = httpUrlSchema.refine((value) => isPublicHttpUrl(value));
const authTokenSchema = z
  .string()
  .min(32)
  .max(maxJwtLength)
  .refine((value) => value === value.trim() && !/\s/.test(value));

export const userSchema = z.object({
  id: z.string().uuid(),
  email: z.string().max(AUTH_EMAIL_MAX_LENGTH).email().nullable(),
  display_name: displayNameSchema.nullable(),
  avatar_url: publicHttpUrlSchema.nullable(),
  auth_provider: z.enum(["email", "guest", "deleted"]),
  role: z.enum(["user", "admin"])
}).strict();

export const tokenResponseSchema = z.object({
  access_token: authTokenSchema,
  refresh_token: authTokenSchema,
  token_type: z.literal("bearer"),
  user: userSchema
}).strict();

export const refreshTokenRequestSchema = z.object({
  refresh_token: authTokenSchema
}).strict();

function isPublicHttpUrl(value: string) {
  if (/[@\s]/.test(value)) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password &&
      isPublicHostname(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function isPublicHostname(hostname: string) {
  const normalized = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, "$1")
    .replace(/\.$/, "");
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
  const [first = 0, second = 0, third = 0] = hostname.split(".").map((part) => Number(part));
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 192 && second === 0 && (third === 0 || third === 2)) ||
    (first === 198 && (second === 18 || second === 19)) ||
    (first === 198 && second === 51 && third === 100) ||
    (first === 203 && second === 0 && third === 113) ||
    first >= 224
  );
}

function isPrivateIpv6Address(hostname: string) {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("::ffff:") ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb") ||
    normalized.startsWith("ff") ||
    normalized.startsWith("2001:db8:") ||
    normalized.startsWith("2001:0db8:")
  );
}

function isValidDnsHostname(hostname: string) {
  if (hostname.length > 253 || !hostname.includes(".")) {
    return false;
  }
  const labels = hostname.split(".");
  return labels.every(isValidDnsLabel) && /[a-z]/.test(labels.at(-1) ?? "");
}

function isValidDnsLabel(label: string) {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
}

export type User = z.infer<typeof userSchema>;
export type TokenResponse = z.infer<typeof tokenResponseSchema>;
