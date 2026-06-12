import { Alert, ImageBackground, Pressable, StyleSheet, Text, View } from "react-native";
import { Link } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { recordPlaceEvent } from "@/modules/analytics/analytics.api";
import { googleMapsDirectionsUrl } from "@/shared/utils/maps";
import { Card } from "@/shared/ui/Card";
import { stitch, stitchShadow, stitchType } from "@/shared/ui/stitch";
import { formatDisplayLabel } from "@/shared/utils/formatDisplayLabel";
import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";
import { openNativeUrl } from "@/shared/utils/openNativeUrl";

import { type PlaceSummary } from "../discovery.schemas";

type Props = {
  place: PlaceSummary;
  onSave: (placeId: string) => void;
  onSkip?: (placeId: string) => void;
  saved?: boolean;
  saveDisabled?: boolean;
};

export function PlaceCard({
  place,
  onSave,
  onSkip,
  saved = false,
  saveDisabled = false
}: Props) {
  const categoryLabel = formatDisplayLabel(place.category_labels[0]) || "Place";
  const displayPlaceName = formatTextSnippet(place.name) || "Place";
  const displayPhotoAttribution = formatTextSnippet(place.photo_attribution);
  const photoAttributionUri = place.photo_attribution_uri;
  const displaySummary = formatTextSnippet(place.summary);
  const displayPracticalNote = formatTextSnippet(place.practical_note);
  const displayReason = formatTextSnippet(place.reason);
  const matchLabel = place.score !== null ? `${Math.round(place.score * 100)}% Match` : categoryLabel;
  const walkLabel = walkTimeLabel(place.distance_meters);
  const whyText = displayReason || displaySummary || displayPracticalNote;

  return (
    <Card>
      <Link href={{ pathname: "/place/[placeId]", params: { placeId: place.place_id } }} asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open details for ${displayPlaceName}`}
          accessibilityHint="Shows place details, actions, and reporting options."
          style={styles.card}
        >
          {place.photo_url ? (
            <ImageBackground
              source={{ uri: place.photo_url }}
              resizeMode="cover"
              style={styles.image}
            >
              <CardOverlay
                displayPlaceName={displayPlaceName}
                displayPhotoAttribution={displayPhotoAttribution}
                matchLabel={matchLabel}
                onSave={() => onSave(place.place_id)}
                onSkip={onSkip ? () => onSkip(place.place_id) : undefined}
                photoAttributionUri={photoAttributionUri}
                place={place}
                saveDisabled={saveDisabled}
                saved={saved}
                walkLabel={walkLabel}
                whyText={whyText}
              />
            </ImageBackground>
          ) : (
            <View style={[styles.image, styles.imageFallback]}>
              <CardOverlay
                displayPlaceName={displayPlaceName}
                displayPhotoAttribution={displayPhotoAttribution}
                matchLabel={matchLabel}
                onSave={() => onSave(place.place_id)}
                onSkip={onSkip ? () => onSkip(place.place_id) : undefined}
                photoAttributionUri={photoAttributionUri}
                place={place}
                saveDisabled={saveDisabled}
                saved={saved}
                walkLabel={walkLabel}
                whyText={whyText}
              />
            </View>
          )}
        </Pressable>
      </Link>
    </Card>
  );
}

function CardOverlay({
  displayPlaceName,
  displayPhotoAttribution,
  matchLabel,
  onSave,
  onSkip,
  photoAttributionUri,
  place,
  saveDisabled,
  saved,
  walkLabel,
  whyText
}: {
  displayPlaceName: string;
  displayPhotoAttribution: string | null;
  matchLabel: string;
  onSave: () => void;
  onSkip: (() => void) | undefined;
  photoAttributionUri: string | null;
  place: PlaceSummary;
  saveDisabled: boolean;
  saved: boolean;
  walkLabel: string;
  whyText: string | null;
}) {
  return (
    <>
      <View style={styles.imageShade} />
      <View style={styles.topPills}>
        <View style={styles.matchPill}>
          <Ionicons name="sparkles-outline" size={14} color={stitch.color.onPrimary} />
          <Text numberOfLines={1} style={styles.matchText}>
            {matchLabel}
          </Text>
        </View>
        <Pressable
          accessibilityLabel={`Get directions to ${displayPlaceName}`}
          accessibilityHint="Opens this place in maps."
          accessibilityRole="button"
          onPress={(event) => {
            event.preventDefault();
            void openDirections(place);
          }}
          style={styles.walkPill}
        >
          <Ionicons name="walk-outline" size={14} color={stitch.color.primary} />
          <Text numberOfLines={1} style={styles.walkText}>
            {walkLabel}
          </Text>
        </Pressable>
      </View>
      <View style={styles.cardActions}>
        {onSkip ? (
          <Pressable
            accessibilityLabel={`Hide ${displayPlaceName}`}
            accessibilityHint="Removes this recommendation from the current list."
            accessibilityRole="button"
            onPress={(event) => {
              event.preventDefault();
              onSkip();
            }}
            style={styles.smallIconButton}
          >
            <Ionicons name="close-outline" size={22} color={stitch.color.primary} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityLabel={saved ? `Remove saved ${displayPlaceName}` : `Save ${displayPlaceName}`}
          accessibilityHint={saved ? "Removes this place from your saved places." : "Adds this place to your saved places."}
          accessibilityRole="button"
          accessibilityState={{ disabled: saveDisabled, selected: saved }}
          onPress={(event) => {
            event.preventDefault();
            if (!saveDisabled) {
              onSave();
            }
          }}
          style={[styles.saveButton, saveDisabled && styles.disabledIconButton]}
        >
          <Ionicons
            name={saved ? "heart" : "heart-outline"}
            size={28}
            color={stitch.color.primary}
          />
        </Pressable>
      </View>
      {displayPhotoAttribution ? (
        photoAttributionUri ? (
          <Pressable
            accessibilityLabel={`Photo attribution: ${displayPhotoAttribution}`}
            accessibilityRole="link"
            onPress={(event) => {
              event.preventDefault();
              void openPhotoAttributionUrl(photoAttributionUri);
            }}
            style={styles.attribution}
          >
            <Text numberOfLines={1} style={styles.attributionText}>
              {displayPhotoAttribution}
            </Text>
          </Pressable>
        ) : (
          <Text numberOfLines={1} style={[styles.attribution, styles.attributionText]}>
            {displayPhotoAttribution}
          </Text>
        )
      ) : null}
      <View style={styles.content}>
        <Text numberOfLines={2} style={styles.name}>
          {displayPlaceName}
        </Text>
        {whyText ? (
          <View style={styles.whyBox}>
            <Text numberOfLines={4} style={styles.whyText}>
              <Text style={styles.whyLead}>Why you'll love it: </Text>
              {whyText}
            </Text>
          </View>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: "hidden",
    borderRadius: stitch.radius.lg
  },
  image: {
    width: "100%",
    height: 426,
    backgroundColor: stitch.color.surfaceVariant
  },
  imageFallback: {
    backgroundColor: stitch.color.primary
  },
  imageShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.24)"
  },
  topPills: {
    position: "absolute",
    left: 16,
    top: 16,
    right: 72,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  matchPill: {
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: stitch.color.secondaryContainer,
    ...stitchShadow
  },
  matchText: {
    color: stitch.color.onPrimary,
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 16
  },
  walkPill: {
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    ...stitchShadow
  },
  walkText: {
    color: stitch.color.primary,
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 16
  },
  cardActions: {
    position: "absolute",
    top: 16,
    right: 16,
    gap: 8,
    alignItems: "flex-end"
  },
  saveButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    ...stitchShadow
  },
  smallIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.88)",
    ...stitchShadow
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
  content: {
    position: "absolute",
    left: 20,
    right: 20,
    bottom: 20,
    gap: 10
  },
  name: {
    ...stitchType.headlineLargeMobile,
    color: stitch.color.onPrimary,
    fontWeight: "700"
  },
  whyBox: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.18)",
    backgroundColor: "rgba(0, 0, 0, 0.32)",
    padding: 12
  },
  whyText: {
    color: stitch.color.onPrimary,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "400"
  },
  whyLead: {
    fontWeight: "700"
  },
  disabledIconButton: {
    opacity: 0.45
  }
});

function walkTimeLabel(distanceMeters: number | null) {
  if (typeof distanceMeters === "number") {
    return `${Math.max(1, Math.round(distanceMeters / 80))} min`;
  }
  return "Nearby";
}

async function openDirections(place: PlaceSummary) {
  const url = googleMapsDirectionsUrl(place);
  if (!url) {
    Alert.alert("Directions unavailable", "Maps could not be opened for this place.");
    return;
  }
  if (await openNativeUrl(url, "maps")) {
    void recordPlaceEvent({ eventType: "directions_tap", placeId: place.place_id });
    return;
  }
  Alert.alert("Directions unavailable", "Maps could not be opened on this device.");
}

async function openPhotoAttributionUrl(url: string) {
  if (await openNativeUrl(url, "http")) {
    return;
  }
  Alert.alert("Attribution unavailable", "This attribution link could not be opened.");
}
