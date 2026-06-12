import { z } from "zod";

import { apiRequest } from "@/shared/api/client";
import { uuidPathSegment } from "@/shared/api/path";

import { placeDetailSchema } from "./places.schemas";

export const REPORT_DESCRIPTION_MAX_LENGTH = 1000;

export type ReportReason =
  | "wrong_hours"
  | "closed"
  | "wrong_location"
  | "wrong_details"
  | "unsafe_or_inappropriate"
  | "duplicate"
  | "other";

const reportReasonSchema = z.enum([
  "wrong_hours",
  "closed",
  "wrong_location",
  "wrong_details",
  "unsafe_or_inappropriate",
  "duplicate",
  "other"
]);
const reportDescriptionSchema = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() || undefined : value),
  z.string().max(REPORT_DESCRIPTION_MAX_LENGTH).optional()
);
export const reportPlaceRequestSchema = z.object({
  reason: reportReasonSchema,
  description: reportDescriptionSchema
}).strict();

export function fetchPlace(placeId: string) {
  return apiRequest(`/places/${uuidPathSegment(placeId)}`, placeDetailSchema);
}

export function reportPlace(
  placeId: string,
  reason: ReportReason,
  description?: string
) {
  const body = reportPlaceRequestSchema.parse({ reason, description });
  return apiRequest(`/places/${uuidPathSegment(placeId)}/report`, z.undefined(), {
    method: "POST",
    allowAnonymousRetry: true,
    body
  });
}
