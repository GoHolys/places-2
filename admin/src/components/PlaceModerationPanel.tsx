import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  refreshPlace,
  updateEnrichment,
  updateModeration,
  updatePlaceMetadata
} from "../api/adminApi";
import {
  maxAccessibilityNotesLength,
  maxBestForLength,
  maxBestTimeLength,
  maxEditorialTagLength,
  maxEditorialTags,
  maxEnrichmentListItems,
  maxEnrichmentSummaryLength,
  maxPracticalNoteLength,
  maxTouristAppealLength,
  type ModerationStatus,
  type PlaceDetail
} from "../api/schemas";
import { formatDisplayLabel } from "../utils/formatDisplayLabel";
import { formatAdminTextSnippet } from "../utils/formatAdminText";
import { formatAdminDateTime } from "../utils/formatTimestamp";

type Props = {
  place: PlaceDetail;
  providerRefreshBudgetBlocked?: boolean;
};

type BooleanFormValue = "" | "true" | "false";
type ModerationActionStatus = Extract<ModerationStatus, "approved" | "hidden" | "needs_review">;
const moderationStatuses: readonly ModerationActionStatus[] = [
  "approved",
  "needs_review",
  "hidden"
];
const bestForInputMaxLength = separatedListInputMaxLength(
  maxEnrichmentListItems,
  maxBestForLength,
  ", "
);
const practicalNotesInputMaxLength = separatedListInputMaxLength(
  maxEnrichmentListItems,
  maxPracticalNoteLength,
  "\n"
);
const editorialTagsInputMaxLength = separatedListInputMaxLength(
  maxEditorialTags,
  maxEditorialTagLength,
  ", "
);
const visitMinutesInputMaxLength = 3;
const scoreInputMaxLength = 6;

export function PlaceModerationPanel({
  place,
  providerRefreshBudgetBlocked = false
}: Props) {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState(place.summary ?? "");
  const [touristAppeal, setTouristAppeal] = useState(place.tourist_appeal ?? "");
  const [bestFor, setBestFor] = useState(place.best_for.join(", "));
  const [bestTime, setBestTime] = useState(place.best_time_to_visit ?? "");
  const [visitMinutes, setVisitMinutes] = useState(place.estimated_visit_minutes?.toString() ?? "");
  const [notes, setNotes] = useState(place.practical_notes.join("\n"));
  const [hiddenGemScore, setHiddenGemScore] = useState(
    place.hidden_gem_score?.toString() ?? ""
  );
  const [photoSpotScore, setPhotoSpotScore] = useState(
    place.photo_spot_score?.toString() ?? ""
  );
  const [familyFriendly, setFamilyFriendly] = useState<BooleanFormValue>(
    booleanToFormValue(place.family_friendly)
  );
  const [rainyDayFriendly, setRainyDayFriendly] = useState<BooleanFormValue>(
    booleanToFormValue(place.rainy_day_friendly)
  );
  const [accessibilityNotes, setAccessibilityNotes] = useState(
    place.accessibility_notes ?? ""
  );
  const [editorialTags, setEditorialTags] = useState(place.editorial_tags.join(", "));
  const [touristQualityScore, setTouristQualityScore] = useState(
    place.tourist_quality_score?.toString() ?? ""
  );
  const [safetyScore, setSafetyScore] = useState(place.safety_score?.toString() ?? "");

  const moderation = useMutation({
    mutationFn: (status: ModerationActionStatus) => updateModeration(place.place_id, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-places"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-quality"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
    }
  });
  const enrichment = useMutation({
    mutationFn: () =>
      updateEnrichment({
        placeId: place.place_id,
        summary,
        touristAppeal,
        bestFor: splitCommaList(bestFor),
        practicalNotes: splitLineList(notes),
        estimatedVisitMinutes: parseOptionalNumber(visitMinutes, "Estimated minutes", {
          integer: true,
          max: 480,
          min: 10
        }),
        bestTimeToVisit: bestTime,
        hiddenGemScore: parseOptionalNumber(hiddenGemScore, "Hidden gem score", {
          max: 1,
          min: 0
        }),
        photoSpotScore: parseOptionalNumber(photoSpotScore, "Photo spot score", {
          max: 1,
          min: 0
        }),
        familyFriendly: formValueToBoolean(familyFriendly),
        rainyDayFriendly: formValueToBoolean(rainyDayFriendly),
        accessibilityNotes
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-places"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
    }
  });
  const metadata = useMutation({
    mutationFn: () =>
      updatePlaceMetadata({
        placeId: place.place_id,
        editorialTags: editorialTags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        touristQualityScore: parseOptionalNumber(
          touristQualityScore,
          "Tourist quality score",
          { max: 1, min: 0 }
        ),
        safetyScore: parseOptionalNumber(safetyScore, "Safety score", { max: 1, min: 0 })
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-places"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
    }
  });
  const refresh = useMutation({
    mutationFn: () => refreshPlace(place.place_id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-places"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-quality"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-quality-stale-provider"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
    }
  });
  const actionError = moderation.error ?? enrichment.error ?? metadata.error ?? refresh.error;
  const moderationPending = moderation.isPending;
  const displayPlaceName = formatAdminTextSnippet(place.name) || "Unknown place";
  const displayAddress = formatAdminTextSnippet(place.address) || "No address";

  return (
    <section className="rounded-lg border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-full">
          <h2 className="max-w-xl truncate text-lg font-black">{displayPlaceName}</h2>
          <p className="max-w-xl truncate text-sm font-semibold text-muted">
            {displayAddress}
          </p>
          <p className="mt-1 max-w-xs truncate text-xs font-bold text-muted">
            {formatDisplayLabel(place.moderation_status)}
          </p>
          <p className="mt-1 text-xs font-semibold text-muted">
            Freshness {formatAdminDateTime(place.data_freshness_at)}
          </p>
        </div>
        <div className="flex gap-2">
          {moderationStatuses.map((status) => (
            <button
              aria-label={`Set ${displayPlaceName} moderation status to ${formatDisplayLabel(status)}`}
              key={status}
              disabled={moderationPending}
              onClick={() => {
                if (moderationPending) {
                  return;
                }
                moderation.mutate(status);
              }}
              className="rounded-md border border-line px-3 py-2 text-sm font-bold capitalize"
              type="button"
            >
              {formatDisplayLabel(status)}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <label className="block text-sm font-bold text-muted">
          Summary
          <textarea
            value={summary}
            onChange={(event) =>
              setSummary(boundedTextInputValue(event.target.value, maxEnrichmentSummaryLength))
            }
            maxLength={maxEnrichmentSummaryLength}
            className="mt-1 h-24 w-full rounded-md border border-line p-2 text-ink"
          />
        </label>
        <label className="block text-sm font-bold text-muted">
          Tourist appeal
          <textarea
            value={touristAppeal}
            onChange={(event) =>
              setTouristAppeal(boundedTextInputValue(event.target.value, maxTouristAppealLength))
            }
            maxLength={maxTouristAppealLength}
            className="mt-1 h-24 w-full rounded-md border border-line p-2 text-ink"
          />
        </label>
        <label className="block text-sm font-bold text-muted">
          Best for
          <input
            value={bestFor}
            onChange={(event) =>
              setBestFor(boundedTextInputValue(event.target.value, bestForInputMaxLength))
            }
            maxLength={bestForInputMaxLength}
            className="mt-1 w-full rounded-md border border-line p-2 text-ink"
            placeholder="culture, families, photography"
          />
        </label>
        <label className="block text-sm font-bold text-muted">
          Best time
          <input
            value={bestTime}
            onChange={(event) =>
              setBestTime(boundedTextInputValue(event.target.value, maxBestTimeLength))
            }
            maxLength={maxBestTimeLength}
            className="mt-1 w-full rounded-md border border-line p-2 text-ink"
          />
        </label>
        <label className="block text-sm font-bold text-muted">
          Estimated minutes
          <input
            value={visitMinutes}
            onChange={(event) =>
              setVisitMinutes(boundedNumericInputValue(event.target.value, visitMinutesInputMaxLength))
            }
            className="mt-1 w-full rounded-md border border-line p-2 text-ink"
            inputMode="numeric"
            max="480"
            maxLength={visitMinutesInputMaxLength}
            min="10"
            step="1"
            type="number"
          />
        </label>
        <label className="block text-sm font-bold text-muted">
          Hidden gem score
          <input
            value={hiddenGemScore}
            onChange={(event) =>
              setHiddenGemScore(boundedNumericInputValue(event.target.value, scoreInputMaxLength))
            }
            className="mt-1 w-full rounded-md border border-line p-2 text-ink"
            inputMode="decimal"
            max="1"
            maxLength={scoreInputMaxLength}
            min="0"
            step="0.05"
            type="number"
          />
        </label>
        <label className="block text-sm font-bold text-muted">
          Photo spot score
          <input
            value={photoSpotScore}
            onChange={(event) =>
              setPhotoSpotScore(boundedNumericInputValue(event.target.value, scoreInputMaxLength))
            }
            className="mt-1 w-full rounded-md border border-line p-2 text-ink"
            inputMode="decimal"
            max="1"
            maxLength={scoreInputMaxLength}
            min="0"
            step="0.05"
            type="number"
          />
        </label>
        <label className="block text-sm font-bold text-muted">
          Family friendly
          <select
            value={familyFriendly}
            onChange={(event) => setFamilyFriendly(toBooleanFormValue(event.target.value))}
            className="mt-1 w-full rounded-md border border-line p-2 text-ink"
          >
            <option value="">Unknown</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </label>
        <label className="block text-sm font-bold text-muted">
          Rainy day friendly
          <select
            value={rainyDayFriendly}
            onChange={(event) => setRainyDayFriendly(toBooleanFormValue(event.target.value))}
            className="mt-1 w-full rounded-md border border-line p-2 text-ink"
          >
            <option value="">Unknown</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </label>
        <label className="block text-sm font-bold text-muted lg:col-span-2">
          Practical notes
          <textarea
            value={notes}
            onChange={(event) =>
              setNotes(boundedTextInputValue(event.target.value, practicalNotesInputMaxLength))
            }
            maxLength={practicalNotesInputMaxLength}
            className="mt-1 h-24 w-full rounded-md border border-line p-2 text-ink"
          />
        </label>
        <label className="block text-sm font-bold text-muted lg:col-span-2">
          Accessibility notes
          <textarea
            value={accessibilityNotes}
            onChange={(event) =>
              setAccessibilityNotes(
                boundedTextInputValue(event.target.value, maxAccessibilityNotesLength)
              )
            }
            maxLength={maxAccessibilityNotesLength}
            className="mt-1 h-24 w-full rounded-md border border-line p-2 text-ink"
          />
        </label>
        <label className="block text-sm font-bold text-muted">
          Editorial tags
          <input
            value={editorialTags}
            onChange={(event) =>
              setEditorialTags(
                boundedTextInputValue(event.target.value, editorialTagsInputMaxLength)
              )
            }
            maxLength={editorialTagsInputMaxLength}
            className="mt-1 w-full rounded-md border border-line p-2 text-ink"
          />
        </label>
        <label className="block text-sm font-bold text-muted">
          Tourist quality score
          <input
            value={touristQualityScore}
            onChange={(event) =>
              setTouristQualityScore(
                boundedNumericInputValue(event.target.value, scoreInputMaxLength)
              )
            }
            className="mt-1 w-full rounded-md border border-line p-2 text-ink"
            inputMode="decimal"
            max="1"
            maxLength={scoreInputMaxLength}
            min="0"
            step="0.05"
            type="number"
          />
        </label>
        <label className="block text-sm font-bold text-muted">
          Safety score
          <input
            value={safetyScore}
            onChange={(event) =>
              setSafetyScore(boundedNumericInputValue(event.target.value, scoreInputMaxLength))
            }
            className="mt-1 w-full rounded-md border border-line p-2 text-ink"
            inputMode="decimal"
            max="1"
            maxLength={scoreInputMaxLength}
            min="0"
            step="0.05"
            type="number"
          />
        </label>
      </div>
      {actionError ? (
        <p className="mt-4 max-w-full break-words text-sm font-bold text-red-700">
          {errorMessage(actionError)}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          aria-label={`Save enrichment for ${displayPlaceName}`}
          onClick={() => enrichment.mutate()}
          className="rounded-md bg-accent px-4 py-2 font-bold text-white"
          disabled={enrichment.isPending}
          type="button"
        >
          Save enrichment
        </button>
        <button
          aria-label={`Save metadata for ${displayPlaceName}`}
          onClick={() => metadata.mutate()}
          className="rounded-md border border-line px-4 py-2 font-bold"
          disabled={metadata.isPending}
          type="button"
        >
          Save metadata
        </button>
        <button
          aria-label={`Refresh provider data for ${displayPlaceName}`}
          onClick={() => {
            if (providerRefreshBudgetBlocked) {
              return;
            }
            refresh.mutate();
          }}
          className="rounded-md border border-line px-4 py-2 font-bold"
          disabled={refresh.isPending || providerRefreshBudgetBlocked}
          type="button"
        >
          Refresh provider
        </button>
      </div>
    </section>
  );
}

function splitCommaList(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function splitLineList(value: string) {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

function booleanToFormValue(value: boolean | null): BooleanFormValue {
  if (value === true) {
    return "true";
  }
  if (value === false) {
    return "false";
  }
  return "";
}

function toBooleanFormValue(value: string): BooleanFormValue {
  return value === "true" || value === "false" ? value : "";
}

function formValueToBoolean(value: BooleanFormValue) {
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return null;
}

function parseOptionalNumber(
  value: string,
  label: string,
  options: { integer?: boolean; max?: number; min?: number } = {}
) {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${label} must be a number.`);
  }
  if (options.integer && !Number.isInteger(parsed)) {
    throw new Error(`${label} must be a whole number.`);
  }
  if (options.min !== undefined && parsed < options.min) {
    throw new Error(`${label} must be at least ${options.min}.`);
  }
  if (options.max !== undefined && parsed > options.max) {
    throw new Error(`${label} must be at most ${options.max}.`);
  }
  return parsed;
}

function boundedNumericInputValue(value: string, maxLength: number) {
  return value.slice(0, maxLength);
}

function boundedTextInputValue(value: string, maxLength: number) {
  return value.slice(0, maxLength);
}

function errorMessage(error: unknown) {
  return formatAdminTextSnippet(error instanceof Error ? error.message : null) || "Request failed.";
}

function separatedListInputMaxLength(
  maxItems: number,
  maxItemLength: number,
  separator: string
) {
  return maxItems * maxItemLength + Math.max(0, maxItems - 1) * separator.length;
}
