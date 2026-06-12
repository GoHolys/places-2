import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { useAuthStore } from "@/modules/auth/auth.store";
import { deleteCurrentAccountData } from "@/modules/auth/privacy";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { LoadingState } from "@/shared/ui/LoadingState";
import { StitchBottomNav, StitchTopBar } from "@/shared/ui/StitchShell";
import { stitch, stitchShadow, stitchType } from "@/shared/ui/stitch";
import { formatDisplayLabel } from "@/shared/utils/formatDisplayLabel";
import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";

import {
  interestOptions,
  maxAccessibilityValueLength,
  maxAvoidedCategories,
  maxFoodRestrictions,
  maxFreeFormPreferenceLength,
  type Preferences
} from "../preferences.schemas";
import { usePreferences, useUpdatePreferences } from "../preferences.queries";

const budgets = ["free", "budget", "mid_range", "premium"] as const;
const walking = ["nearby_only", "transit_ok", "taxi_ok"] as const;
const paces = ["quick_stop", "half_day", "full_day"] as const;
const languages = [
  { code: "en", label: "English" },
  { code: "he", label: "Hebrew" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "it", label: "Italian" }
] as const;
const foodRestrictionsInputMaxLength = commaListInputMaxLength(maxFoodRestrictions);
const avoidedCategoriesInputMaxLength = commaListInputMaxLength(maxAvoidedCategories);

export function PreferencesScreen() {
  const authReady = useAuthStore((state) => state.ready);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const ensureGuestSession = useAuthStore((state) => state.ensureGuestSession);
  const query = usePreferences(userId, authReady && Boolean(userId));
  const update = useUpdatePreferences(userId);
  const clearSession = useAuthStore((state) => state.clearSession);
  const [draftState, setDraftState] = useState<{
    preferences: Preferences;
    userId: string;
  } | null>(null);
  const [deletingAccountData, setDeletingAccountData] = useState(false);
  const draft = draftState?.userId === userId ? draftState.preferences : null;

  useEffect(() => {
    if (query.data && userId) {
      setDraftState({ preferences: query.data, userId });
    }
  }, [query.data, userId]);

  useEffect(() => {
    if (!userId) {
      void ensureGuestSession().catch(() => undefined);
    }
  }, [ensureGuestSession, userId]);

  function setDraft(preferences: Preferences) {
    if (userId) {
      setDraftState({ preferences, userId });
    }
  }

  if (query.isError && !draft) {
    return (
      <EmptyState
        title="Preferences unavailable."
        detail="Check your connection and try again."
      />
    );
  }

  if (!authReady || !userId || query.isLoading || !draft) {
    return <LoadingState />;
  }

  return (
    <View style={styles.screen}>
      <StitchTopBar />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Preferences</Text>
      <Text style={styles.sectionTitle}>Interests</Text>
      <View style={styles.wrap}>
        {interestOptions.map((interest) => {
          const selected = draft.interests.includes(interest);
          return (
            <Chip
              key={interest}
              label={formatDisplayLabel(interest)}
              selected={selected}
              onPress={() =>
                setDraft({
                  ...draft,
                  interests: selected
                    ? draft.interests.filter((item) => item !== interest)
                    : [...draft.interests, interest]
                })
              }
            />
          );
        })}
      </View>

      <Text style={styles.sectionTitle}>Budget</Text>
      <View style={styles.wrap}>
        {budgets.map((budget) => (
          <Chip
            key={budget}
            label={formatDisplayLabel(budget)}
            selected={draft.budget_preference === budget}
            onPress={() =>
              setDraft({
                ...draft,
                budget_preference: draft.budget_preference === budget ? null : budget
              })
            }
          />
        ))}
      </View>

      <Text style={styles.sectionTitle}>Walking</Text>
      <View style={styles.wrap}>
        {walking.map((option) => (
          <Chip
            key={option}
            label={formatDisplayLabel(option)}
            selected={draft.walking_preference === option}
            onPress={() =>
              setDraft({
                ...draft,
                walking_preference: draft.walking_preference === option ? null : option
              })
            }
          />
        ))}
      </View>

      <Text style={styles.sectionTitle}>Pace</Text>
      <View style={styles.wrap}>
        {paces.map((pace) => (
          <Chip
            key={pace}
            label={formatDisplayLabel(pace)}
            selected={draft.travel_pace === pace}
            onPress={() =>
              setDraft({
                ...draft,
                travel_pace: draft.travel_pace === pace ? null : pace
              })
            }
          />
        ))}
      </View>

      <Text style={styles.sectionTitle}>Language</Text>
      <View style={styles.wrap}>
        {languages.map((language) => (
          <Chip
            key={language.code}
            label={language.label}
            selected={draft.language_code === language.code}
            onPress={() => setDraft({ ...draft, language_code: language.code })}
          />
        ))}
      </View>

      <Text style={styles.sectionTitle}>Food restrictions</Text>
      <TextInput
        accessibilityLabel="Food restrictions"
        accessibilityHint="Enter comma-separated food restrictions for recommendations."
        value={draft.food_restrictions.join(", ")}
        onChangeText={(value) =>
          setDraft({
            ...draft,
            food_restrictions: splitCommaList(value, maxFoodRestrictions)
          })
        }
        maxLength={foodRestrictionsInputMaxLength}
        placeholder="Vegetarian, kosher, gluten free"
        style={styles.input}
      />

      <Text style={styles.sectionTitle}>Avoid</Text>
      <TextInput
        accessibilityLabel="Avoided categories"
        accessibilityHint="Enter comma-separated categories to avoid."
        value={draft.avoided_categories.join(", ")}
        onChangeText={(value) =>
          setDraft({
            ...draft,
            avoided_categories: splitCommaList(value, maxAvoidedCategories)
          })
        }
        maxLength={avoidedCategoriesInputMaxLength}
        placeholder="Nightclubs, stairs, crowded places"
        style={styles.input}
      />

      <Text style={styles.sectionTitle}>Accessibility</Text>
      <TextInput
        accessibilityLabel="Accessibility needs"
        accessibilityHint="Enter accessibility needs to consider in recommendations."
        value={draft.accessibility_needs.notes ?? ""}
        onChangeText={(value) =>
          setDraft({
            ...draft,
            accessibility_needs: {
              ...draft.accessibility_needs,
              notes: boundedAccessibilityNote(value)
            }
          })
        }
        maxLength={maxAccessibilityValueLength}
        placeholder="Wheelchair access, step-free routes"
        style={styles.input}
      />

      <Button
        label={update.isPending ? "Saving" : "Save preferences"}
        accessibilityLabel={update.isPending ? "Saving preferences" : "Save preferences"}
        accessibilityHint="Saves your travel preferences."
        disabled={update.isPending}
        onPress={() => {
          update.mutate(draft, {
            onError: (caught) => {
              Alert.alert("Save failed", errorMessage(caught));
            }
          });
        }}
      />
      <Button
        label={deletingAccountData ? "Deleting" : "Delete account data"}
        accessibilityLabel={deletingAccountData ? "Deleting account data" : "Delete account data"}
        accessibilityHint="Opens a confirmation before deleting this account data."
        variant="ghost"
        disabled={deletingAccountData}
        onPress={() => {
          if (deletingAccountData) {
            return;
          }
          Alert.alert("Delete account data", "This removes your account from this app.", [
            { text: "Cancel", style: "cancel" },
            {
              text: "Delete",
              style: "destructive",
              onPress: () => {
                if (deletingAccountData) {
                  return;
                }
                setDeletingAccountData(true);
                void deleteCurrentAccountData({ clearSession, ensureGuestSession })
                  .catch((caught) => {
                    Alert.alert("Deletion failed", errorMessage(caught, "Account deletion failed."));
                  })
                  .finally(() => {
                    setDeletingAccountData(false);
                  });
              }
            }
          ]);
        }}
      />
      </ScrollView>
      <StitchBottomNav active="profile" />
    </View>
  );
}

function Chip({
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
      accessibilityHint="Updates your saved travel preferences."
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.selected]}
    >
      <Text numberOfLines={1} style={[styles.chipLabel, selected && styles.selectedLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

function splitCommaList(value: string, maxItems: number) {
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const item of value.split(",")) {
    const bounded = item.trim().slice(0, maxFreeFormPreferenceLength).trim();
    if (!bounded) {
      continue;
    }
    const dedupeKey = bounded.toLowerCase();
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    normalized.push(bounded);
    if (normalized.length >= maxItems) {
      break;
    }
  }
  return normalized;
}

function commaListInputMaxLength(maxItems: number) {
  return maxItems * maxFreeFormPreferenceLength + Math.max(0, maxItems - 1) * 2;
}

function boundedAccessibilityNote(value: string) {
  return value.slice(0, maxAccessibilityValueLength);
}

function errorMessage(caught: unknown, fallback = "Preferences could not be saved.") {
  return formatTextSnippet(caught instanceof Error ? caught.message : null) || fallback;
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
    paddingHorizontal: stitch.space.margin,
    paddingTop: 32,
    paddingBottom: 132,
    gap: 16
  },
  title: {
    ...stitchType.headlineLargeMobile,
    color: stitch.color.primary,
    fontSize: 34,
    lineHeight: 40
  },
  sectionTitle: {
    ...stitchType.labelMedium,
    color: stitch.color.onSurfaceVariant,
    textTransform: "uppercase",
    letterSpacing: 1
  },
  wrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  chip: {
    minHeight: 38,
    borderRadius: stitch.radius.full,
    paddingHorizontal: 14,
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
  chipLabel: {
    color: stitch.color.onSurface,
    fontWeight: "800",
    textTransform: "capitalize"
  },
  selectedLabel: {
    color: stitch.color.onPrimary
  },
  input: {
    minHeight: 56,
    borderRadius: stitch.radius.lg,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    backgroundColor: stitch.color.surfaceLowest,
    paddingHorizontal: 12,
    color: stitch.color.primary
  }
});
