export const collectionNameMaxLength = 80;
export const collectionNamePattern = /^[a-z0-9]+(_[a-z0-9]+)*$/;

export function normalizeCollectionName(value: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
  if (!normalized || normalized.length > collectionNameMaxLength) {
    return null;
  }
  return normalized;
}

export function requireCollectionName(value: string) {
  const normalized = normalizeCollectionName(value);
  if (!normalized) {
    throw new Error("Collection name must include 1-80 letters or numbers.");
  }
  return normalized;
}
