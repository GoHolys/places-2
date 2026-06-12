import { useEffect, useMemo, useState } from "react";
import { Link } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";

import { recordPlaceEvent } from "@/modules/analytics/analytics.api";
import { useAuthStore } from "@/modules/auth/auth.store";
import { clearDiscoveryResponseCaches } from "@/modules/discovery/discoveryCache";
import { discoveryQueryKey } from "@/modules/discovery/discovery.keys";
import {
  collectionNameMaxLength,
  normalizeCollectionName
} from "@/modules/saved/collectionNames";
import {
  useSavePlaceMutation,
  useUnsavePlaceMutation
} from "@/modules/saved/saved.mutations";
import { useSavedPlaces } from "@/modules/saved/saved.queries";
import { safeUuidValue } from "@/shared/api/path";
import {
  parseLocalJsonCache,
  stringifyLocalJsonCache
} from "@/shared/storage/jsonCache";
import {
  deleteLocalValue,
  readLocalString,
  writeLocalString
} from "@/shared/storage/localStorage";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { LoadingState } from "@/shared/ui/LoadingState";
import { StitchBottomNav, StitchTopBar } from "@/shared/ui/StitchShell";
import { stitch, stitchShadow, stitchType } from "@/shared/ui/stitch";
import { formatDisplayLabel } from "@/shared/utils/formatDisplayLabel";
import { formatDistance } from "@/shared/utils/formatDistance";
import { formatPriceLevel } from "@/shared/utils/formatPriceLevel";
import { formatRating } from "@/shared/utils/formatRating";
import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";
import { formatVisitDuration } from "@/shared/utils/formatVisitDuration";
import { googleMapsDirectionsUrl } from "@/shared/utils/maps";
import { openNativeUrl, type NativeUrlKind } from "@/shared/utils/openNativeUrl";
import { shareNativeText } from "@/shared/utils/shareNativeText";

import {
  REPORT_DESCRIPTION_MAX_LENGTH,
  reportPlace,
  type ReportReason
} from "../places.api";
import { canUseCachedPlace, isPlaceDetailCacheFresh } from "../placeCachePolicy";
import { placeQueryKey, usePlace } from "../places.queries";
import { placeDetailCacheSchema, type PlaceDetail } from "../places.schemas";

type Props = {
  placeId: unknown;
};
const defaultCollectionName = "want_to_visit";
const quickCollections = [
  { name: defaultCollectionName, label: "Want to visit" },
  { name: "favorites", label: "Favorites" },
  { name: "today", label: "Today" }
] as const;
const ratingOptions = [1, 2, 3, 4, 5] as const;
const defaultReportReason: ReportReason = "wrong_details";
const MAX_PLACE_DETAIL_TIME_SPENT_SECONDS = 3 * 60;
const reportReasons: { value: ReportReason; label: string }[] = [
  { value: "wrong_details", label: "Details" },
  { value: "wrong_hours", label: "Hours" },
  { value: "closed", label: "Closed" },
  { value: "wrong_location", label: "Location" },
  { value: "unsafe_or_inappropriate", label: "Safety" },
  { value: "duplicate", label: "Duplicate" },
  { value: "other", label: "Other" }
];

export function PlaceDetailsScreen({ placeId }: Props) {
  const normalizedPlaceId = useMemo(() => safePlaceId(placeId), [placeId]);
  const authReady = useAuthStore((state) => state.ready);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const ensureGuestSession = useAuthStore((state) => state.ensureGuestSession);
  const queryClient = useQueryClient();
  const place = usePlace(normalizedPlaceId);
  const savedPlaces = useSavedPlaces(userId, authReady && Boolean(userId));
  const savePlace = useSavePlaceMutation();
  const unsavePlace = useUnsavePlaceMutation();
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>(defaultReportReason);
  const [reportDescription, setReportDescription] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [customCollectionName, setCustomCollectionName] = useState("");
  const [submittedRating, setSubmittedRating] = useState<number | null>(null);

  useEffect(() => {
    if (!normalizedPlaceId) {
      return undefined;
    }
    const openedAt = Date.now();
    void recordPlaceEvent({ eventType: "open_details", placeId: normalizedPlaceId });
    return () => {
      const durationSeconds = boundedPlaceDetailTimeSpentSeconds(openedAt);
      void recordPlaceEvent({
        eventType: "place_detail_time_spent",
        placeId: normalizedPlaceId,
        metadata: { duration_seconds: durationSeconds }
      });
    };
  }, [normalizedPlaceId]);

  useEffect(() => {
    if (!userId) {
      void ensureGuestSession().catch(() => undefined);
    }
  }, [ensureGuestSession, userId]);

  useEffect(() => {
    if (place.data && normalizedPlaceId) {
      const serialized = stringifyLocalJsonCache({
        cached_at: Date.now(),
        place: place.data
      });
      if (serialized) {
        writeLocalString(placeDetailCacheKey(normalizedPlaceId), serialized);
      }
    }
  }, [place.data, normalizedPlaceId]);

  const cachedPlaceResult = normalizedPlaceId
    ? readCachedPlace(normalizedPlaceId)
    : emptyCachedPlaceRead;
  const cachedPlace = cachedPlaceResult.place;
  const usingCachedPlace = Boolean(
    !place.data && cachedPlace && canUseCachedPlace(place.error)
  );
  const detail = place.data ?? (usingCachedPlace ? cachedPlace : null);
  const savedCollectionNames = useMemo(
    () =>
      new Set(
        savedPlaces.data?.results
          .filter((saved) => saved.place_id === normalizedPlaceId)
          .map((saved) => saved.collection_name) ?? []
      ),
    [normalizedPlaceId, savedPlaces.data?.results]
  );

  useEffect(() => {
    if (cachedPlaceResult.cacheKeyToDelete) {
      deleteLocalValue(cachedPlaceResult.cacheKeyToDelete);
    }
  }, [cachedPlaceResult.cacheKeyToDelete]);

  if (place.isLoading && !detail) {
    return <LoadingState />;
  }
  if (!detail) {
    return (
      <EmptyState
        title="Place unavailable."
        detail="The place may have been removed or hidden."
      />
    );
  }

  const heroPhoto = detail.photos[0];
  const hero = heroPhoto?.url;
  const displayHeroPhotoAttribution = formatTextSnippet(heroPhoto?.attribution);
  const displayPlaceName = formatTextSnippet(detail.name) || "Place";
  const displayAddress = formatTextSnippet(detail.address);
  const displaySummary = formatTextSnippet(detail.summary);
  const displayTouristAppeal = formatTextSnippet(detail.tourist_appeal);
  const displayBestTimeToVisit = formatTextSnippet(detail.best_time_to_visit);
  const displayPracticalNotes = detail.practical_notes
    .map(formatTextSnippet)
    .filter((note): note is string => Boolean(note));
  const displayAccessibilityNotes = formatTextSnippet(detail.accessibility_notes);
  const displayPhoneNumber = formatTextSnippet(detail.phone_number);
  const directionsUrl = googleMapsDirectionsUrl(detail);
  const openingHours = openingHourLines(detail.opening_hours);
  const priceLevel = formatPriceLevel(detail.price_level);
  const visitDuration = formatVisitDuration(detail.estimated_visit_minutes);
  const categoryLabels = detail.category_labels
    .map(formatDisplayLabel)
    .filter((label): label is string => Boolean(label));
  const bestForLabels = detail.best_for
    .map(formatDisplayLabel)
    .filter((label): label is string => Boolean(label));
  const isSaved = savedCollectionNames.has(defaultCollectionName);
  const saveMutationPending = savePlace.isPending || unsavePlace.isPending;

  return (
    <View style={styles.screen}>
      <StitchTopBar />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View>
        {hero ? (
          <Image source={{ uri: hero }} style={styles.hero} />
        ) : (
          <View style={styles.heroFallback} />
        )}
        {displayHeroPhotoAttribution ? (
          heroPhoto?.attribution_uri ? (
            <Pressable
              accessibilityLabel={`Photo attribution: ${displayHeroPhotoAttribution}`}
              accessibilityHint="Opens the photo attribution link."
              accessibilityRole="link"
              onPress={() => {
                void openExternalUrl(
                  heroPhoto.attribution_uri,
                  "Attribution unavailable",
                  "This attribution link could not be opened.",
                  "http"
                );
              }}
              style={styles.attribution}
            >
              <Text numberOfLines={1} style={styles.attributionText}>
                {displayHeroPhotoAttribution}
              </Text>
            </Pressable>
          ) : (
            <Text numberOfLines={1} style={[styles.attribution, styles.attributionText]}>
              {displayHeroPhotoAttribution}
            </Text>
          )
        ) : null}
      </View>
      <View style={styles.header}>
        <Text numberOfLines={3} style={styles.name}>
          {displayPlaceName}
        </Text>
        {categoryLabels.length > 0 ? (
          <Text numberOfLines={2} style={styles.categoryLine}>
            {categoryLabels.join(", ")}
          </Text>
        ) : null}
        <Text numberOfLines={1} style={styles.meta}>
          {formatDistance(detail.distance_meters)} {openStatus(detail.is_open_now)}
        </Text>
        <Text numberOfLines={1} style={styles.rating}>
          {formatRating(detail.rating, detail.review_count)}
        </Text>
        {displayAddress ? (
          <Text numberOfLines={3} style={styles.address}>
            {displayAddress}
          </Text>
        ) : null}
      </View>
      {usingCachedPlace ? (
        <Text style={styles.cachedNotice}>Showing last saved details.</Text>
      ) : null}

      <View style={styles.actions}>
        <Button
          label="Directions"
          accessibilityLabel={`Get directions to ${displayPlaceName}`}
          accessibilityHint="Opens this place in maps."
          onPress={() => {
            if (normalizedPlaceId) {
              void openDirections(directionsUrl, normalizedPlaceId);
            }
          }}
          style={styles.actionButton}
        />
        <Button
          label={isSaved ? "Saved" : "Save"}
          accessibilityLabel={
            isSaved ? `Remove saved ${displayPlaceName}` : `Save ${displayPlaceName}`
          }
          accessibilityHint={
            isSaved
              ? "Removes this place from your saved places."
              : "Adds this place to your saved places."
          }
          variant="secondary"
          disabled={saveMutationPending}
          onPress={() => {
            if (saveMutationPending || !normalizedPlaceId) {
              return;
            }
            if (isSaved) {
              unsavePlace.mutate(
                { placeId: normalizedPlaceId, collectionName: defaultCollectionName },
                {
                  onSuccess: () => {
                    void recordPlaceEvent({
                      eventType: "unsave",
                      placeId: normalizedPlaceId,
                      metadata: { collection_name: defaultCollectionName }
                    });
                  },
                  onError: (caught) => {
                    Alert.alert("Saved places update failed", savedPlaceError(caught));
                  }
                },
              );
              return;
            }
            savePlace.mutate(
              { placeId: normalizedPlaceId, collectionName: defaultCollectionName },
              {
                onSuccess: () => {
                  void recordPlaceEvent({
                    eventType: "save",
                    placeId: normalizedPlaceId,
                    metadata: { collection_name: defaultCollectionName }
                  });
                },
                onError: (caught) => {
                  Alert.alert("Saved places update failed", savedPlaceError(caught));
                }
              }
            );
          }}
          style={styles.actionButton}
        />
        <Button
          label="Share"
          accessibilityLabel={`Share ${displayPlaceName}`}
          accessibilityHint="Opens the native share sheet."
          variant="secondary"
          onPress={() => {
            if (normalizedPlaceId) {
              void sharePlace(displayPlaceName, directionsUrl, normalizedPlaceId);
            }
          }}
          style={styles.actionButton}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Rate this place</Text>
        <View style={styles.ratingChips}>
          {ratingOptions.map((rating) => (
            <RatingChip
              key={rating}
              label={String(rating)}
              selected={submittedRating === rating}
              onPress={() => {
                setSubmittedRating(rating);
                if (!normalizedPlaceId) {
                  return;
                }
                void recordPlaceEvent({
                  eventType: "rating_submitted",
                  placeId: normalizedPlaceId,
                  metadata: { rating }
                });
              }}
            />
          ))}
        </View>
        {submittedRating ? (
          <Text style={styles.feedbackText}>Thanks for the feedback.</Text>
        ) : null}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Collections</Text>
        <View style={styles.collectionChips}>
          {quickCollections.map((collection) => (
            <CollectionChip
              key={collection.name}
              label={collection.label}
              selected={savedCollectionNames.has(collection.name)}
              disabled={saveMutationPending}
              onPress={() => {
                if (saveMutationPending) {
                  return;
                }
                if (savedCollectionNames.has(collection.name)) {
                  if (!normalizedPlaceId) {
                    return;
                  }
                  unsavePlace.mutate(
                    { placeId: normalizedPlaceId, collectionName: collection.name },
                    {
                      onSuccess: () => {
                        void recordPlaceEvent({
                          eventType: "unsave",
                          placeId: normalizedPlaceId,
                          metadata: { collection_name: collection.name }
                        });
                      },
                      onError: (caught) => {
                        Alert.alert("Saved places update failed", savedPlaceError(caught));
                      }
                    }
                  );
                  return;
                }
                if (!normalizedPlaceId) {
                  return;
                }
                savePlace.mutate(
                  { placeId: normalizedPlaceId, collectionName: collection.name },
                  {
                    onSuccess: () => {
                      void recordPlaceEvent({
                        eventType: "save",
                        placeId: normalizedPlaceId,
                        metadata: { collection_name: collection.name }
                      });
                    },
                    onError: (caught) => {
                      Alert.alert("Saved places update failed", savedPlaceError(caught));
                    }
                  }
                );
              }}
            />
          ))}
        </View>
        <View style={styles.customCollectionRow}>
          <TextInput
            accessibilityLabel={`Custom collection name for ${displayPlaceName}`}
            accessibilityHint="Enter a collection name for saving this place."
            value={customCollectionName}
            onChangeText={(value) => setCustomCollectionName(boundedCollectionInputValue(value))}
            placeholder="Custom trip list"
            maxLength={collectionNameMaxLength}
            style={styles.customCollectionInput}
          />
          <Button
            label="Add"
            accessibilityLabel={`Add ${displayPlaceName} to custom list`}
            accessibilityHint="Saves this place to the named collection."
            variant="secondary"
            disabled={saveMutationPending}
            onPress={() => {
              if (saveMutationPending) {
                return;
              }
              const collectionName = normalizeCollectionName(customCollectionName);
              if (!collectionName) {
                Alert.alert("Collection required", "Enter a collection name.");
                return;
              }
              if (!normalizedPlaceId) {
                return;
              }
              savePlace.mutate(
                { placeId: normalizedPlaceId, collectionName },
                {
                  onSuccess: () => {
                    setCustomCollectionName("");
                    void recordPlaceEvent({
                      eventType: "save",
                      placeId: normalizedPlaceId,
                      metadata: { collection_name: collectionName }
                    });
                  },
                  onError: (caught) => {
                    Alert.alert("Saved places update failed", savedPlaceError(caught));
                  }
                }
              );
            }}
            style={styles.customCollectionButton}
          />
        </View>
      </View>

      {displaySummary ? (
        <Section title="The Local's Take" text={displaySummary} />
      ) : null}
      {openingHours.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Opening hours</Text>
          {openingHours.map((line, index) => (
            <Text key={`${index}-${line}`} numberOfLines={2} style={styles.note}>
              {line}
            </Text>
          ))}
        </View>
      ) : null}
      {displayTouristAppeal ? (
        <Section title="Why tourists like it" text={displayTouristAppeal} />
      ) : null}
      {bestForLabels.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Best for</Text>
          <View style={styles.tags}>
            {bestForLabels.map((item) => (
              <Text key={item} numberOfLines={1} style={styles.tag}>
                {item}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
      <View style={styles.facts}>
        {visitDuration ? (
          <Fact label="Visit" value={visitDuration} />
        ) : null}
        {displayBestTimeToVisit ? (
          <Fact label="Best time" value={displayBestTimeToVisit} />
        ) : null}
        {priceLevel ? (
          <Fact label="Price" value={priceLevel} />
        ) : null}
        {detail.family_friendly === true ? (
          <Fact label="Family" value="Friendly" />
        ) : null}
        {detail.rainy_day_friendly === true ? (
          <Fact label="Rainy day" value="Good option" />
        ) : null}
      </View>
      {displayPracticalNotes.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Practical info</Text>
          {displayPracticalNotes.map((note, index) => (
            <Text key={`${index}-${note}`} numberOfLines={3} style={styles.note}>
              {note}
            </Text>
          ))}
        </View>
      ) : null}
      {displayAccessibilityNotes ? (
        <Section title="Accessibility" text={displayAccessibilityNotes} />
      ) : null}
      {detail.website_uri || detail.phone_number ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Contact</Text>
          {detail.website_uri ? (
            <Pressable
              accessibilityLabel={`Open website for ${displayPlaceName}`}
              accessibilityHint="Opens this place's website."
              accessibilityRole="link"
              onPress={() => {
                void openExternalUrl(
                  detail.website_uri ?? "",
                  "Website unavailable",
                  "This website could not be opened.",
                  "http"
                );
              }}
            >
              <Text style={styles.contactLink}>Website</Text>
            </Pressable>
          ) : null}
          {detail.phone_number && displayPhoneNumber ? (
            <Pressable
              accessibilityLabel={`Call ${displayPlaceName} at ${displayPhoneNumber}`}
              accessibilityHint="Opens this phone number."
              accessibilityRole="link"
              onPress={() => {
                void openExternalUrl(
                  phoneUrl(detail.phone_number),
                  "Phone unavailable",
                  "This phone number could not be opened.",
                  "phone"
                );
              }}
            >
              <Text numberOfLines={1} style={styles.contactLink}>
                {displayPhoneNumber}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {detail.nearby_related_places.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Nearby places</Text>
          {detail.nearby_related_places.map((nearby) => (
            <Link
              key={nearby.place_id}
              href={{
                pathname: "/place/[placeId]",
                params: { placeId: nearby.place_id }
              }}
              style={styles.nearbyLink}
            >
              {formatTextSnippet(nearby.name) || "Place"}
            </Link>
          ))}
        </View>
      ) : null}

      <View style={styles.report}>
        {reportOpen ? (
          <>
            <View style={styles.reportReasons}>
              {reportReasons.map((reason) => (
                <ReportReasonChip
                  key={reason.value}
                  label={reason.label}
                  selected={reportReason === reason.value}
                  onPress={() => setReportReason(reason.value)}
                />
              ))}
            </View>
            <TextInput
              accessibilityLabel={`Report description for ${displayPlaceName}`}
              accessibilityHint="Describe what information needs correction."
              value={reportDescription}
              onChangeText={(value) => setReportDescription(boundedReportDescription(value))}
              placeholder="What needs correction?"
              maxLength={REPORT_DESCRIPTION_MAX_LENGTH}
              multiline
              style={styles.reportInput}
            />
            <Button
              label={reportSubmitting ? "Submitting" : "Submit report"}
              accessibilityLabel={`Submit report for ${displayPlaceName}`}
              accessibilityHint="Sends this place correction report."
              disabled={reportSubmitting}
              onPress={async () => {
                if (reportSubmitting) {
                  return;
                }
                const description = reportDescription.trim() || undefined;
                setReportSubmitting(true);
                try {
                  if (!normalizedPlaceId) {
                    throw new Error("Place unavailable.");
                  }
                  await reportPlace(normalizedPlaceId, reportReason, description);
                  clearDiscoveryResponseCaches();
                  deleteLocalValue(placeDetailCacheKey(normalizedPlaceId));
                  await Promise.all([
                    queryClient.invalidateQueries({ queryKey: discoveryQueryKey }),
                    queryClient.invalidateQueries({ queryKey: placeQueryKey(normalizedPlaceId) })
                  ]);
                  void recordPlaceEvent({
                    eventType: "report",
                    placeId: normalizedPlaceId,
                    metadata: { reason: reportReason }
                  });
                  setReportOpen(false);
                  setReportReason(defaultReportReason);
                  setReportDescription("");
                  Alert.alert("Report sent", "Thanks for helping keep places accurate.");
                } catch (caught) {
                  Alert.alert("Report failed", errorMessage(caught));
                } finally {
                  setReportSubmitting(false);
                }
              }}
            />
          </>
        ) : (
          <Button
            label="Report inaccurate info"
            accessibilityLabel={`Report inaccurate info for ${displayPlaceName}`}
            accessibilityHint="Opens the place correction report form."
            variant="ghost"
            onPress={() => setReportOpen(true)}
          />
        )}
      </View>
      </ScrollView>
      <StitchBottomNav active="discover" />
    </View>
  );
}

function Section({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.section}>
      <Text numberOfLines={2} style={styles.sectionTitle}>
        {title}
      </Text>
      <Text numberOfLines={6} style={styles.sectionText}>
        {text}
      </Text>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text numberOfLines={1} style={styles.factLabel}>
        {label}
      </Text>
      <Text numberOfLines={2} style={styles.factValue}>
        {value}
      </Text>
    </View>
  );
}

function ReportReasonChip({
  label,
  selected,
  onPress
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={`Report reason: ${label}`}
      accessibilityHint="Selects this correction reason."
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.reportReasonChip, selected && styles.reportReasonChipSelected]}
    >
      <Text
        numberOfLines={1}
        style={[styles.reportReasonLabel, selected && styles.reportReasonLabelSelected]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function CollectionChip({
  label,
  selected,
  disabled = false,
  onPress
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={`${selected ? "Remove from" : "Save to"} ${label}`}
      accessibilityHint="Updates this place in your saved collections."
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.collectionChip,
        selected && styles.collectionChipSelected,
        disabled && styles.disabledControl
      ]}
    >
      <Text
        numberOfLines={1}
        style={[styles.collectionChipLabel, selected && styles.collectionChipLabelSelected]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function RatingChip({
  label,
  selected,
  onPress
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`Rate ${label} out of 5`}
      accessibilityHint="Records your rating for this place."
      onPress={onPress}
      style={[styles.ratingChip, selected && styles.ratingChipSelected]}
    >
      <Text
        numberOfLines={1}
        style={[styles.ratingChipLabel, selected && styles.ratingChipLabelSelected]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function placeDetailCacheKey(placeId: string) {
  return `place_detail_${placeId}`;
}

type CachedPlaceRead = {
  place: PlaceDetail | null;
  cacheKeyToDelete: string | null;
};

const emptyCachedPlaceRead: CachedPlaceRead = {
  place: null,
  cacheKeyToDelete: null
};

function safePlaceId(value: unknown) {
  return safeUuidValue(value);
}

function boundedCollectionInputValue(value: string) {
  return value.slice(0, collectionNameMaxLength);
}

function boundedReportDescription(value: string) {
  return value.slice(0, REPORT_DESCRIPTION_MAX_LENGTH);
}

function readCachedPlace(placeId: string): CachedPlaceRead {
  const cacheKey = placeDetailCacheKey(placeId);
  const value = readLocalString(cacheKey);
  if (!value) {
    return { place: null, cacheKeyToDelete: null };
  }
  try {
    const parsedJson = parseLocalJsonCache(value);
    if (parsedJson === null) {
      return { place: null, cacheKeyToDelete: cacheKey };
    }
    const parsed = placeDetailCacheSchema.parse(parsedJson);
    if (!isPlaceDetailCacheFresh(parsed.cached_at)) {
      return { place: null, cacheKeyToDelete: cacheKey };
    }
    if (parsed.place.place_id !== placeId) {
      return { place: null, cacheKeyToDelete: cacheKey };
    }
    return { place: parsed.place, cacheKeyToDelete: null };
  } catch {
    return { place: null, cacheKeyToDelete: cacheKey };
  }
}

function openStatus(value: boolean | null) {
  if (value === true) {
    return "Open";
  }
  if (value === false) {
    return "Closed";
  }
  return "Status unknown";
}

function openingHourLines(openingHours: Record<string, unknown> | null) {
  if (!openingHours) {
    return [];
  }
  const weekdayDescriptions = openingHours.weekdayDescriptions;
  if (Array.isArray(weekdayDescriptions)) {
    return weekdayDescriptions
      .filter((line): line is string => typeof line === "string")
      .map(formatTextSnippet)
      .filter((line): line is string => Boolean(line));
  }
  const weekdayText = openingHours.weekday_text;
  if (Array.isArray(weekdayText)) {
    return weekdayText
      .filter((line): line is string => typeof line === "string")
      .map(formatTextSnippet)
      .filter((line): line is string => Boolean(line));
  }
  return [];
}

async function openDirections(directionsUrl: string | null, placeId: string) {
  if (!directionsUrl) {
    Alert.alert("Directions unavailable", "Maps could not be opened for this place.");
    return;
  }
  if (await openNativeUrl(directionsUrl, "maps")) {
    void recordPlaceEvent({ eventType: "directions_tap", placeId });
    return;
  }
  Alert.alert("Directions unavailable", "Maps could not be opened on this device.");
}

async function sharePlace(name: string, directionsUrl: string | null, placeId: string) {
  const outcome = await shareNativeText(directionsUrl ? `${name} ${directionsUrl}` : name);
  if (outcome === "shared") {
    void recordPlaceEvent({ eventType: "share", placeId });
    return;
  }
  if (outcome === "failed") {
    Alert.alert("Share failed", "This place could not be shared.");
  }
}

async function openExternalUrl(
  url: string | null,
  title: string,
  detail: string,
  kind: NativeUrlKind
) {
  if (await openNativeUrl(url, kind)) {
    return;
  }
  Alert.alert(title, detail);
}

function phoneUrl(phoneNumber: string) {
  const trimmed = phoneNumber.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 3 || digits.length > 20) {
    return null;
  }
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits}`;
}

function boundedPlaceDetailTimeSpentSeconds(openedAt: number, closedAt = Date.now()) {
  const seconds = Math.round((closedAt - openedAt) / 1000);
  if (!Number.isFinite(seconds) || seconds < 1) {
    return 1;
  }
  return Math.min(seconds, MAX_PLACE_DETAIL_TIME_SPENT_SECONDS);
}

function errorMessage(caught: unknown) {
  return (
    formatTextSnippet(caught instanceof Error ? caught.message : null) ||
    "The report could not be submitted."
  );
}

function savedPlaceError(caught: unknown) {
  return (
    formatTextSnippet(caught instanceof Error ? caught.message : null) ||
    "The saved place could not be updated."
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: stitch.color.background
  },
  scroll: {
    flex: 1,
    backgroundColor: stitch.color.background
  },
  content: {
    paddingBottom: 132
  },
  hero: {
    width: "100%",
    height: 342,
    backgroundColor: stitch.color.surfaceVariant
  },
  heroFallback: {
    width: "100%",
    height: 342,
    backgroundColor: stitch.color.surfaceVariant
  },
  attribution: {
    position: "absolute",
    right: 8,
    bottom: 8,
    maxWidth: "75%",
    borderRadius: 4,
    backgroundColor: "rgba(17, 24, 39, 0.74)",
    paddingHorizontal: 6,
    paddingVertical: 3
  },
  attributionText: {
    color: stitch.color.onPrimary,
    fontSize: 11,
    fontWeight: "700"
  },
  header: {
    paddingHorizontal: stitch.space.margin,
    paddingTop: 28,
    paddingBottom: 18,
    gap: 8
  },
  name: {
    ...stitchType.headlineLargeMobile,
    color: stitch.color.primary
  },
  meta: {
    ...stitchType.labelMedium,
    color: stitch.color.onSurfaceVariant,
    fontWeight: "700"
  },
  rating: {
    ...stitchType.labelMedium,
    color: stitch.color.onSurface,
    fontWeight: "800"
  },
  ratingChips: {
    flexDirection: "row",
    gap: 8
  },
  ratingChip: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.color.surfaceLow,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant
  },
  ratingChipSelected: {
    backgroundColor: stitch.color.primary,
    borderColor: stitch.color.primary
  },
  ratingChipLabel: {
    color: stitch.color.onSurface,
    fontWeight: "900"
  },
  ratingChipLabelSelected: {
    color: stitch.color.onPrimary
  },
  feedbackText: {
    marginTop: 8,
    color: stitch.color.secondary,
    fontWeight: "800"
  },
  categoryLine: {
    ...stitchType.labelSmall,
    color: stitch.color.onSurfaceVariant,
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase"
  },
  address: {
    ...stitchType.bodyMedium,
    color: stitch.color.onSurfaceVariant
  },
  cachedNotice: {
    paddingHorizontal: stitch.space.margin,
    paddingBottom: 10,
    color: stitch.color.error,
    fontWeight: "700"
  },
  actions: {
    gap: 12,
    paddingHorizontal: stitch.space.margin,
    paddingBottom: 22
  },
  actionButton: {
    width: "100%"
  },
  section: {
    marginHorizontal: stitch.space.margin,
    marginTop: 16,
    borderRadius: stitch.radius.lg,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    backgroundColor: stitch.color.surfaceLowest,
    padding: 20,
    ...stitchShadow
  },
  sectionTitle: {
    ...stitchType.headlineMedium,
    color: stitch.color.primary,
    marginBottom: 12
  },
  sectionText: {
    ...stitchType.bodyLarge,
    color: stitch.color.onSurfaceVariant
  },
  facts: {
    marginHorizontal: stitch.space.margin,
    marginTop: 16,
    gap: 8
  },
  tags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  collectionChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  collectionChip: {
    minHeight: 36,
    borderRadius: stitch.radius.full,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.color.surfaceLow,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant
  },
  collectionChipSelected: {
    backgroundColor: stitch.color.primary,
    borderColor: stitch.color.primary
  },
  disabledControl: {
    opacity: 0.45
  },
  collectionChipLabel: {
    color: stitch.color.onSurface,
    fontSize: 13,
    fontWeight: "800"
  },
  collectionChipLabelSelected: {
    color: stitch.color.onPrimary
  },
  customCollectionRow: {
    marginTop: 10,
    flexDirection: "row",
    gap: 8
  },
  customCollectionInput: {
    flex: 1,
    minHeight: 56,
    borderRadius: stitch.radius.lg,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    backgroundColor: stitch.color.surfaceLowest,
    paddingHorizontal: 12,
    color: stitch.color.primary
  },
  customCollectionButton: {
    minWidth: 82
  },
  tag: {
    backgroundColor: stitch.color.secondaryFixed,
    borderRadius: stitch.radius.full,
    color: stitch.color.onSecondaryFixed,
    fontSize: 13,
    fontWeight: "800",
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  fact: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: stitch.color.surfaceLowest,
    borderRadius: stitch.radius.lg,
    padding: 14,
    ...stitchShadow
  },
  factLabel: {
    color: stitch.color.onSurfaceVariant,
    fontWeight: "700"
  },
  factValue: {
    color: stitch.color.primary,
    fontWeight: "800",
    textTransform: "capitalize"
  },
  note: {
    color: stitch.color.onSurfaceVariant,
    lineHeight: 22,
    marginBottom: 4
  },
  nearbyLink: {
    color: stitch.color.secondary,
    fontWeight: "800",
    paddingVertical: 6
  },
  contactLink: {
    color: stitch.color.secondary,
    fontWeight: "900",
    paddingVertical: 6
  },
  report: {
    padding: stitch.space.margin,
    gap: 10
  },
  reportReasons: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  reportReasonChip: {
    minHeight: 34,
    borderRadius: stitch.radius.full,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.color.surfaceLow,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant
  },
  reportReasonChipSelected: {
    backgroundColor: stitch.color.primary,
    borderColor: stitch.color.primary
  },
  reportReasonLabel: {
    color: stitch.color.onSurface,
    fontSize: 13,
    fontWeight: "800"
  },
  reportReasonLabelSelected: {
    color: stitch.color.onPrimary
  },
  reportInput: {
    minHeight: 90,
    backgroundColor: stitch.color.surfaceLowest,
    borderRadius: stitch.radius.lg,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    padding: 12,
    textAlignVertical: "top"
  }
});
