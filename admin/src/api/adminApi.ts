import { z } from "zod";

import { apiRequest } from "./client";
import { uuidPathSegment, uuidValue } from "./path";
import {
  AUTH_EMAIL_MAX_LENGTH,
  adminPlaceListSchema,
  auditLogsSchema,
  enrichmentUpdateRequestSchema,
  maxAdminCityLength,
  maxProviderCategoryLength,
  moderationUpdateRequestSchema,
  type ModerationStatus,
  placeMetadataUpdateRequestSchema,
  qualityMetricsSchema,
  refreshTokenRequestSchema,
  reportsSchema,
  reportStatusUpdateRequestSchema,
  type ReportStatus,
  staleProviderPlacesSchema,
  tokenResponseSchema,
  trendingPlacesSchema
} from "./schemas";

type PlaceFilters = {
  status?: ModerationStatus | "";
  city?: string;
  category?: string;
};

type NormalizedPlaceFilters = {
  status?: ModerationStatus;
  city?: string;
  category?: string;
};

export { AUTH_EMAIL_MAX_LENGTH };
export const AUTH_PASSWORD_MAX_LENGTH = 128;

const emailRequestSchema = z
  .string()
  .transform((value) => value.trim().toLowerCase())
  .pipe(z.string().min(1).max(AUTH_EMAIL_MAX_LENGTH).email());
const loginPasswordSchema = z.string().min(1).max(AUTH_PASSWORD_MAX_LENGTH);

export function login(email: string, password: string) {
  const normalizedEmail = emailRequestSchema.parse(email);
  const normalizedPassword = loginPasswordSchema.parse(password);
  return apiRequest("/auth/login", tokenResponseSchema, {
    method: "POST",
    authenticated: false,
    body: { email: normalizedEmail, password: normalizedPassword }
  });
}

export function logout(refreshToken: string) {
  const parsed = refreshTokenRequestSchema.parse({ refresh_token: refreshToken });
  return apiRequest("/auth/logout", z.undefined(), {
    method: "POST",
    authenticated: false,
    body: parsed
  });
}

export function fetchPlaces(filters: PlaceFilters) {
  const params = new URLSearchParams();
  const normalized = normalizeAdminPlaceFilters(filters);
  if (normalized.status) {
    params.set("status", normalized.status);
  }
  if (normalized.city) {
    params.set("city", normalized.city);
  }
  if (normalized.category) {
    params.set("category", normalized.category);
  }
  const query = params.toString();
  return apiRequest(`/admin/places${query ? `?${query}` : ""}`, adminPlaceListSchema);
}

export function normalizeAdminPlaceFilters(filters: PlaceFilters): NormalizedPlaceFilters {
  const normalized: NormalizedPlaceFilters = {};
  if (filters.status) {
    normalized.status = filters.status;
  }
  const city = normalizeOptionalText(filters.city, "City", maxAdminCityLength);
  if (city) {
    normalized.city = city;
  }
  const category = normalizeCategoryFilter(filters.category);
  if (category) {
    normalized.category = category;
  }
  return normalized;
}

export function fetchReports() {
  return apiRequest("/admin/reports", reportsSchema);
}

export function fetchQualityMetrics() {
  return apiRequest("/admin/quality", qualityMetricsSchema);
}

export function fetchTrendingPlaces() {
  return apiRequest("/admin/quality/trending", trendingPlacesSchema);
}

export function fetchStaleProviderPlaces() {
  return apiRequest("/admin/quality/stale-provider", staleProviderPlacesSchema);
}

export function fetchAuditLogs() {
  return apiRequest("/admin/audit-logs", auditLogsSchema);
}

export function updateModeration(placeId: string, moderationStatus: ModerationStatus) {
  const body = moderationUpdateRequestSchema.parse({ moderation_status: moderationStatus });
  return apiRequest(`/admin/places/${uuidPathSegment(placeId)}/moderation`, z.undefined(), {
    method: "PUT",
    body
  });
}

export function refreshPlace(placeId: string) {
  return apiRequest(
    `/places/${uuidPathSegment(placeId)}/refresh`,
    z.object({
      place_id: z.string().uuid(),
      data_freshness_at: z.string().datetime({ offset: true })
    }).strict(),
    { method: "POST" }
  );
}

export function updateEnrichment(input: {
  placeId: string;
  summary: string;
  touristAppeal: string;
  bestFor: string[];
  practicalNotes: string[];
  estimatedVisitMinutes: number | null;
  bestTimeToVisit: string;
  photoSpotScore: number | null;
  hiddenGemScore: number | null;
  familyFriendly: boolean | null;
  rainyDayFriendly: boolean | null;
  accessibilityNotes: string;
}) {
  const normalizedPlaceId = uuidValue(input.placeId);
  const body = enrichmentUpdateRequestSchema.parse({
    place_id: normalizedPlaceId,
    summary: input.summary,
    tourist_appeal: input.touristAppeal,
    best_for: input.bestFor,
    practical_notes: input.practicalNotes,
    estimated_visit_minutes: input.estimatedVisitMinutes,
    best_time_to_visit: input.bestTimeToVisit,
    hidden_gem_score: input.hiddenGemScore,
    photo_spot_score: input.photoSpotScore,
    family_friendly: input.familyFriendly,
    rainy_day_friendly: input.rainyDayFriendly,
    accessibility_notes: input.accessibilityNotes
  });
  return apiRequest(
    `/admin/places/${uuidPathSegment(normalizedPlaceId)}/enrichment`,
    z.undefined(),
    {
      method: "PUT",
      body
    }
  );
}

export function updatePlaceMetadata(input: {
  placeId: string;
  editorialTags: string[];
  touristQualityScore: number | null;
  safetyScore: number | null;
}) {
  const normalizedPlaceId = uuidValue(input.placeId);
  const body = placeMetadataUpdateRequestSchema.parse({
    editorial_tags: input.editorialTags,
    tourist_quality_score: input.touristQualityScore,
    safety_score: input.safetyScore
  });
  return apiRequest(
    `/admin/places/${uuidPathSegment(normalizedPlaceId)}/metadata`,
    z.undefined(),
    {
      method: "PUT",
      body
    }
  );
}

export function updateReport(reportId: string, status: ReportStatus) {
  const body = reportStatusUpdateRequestSchema.parse({ status });
  return apiRequest(`/admin/reports/${uuidPathSegment(reportId)}`, z.undefined(), {
    method: "PUT",
    body
  });
}

function normalizeOptionalText(
  value: string | undefined,
  label = "Value",
  maxLength?: number
) {
  const trimmed = value?.trim();
  if (trimmed && maxLength !== undefined && trimmed.length > maxLength) {
    throw new Error(`${label} can include at most ${maxLength} characters.`);
  }
  return trimmed || undefined;
}

function normalizeCategoryFilter(value: string | undefined) {
  const trimmed = normalizeOptionalText(value);
  if (!trimmed) {
    return undefined;
  }
  const category = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
  if (category.length > maxProviderCategoryLength) {
    throw new Error(`Category can include at most ${maxProviderCategoryLength} characters.`);
  }
  return category || undefined;
}
