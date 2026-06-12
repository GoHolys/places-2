const MAX_DISPLAY_LABEL_LENGTH = 80;

export function formatDisplayLabel(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed.length > MAX_DISPLAY_LABEL_LENGTH) {
    return "";
  }
  const normalized = trimmed
    .replace(/[^a-z0-9]+/gi, " ")
    .trim();
  if (!normalized) {
    return "";
  }
  return normalized
    .toLowerCase()
    .replace(/\b[a-z0-9]/g, (letter) => letter.toUpperCase());
}
