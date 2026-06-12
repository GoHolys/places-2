const MAX_PRICE_LEVEL_LENGTH = 80;

export function formatPriceLevel(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed.length > MAX_PRICE_LEVEL_LENGTH) {
    return "";
  }
  const normalized = trimmed
    .replace(/^PRICE_LEVEL_/i, "")
    .replace(/[^a-z0-9]+/gi, " ")
    .trim();
  if (!normalized) {
    return "";
  }
  return normalized
    .toLowerCase()
    .replace(/\b[a-z0-9]/g, (letter) => letter.toUpperCase());
}
