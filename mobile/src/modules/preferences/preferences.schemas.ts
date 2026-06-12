import { z } from "zod";

export const interestOptions = [
  "culture",
  "food",
  "nightlife",
  "nature",
  "hidden_gems",
  "shopping",
  "family",
  "romantic",
  "budget",
  "photo_spots"
] as const;

export const interestSchema = z.enum(interestOptions);

export const budgetPreferenceSchema = z.enum(["free", "budget", "mid_range", "premium"]);
export const walkingPreferenceSchema = z.enum(["nearby_only", "transit_ok", "taxi_ok"]);
export const travelPaceSchema = z.enum(["quick_stop", "half_day", "full_day"]);

export const maxAccessibilityNeeds = 20;
export const maxAccessibilityKeyLength = 80;
export const maxAccessibilityValueLength = 500;
export const maxFoodRestrictions = 30;
export const maxAvoidedCategories = 50;
export const maxFreeFormPreferenceLength = 80;

const accessibilityNeedsSchema = z.record(z.string()).transform((value, ctx) => {
  const keys = Object.keys(value);
  if (keys.length > maxAccessibilityNeeds) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `accessibility_needs can include at most ${maxAccessibilityNeeds} keys`
    });
    return z.NEVER;
  }
  const normalized: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(value)) {
    const key = rawKey.trim();
    if (!key) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "accessibility_needs keys must not be blank"
      });
      continue;
    }
    if (key.length > maxAccessibilityKeyLength) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          `accessibility_needs keys can include at most ${maxAccessibilityKeyLength} characters`
      });
      continue;
    }
    const normalizedValue = rawValue.trim();
    if (!normalizedValue) {
      continue;
    }
    if (normalizedValue.length > maxAccessibilityValueLength) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          `accessibility_needs values can include at most ${maxAccessibilityValueLength} characters`
      });
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(normalized, key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "accessibility_needs keys must be unique after trimming"
      });
      continue;
    }
    normalized[key] = normalizedValue;
  }
  return normalized;
});
const languageCodeSchema = z
  .string()
  .transform((value) => value.trim().toLowerCase().replaceAll("_", "-"))
  .pipe(z.string().min(2).max(8).regex(/^[a-z]{2,3}(-[a-z0-9]{2,4})?$/));

function dedupeOrdered<T extends string>(values: T[]) {
  const normalized: T[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) {
      continue;
    }
    seen.add(value);
    normalized.push(value);
  }
  return normalized;
}

function normalizeStringList(values: string[], ctx: z.RefinementCtx, fieldName: string) {
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const stripped = value.trim();
    if (!stripped) {
      continue;
    }
    if (stripped.length > maxFreeFormPreferenceLength) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldName} items can include at most ${maxFreeFormPreferenceLength} characters`
      });
      continue;
    }
    const dedupeKey = stripped.toLowerCase();
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    normalized.push(stripped);
  }
  return normalized;
}

const preferencesBaseSchema = z.object({
  interests: z.array(interestSchema).max(12).transform(dedupeOrdered),
  budget_preference: budgetPreferenceSchema.nullable(),
  walking_preference: walkingPreferenceSchema.nullable(),
  travel_pace: travelPaceSchema.nullable(),
  language_code: languageCodeSchema,
  accessibility_needs: accessibilityNeedsSchema,
  avoided_categories: z
    .array(z.string())
    .max(maxAvoidedCategories)
    .transform((values, ctx) => normalizeStringList(values, ctx, "avoided_categories")),
  food_restrictions: z
    .array(z.string())
    .max(maxFoodRestrictions)
    .transform((values, ctx) => normalizeStringList(values, ctx, "food_restrictions"))
}).strict();

export const preferencesSchema = preferencesBaseSchema.strip();
export const preferencesUpdateSchema = preferencesBaseSchema;

export type Preferences = z.infer<typeof preferencesSchema>;
