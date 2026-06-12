export function formatDistance(meters: number | null | undefined): string {
  if (
    meters === null ||
    meters === undefined ||
    !Number.isFinite(meters) ||
    meters < 0
  ) {
    return "";
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}
