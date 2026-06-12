import type { QualityMetrics } from "../api/schemas";

export const providerRefreshBudgetBlockedMessage =
  "Google Places daily provider budget status is unavailable or exhausted. Provider refresh is disabled until the budget counter can be checked or resets.";

export function isProviderRefreshBudgetBlocked(
  metrics: QualityMetrics | null | undefined,
  status: { isError?: boolean; isLoading?: boolean } = {}
) {
  return Boolean(
    status.isError ||
      status.isLoading ||
      (metrics?.google_places_daily_call_limit != null &&
        (metrics.google_places_calls_remaining_today == null ||
          metrics.google_places_calls_remaining_today === 0))
  );
}
