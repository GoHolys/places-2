const MAX_TIMESTAMP_LENGTH = 64;
const ISO_OFFSET_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

const adminDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  hour: "2-digit",
  hour12: false,
  minute: "2-digit",
  month: "short",
  timeZone: "UTC",
  timeZoneName: "short",
  year: "numeric"
});

const adminDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
  year: "numeric"
});

export function formatAdminDateTime(value: string | null | undefined): string {
  const timestamp = parseAdminTimestamp(value);
  return timestamp ? adminDateTimeFormatter.format(timestamp) : "";
}

export function formatAdminDate(value: string | null | undefined): string {
  const timestamp = parseAdminTimestamp(value);
  return timestamp ? adminDateFormatter.format(timestamp) : "";
}

function parseAdminTimestamp(value: string | null | undefined): Date | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed.length > MAX_TIMESTAMP_LENGTH) {
    return null;
  }
  if (!ISO_OFFSET_TIMESTAMP_PATTERN.test(trimmed)) {
    return null;
  }

  const timestamp = new Date(trimmed);
  return Number.isFinite(timestamp.getTime()) ? timestamp : null;
}
