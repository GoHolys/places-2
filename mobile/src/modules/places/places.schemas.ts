import { z } from "zod";

import { placeSummarySchema } from "../discovery/discovery.schemas";

const timestampSchema = z.string().datetime({ offset: true });
const httpUrlPattern = /^https?:\/\/[^/@\s?#][^@\s]*$/i;
const maxPlaceCategories = 50;
const maxCategoryLabelLength = 80;
const maxPlacePhotos = 20;
const maxNearbyRelatedPlaces = 5;
const maxPhotoAttributionLength = 500;
const maxPhotoNameLength = 512;
const maxOpeningHourLines = 7;
const maxOpeningHourLineLength = 160;
const controlTextPattern = /[\u0000-\u001F\u007F]+/g;
const whitespaceTextPattern = /\s+/g;
const maxEnrichmentListItems = 12;
const maxBestForLength = 80;
const maxPracticalNoteLength = 240;
const maxEnrichmentSummaryLength = 420;
const maxTouristAppealLength = 700;
const maxBestTimeLength = 160;
const maxAccessibilityNotesLength = 1000;
const maxPriceLevelLength = 80;
const maxPlaceNameLength = 300;
const maxAddressLength = 1000;
const httpUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine((value) => httpUrlPattern.test(value));
const publicHttpUrlSchema = httpUrlSchema.refine((value) => isPublicHttpUrl(value));
const finiteNumberSchema = z.number().finite();
const phoneNumberSchema = z
  .string()
  .min(3)
  .max(40)
  .regex(/^\+?[0-9][0-9 .()-]*$/)
  .refine((value) => {
    const digitCount = value.replace(/\D/g, "").length;
    return digitCount >= 3 && digitCount <= 20;
  });
const openingHoursSchema = z
  .record(z.unknown())
  .transform((value) => {
    const normalized: Record<string, unknown> = {};
    if (typeof value.openNow === "boolean") {
      normalized.openNow = value.openNow;
    }
    const primaryWeekdayLines = normalizedWeekdayLines(value.weekdayDescriptions);
    const weekdayLines =
      primaryWeekdayLines.length > 0
        ? primaryWeekdayLines
        : normalizedWeekdayLines(value.weekday_text);
    if (weekdayLines.length > 0) {
      normalized.weekdayDescriptions = weekdayLines;
    }
    return normalized;
  })
  .nullable();
const optionalTrimmedString = (maxLength: number) =>
  z
    .string()
    .nullable()
    .transform((value) => {
      const trimmed = value?.trim() ?? "";
      return trimmed || null;
    })
    .pipe(z.string().max(maxLength).nullable());
const requiredTrimmedString = (maxLength: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(1).max(maxLength));
const categoryLabelsSchema = z
  .array(z.string())
  .max(maxPlaceCategories)
  .transform((values, ctx) =>
    normalizeStringList(values, ctx, "category_labels", maxCategoryLabelLength, true)
  );

export const placePhotoSchema = z.object({
  name: z.string().min(1).max(maxPhotoNameLength),
  url: httpUrlSchema,
  width_px: z.number().int().positive().nullable(),
  height_px: z.number().int().positive().nullable(),
  attribution: z.string().max(maxPhotoAttributionLength).nullable(),
  attribution_uri: publicHttpUrlSchema.nullable().default(null)
}).strict();

export const placeDetailSchema = z.object({
  place_id: z.string().uuid(),
  name: requiredTrimmedString(maxPlaceNameLength),
  category_labels: categoryLabelsSchema,
  address: optionalTrimmedString(maxAddressLength),
  latitude: finiteNumberSchema.min(-90).max(90),
  longitude: finiteNumberSchema.min(-180).max(180),
  distance_meters: z.number().int().nonnegative().nullable(),
  rating: finiteNumberSchema.min(0).max(5).nullable(),
  review_count: z.number().int().nonnegative().nullable(),
  price_level: optionalTrimmedString(maxPriceLevelLength),
  opening_hours: openingHoursSchema,
  is_open_now: z.boolean().nullable(),
  summary: optionalTrimmedString(maxEnrichmentSummaryLength),
  tourist_appeal: optionalTrimmedString(maxTouristAppealLength),
  best_for: z
    .array(z.string())
    .max(maxEnrichmentListItems)
    .transform((values, ctx) =>
      normalizeStringList(values, ctx, "best_for", maxBestForLength, true)
    )
    .default([]),
  best_time_to_visit: optionalTrimmedString(maxBestTimeLength),
  estimated_visit_minutes: z.number().int().min(10).max(480).nullable(),
  practical_notes: z
    .array(z.string())
    .max(maxEnrichmentListItems)
    .transform((values, ctx) =>
      normalizeStringList(values, ctx, "practical_notes", maxPracticalNoteLength, false)
    ),
  family_friendly: z.boolean().nullable().default(null),
  rainy_day_friendly: z.boolean().nullable().default(null),
  accessibility_notes: optionalTrimmedString(maxAccessibilityNotesLength).default(null),
  website_uri: publicHttpUrlSchema.nullable(),
  phone_number: phoneNumberSchema.nullable(),
  photos: z.array(placePhotoSchema).max(maxPlacePhotos),
  nearby_related_places: z.array(placeSummarySchema).max(maxNearbyRelatedPlaces),
  data_freshness_at: timestampSchema
}).strict();

export const placeDetailCacheSchema = z.object({
  cached_at: z.number().int().nonnegative(),
  place: placeDetailSchema
}).strict();

export type PlaceDetail = z.infer<typeof placeDetailSchema>;
export type PlaceDetailCache = z.infer<typeof placeDetailCacheSchema>;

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

function normalizedWeekdayLines(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  const lines: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      continue;
    }
    const line = item
      .replace(controlTextPattern, " ")
      .replace(whitespaceTextPattern, " ")
      .trim();
    if (!line || line.length > maxOpeningHourLineLength) {
      continue;
    }
    lines.push(line);
    if (lines.length >= maxOpeningHourLines) {
      break;
    }
  }
  return lines;
}

function normalizeStringList(
  values: string[],
  ctx: z.RefinementCtx,
  fieldName: string,
  maxItemLength: number,
  unique: boolean
) {
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const stripped = value.trim();
    if (!stripped) {
      continue;
    }
    if (stripped.length > maxItemLength) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldName} items can include at most ${maxItemLength} characters`
      });
      continue;
    }
    const dedupeKey = stripped.toLowerCase();
    if (unique && seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    normalized.push(stripped);
  }
  return normalized;
}
