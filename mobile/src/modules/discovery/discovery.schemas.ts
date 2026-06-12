import { z } from "zod";

const httpUrlPattern = /^https?:\/\/[^/@\s?#][^@\s]*$/i;
const maxPlaceCategories = 50;
const maxCategoryLabelLength = 80;
const maxPhotoAttributionLength = 500;
const maxEnrichmentSummaryLength = 420;
const maxPracticalNoteLength = 240;
const maxRecommendationReasonLength = 300;
const maxPriceLevelLength = 80;
const maxPlaceNameLength = 300;
const maxDiscoveryResults = 50;
const maxDiscoveryCacheLocationKeyLength = 16;
const maxDiscoveryCacheSignatureLength = 4_000;
const maxLanguageCodeLength = 8;
const discoveryCoordinateDecimals = 5;
const discoveryCacheLocationKeyPattern = /^-?\d{1,2}\.\d{3},-?\d{1,3}\.\d{3}$/;
const languageCodePattern = /^[a-z]{2,3}(-[a-z0-9]{2,4})?$/;
export const defaultDiscoveryRadiusMeters = 2500;
export const discoveryRadiusOptions = [1000, 1500, 2500, 5000, 10000] as const;
const httpUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine((value) => httpUrlPattern.test(value));
const publicHttpUrlSchema = httpUrlSchema.refine((value) => isPublicHttpUrl(value));
const finiteNumberSchema = z.number().finite();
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
const discoveryCacheLocationKeySchema = z
  .string()
  .max(maxDiscoveryCacheLocationKeyLength)
  .regex(discoveryCacheLocationKeyPattern)
  .refine(isDiscoveryCacheLocationKeyInRange);

export const placeSummarySchema = z.object({
  place_id: z.string().uuid(),
  name: requiredTrimmedString(maxPlaceNameLength),
  category_labels: categoryLabelsSchema,
  latitude: finiteNumberSchema.min(-90).max(90),
  longitude: finiteNumberSchema.min(-180).max(180),
  distance_meters: z.number().int().nonnegative().nullable(),
  rating: finiteNumberSchema.min(0).max(5).nullable(),
  review_count: z.number().int().nonnegative().nullable(),
  price_level: optionalTrimmedString(maxPriceLevelLength),
  is_open_now: z.boolean().nullable(),
  summary: optionalTrimmedString(maxEnrichmentSummaryLength),
  estimated_visit_minutes: z.number().int().min(10).max(480).nullable(),
  practical_note: optionalTrimmedString(maxPracticalNoteLength),
  reason: optionalTrimmedString(maxRecommendationReasonLength),
  score: finiteNumberSchema.min(0).max(1).nullable(),
  photo_url: httpUrlSchema.nullable(),
  photo_attribution: z.string().max(maxPhotoAttributionLength).nullable(),
  photo_attribution_uri: publicHttpUrlSchema.nullable().default(null)
}).strict();

export const discoveryResponseSchema = z.object({
  results: z.array(placeSummarySchema).max(maxDiscoveryResults),
  source: z.enum(["cache", "database", "database_provider_refreshed"]),
  stale: z.boolean()
}).strict();

export const discoveryCoordinatesSchema = z
  .object({
    latitude: discoveryCoordinateSchema(-90, 90),
    longitude: discoveryCoordinateSchema(-180, 180)
  })
  .strict();

export const discoveryLimitSchema = z.number().int().min(1).max(maxDiscoveryResults);
export const discoveryRadiusMetersSchema = z.number().int().min(100).max(50000);

export const discoveryLanguageCodeSchema = z
  .string()
  .transform((value) => value.trim().toLowerCase().replace(/_/g, "-"))
  .pipe(z.string().min(2).max(maxLanguageCodeLength).regex(languageCodePattern));

export const discoveryCacheSchema = z.object({
  location_key: discoveryCacheLocationKeySchema,
  filters_signature: z.string().min(1).max(maxDiscoveryCacheSignatureLength),
  cached_at: z.number().int().nonnegative(),
  response: discoveryResponseSchema
}).strict();

const discoveryCategorySchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .transform((value) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/_+/g, "_")
  );

const discoveryCategoriesSchema = z
  .array(discoveryCategorySchema)
  .max(12)
  .transform((categories) => Array.from(new Set(categories.filter(Boolean))).sort());

export const discoveryFiltersSchema = z.object({
  open_now: z.boolean().nullable().optional(),
  categories: discoveryCategoriesSchema.optional(),
  budget: z.enum(["free", "budget", "mid_range", "premium"]).nullable().optional(),
  min_rating: finiteNumberSchema.min(0).max(5).nullable().optional(),
  walkable: z.boolean().nullable().optional()
}).strict();

export type PlaceSummary = z.infer<typeof placeSummarySchema>;
export type DiscoveryResponse = z.infer<typeof discoveryResponseSchema>;
export type DiscoveryCache = z.infer<typeof discoveryCacheSchema>;
export type DiscoveryFilters = z.infer<typeof discoveryFiltersSchema>;
export type DiscoveryCoordinates = z.infer<typeof discoveryCoordinatesSchema>;

export function canonicalDiscoveryFilters(filters: DiscoveryFilters): DiscoveryFilters {
  const parsed = discoveryFiltersSchema.parse(filters);
  return {
    ...(parsed.open_now === true ? { open_now: true } : {}),
    ...(parsed.walkable === true ? { walkable: true } : {}),
    ...(parsed.budget ? { budget: parsed.budget } : {}),
    ...(typeof parsed.min_rating === "number" ? { min_rating: parsed.min_rating } : {}),
    ...(parsed.categories?.length ? { categories: parsed.categories } : {})
  };
}

export function normalizeDiscoveryLanguageCode(value: string) {
  return discoveryLanguageCodeSchema.parse(value);
}

export function safeDiscoveryLanguageCode(value: string | undefined) {
  try {
    return normalizeDiscoveryLanguageCode(value ?? "en");
  } catch {
    return "en";
  }
}

export function safeDiscoveryRadiusMeters(value: number | undefined) {
  try {
    return discoveryRadiusMetersSchema.parse(value ?? defaultDiscoveryRadiusMeters);
  } catch {
    return defaultDiscoveryRadiusMeters;
  }
}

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

function discoveryCoordinateSchema(minimum: number, maximum: number) {
  return finiteNumberSchema
    .min(minimum)
    .max(maximum)
    .transform((value) => roundDiscoveryCoordinate(value));
}

function roundDiscoveryCoordinate(value: number) {
  return Number(value.toFixed(discoveryCoordinateDecimals));
}

function isDiscoveryCacheLocationKeyInRange(value: string) {
  const [latitude, longitude] = value.split(",").map(Number);
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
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
