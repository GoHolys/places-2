import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { recordPlaceEvent } from "@/modules/analytics/analytics.api";
import { useAuthStore } from "@/modules/auth/auth.store";
import {
  MAX_MANUAL_LOCATION_QUERY_LENGTH,
  geocodeLocation,
  requestCurrentLocation
} from "@/modules/location/location.permissions";
import { useLocationStore } from "@/modules/location/location.store";
import {
  useSavePlaceMutation,
  useUnsavePlaceMutation
} from "@/modules/saved/saved.mutations";
import { useSavedPlaces } from "@/modules/saved/saved.queries";
import {
  usePreferences,
  useUpdatePreferences
} from "@/modules/preferences/preferences.queries";
import {
  interestOptions,
  type Preferences
} from "@/modules/preferences/preferences.schemas";
import {
  parseLocalJsonCache,
  stringifyLocalJsonCache
} from "@/shared/storage/jsonCache";
import { userScopedCacheKey } from "@/shared/storage/cacheKeys";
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
import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";
import { isNetworkOffline, subscribeToNetworkStatus } from "@/shared/utils/networkStatus";

import {
  canUseCachedDiscovery,
  discoveryCacheKeyPrefix,
  isDiscoveryCacheFresh
} from "../discoveryCache";
import {
  coordinateCacheKey,
  discoveryFilterSignature,
  discoveryPreferenceSignature
} from "../discovery.keys";
import { useNearbyDiscovery } from "../discovery.queries";
import {
  defaultDiscoveryRadiusMeters,
  discoveryCacheSchema,
  type DiscoveryResponse,
  type DiscoveryFilters
} from "../discovery.schemas";
import { DiscoveryFiltersBar } from "../components/DiscoveryFilters";
import { DiscoveryMap } from "../components/DiscoveryMap";
import { PlaceCard } from "../components/PlaceCard";

const preferencePromptKeyPrefix = "preferences_onboarding_dismissed_v3";
const onboardingBudgets = ["free", "budget", "mid_range", "premium"] as const;
const onboardingWalking = ["nearby_only", "transit_ok", "taxi_ok"] as const;
const onboardingPaces = ["quick_stop", "half_day", "full_day"] as const;
const welcomeHeroImage =
  "https://lh3.googleusercontent.com/aida-public/AB6AXuDKGghyKAmIIr8RBnhfNJm9T591Zq7WOyyil6b4X8dHj5D2q0wEjWncOYfgAvSC2wL03QuuupKGHDCY6UzKtIOemBgzOuMX3V2RG4OtnbHBkaNE9dsfQQhdPFhNdWo9Iqe1soR30iydQzcUu4d8-Rs2rt2voHFw2oIAmFIzuATbVolc-cKLDpkSmeaGcCFY79bC_nRSkaH569TRJ5iREbv4Fr9eOvIKUNlpXcAEo8e9Ke5_nnkh6z8ug4Zxkw7QfRx1P3VTpqcFZH0";

export function DiscoveryScreen() {
  const authReady = useAuthStore((state) => state.ready);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const ensureGuestSession = useAuthStore((state) => state.ensureGuestSession);
  const coordinates = useLocationStore((state) => state.coordinates);
  const permissionDenied = useLocationStore((state) => state.permissionDenied);
  const setCoordinates = useLocationStore((state) => state.setCoordinates);
  const setPermissionDenied = useLocationStore((state) => state.setPermissionDenied);
  const [filters, setFilters] = useState<DiscoveryFilters>({});
  const [radiusMeters, setRadiusMeters] = useState(defaultDiscoveryRadiusMeters);
  const [cityQuery, setCityQuery] = useState("");
  const [showMap, setShowMap] = useState(false);
  const [offline, setOffline] = useState(false);
  const [locationRequesting, setLocationRequesting] = useState(false);
  const [manualSearchSubmitting, setManualSearchSubmitting] = useState(false);
  const [hiddenPlaceIds, setHiddenPlaceIds] = useState<Set<string>>(() => new Set());
  const [cacheVersion, setCacheVersion] = useState(0);
  const lastDiscoverySuccessKey = useRef<string | null>(null);
  const lastDiscoveryFailureKey = useRef<string | null>(null);
  const lastDiscoveryImpressionKey = useRef<string | null>(null);
  const savedPlaces = useSavedPlaces(userId, authReady && Boolean(userId));
  const savePlace = useSavePlaceMutation();
  const unsavePlace = useUnsavePlaceMutation();
  const saveMutationPending = savePlace.isPending || unsavePlace.isPending;
  const preferences = usePreferences(userId, authReady && Boolean(userId));
  const updatePreferences = useUpdatePreferences(userId);
  const currentDiscoveryCacheKey = userScopedCacheKey(discoveryCacheKeyPrefix, userId);
  const currentPreferencePromptKey = userScopedCacheKey(preferencePromptKeyPrefix, userId);
  const [preferencePromptVersion, setPreferencePromptVersion] = useState(0);
  const [preferenceDraftState, setPreferenceDraftState] = useState<{
    preferences: Preferences;
    userId: string;
  } | null>(null);
  const preferenceDraft =
    preferenceDraftState?.userId === userId ? preferenceDraftState.preferences : null;
  const preferencePromptDismissed = useMemo(() => {
    if (!currentPreferencePromptKey) {
      return false;
    }
    return readLocalString(currentPreferencePromptKey) === "true";
  }, [currentPreferencePromptKey, preferencePromptVersion]);
  const savedPlaceIds = useMemo(
    () => new Set(savedPlaces.data?.results.map((place) => place.place_id) ?? []),
    [savedPlaces.data]
  );
  const languageCode = preferences.data?.language_code ?? "en";
  const preferenceSignature = useMemo(
    () => discoveryPreferenceSignature(preferences.data),
    [preferences.data]
  );
  const displayLocationLabel = formatTextSnippet(coordinates?.label) || "Choose a location";

  useEffect(() => {
    void ensureGuestSession().catch(() => undefined);
    const unsubscribe = subscribeToNetworkStatus((state) => {
      setOffline(isNetworkOffline(state));
    });
    return unsubscribe;
  }, [ensureGuestSession]);

  useEffect(() => {
    if (preferences.data && userId && isEmptyPreferences(preferences.data)) {
      setPreferenceDraftState({ preferences: preferences.data, userId });
    }
  }, [preferences.data, userId]);

  const input = useMemo(
    () =>
      coordinates
        ? { coordinates, filters, languageCode, preferenceSignature, radiusMeters }
        : null,
    [coordinates, filters, languageCode, preferenceSignature, radiusMeters]
  );
  const discovery = useNearbyDiscovery(userId, input);
  const showPreferenceOnboarding = Boolean(
    userId &&
      coordinates &&
      preferences.data &&
      preferenceDraft &&
      !preferencePromptDismissed &&
      isEmptyPreferences(preferences.data)
  );

  const discoveryCacheContext = useMemo(() => {
    if (!coordinates) {
      return null;
    }
    return {
      locationKey: coordinateCacheKey(coordinates),
      filtersSignature: discoveryFilterSignature(
        filters,
        languageCode,
        radiusMeters,
        preferenceSignature
      )
    };
  }, [coordinates, filters, languageCode, preferenceSignature, radiusMeters]);

  const cachedDiscoveryResult = useMemo(() => {
    if (!currentDiscoveryCacheKey || !discoveryCacheContext) {
      return emptyCachedDiscoveryRead;
    }
    return readCachedDiscovery(currentDiscoveryCacheKey, discoveryCacheContext);
  }, [currentDiscoveryCacheKey, discoveryCacheContext, cacheVersion]);
  const cached = cachedDiscoveryResult.response;

  useEffect(() => {
    if (cachedDiscoveryResult.cacheKeyToDelete) {
      if (deleteLocalValue(cachedDiscoveryResult.cacheKeyToDelete)) {
        setCacheVersion((version) => version + 1);
      }
    }
  }, [cachedDiscoveryResult.cacheKeyToDelete]);

  useEffect(() => {
    setHiddenPlaceIds(new Set());
  }, [discoveryCacheContext?.filtersSignature, discoveryCacheContext?.locationKey]);

  useEffect(() => {
    if (
      discovery.data &&
      discoveryCacheContext &&
      coordinates &&
      currentDiscoveryCacheKey
    ) {
      const serialized = stringifyLocalJsonCache({
        location_key: discoveryCacheContext.locationKey,
        filters_signature: discoveryCacheContext.filtersSignature,
        cached_at: Date.now(),
        response: discovery.data
      });
      if (serialized) {
        if (writeLocalString(currentDiscoveryCacheKey, serialized)) {
          setCacheVersion((version) => version + 1);
        }
      }
      const resultSignature = discovery.data.results
        .slice(0, 20)
        .map((place) => place.place_id)
        .join("|");
      const successKey = [
        discoveryCacheContext.locationKey,
        discoveryCacheContext.filtersSignature,
        discovery.data.source,
        discovery.data.stale,
        discovery.data.results.length,
        resultSignature
      ].join(":");
      if (successKey !== lastDiscoverySuccessKey.current) {
        lastDiscoverySuccessKey.current = successKey;
        void recordPlaceEvent({
          eventType: "discovery_success",
          metadata: {
            result_count: discovery.data.results.length,
            source: discovery.data.source,
            stale: discovery.data.stale,
            has_filters: activeFilterCount(filters, radiusMeters) > 0
          }
        });
      }
      const impressionKey = [
        discoveryCacheContext.locationKey,
        discoveryCacheContext.filtersSignature,
        discovery.data.source,
        resultSignature
      ].join(":");
      if (impressionKey !== lastDiscoveryImpressionKey.current) {
        lastDiscoveryImpressionKey.current = impressionKey;
        discovery.data.results.slice(0, 20).forEach((place) => {
          void recordPlaceEvent({
            eventType: "impression",
            placeId: place.place_id,
            latitude: coordinates.latitude,
            longitude: coordinates.longitude,
            metadata: { source: discovery.data.source }
          });
        });
      }
    }
  }, [
    coordinates,
    currentDiscoveryCacheKey,
    discovery.data,
    discoveryCacheContext,
    filters,
    radiusMeters
  ]);

  useEffect(() => {
    if (!discovery.isError || !coordinates) {
      return;
    }
    const failureKey = [
      coordinateCacheKey(coordinates),
      discoveryFilterSignature(filters, languageCode, radiusMeters, preferenceSignature)
    ].join(":");
    if (failureKey === lastDiscoveryFailureKey.current) {
      return;
    }
    lastDiscoveryFailureKey.current = failureKey;
    void recordPlaceEvent({
      eventType: "discovery_failure",
      metadata: {
        has_cached_results: Boolean(cached),
        has_filters: activeFilterCount(filters, radiusMeters) > 0
      }
    });
  }, [
    cached,
    coordinates,
    discovery.isError,
    filters,
    languageCode,
    preferenceSignature,
    radiusMeters
  ]);

  const usingCachedDiscovery = Boolean(
    !discovery.data &&
      cached &&
      (discovery.isLoading || canUseCachedDiscovery(discovery.error))
  );
  const data = discovery.data ?? (usingCachedDiscovery ? cached : null);
  const visibleResults = useMemo(
    () => data?.results.filter((place) => !hiddenPlaceIds.has(place.place_id)) ?? [],
    [data?.results, hiddenPlaceIds]
  );
  const showingCachedData = usingCachedDiscovery;
  const showingStaleData = Boolean(data?.stale);

  function setPreferenceDraft(preferences: Preferences) {
    if (userId) {
      setPreferenceDraftState({ preferences, userId });
    }
  }

  async function requestDeviceLocation() {
    if (locationRequesting) {
      return;
    }
    setLocationRequesting(true);
    try {
      const locationResult = await requestCurrentLocation();
      if (locationResult.status === "granted") {
        setCoordinates(locationResult.coordinates);
        void recordPlaceEvent({
          eventType: "location_permission_granted"
        });
      } else if (locationResult.status === "denied") {
        setPermissionDenied(true);
        void recordPlaceEvent({ eventType: "location_permission_denied" });
      } else {
        void recordPlaceEvent({ eventType: "location_unavailable" });
        Alert.alert(
          "Location unavailable",
          "Try again or search a nearby city or landmark."
        );
      }
    } finally {
      setLocationRequesting(false);
    }
  }

  async function submitManualSearch() {
    if (manualSearchSubmitting) {
      return;
    }
    const trimmedQuery = cityQuery.trim();
    if (!trimmedQuery) {
      Alert.alert("Location required", "Enter a city, address, or landmark.");
      return;
    }
    setManualSearchSubmitting(true);
    try {
      const location = await geocodeLocation(trimmedQuery);
      void recordPlaceEvent({
        eventType: "manual_location_search",
        metadata: { found: Boolean(location) }
      });
      if (location) {
        setCoordinates(location);
        return;
      }
      Alert.alert("Location not found", "Try a nearby landmark or city name.");
    } finally {
      setManualSearchSubmitting(false);
    }
  }

  if (!coordinates) {
    return (
      <KeyboardAvoidingView
        behavior={Platform.select({ ios: "padding", android: undefined })}
        style={styles.screen}
      >
        <WelcomeLocationPanel
          cityQuery={cityQuery}
          locationRequesting={locationRequesting}
          manualSearchSubmitting={manualSearchSubmitting}
          permissionDenied={permissionDenied}
          onCityQueryChange={(value) => setCityQuery(boundedManualLocationQuery(value))}
          onSearchLocation={() => {
            void submitManualSearch();
          }}
          onUseCurrentLocation={() => {
            void requestDeviceLocation();
          }}
        />
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.select({ ios: "padding", android: undefined })}
      style={styles.screen}
    >
      <StitchTopBar
        onLocationPress={() => {
          void requestDeviceLocation();
        }}
      />

      <View style={styles.locationContext}>
        <View style={styles.locationCopy}>
          <Text numberOfLines={1} style={styles.locationLabel}>
            Current Location
          </Text>
          <Pressable
            accessibilityLabel="Refresh current location"
            accessibilityHint="Requests location permission again."
            accessibilityRole="button"
            onPress={() => {
              void requestDeviceLocation();
            }}
            style={styles.locationButton}
          >
            <Text numberOfLines={1} style={styles.locationTitle}>
              {displayLocationLabel}
            </Text>
            <Ionicons name="chevron-down-outline" size={18} color={stitch.color.primary} />
          </Pressable>
        </View>
        <Pressable
          accessibilityLabel={showMap ? "Show list view" : "Show map view"}
          accessibilityHint="Switches between list and map discovery."
          accessibilityRole="button"
          onPress={() => setShowMap((current) => !current)}
          style={styles.tuneButton}
        >
          <Ionicons
            name={showMap ? "list-outline" : "options-outline"}
            size={24}
            color={stitch.color.primary}
          />
        </Pressable>
      </View>

      <DiscoveryFiltersBar
        filters={filters}
        radiusMeters={radiusMeters}
        onChange={(nextFilters) => {
          const nextRadiusMeters =
            nextFilters.walkable === true && radiusMeters > 1500 ? 1500 : radiusMeters;
          if (nextRadiusMeters !== radiusMeters) {
            setRadiusMeters(nextRadiusMeters);
          }
          setFilters(nextFilters);
          void recordPlaceEvent({
            eventType: "filter_selected",
            metadata: { filters: nextFilters, radius_meters: nextRadiusMeters }
          });
        }}
        onRadiusChange={(nextRadiusMeters) => {
          const nextFilters =
            nextRadiusMeters > 1500 && filters.walkable === true
              ? { ...filters, walkable: null }
              : filters;
          setRadiusMeters(nextRadiusMeters);
          if (nextFilters !== filters) {
            setFilters(nextFilters);
          }
          void recordPlaceEvent({
            eventType: "filter_selected",
            metadata: { filters: nextFilters, radius_meters: nextRadiusMeters }
          });
        }}
      />
      {showPreferenceOnboarding && preferenceDraft ? (
        <PreferenceOnboarding
          draft={preferenceDraft}
          saving={updatePreferences.isPending}
          onChange={setPreferenceDraft}
          onDismiss={() => {
            if (currentPreferencePromptKey) {
              writeLocalString(currentPreferencePromptKey, "true");
              setPreferencePromptVersion((version) => version + 1);
            }
            void recordPlaceEvent({
              eventType: "preference_onboarding_dismissed",
              metadata: onboardingAnalyticsMetadata(preferenceDraft)
            });
          }}
          onSave={() => {
            updatePreferences.mutate(preferenceDraft, {
              onSuccess: () => {
                if (currentPreferencePromptKey) {
                  writeLocalString(currentPreferencePromptKey, "true");
                  setPreferencePromptVersion((version) => version + 1);
                }
                void recordPlaceEvent({
                  eventType: "preference_onboarding_completed",
                  metadata: onboardingAnalyticsMetadata(preferenceDraft)
                });
              },
              onError: (caught) => {
                Alert.alert("Preferences not saved", errorMessage(caught));
              }
            });
          }}
        />
      ) : null}

      {showingCachedData ? (
        <Text style={styles.offline}>Showing saved results for this area.</Text>
      ) : null}
      {showingStaleData ? (
        <Text style={styles.offline}>Results may be stale.</Text>
      ) : null}
      {offline && !data ? (
        <Text style={styles.offline}>You are offline. Search will resume when connected.</Text>
      ) : null}

      {data && showMap ? (
        <View style={styles.mapContainer}>
          <DiscoveryMap coordinates={coordinates} places={visibleResults} />
        </View>
      ) : null}

      {discovery.isLoading && !data ? <LoadingState /> : null}
      {discovery.isError && !data ? (
        <EmptyState
          title="No great places found nearby."
          detail="Try a different area or increase distance."
        />
      ) : null}
      {data && !showMap ? (
        <FlatList
          data={visibleResults}
          keyExtractor={(item) => item.place_id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <EmptyState title="No great places found nearby." detail="Try different filters." />
          }
          renderItem={({ item }) => (
            <PlaceCard
              place={item}
              saved={savedPlaceIds.has(item.place_id)}
              saveDisabled={saveMutationPending}
              onSave={(placeId) => {
                if (saveMutationPending) {
                  return;
                }
                if (savedPlaceIds.has(placeId)) {
                  unsavePlace.mutate(placeId, {
                    onSuccess: () => {
                      void recordPlaceEvent({ eventType: "unsave", placeId });
                    },
                    onError: (caught) => {
                      Alert.alert("Saved places update failed", savedPlaceError(caught));
                    }
                  });
                  return;
                }
                savePlace.mutate(
                  { placeId },
                  {
                    onSuccess: () => {
                      void recordPlaceEvent({ eventType: "save", placeId });
                    },
                    onError: (caught) => {
                      Alert.alert("Saved places update failed", savedPlaceError(caught));
                    }
                  }
                );
              }}
              onSkip={(placeId) => {
                setHiddenPlaceIds((current) => {
                  const next = new Set(current);
                  next.add(placeId);
                  return next;
                });
                void recordPlaceEvent({ eventType: "skip", placeId });
              }}
            />
          )}
        />
      ) : null}
      <StitchBottomNav active={showMap ? "discover" : "home"} />
    </KeyboardAvoidingView>
  );
}

function activeFilterCount(filters: DiscoveryFilters, radiusMeters: number) {
  return [
    radiusMeters !== defaultDiscoveryRadiusMeters,
    filters.open_now,
    filters.budget,
    filters.min_rating,
    filters.walkable,
    filters.categories?.length ? filters.categories.length : null
  ].filter(Boolean).length;
}

function WelcomeLocationPanel({
  cityQuery,
  locationRequesting,
  manualSearchSubmitting,
  permissionDenied,
  onCityQueryChange,
  onSearchLocation,
  onUseCurrentLocation
}: {
  cityQuery: string;
  locationRequesting: boolean;
  manualSearchSubmitting: boolean;
  permissionDenied: boolean;
  onCityQueryChange: (value: string) => void;
  onSearchLocation: () => void;
  onUseCurrentLocation: () => void;
}) {
  return (
    <View style={styles.welcomeScreen}>
      <ImageBackground
        source={{ uri: welcomeHeroImage }}
        resizeMode="cover"
        style={styles.welcomeHero}
      >
        <View style={styles.welcomeHeroWash} />
      </ImageBackground>
      <View style={styles.welcomePanel}>
        <Text style={styles.welcomeTitle}>Your Local Lens.</Text>
        <Text style={styles.welcomeBody}>
          Instantly discover the best places to visit, eat, and explore, all ranked by AI
          and local experts.
        </Text>
        {permissionDenied ? (
          <Text style={styles.permissionNotice}>
            Location is off. Search a city manually or try again.
          </Text>
        ) : null}
        <Pressable
          accessibilityLabel={
            locationRequesting ? "Finding current location" : "Find my location"
          }
          accessibilityHint="Requests location permission for nearby recommendations."
          accessibilityRole="button"
          accessibilityState={{ disabled: locationRequesting }}
          disabled={locationRequesting}
          onPress={onUseCurrentLocation}
          style={({ pressed }) => [
            styles.findLocationButton,
            pressed && !locationRequesting && styles.pressedControl,
            locationRequesting && styles.disabledControl
          ]}
        >
          <Ionicons name="navigate-outline" size={28} color={stitch.color.onPrimary} />
          <Text style={styles.findLocationText}>
            {locationRequesting ? "Finding Location" : "Find My Location"}
          </Text>
        </Pressable>
        <View style={styles.manualLocationControl}>
          <TextInput
            accessibilityLabel="Search location input"
            accessibilityHint="Enter a city, address, or landmark for recommendations."
            value={cityQuery}
            onChangeText={onCityQueryChange}
            onSubmitEditing={onSearchLocation}
            placeholder="Explore manually."
            placeholderTextColor={stitch.color.primary}
            autoCapitalize="words"
            maxLength={MAX_MANUAL_LOCATION_QUERY_LENGTH}
            returnKeyType="search"
            style={styles.welcomeInput}
          />
          <Pressable
            accessibilityLabel={
              manualSearchSubmitting ? "Searching location" : "Search location"
            }
            accessibilityHint="Searches recommendations near the entered city or address."
            accessibilityRole="button"
            accessibilityState={{ disabled: manualSearchSubmitting }}
            disabled={manualSearchSubmitting}
            onPress={onSearchLocation}
            style={({ pressed }) => [
              styles.manualSearchIcon,
              pressed && !manualSearchSubmitting && styles.pressedControl,
              manualSearchSubmitting && styles.disabledControl
            ]}
          >
            <Ionicons name="search-outline" size={22} color={stitch.color.primary} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function PreferenceOnboarding({
  draft,
  saving,
  onChange,
  onDismiss,
  onSave
}: {
  draft: Preferences;
  saving: boolean;
  onChange: (draft: Preferences) => void;
  onDismiss: () => void;
  onSave: () => void;
}) {
  return (
    <View style={styles.preferencePanel}>
      <Text style={styles.preferenceTitle}>Travel style</Text>
      <View style={styles.preferenceGroup}>
        {interestOptions.map((interest) => (
          <PreferenceChip
            key={interest}
            label={formatDisplayLabel(interest)}
            selected={draft.interests.includes(interest)}
            onPress={() => {
              const selected = draft.interests.includes(interest);
              onChange({
                ...draft,
                interests: selected
                  ? draft.interests.filter((item) => item !== interest)
                  : [...draft.interests, interest]
              });
            }}
          />
        ))}
      </View>
      <PreferenceChoiceRow
        title="Budget"
        options={onboardingBudgets}
        value={draft.budget_preference}
        onSelect={(value) => onChange({ ...draft, budget_preference: value })}
      />
      <PreferenceChoiceRow
        title="Walking"
        options={onboardingWalking}
        value={draft.walking_preference}
        onSelect={(value) => onChange({ ...draft, walking_preference: value })}
      />
      <PreferenceChoiceRow
        title="Pace"
        options={onboardingPaces}
        value={draft.travel_pace}
        onSelect={(value) => onChange({ ...draft, travel_pace: value })}
      />
      <View style={styles.preferenceActions}>
        <Button
          label={saving ? "Saving" : "Save"}
          accessibilityLabel={saving ? "Saving travel style" : "Save travel style"}
          accessibilityHint="Saves these onboarding preferences."
          disabled={saving}
          onPress={onSave}
        />
        <Button
          label="Not now"
          accessibilityLabel="Dismiss travel style setup"
          accessibilityHint="Skips preference setup for now."
          variant="ghost"
          disabled={saving}
          onPress={onDismiss}
        />
      </View>
    </View>
  );
}

function PreferenceChoiceRow<T extends string>({
  title,
  options,
  value,
  onSelect
}: {
  title: string;
  options: readonly T[];
  value: T | null;
  onSelect: (value: T | null) => void;
}) {
  return (
    <View style={styles.preferenceSection}>
      <Text style={styles.preferenceSectionTitle}>{title}</Text>
      <View style={styles.preferenceGroup}>
        {options.map((option) => (
          <PreferenceChip
            key={option}
            label={formatDisplayLabel(option)}
            selected={value === option}
            onPress={() => onSelect(value === option ? null : option)}
          />
        ))}
      </View>
    </View>
  );
}

function PreferenceChip({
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
      accessibilityLabel={`${selected ? "Remove" : "Select"} ${label}`}
      accessibilityHint="Updates your travel style preferences."
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.preferenceChip, selected && styles.preferenceChipSelected]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.preferenceChipLabel,
          selected && styles.preferenceChipLabelSelected
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function isEmptyPreferences(preferences: Preferences) {
  return (
    preferences.interests.length === 0 &&
    preferences.budget_preference === null &&
    preferences.walking_preference === null &&
    preferences.travel_pace === null
  );
}

function onboardingAnalyticsMetadata(preferences: Preferences) {
  return {
    interests_count: preferences.interests.length,
    has_budget: preferences.budget_preference !== null,
    has_walking: preferences.walking_preference !== null,
    has_pace: preferences.travel_pace !== null
  };
}

function errorMessage(caught: unknown) {
  return (
    formatTextSnippet(caught instanceof Error ? caught.message : null) ||
    "Preferences could not be saved."
  );
}

function savedPlaceError(caught: unknown) {
  return (
    formatTextSnippet(caught instanceof Error ? caught.message : null) ||
    "The saved place could not be updated."
  );
}

function boundedManualLocationQuery(value: string) {
  return value.slice(0, MAX_MANUAL_LOCATION_QUERY_LENGTH);
}

type DiscoveryCacheContext = {
  locationKey: string;
  filtersSignature: string;
};

type CachedDiscoveryRead = {
  response: DiscoveryResponse | null;
  cacheKeyToDelete: string | null;
};

const emptyCachedDiscoveryRead: CachedDiscoveryRead = {
  response: null,
  cacheKeyToDelete: null
};

function readCachedDiscovery(
  cacheKey: string,
  context: DiscoveryCacheContext
): CachedDiscoveryRead {
  const value = readLocalString(cacheKey);
  if (!value) {
    return { response: null, cacheKeyToDelete: null };
  }
  try {
    const parsedJson = parseLocalJsonCache(value);
    if (parsedJson === null) {
      return { response: null, cacheKeyToDelete: cacheKey };
    }
    const parsed = discoveryCacheSchema.parse(parsedJson);
    if (!isDiscoveryCacheFresh(parsed.cached_at)) {
      return { response: null, cacheKeyToDelete: cacheKey };
    }
    if (
      parsed.location_key !== context.locationKey ||
      parsed.filters_signature !== context.filtersSignature
    ) {
      return { response: null, cacheKeyToDelete: null };
    }
    return { response: parsed.response, cacheKeyToDelete: null };
  } catch {
    return { response: null, cacheKeyToDelete: cacheKey };
  }
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: stitch.color.background
  },
  welcomeScreen: {
    flex: 1,
    backgroundColor: stitch.color.surface
  },
  welcomeHero: {
    flex: 1
  },
  welcomeHeroWash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(253, 248, 248, 0.18)"
  },
  welcomePanel: {
    marginTop: -24,
    borderTopLeftRadius: stitch.radius.xl,
    borderTopRightRadius: stitch.radius.xl,
    paddingHorizontal: stitch.space.margin,
    paddingTop: 56,
    paddingBottom: 40,
    backgroundColor: stitch.color.surface,
    gap: 16
  },
  welcomeTitle: {
    ...stitchType.headlineLargeMobile,
    textAlign: "center",
    fontSize: 36,
    lineHeight: 42,
    color: stitch.color.primary
  },
  welcomeBody: {
    ...stitchType.bodyLarge,
    textAlign: "center",
    color: stitch.color.onSurfaceVariant
  },
  permissionNotice: {
    ...stitchType.labelMedium,
    textAlign: "center",
    color: stitch.color.error
  },
  findLocationButton: {
    minHeight: 68,
    borderRadius: stitch.radius.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: stitch.color.secondaryContainer,
    ...stitchShadow
  },
  findLocationText: {
    color: stitch.color.onPrimary,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 28
  },
  manualLocationControl: {
    minHeight: 64,
    borderRadius: stitch.radius.lg,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: stitch.color.surfaceLowest,
    overflow: "hidden"
  },
  welcomeInput: {
    flex: 1,
    minHeight: 64,
    paddingHorizontal: 18,
    color: stitch.color.primary,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center"
  },
  manualSearchIcon: {
    width: 58,
    minHeight: 64,
    alignItems: "center",
    justifyContent: "center"
  },
  pressedControl: {
    transform: [{ scale: 0.98 }]
  },
  disabledControl: {
    opacity: 0.5
  },
  locationContext: {
    paddingHorizontal: stitch.space.margin,
    paddingTop: 6,
    paddingBottom: 2,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16
  },
  locationCopy: {
    flex: 1,
    minWidth: 0
  },
  locationLabel: {
    ...stitchType.labelSmall,
    color: stitch.color.onSurfaceVariant,
    textTransform: "uppercase",
    letterSpacing: 1.2
  },
  locationButton: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  locationTitle: {
    flexShrink: 1,
    ...stitchType.headlineMedium,
    color: stitch.color.primary,
    fontWeight: "700"
  },
  tuneButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    backgroundColor: stitch.color.surfaceLowest,
    ...stitchShadow
  },
  offline: {
    marginHorizontal: stitch.space.margin,
    marginBottom: 8,
    color: stitch.color.error,
    fontWeight: "700"
  },
  mapContainer: {
    flex: 1,
    marginTop: -4,
    paddingBottom: 112
  },
  preferencePanel: {
    marginHorizontal: stitch.space.margin,
    marginBottom: 14,
    borderRadius: stitch.radius.lg,
    backgroundColor: stitch.color.surfaceLowest,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    padding: 16,
    gap: 12,
    ...stitchShadow
  },
  preferenceTitle: {
    ...stitchType.headlineMedium,
    color: stitch.color.primary
  },
  preferenceSection: {
    gap: 8
  },
  preferenceSectionTitle: {
    ...stitchType.labelSmall,
    color: stitch.color.onSurfaceVariant,
    textTransform: "uppercase",
    letterSpacing: 1
  },
  preferenceGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  preferenceChip: {
    minHeight: 36,
    borderRadius: stitch.radius.full,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.color.surfaceLow,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant
  },
  preferenceChipSelected: {
    backgroundColor: stitch.color.primary,
    borderColor: stitch.color.primary
  },
  preferenceChipLabel: {
    ...stitchType.labelMedium,
    color: stitch.color.onSurface
  },
  preferenceChipLabelSelected: {
    color: stitch.color.onPrimary
  },
  preferenceActions: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center"
  },
  list: {
    paddingHorizontal: stitch.space.margin,
    gap: 24,
    paddingBottom: 132
  }
});
