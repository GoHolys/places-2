import { z } from "zod";

const timestampSchema = z.string().datetime({ offset: true });
const httpUrlPattern = /^https?:\/\/[^/@\s?#][^@\s]*$/i;
const maxPlaceCategories = 50;
const maxCategoryLabelLength = 80;
const maxPlacePhotos = 20;
const maxNearbyRelatedPlaces = 5;
const maxPhotoAttributionLength = 500;
const maxPhotoNameLength = 512;
export const maxEditorialTags = 40;
export const maxEditorialTagLength = 80;
const maxAuditMetadataJsonLength = 12_000;
const maxAuditActionLength = 120;
const maxAuditEntityTypeLength = 80;
const maxAuditIpAddressLength = 45;
const maxAuditUserAgentLength = 512;
const maxOpeningHourLines = 7;
const maxOpeningHourLineLength = 160;
const controlTextPattern = /[\u0000-\u001F\u007F]+/g;
const whitespaceTextPattern = /\s+/g;
export const maxEnrichmentListItems = 12;
export const maxBestForLength = 80;
export const maxPracticalNoteLength = 240;
export const maxEnrichmentSummaryLength = 420;
export const maxTouristAppealLength = 700;
export const maxBestTimeLength = 160;
export const maxAccessibilityNotesLength = 1000;
const maxRecommendationReasonLength = 300;
const maxPriceLevelLength = 80;
const maxPlaceNameLength = 300;
const maxPlaceAddressLength = 1000;
export const AUTH_EMAIL_MAX_LENGTH = 320;
export const AUTH_DISPLAY_NAME_MAX_LENGTH = 120;
const maxJwtLength = 4096;
export const maxAdminCityLength = 120;
const maxReportDescriptionLength = 1000;
const maxProviderCategories = 50;
export const maxProviderCategoryLength = 80;
const maxProviderPlaceIdLength = 500;
const maxAdminPlaceListItems = 100;
const maxAdminReports = 100;
const maxAdminTrendingPlaces = 100;
const maxAdminStaleProviderPlaces = 100;
const maxAdminAuditLogs = 250;
const httpUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine((value) => httpUrlPattern.test(value));
const publicHttpUrlSchema = httpUrlSchema.refine((value) => isPublicHttpUrl(value));
const finiteNumberSchema = z.number().finite();
const displayNameSchema = z
  .string()
  .min(1)
  .max(AUTH_DISPLAY_NAME_MAX_LENGTH)
  .refine((value) => value === value.trim());
const authTokenSchema = z
  .string()
  .min(32)
  .max(maxJwtLength)
  .refine((value) => value === value.trim() && !/\s/.test(value));
const phoneNumberSchema = z
  .string()
  .min(3)
  .max(40)
  .regex(/^\+?[0-9][0-9 .()-]*$/)
  .refine((value) => {
    const digitCount = value.replace(/\D/g, "").length;
    return digitCount >= 3 && digitCount <= 20;
  });
const auditMetadataSchema = z.record(z.unknown()).transform((value) => {
  try {
    if (JSON.stringify(value).length <= maxAuditMetadataJsonLength) {
      return value;
    }
  } catch {
    return { truncated: true };
  }
  return { truncated: true };
});
const auditActionSchema = requiredTrimmedString(maxAuditActionLength).regex(
  /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/
);
const auditEntityTypeSchema = requiredTrimmedString(maxAuditEntityTypeLength).regex(
  /^[a-z][a-z0-9_]*$/
);
const auditIpAddressValueSchema = z.string().ip().max(maxAuditIpAddressLength);
const auditIpAddressSchema = optionalTrimmedString(maxAuditIpAddressLength).refine(
  (value) => value === null || auditIpAddressValueSchema.safeParse(value).success
);
const auditUserAgentSchema = optionalTrimmedString(maxAuditUserAgentLength);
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

function optionalTrimmedString(maxLength: number) {
  return z
    .string()
    .nullable()
    .transform((value) => {
      const trimmed = value?.trim() ?? "";
      return trimmed || null;
    })
    .pipe(z.string().max(maxLength).nullable());
}

function requiredTrimmedString(maxLength: number) {
  return z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(1).max(maxLength));
}

function normalizeStringList({
  values,
  ctx,
  fieldName,
  maxItemLength,
  unique
}: {
  values: string[];
  ctx: z.RefinementCtx;
  fieldName: string;
  maxItemLength: number;
  unique: boolean;
}) {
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

const providerCategorySchema = z
  .string()
  .trim()
  .transform((value) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/_+/g, "_")
  )
  .pipe(z.string().max(maxProviderCategoryLength));

const providerCategoriesSchema = z
  .array(providerCategorySchema)
  .max(maxProviderCategories)
  .transform((values) => {
    const normalized: string[] = [];
    const seen = new Set<string>();
    for (const value of values) {
      if (!value || seen.has(value)) {
        continue;
      }
      normalized.push(value);
      seen.add(value);
    }
    return normalized;
  });
const categoryLabelsSchema = z
  .array(z.string())
  .max(maxPlaceCategories)
  .transform((values, ctx) =>
    normalizeStringList({
      values,
      ctx,
      fieldName: "category_labels",
      maxItemLength: maxCategoryLabelLength,
      unique: true
    })
  );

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
  photo_attribution: optionalTrimmedString(maxPhotoAttributionLength),
  photo_attribution_uri: publicHttpUrlSchema.nullable().default(null)
}).strict();

export const moderationStatusSchema = z.enum([
  "approved",
  "hidden",
  "needs_review",
  "pending"
]);

export const reportStatusSchema = z.enum(["open", "resolved", "rejected"]);

export const reportReasonSchema = z.enum([
  "wrong_hours",
  "closed",
  "wrong_location",
  "wrong_details",
  "unsafe_or_inappropriate",
  "duplicate",
  "other"
]);

export const moderationUpdateRequestSchema = z.object({
  moderation_status: moderationStatusSchema
}).strict();

export const reportStatusUpdateRequestSchema = z.object({
  status: reportStatusSchema
}).strict();

export const placeDetailSchema = z.object({
  place_id: z.string().uuid(),
  name: requiredTrimmedString(maxPlaceNameLength),
  category_labels: categoryLabelsSchema,
  address: optionalTrimmedString(maxPlaceAddressLength),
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
      normalizeStringList({
        values,
        ctx,
        fieldName: "best_for",
        maxItemLength: maxBestForLength,
        unique: true
      })
    )
    .default([]),
  best_time_to_visit: optionalTrimmedString(maxBestTimeLength),
  estimated_visit_minutes: z.number().int().min(10).max(480).nullable(),
  practical_notes: z
    .array(z.string())
    .max(maxEnrichmentListItems)
    .transform((values, ctx) =>
      normalizeStringList({
        values,
        ctx,
        fieldName: "practical_notes",
        maxItemLength: maxPracticalNoteLength,
        unique: false
      })
    ),
  hidden_gem_score: finiteNumberSchema.min(0).max(1).nullable().default(null),
  photo_spot_score: finiteNumberSchema.min(0).max(1).nullable().default(null),
  family_friendly: z.boolean().nullable().default(null),
  rainy_day_friendly: z.boolean().nullable().default(null),
  accessibility_notes: optionalTrimmedString(maxAccessibilityNotesLength).default(null),
  website_uri: publicHttpUrlSchema.nullable(),
  phone_number: phoneNumberSchema.nullable(),
  photos: z.array(
    z.object({
      name: z.string().min(1).max(maxPhotoNameLength),
      url: httpUrlSchema,
      width_px: z.number().int().positive().nullable(),
      height_px: z.number().int().positive().nullable(),
      attribution: z.string().max(maxPhotoAttributionLength).nullable(),
      attribution_uri: publicHttpUrlSchema.nullable().default(null)
    }).strict()
  ).max(maxPlacePhotos),
  moderation_status: moderationStatusSchema,
  editorial_tags: z.array(z.string().max(maxEditorialTagLength)).max(maxEditorialTags),
  tourist_quality_score: finiteNumberSchema.min(0).max(1).nullable(),
  safety_score: finiteNumberSchema.min(0).max(1).nullable(),
  nearby_related_places: z.array(placeSummarySchema).max(maxNearbyRelatedPlaces),
  data_freshness_at: timestampSchema
}).strict();

export const enrichmentUpdateRequestSchema = z.object({
  place_id: z.string().uuid(),
  summary: optionalTrimmedString(420),
  tourist_appeal: optionalTrimmedString(700),
  best_for: z
    .array(z.string())
    .max(12)
    .transform((values, ctx) =>
      normalizeStringList({
        values,
        ctx,
        fieldName: "best_for",
        maxItemLength: 80,
        unique: true
      })
    ),
  practical_notes: z
    .array(z.string())
    .max(12)
    .transform((values, ctx) =>
      normalizeStringList({
        values,
        ctx,
        fieldName: "practical_notes",
        maxItemLength: 240,
        unique: false
      })
    ),
  estimated_visit_minutes: z.number().int().min(10).max(480).nullable(),
  best_time_to_visit: optionalTrimmedString(160),
  hidden_gem_score: finiteNumberSchema.min(0).max(1).nullable(),
  photo_spot_score: finiteNumberSchema.min(0).max(1).nullable(),
  family_friendly: z.boolean().nullable(),
  rainy_day_friendly: z.boolean().nullable(),
  accessibility_notes: optionalTrimmedString(1000)
}).strict();

export const placeMetadataUpdateRequestSchema = z.object({
  editorial_tags: z
    .array(z.string())
    .max(maxEditorialTags)
    .transform((values, ctx) =>
      normalizeStringList({
        values,
        ctx,
        fieldName: "editorial_tags",
        maxItemLength: maxEditorialTagLength,
        unique: true
      })
    ),
  tourist_quality_score: finiteNumberSchema.min(0).max(1).nullable(),
  safety_score: finiteNumberSchema.min(0).max(1).nullable()
}).strict();

export const adminPlaceListSchema = z.object({
  results: z.array(placeDetailSchema).max(maxAdminPlaceListItems)
}).strict();

export const reportSchema = z.object({
  id: z.string().uuid(),
  place_id: z.string().uuid(),
  place_name: optionalTrimmedString(maxPlaceNameLength),
  place_moderation_status: moderationStatusSchema.nullable(),
  reason: reportReasonSchema,
  description: optionalTrimmedString(maxReportDescriptionLength),
  status: reportStatusSchema
}).strict();

export const reportsSchema = z.object({
  results: z.array(reportSchema).max(maxAdminReports)
}).strict();

export const qualityMetricsSchema = z
  .object({
    open_reports: z.number().int().nonnegative(),
    needs_review_places: z.number().int().nonnegative(),
    hidden_places: z.number().int().nonnegative(),
    stale_provider_places: z.number().int().nonnegative(),
    trending_places: z.number().int().nonnegative(),
    google_places_calls_today: z.number().int().nonnegative(),
    google_places_daily_call_limit: z.number().int().positive().nullable().optional(),
    google_places_calls_remaining_today: z.number().int().nonnegative().nullable().optional()
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.google_places_daily_call_limit == null &&
      value.google_places_calls_remaining_today != null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["google_places_calls_remaining_today"],
        message: "Google Places remaining budget requires a configured daily limit"
      });
    }
    if (
      value.google_places_daily_call_limit != null &&
      value.google_places_calls_remaining_today != null &&
      value.google_places_calls_remaining_today > value.google_places_daily_call_limit
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["google_places_calls_remaining_today"],
        message: "Google Places remaining budget cannot exceed the daily limit"
      });
    }
  });

export const trendingPlaceSchema = z.object({
  place_id: z.string().uuid(),
  name: requiredTrimmedString(maxPlaceNameLength),
  city: optionalTrimmedString(maxAdminCityLength),
  categories: providerCategoriesSchema,
  moderation_status: moderationStatusSchema,
  score_24h: finiteNumberSchema.nonnegative(),
  score_7d: finiteNumberSchema.nonnegative(),
  score_30d: finiteNumberSchema.nonnegative(),
  computed_at: timestampSchema,
  data_freshness_at: timestampSchema
}).strict();

export const trendingPlacesSchema = z.object({
  results: z.array(trendingPlaceSchema).max(maxAdminTrendingPlaces)
}).strict();

export const staleProviderPlaceSchema = z.object({
  place_id: z.string().uuid(),
  name: requiredTrimmedString(maxPlaceNameLength),
  city: optionalTrimmedString(maxAdminCityLength),
  provider_primary: z.enum(["google_places", "foursquare", "internal_curated"]),
  provider_place_id: requiredTrimmedString(maxProviderPlaceIdLength),
  data_freshness_at: timestampSchema
}).strict();

export const staleProviderPlacesSchema = z.object({
  results: z.array(staleProviderPlaceSchema).max(maxAdminStaleProviderPlaces)
}).strict();

export const auditLogSchema = z.object({
  id: z.string().uuid(),
  actor_user_id: z.string().uuid().nullable(),
  action: auditActionSchema,
  entity_type: auditEntityTypeSchema,
  entity_id: z.string().uuid().nullable(),
  metadata: auditMetadataSchema,
  ip_address: auditIpAddressSchema,
  user_agent: auditUserAgentSchema,
  created_at: timestampSchema
}).strict();

export const auditLogsSchema = z.object({
  results: z.array(auditLogSchema).max(maxAdminAuditLogs)
}).strict();

export type TokenResponse = z.infer<typeof tokenResponseSchema>;
export type PlaceDetail = z.infer<typeof placeDetailSchema>;
export type ModerationStatus = z.infer<typeof moderationStatusSchema>;
export type Report = z.infer<typeof reportSchema>;
export type ReportStatus = z.infer<typeof reportStatusSchema>;
export type QualityMetrics = z.infer<typeof qualityMetricsSchema>;
export type TrendingPlace = z.infer<typeof trendingPlaceSchema>;
export type StaleProviderPlace = z.infer<typeof staleProviderPlaceSchema>;
export type AuditLog = z.infer<typeof auditLogSchema>;
