import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { fetchPlaces, fetchQualityMetrics, normalizeAdminPlaceFilters } from "../api/adminApi";
import {
  maxAdminCityLength,
  maxProviderCategoryLength,
  type ModerationStatus
} from "../api/schemas";
import { PlaceModerationPanel } from "../components/PlaceModerationPanel";
import {
  isProviderRefreshBudgetBlocked,
  providerRefreshBudgetBlockedMessage
} from "../utils/providerBudget";

type ModerationStatusFilter = ModerationStatus | "";

export function PlacesRoute() {
  const [status, setStatus] = useState<ModerationStatusFilter>("needs_review");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const normalizedFilters = normalizeAdminPlaceFilters({ status, city, category });
  const places = useQuery({
    queryKey: [
      "admin-places",
      normalizedFilters.status ?? "",
      normalizedFilters.city ?? "",
      normalizedFilters.category ?? ""
    ],
    queryFn: () => fetchPlaces(normalizedFilters)
  });
  const metrics = useQuery({
    queryKey: ["admin-quality"],
    queryFn: fetchQualityMetrics
  });
  const providerRefreshBudgetBlocked = isProviderRefreshBudgetBlocked(metrics.data, {
    isError: metrics.isError,
    isLoading: metrics.isLoading
  });

  return (
    <div className="p-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black">Places</h1>
          <p className="text-sm font-semibold text-muted">
            Moderation, freshness, enrichment, and curation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={status}
            onChange={(event) => setStatus(toModerationStatusFilter(event.target.value))}
            className="rounded-md border border-line bg-white px-3 py-2 font-bold"
          >
            <option value="">All statuses</option>
            <option value="needs_review">Needs review</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="hidden">Hidden</option>
          </select>
          <input
            value={city}
            onChange={(event) =>
              setCity(boundedPlaceFilterInputValue(event.target.value, maxAdminCityLength))
            }
            maxLength={maxAdminCityLength}
            placeholder="City"
            className="rounded-md border border-line bg-white px-3 py-2"
          />
          <input
            value={category}
            onChange={(event) =>
              setCategory(
                boundedPlaceFilterInputValue(event.target.value, maxProviderCategoryLength)
              )
            }
            maxLength={maxProviderCategoryLength}
            placeholder="Category"
            className="rounded-md border border-line bg-white px-3 py-2"
          />
        </div>
      </div>
      {providerRefreshBudgetBlocked ? (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">
          {providerRefreshBudgetBlockedMessage}
        </p>
      ) : null}
      <div className="mt-5 space-y-4">
        {places.isLoading ? (
          <div className="rounded-lg border border-line bg-white p-5 font-bold">
            Loading
          </div>
        ) : null}
        {places.isError ? (
          <div className="rounded-lg border border-line bg-white p-5 font-bold text-red-700">
            Places could not be loaded.
          </div>
        ) : null}
        {places.data?.results.map((place) => (
          <PlaceModerationPanel
            key={place.place_id}
            place={place}
            providerRefreshBudgetBlocked={providerRefreshBudgetBlocked}
          />
        ))}
        {places.data?.results.length === 0 ? (
          <div className="rounded-lg border border-line bg-white p-5 font-bold">
            No places match these filters.
          </div>
        ) : null}
      </div>
    </div>
  );
}

function toModerationStatusFilter(value: string): ModerationStatusFilter {
  return isModerationStatus(value) ? value : "";
}

function isModerationStatus(value: string): value is ModerationStatus {
  return ["approved", "hidden", "needs_review", "pending"].includes(value);
}

function boundedPlaceFilterInputValue(value: string, maxLength: number) {
  return value.slice(0, maxLength);
}
