const MAX_AUDIT_METADATA_DISPLAY_LENGTH = 2_000;

export function formatAuditMetadata(value: unknown): string {
  try {
    const serialized = JSON.stringify(value);
    if (!serialized) {
      return "";
    }
    if (serialized.length <= MAX_AUDIT_METADATA_DISPLAY_LENGTH) {
      return serialized;
    }
    return `${serialized.slice(0, MAX_AUDIT_METADATA_DISPLAY_LENGTH)}...`;
  } catch {
    return "{\"unavailable\":true}";
  }
}
