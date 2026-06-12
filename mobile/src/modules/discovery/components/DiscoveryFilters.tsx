import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

import { stitch, stitchShadow, stitchType } from "@/shared/ui/stitch";

import { defaultDiscoveryRadiusMeters, type DiscoveryFilters } from "../discovery.schemas";

const filterOptions = [
  { key: "food", label: "Eat" },
  { key: "culture", label: "Explore" },
  { key: "photo_spots", label: "Photo Spots" },
  { key: "hidden_gems", label: "Hidden Gems" },
  { key: "open_now", label: "Open Now" },
  { key: "walkable", label: "Walkable" },
  { key: "free", label: "Free" },
  { key: "top_rated", label: "Top Rated" },
  { key: "nightlife", label: "Nightlife" },
  { key: "family", label: "Family" },
  { key: "romantic", label: "Romantic" }
] as const;

type Props = {
  filters: DiscoveryFilters;
  radiusMeters: number;
  onChange: (filters: DiscoveryFilters) => void;
  onRadiusChange: (radiusMeters: number) => void;
};

export function DiscoveryFiltersBar({
  filters,
  radiusMeters,
  onChange,
  onRadiusChange
}: Props) {
  const categories = filters.categories ?? [];
  const allSelected =
    radiusMeters === defaultDiscoveryRadiusMeters &&
    filters.open_now !== true &&
    filters.walkable !== true &&
    !filters.budget &&
    filters.min_rating !== 4.5 &&
    categories.length === 0;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: allSelected }}
        accessibilityLabel="Show all recommendations"
        accessibilityHint="Clears category and utility filters."
        onPress={() => {
          onRadiusChange(defaultDiscoveryRadiusMeters);
          onChange({});
        }}
        style={[styles.chip, allSelected && styles.selected]}
      >
        <Text numberOfLines={1} style={[styles.label, allSelected && styles.selectedLabel]}>
          All
        </Text>
      </Pressable>
      {filterOptions.map((option) => {
        const selected =
          option.key === "open_now"
            ? filters.open_now === true
            : option.key === "walkable"
              ? filters.walkable === true
              : option.key === "free"
                ? filters.budget === "free"
                : option.key === "top_rated"
                  ? filters.min_rating === 4.5
                  : categories.includes(option.key);
        return (
          <Pressable
            key={option.key}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${selected ? "Remove" : "Apply"} ${option.label} filter`}
            accessibilityHint="Updates the recommendation filters."
            onPress={() => {
              if (option.key === "open_now") {
                onChange({ ...filters, open_now: filters.open_now === true ? null : true });
                return;
              }
              if (option.key === "walkable") {
                onChange({ ...filters, walkable: filters.walkable === true ? null : true });
                return;
              }
              if (option.key === "free") {
                onChange({ ...filters, budget: filters.budget === "free" ? null : "free" });
                return;
              }
              if (option.key === "top_rated") {
                onChange({ ...filters, min_rating: filters.min_rating === 4.5 ? null : 4.5 });
                return;
              }
              onChange({
                ...filters,
                categories: selected
                  ? categories.filter((category) => category !== option.key)
                  : [...categories, option.key]
              });
            }}
            style={[styles.chip, selected && styles.selected]}
          >
            <Text numberOfLines={1} style={[styles.label, selected && styles.selectedLabel]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 12,
    paddingHorizontal: stitch.space.margin,
    paddingTop: 8,
    paddingBottom: 26
  },
  chip: {
    minHeight: 40,
    borderRadius: stitch.radius.full,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: stitch.color.surfaceLowest,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    ...stitchShadow
  },
  selected: {
    backgroundColor: stitch.color.primary,
    borderColor: stitch.color.primary
  },
  label: {
    ...stitchType.labelMedium,
    color: stitch.color.onSurface,
    fontWeight: "700"
  },
  selectedLabel: {
    color: stitch.color.onPrimary
  }
});
