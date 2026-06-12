import { LOCAL_STORAGE_VALUE_MAX_CHARS } from "./storageLimits";

export const LOCAL_JSON_CACHE_MAX_CHARS = LOCAL_STORAGE_VALUE_MAX_CHARS;

export function parseLocalJsonCache(value: string | null | undefined) {
  if (!value || value.length > LOCAL_JSON_CACHE_MAX_CHARS) {
    return null;
  }
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

export function stringifyLocalJsonCache(value: unknown) {
  try {
    const serialized = JSON.stringify(value);
    return serialized.length <= LOCAL_JSON_CACHE_MAX_CHARS ? serialized : null;
  } catch {
    return null;
  }
}
