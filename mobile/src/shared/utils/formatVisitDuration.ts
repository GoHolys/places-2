const MIN_VISIT_DURATION_MINUTES = 10;
const MAX_VISIT_DURATION_MINUTES = 480;

export function formatVisitDuration(
  minutes: number | null | undefined
): string {
  if (
    minutes === null ||
    minutes === undefined ||
    !Number.isFinite(minutes) ||
    !Number.isInteger(minutes) ||
    minutes < MIN_VISIT_DURATION_MINUTES ||
    minutes > MAX_VISIT_DURATION_MINUTES
  ) {
    return "";
  }
  if (minutes < 60) {
    return `${minutes} min visit`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (remainingMinutes === 0) {
    return `${hours} hr visit`;
  }
  return `${hours} hr ${remainingMinutes} min visit`;
}
