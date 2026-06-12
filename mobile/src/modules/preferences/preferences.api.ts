import { apiRequest } from "@/shared/api/client";

import {
  preferencesSchema,
  preferencesUpdateSchema,
  type Preferences
} from "./preferences.schemas";

export function fetchPreferences() {
  return apiRequest("/preferences/me", preferencesSchema);
}

export function updatePreferences(preferences: Preferences) {
  const normalizedPreferences = preferencesUpdateSchema.parse(preferences);
  return apiRequest("/preferences/me", preferencesSchema, {
    method: "PUT",
    body: normalizedPreferences
  });
}
