import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  ImageBackground,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { recordPlaceEvent } from "@/modules/analytics/analytics.api";
import { useAuthStore } from "@/modules/auth/auth.store";
import { useLocationStore } from "@/modules/location/location.store";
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
import { EmptyState } from "@/shared/ui/EmptyState";
import { LoadingState } from "@/shared/ui/LoadingState";
import { StitchBottomNav, StitchTopBar } from "@/shared/ui/StitchShell";
import { stitch, stitchShadow, stitchType } from "@/shared/ui/stitch";
import { formatDisplayLabel } from "@/shared/utils/formatDisplayLabel";
import { formatDistance } from "@/shared/utils/formatDistance";
import { openNativeUrl } from "@/shared/utils/openNativeUrl";

import { createRouteEstimate, MAX_ROUTE_STOPS } from "../routePlanning";
import {
  canUseCachedSavedPlaces,
  isSavedPlacesCacheFresh,
  savedPlacesCacheKey
} from "../savedCache";
import { useSavedPlaces } from "../saved.queries";
import { savedPlacesCacheSchema, type SavedPlaces } from "../saved.schemas";

const defaultCollections = ["want_to_visit", "favorites", "today"] as const;
const MAX_ROUTE_TRAVEL_MINUTES_DISPLAY = 24 * 60;

type SavedGuideCollection = {
  name: string;
  label: string;
  count: number;
  imageUrl: string | null;
  offlineAvailable: boolean;
};

export function SavedPlacesScreen() {
  const authReady = useAuthStore((state) => state.ready);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const ensureGuestSession = useAuthStore((state) => state.ensureGuestSession);
  const coordinates = useLocationStore((state) => state.coordinates);
  const saved = useSavedPlaces(userId, authReady && Boolean(userId));
  const [offlineCollections, setOfflineCollections] = useState<Set<string>>(() => new Set());
  const cacheUserId = safeUuidValue(userId);
  const cacheKey = savedPlacesCacheKey(cacheUserId);
  const cachedSavedPlacesResult = useMemo(
    () => (cacheKey && cacheUserId ? readCachedSavedPlaces(cacheKey, cacheUserId) : null),
    [cacheKey, cacheUserId]
  );
  const cachedSavedPlaces = cachedSavedPlacesResult?.savedPlaces ?? null;
  useEffect(() => {
    if (saved.data && cacheKey && cacheUserId) {
      const serialized = stringifyLocalJsonCache({
        user_id: cacheUserId,
        cached_at: Date.now(),
        saved_places: saved.data
      });
      if (serialized) {
        writeLocalString(cacheKey, serialized);
      }
    }
  }, [cacheKey, cacheUserId, saved.data]);
  useEffect(() => {
    if (cachedSavedPlacesResult?.cacheKeyToDelete) {
      deleteLocalValue(cachedSavedPlacesResult.cacheKeyToDelete);
    }
  }, [cachedSavedPlacesResult?.cacheKeyToDelete]);
  useEffect(() => {
    if (!userId) {
      void ensureGuestSession().catch(() => undefined);
    }
  }, [ensureGuestSession, userId]);
  const usingCachedSavedPlaces = Boolean(
    !saved.data &&
      cachedSavedPlaces &&
      (saved.isLoading || canUseCachedSavedPlaces(saved.error))
  );
  const data = saved.data ?? (usingCachedSavedPlaces ? cachedSavedPlaces : null);
  const showingCachedData = usingCachedSavedPlaces;
  const collectionCards = useMemo(
    () =>
      savedGuideCollections(
        data?.results ?? [],
        offlineCollections,
        Boolean(data || cachedSavedPlaces)
      ),
    [cachedSavedPlaces, data, offlineCollections]
  );
  const routeResults = useMemo(
    () => uniqueRoutePlaces(data?.results ?? []),
    [data?.results]
  );
  const routeStopCount = routeResults.length;
  if (!authReady || (!userId && !data) || (saved.isLoading && !data)) {
    return <LoadingState />;
  }
  return (
    <View style={styles.screen}>
      <StitchTopBar />
      <FlatList
        data={collectionCards}
        keyExtractor={(item) => item.name}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>Saved Guides</Text>
            <Text style={styles.subtitle}>
              Your curated collections for offline access.
            </Text>
            {showingCachedData ? (
              <Text style={styles.cacheNotice}>
                Showing saved places from this device.
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title="No saved guides yet."
            detail="Save places from discovery to start a guide."
          />
        }
        renderItem={({ item }) => (
          <SavedGuideCard
            guide={item}
            onOfflineToggle={() => {
              setOfflineCollections((current) => {
                const next = new Set(current);
                if (next.has(item.name)) {
                  next.delete(item.name);
                } else {
                  next.add(item.name);
                }
                return next;
              });
            }}
          />
        )}
      />
      {routeResults.length >= 2 ? (
        <Pressable
          accessibilityLabel={`Plan route for ${routeStopCount} saved ${
            routeStopCount === 1 ? "place" : "places"
          }`}
          accessibilityHint="Shows walking and transit route options."
          accessibilityRole="button"
          onPress={() => {
            openRoute(routeResults, coordinates);
          }}
          style={({ pressed }) => [styles.fab, pressed && styles.pressedControl]}
        >
          <Ionicons name="add-outline" size={34} color={stitch.color.onPrimary} />
        </Pressable>
      ) : null}
      <StitchBottomNav active="saved" />
    </View>
  );
}

function SavedGuideCard({
  guide,
  onOfflineToggle
}: {
  guide: SavedGuideCollection;
  onOfflineToggle: () => void;
}) {
  const placeCountLabel = `${guide.count} ${guide.count === 1 ? "place" : "places"} saved`;
  const routeLabel = guide.count >= 2 ? "route ready" : "add one more for routing";
  return (
    <View style={styles.guideCard}>
      {guide.imageUrl ? (
        <ImageBackground
          source={{ uri: guide.imageUrl }}
          resizeMode="cover"
          style={styles.guideImage}
        >
          <GuideImageContent label={guide.label} />
        </ImageBackground>
      ) : (
        <View style={[styles.guideImage, styles.guideImageFallback]}>
          <GuideImageContent label={guide.label} />
        </View>
      )}
      <View style={styles.guideBody}>
        <Text numberOfLines={1} style={styles.guideMeta}>
          {placeCountLabel} - {routeLabel}
        </Text>
        <Pressable
          accessibilityLabel={`${guide.offlineAvailable ? "Disable" : "Enable"} offline access for ${guide.label}`}
          accessibilityHint="Saved guides are cached on this device after loading."
          accessibilityRole="switch"
          accessibilityState={{ checked: guide.offlineAvailable }}
          onPress={onOfflineToggle}
          style={styles.offlineRow}
        >
          <View style={styles.offlineCopy}>
            <Ionicons
              name={guide.offlineAvailable ? "cloud-download-outline" : "cloud-offline-outline"}
              size={24}
              color={
                guide.offlineAvailable
                  ? stitch.color.onSurface
                  : stitch.color.onSurfaceVariant
              }
            />
            <Text
              numberOfLines={1}
              style={[
                styles.offlineLabel,
                !guide.offlineAvailable && styles.offlineLabelMuted
              ]}
            >
              {guide.offlineAvailable ? "Available Offline" : "Download for offline"}
            </Text>
          </View>
          <View
            style={[
              styles.offlineSwitch,
              guide.offlineAvailable && styles.offlineSwitchActive
            ]}
          >
            <View
              style={[
                styles.offlineKnob,
                guide.offlineAvailable && styles.offlineKnobActive
              ]}
            >
              {guide.offlineAvailable ? (
                <Ionicons
                  name="checkmark-outline"
                  size={18}
                  color={stitch.color.onPrimary}
                />
              ) : null}
            </View>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

function GuideImageContent({ label }: { label: string }) {
  return (
    <>
      <View style={styles.guideImageShade} />
      <View style={styles.guideImageContent}>
        <Text numberOfLines={1} style={styles.guideTitle}>
          {label}
        </Text>
        <Ionicons name="bookmark-outline" size={34} color={stitch.color.onPrimary} />
      </View>
    </>
  );
}

function savedGuideCollections(
  items: SavedPlaces["results"],
  offlineCollections: Set<string>,
  cacheAvailable: boolean
): SavedGuideCollection[] {
  const grouped = new Map<string, SavedPlaces["results"]>();
  items.forEach((item) => {
    const existing = grouped.get(item.collection_name) ?? [];
    existing.push(item);
    grouped.set(item.collection_name, existing);
  });
  return [...defaultCollections, ...items.map((item) => item.collection_name)]
    .filter((collection, index, collections) => collections.indexOf(collection) === index)
    .map((name) => {
      const places = grouped.get(name) ?? [];
      const firstPhoto = places.find((place) => place.photo_url)?.photo_url ?? null;
      return {
        name,
        label: formatCollectionName(name),
        count: places.length,
        imageUrl: firstPhoto,
        offlineAvailable: cacheAvailable || offlineCollections.has(name)
      };
    })
    .filter((collection) => collection.count > 0);
}

type CachedSavedPlacesRead = {
  savedPlaces: SavedPlaces | null;
  cacheKeyToDelete: string | null;
};

function readCachedSavedPlaces(cacheKey: string, userId: string): CachedSavedPlacesRead {
  const value = readLocalString(cacheKey);
  if (!value) {
    return { savedPlaces: null, cacheKeyToDelete: null };
  }
  try {
    const parsedJson = parseLocalJsonCache(value);
    if (parsedJson === null) {
      return { savedPlaces: null, cacheKeyToDelete: cacheKey };
    }
    const parsed = savedPlacesCacheSchema.parse(parsedJson);
    if (!isSavedPlacesCacheFresh(parsed.cached_at)) {
      return { savedPlaces: null, cacheKeyToDelete: cacheKey };
    }
    if (parsed.user_id !== userId) {
      return { savedPlaces: null, cacheKeyToDelete: cacheKey };
    }
    return { savedPlaces: parsed.saved_places, cacheKeyToDelete: null };
  } catch {
    return { savedPlaces: null, cacheKeyToDelete: cacheKey };
  }
}

function uniqueRoutePlaces(places: SavedPlaces["results"]) {
  const seen = new Set<string>();
  return places.filter((place) => {
    if (seen.has(place.place_id)) {
      return false;
    }
    seen.add(place.place_id);
    return true;
  });
}

function openRoute(
  places: SavedPlaces["results"],
  origin: { latitude: number; longitude: number } | null
) {
  const estimate = createRouteEstimate(places, origin);
  if (!estimate.directionsUrl) {
    Alert.alert(
      "Route unavailable",
      "Saved places need valid coordinates before a route can be built."
    );
    return;
  }
  const warnings = [
    estimate.limited
      ? `Showing the nearest ${MAX_ROUTE_STOPS} saved places for this route.`
      : null,
    estimate.closedCount > 0
      ? `${estimate.closedCount} saved ${
          estimate.closedCount === 1 ? "place" : "places"
        } may be closed right now.`
      : null
  ].filter((message): message is string => Boolean(message));
  const summary = [
    `${formatDistance(estimate.distanceMeters)} total`,
    `${formatTravelMinutes(estimate.walkingMinutes)} walking`,
    `${formatTravelMinutes(estimate.transitMinutes)} transit estimate`
  ];
  Alert.alert("Route estimate", [...summary, ...warnings].join("\n"), [
    { text: "Cancel", style: "cancel" },
    {
      text: "Open Walking",
      onPress: () => {
        if (estimate.walkingDirectionsUrl) {
          void openRouteDirections(estimate.walkingDirectionsUrl, {
            route_place_count: estimate.orderedPlaces.length,
            limited: estimate.limited,
            closed_count: estimate.closedCount,
            route_travel_mode: "walking"
          });
        }
      }
    },
    {
      text: "Open Transit",
      onPress: () => {
        if (estimate.transitDirectionsUrl) {
          void openRouteDirections(estimate.transitDirectionsUrl, {
            route_place_count: estimate.orderedPlaces.length,
            limited: estimate.limited,
            closed_count: estimate.closedCount,
            route_travel_mode: "transit"
          });
        }
      }
    }
  ]);
}

function formatCollectionName(value: string) {
  return formatDisplayLabel(value) || "Collection";
}

async function openRouteDirections(
  directionsUrl: string,
  metadata: Record<string, unknown>
) {
  if (await openNativeUrl(directionsUrl, "maps")) {
    void recordPlaceEvent({ eventType: "route_directions_opened", metadata });
    return;
  }
  Alert.alert("Directions unavailable", "Maps could not be opened on this device.");
}

function formatTravelMinutes(minutes: number) {
  if (!Number.isFinite(minutes) || !Number.isInteger(minutes) || minutes <= 0) {
    return "unavailable";
  }
  if (minutes > MAX_ROUTE_TRAVEL_MINUTES_DISPLAY) {
    return "over 24 hr";
  }
  if (minutes < 60) {
    return `about ${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (remainingMinutes === 0) {
    return `about ${hours} hr`;
  }
  return `about ${hours} hr ${remainingMinutes} min`;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: stitch.color.background
  },
  header: {
    gap: 10,
    paddingBottom: 24
  },
  title: {
    ...stitchType.headlineLargeMobile,
    color: stitch.color.primary,
    fontSize: 34,
    lineHeight: 40
  },
  subtitle: {
    ...stitchType.bodyLarge,
    color: stitch.color.onSurfaceVariant
  },
  cacheNotice: {
    color: stitch.color.error,
    fontWeight: "700"
  },
  list: {
    paddingHorizontal: stitch.space.margin,
    paddingTop: 32,
    paddingBottom: 136,
    gap: 28
  },
  guideCard: {
    borderRadius: stitch.radius.xl,
    overflow: "hidden",
    backgroundColor: stitch.color.surfaceLowest,
    ...stitchShadow
  },
  guideImage: {
    height: 210,
    justifyContent: "flex-end",
    backgroundColor: stitch.color.surfaceVariant
  },
  guideImageFallback: {
    backgroundColor: stitch.color.primary
  },
  guideImageShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.36)"
  },
  guideImageContent: {
    padding: 28,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 16
  },
  guideTitle: {
    flex: 1,
    color: stitch.color.onPrimary,
    fontSize: 34,
    fontWeight: "700",
    lineHeight: 40
  },
  guideBody: {
    padding: 28,
    gap: 18
  },
  guideMeta: {
    ...stitchType.bodyLarge,
    color: stitch.color.onSurfaceVariant
  },
  offlineRow: {
    minHeight: 62,
    borderRadius: stitch.radius.md,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    backgroundColor: stitch.color.surfaceLow
  },
  offlineCopy: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  offlineLabel: {
    flex: 1,
    ...stitchType.labelMedium,
    color: stitch.color.onSurface,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700"
  },
  offlineLabelMuted: {
    color: stitch.color.onSurfaceVariant
  },
  offlineSwitch: {
    width: 54,
    height: 30,
    borderRadius: 15,
    padding: 3,
    alignItems: "flex-start",
    justifyContent: "center",
    backgroundColor: stitch.color.surfaceVariant
  },
  offlineSwitchActive: {
    alignItems: "flex-end",
    backgroundColor: stitch.color.secondaryContainer
  },
  offlineKnob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.color.surfaceLowest
  },
  offlineKnobActive: {
    backgroundColor: stitch.color.secondaryContainer
  },
  fab: {
    position: "absolute",
    right: stitch.space.margin,
    bottom: 116,
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.color.primary,
    zIndex: 20,
    ...stitchShadow
  },
  pressedControl: {
    transform: [{ scale: 0.96 }]
  }
});
