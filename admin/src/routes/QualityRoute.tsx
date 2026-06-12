import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  fetchQualityMetrics,
  fetchStaleProviderPlaces,
  fetchTrendingPlaces,
  refreshPlace
} from "../api/adminApi";
import { formatAdminDecimal, formatAdminInteger } from "../utils/formatAdminNumber";
import { formatAdminTextSnippet } from "../utils/formatAdminText";
import { formatDisplayLabel } from "../utils/formatDisplayLabel";
import { formatAdminDate } from "../utils/formatTimestamp";
import {
  isProviderRefreshBudgetBlocked,
  providerRefreshBudgetBlockedMessage
} from "../utils/providerBudget";

export function QualityRoute() {
  const queryClient = useQueryClient();
  const metrics = useQuery({
    queryKey: ["admin-quality"],
    queryFn: fetchQualityMetrics
  });
  const trending = useQuery({
    queryKey: ["admin-quality-trending"],
    queryFn: fetchTrendingPlaces
  });
  const staleProvider = useQuery({
    queryKey: ["admin-quality-stale-provider"],
    queryFn: fetchStaleProviderPlaces
  });
  const refresh = useMutation({
    mutationFn: refreshPlace,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-quality"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-quality-stale-provider"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-places"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
    }
  });
  const googlePlacesDailyLimit = !metrics.data
    ? ""
    : metrics.data.google_places_daily_call_limit == null
      ? "Not set"
      : formatAdminInteger(metrics.data.google_places_daily_call_limit);
  const googlePlacesRemaining = !metrics.data
    ? ""
    : metrics.data.google_places_daily_call_limit == null
      ? "Not enforced"
      : formatAdminInteger(metrics.data.google_places_calls_remaining_today) || "Unavailable";
  const providerBudgetBlocked = isProviderRefreshBudgetBlocked(metrics.data, {
    isError: metrics.isError,
    isLoading: metrics.isLoading
  });
  const items = [
    { label: "Open reports", value: formatAdminInteger(metrics.data?.open_reports) },
    { label: "Needs review", value: formatAdminInteger(metrics.data?.needs_review_places) },
    { label: "Hidden places", value: formatAdminInteger(metrics.data?.hidden_places) },
    {
      label: "Stale provider data",
      value: formatAdminInteger(metrics.data?.stale_provider_places)
    },
    { label: "Trending places", value: formatAdminInteger(metrics.data?.trending_places) },
    {
      label: "Google Places calls today",
      value: formatAdminInteger(metrics.data?.google_places_calls_today)
    },
    {
      label: "Google Places daily limit",
      value: googlePlacesDailyLimit
    },
    {
      label: "Google Places calls remaining",
      value: googlePlacesRemaining
    }
  ];
  return (
    <div className="p-5">
      <h1 className="text-2xl font-black">Quality</h1>
      {metrics.isError || trending.isError || staleProvider.isError ? (
        <p className="mt-4 text-sm font-bold text-red-700">
          Quality data could not be loaded.
        </p>
      ) : null}
      {providerBudgetBlocked ? (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">
          {providerRefreshBudgetBlockedMessage}
        </p>
      ) : null}
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        {items.map((item) => (
          <section key={item.label} className="min-w-0 rounded-lg border border-line bg-white p-4">
            <p className="max-w-full truncate text-sm font-bold text-muted">{item.label}</p>
            <p className="mt-2 max-w-full truncate text-2xl font-black tabular-nums">
              {item.value || "..."}
            </p>
          </section>
        ))}
      </div>
      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        <section className="rounded-lg border border-line bg-white p-4">
          <h2 className="text-lg font-black">Trending Places</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="p-2">Place</th>
                  <th className="p-2">7d</th>
                  <th className="p-2">24h</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {trending.isLoading ? (
                  <tr>
                    <td className="p-3 font-bold text-muted" colSpan={4}>
                      Loading trending places...
                    </td>
                  </tr>
                ) : null}
                {trending.data?.results.length === 0 ? (
                  <tr>
                    <td className="p-3 font-bold text-muted" colSpan={4}>
                      No trending data yet.
                    </td>
                  </tr>
                ) : null}
                {trending.data?.results.map((place) => (
                  <tr key={place.place_id} className="border-t border-line">
                    <td className="max-w-56 p-2">
                      <div className="truncate font-bold">
                        {formatAdminTextSnippet(place.name) || "Unknown place"}
                      </div>
                      <div className="truncate text-xs text-muted">
                        {formatAdminTextSnippet(place.city) || "Unknown city"}
                      </div>
                    </td>
                    <td className="p-2 font-mono">{formatAdminDecimal(place.score_7d)}</td>
                    <td className="p-2 font-mono">{formatAdminDecimal(place.score_24h)}</td>
                    <td className="max-w-32 truncate p-2">
                      {formatDisplayLabel(place.moderation_status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="rounded-lg border border-line bg-white p-4">
          <h2 className="text-lg font-black">Stale Provider Data</h2>
          {refresh.isError ? (
            <p className="mt-2 text-sm font-bold text-red-700">
              Refresh failed. Check provider configuration and quotas.
            </p>
          ) : null}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="p-2">Place</th>
                  <th className="p-2">Provider</th>
                  <th className="p-2">Freshness</th>
                  <th className="p-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {staleProvider.isLoading ? (
                  <tr>
                    <td className="p-3 font-bold text-muted" colSpan={4}>
                      Loading stale provider data...
                    </td>
                  </tr>
                ) : null}
                {staleProvider.data?.results.length === 0 ? (
                  <tr>
                    <td className="p-3 font-bold text-muted" colSpan={4}>
                      No stale provider data.
                    </td>
                  </tr>
                ) : null}
                {staleProvider.data?.results.map((place) => (
                  <tr key={place.place_id} className="border-t border-line">
                    <td className="max-w-56 p-2">
                      <div className="truncate font-bold">
                        {formatAdminTextSnippet(place.name) || "Unknown place"}
                      </div>
                      <div className="truncate text-xs text-muted">
                        {formatAdminTextSnippet(place.city) || "Unknown city"}
                      </div>
                    </td>
                    <td className="max-w-32 truncate p-2">
                      {formatDisplayLabel(place.provider_primary)}
                    </td>
                    <td className="p-2">{formatAdminDate(place.data_freshness_at)}</td>
                    <td className="p-2">
                      <button
                        aria-label={`Refresh provider data for ${
                          formatAdminTextSnippet(place.name) || "Unknown place"
                        }`}
                        className="rounded-md border border-line px-3 py-2 text-xs font-bold"
                        disabled={refresh.isPending || providerBudgetBlocked}
                        onClick={() => refresh.mutate(place.place_id)}
                        type="button"
                      >
                        Refresh
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
