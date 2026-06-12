import { Link } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import ClusteredMapView from "react-native-map-clustering";
import { Marker } from "react-native-maps";

import { type Coordinates } from "@/modules/location/location.store";
import { stitch, stitchShadow, stitchType } from "@/shared/ui/stitch";
import { validMapPoint } from "@/shared/utils/maps";
import { formatDisplayLabel } from "@/shared/utils/formatDisplayLabel";
import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";

import { type PlaceSummary } from "../discovery.schemas";

type Props = {
  coordinates: Coordinates;
  places: PlaceSummary[];
};

type MapCategoryGroup = {
  key: string;
  label: string;
  color: string;
  categories: readonly string[];
};

const otherMapCategoryGroup: MapCategoryGroup = {
  key: "other",
  label: "Other",
  color: stitch.color.primary,
  categories: []
};

const mapCategoryGroups: readonly MapCategoryGroup[] = [
  {
    key: "food",
    label: "Food",
    color: "#B45309",
    categories: ["restaurant", "cafe", "bakery", "bar", "food"]
  },
  {
    key: "culture",
    label: "Culture",
    color: stitch.color.secondary,
    categories: [
      "museum",
      "historical_landmark",
      "landmark",
      "art_gallery",
      "culture",
      "tourist_attraction"
    ]
  },
  {
    key: "nature",
    label: "Nature",
    color: "#15803D",
    categories: ["park", "garden", "nature", "zoo", "natural_feature"]
  },
  {
    key: "views_photos",
    label: "Views/photos",
    color: "#BE123C",
    categories: [
      "photo_spots",
      "photo_spot",
      "scenic_viewpoint",
      "viewpoint",
      "vista",
      "observation_deck"
    ]
  },
  {
    key: "hidden_gems",
    label: "Hidden gems",
    color: "#4338CA",
    categories: ["hidden_gems", "hidden_gem"]
  },
  {
    key: "shopping",
    label: "Shopping",
    color: "#2563EB",
    categories: ["shopping", "shopping_mall", "store", "market"]
  },
  {
    key: "family",
    label: "Family",
    color: "#0891B2",
    categories: ["family", "family_friendly", "amusement_park", "aquarium"]
  },
  {
    key: "rainy_day",
    label: "Rainy day",
    color: "#4B5563",
    categories: ["rainy_day", "rainy_day_friendly", "indoor"]
  },
  {
    key: "romantic",
    label: "Romantic",
    color: "#C026D3",
    categories: ["romantic"]
  },
  {
    key: "nightlife",
    label: "Nightlife",
    color: "#6D28D9",
    categories: ["night_club", "nightlife"]
  },
  otherMapCategoryGroup
];

export function DiscoveryMap({ coordinates, places }: Props) {
  const [selected, setSelected] = useState<PlaceSummary | null>(null);
  const mapPlaces = useMemo(() => places.filter(validMapPoint), [places]);
  const visibleCategoryGroups = useMemo(() => {
    const groupKeys = new Set(
      mapPlaces.map((place) => categoryGroupFor(place.category_labels[0]).key)
    );
    return mapCategoryGroups.filter((group) => groupKeys.has(group.key));
  }, [mapPlaces]);
  const mapRegion = useMemo(
    () => ({
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      latitudeDelta: 0.035,
      longitudeDelta: 0.035
    }),
    [coordinates.latitude, coordinates.longitude]
  );
  const mapRegionKey = useMemo(
    () => mapRegionKeyForCoordinates(coordinates),
    [coordinates.latitude, coordinates.longitude]
  );

  useEffect(() => {
    if (!selected) {
      return;
    }
    if (!validMapPoint(coordinates)) {
      setSelected(null);
      return;
    }
    if (!mapPlaces.some((place) => place.place_id === selected.place_id)) {
      setSelected(null);
    }
  }, [coordinates, mapPlaces, selected]);

  if (!validMapPoint(coordinates)) {
    return null;
  }

  return (
    <View style={styles.wrap}>
      <ClusteredMapView
        key={mapRegionKey}
        style={styles.map}
        initialRegion={mapRegion}
        showsUserLocation
      >
        <Marker
          coordinate={{
            latitude: coordinates.latitude,
            longitude: coordinates.longitude
          }}
          title="Current location"
          accessibilityLabel="Current location"
          pinColor="#2563EB"
        />
        {mapPlaces.map((place) => {
          const markerTitle = formatTextSnippet(place.name) || "Place";
          const markerDescription = formatTextSnippet(place.reason);
          const markerCategoryLabel =
            formatDisplayLabel(categoryGroupFor(place.category_labels[0]).label) ||
            otherMapCategoryGroup.label;
          return (
            <Marker
              key={place.place_id}
              coordinate={{
                latitude: place.latitude,
                longitude: place.longitude
              }}
              title={markerTitle}
              description={markerDescription || undefined}
              accessibilityLabel={`Show ${markerCategoryLabel} recommendation preview for ${markerTitle}`}
              accessibilityHint="Selects this place on the map."
              onPress={() => setSelected(place)}
              pinColor={pinColor(place.category_labels[0])}
            />
          );
        })}
      </ClusteredMapView>
      {visibleCategoryGroups.length > 0 ? (
        <View
          accessible
          accessibilityLabel="Map category groups"
          style={styles.legend}
        >
          {visibleCategoryGroups.map((group) => (
            <View key={group.key} style={styles.legendItem}>
              <View
                accessibilityElementsHidden
                importantForAccessibility="no"
                style={[styles.legendSwatch, { backgroundColor: group.color }]}
              />
              <Text numberOfLines={1} style={styles.legendLabel}>
                {formatDisplayLabel(group.label) || group.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {selected ? (
        <Link
          href={{ pathname: "/place/[placeId]", params: { placeId: selected.place_id } }}
          asChild
        >
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Open details for ${formatTextSnippet(selected.name) || "Place"}`}
            accessibilityHint="Shows place details, actions, and reporting options."
            style={styles.preview}
          >
            <Text numberOfLines={1} style={styles.previewTitle}>
              {formatTextSnippet(selected.name) || "Place"}
            </Text>
            <Text numberOfLines={2} style={styles.previewReason}>
              {formatTextSnippet(selected.reason ?? selected.category_labels.join(", "))}
            </Text>
          </Pressable>
        </Link>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    minHeight: 420
  },
  map: {
    ...StyleSheet.absoluteFillObject
  },
  legend: {
    position: "absolute",
    left: 20,
    right: 20,
    top: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    borderRadius: stitch.radius.lg,
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    ...stitchShadow
  },
  legendItem: {
    maxWidth: 104,
    minHeight: 22,
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  legendSwatch: {
    width: 10,
    height: 10,
    borderRadius: 5
  },
  legendLabel: {
    flexShrink: 1,
    color: stitch.color.onSurface,
    fontSize: 12,
    fontWeight: "800"
  },
  preview: {
    position: "absolute",
    left: 20,
    right: 20,
    bottom: 24,
    borderRadius: stitch.radius.lg,
    backgroundColor: stitch.color.surfaceLowest,
    padding: 16,
    ...stitchShadow
  },
  previewTitle: {
    ...stitchType.headlineMedium,
    color: stitch.color.primary
  },
  previewReason: {
    marginTop: 4,
    ...stitchType.bodyMedium,
    color: stitch.color.onSurfaceVariant
  }
});

function pinColor(category: string | undefined) {
  return categoryGroupFor(category).color;
}

function categoryGroupFor(category: string | undefined) {
  const normalizedCategory = normalizedMapCategory(category);
  if (!normalizedCategory) {
    return otherMapCategoryGroup;
  }
  return (
    mapCategoryGroups.find((group) => group.categories.includes(normalizedCategory)) ??
    otherMapCategoryGroup
  );
}

function normalizedMapCategory(category: string | undefined) {
  return (
    category
      ?.trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/_+/g, "_") ?? ""
  );
}

function mapRegionKeyForCoordinates(coordinates: Coordinates) {
  if (!validMapPoint(coordinates)) {
    return "invalid";
  }
  return `${coordinates.latitude.toFixed(5)}:${coordinates.longitude.toFixed(5)}`;
}
