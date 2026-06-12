import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateFormatDisplayLabelText,
  validateFormatDistanceText,
  validateFormatPriceLevelText,
  validateFormatRatingText,
  validateFormatTextSnippetText,
  validateFormatVisitDurationText,
  validateMobileAccountPreferenceActionAccessibilityText,
  validateMobileAuthInputBoundsText,
  validateMobileChipLabelBoundsText,
  validateMobileDiscoveryActionAccessibilityText,
  validateMobileFormatterUsageText,
  validateMobileCategoryLabelSchemaText,
  validateMobileManualLocationInputBoundsText,
  validateMobileOpeningHoursSchemaText,
  validateMobilePublicUrlSchemaText,
  validateMobilePreferenceInputBoundsText,
  validateMobileSavedCollectionInputBoundsText,
  validateMobileScreenTextBoundsText,
  validateMobileSharedUiTextBoundsText,
  validateMobileUiFormatters
} from "./validate-mobile-ui-formatters.mjs";

test("accepts hardened mobile UI formatters", () => {
  assert.deepEqual(validateMobileUiFormatters({ root: fixtureRoot() }), []);
});

test("rejects weakened distance formatting bounds", () => {
  const errors = validateFormatDistanceText(
    sourceText("mobile/src/shared/utils/formatDistance.ts")
      .replace("!Number.isFinite(meters) ||\n    ", "")
      .replace("meters < 0", "false")
      .replace("Math.round(meters)", "meters")
      .replace(".toFixed(1)", ".toString()")
  );

  assert.deepEqual(errors, [
    "Distance formatter must return blank for missing, non-finite, and negative distances.",
    "Distance formatter must render sub-kilometer distances as rounded meters.",
    "Distance formatter must render kilometer distances to one decimal place."
  ]);
});

test("rejects weakened display-label formatting bounds", () => {
  const errors = validateFormatDisplayLabelText(
    sourceText("mobile/src/shared/utils/formatDisplayLabel.ts")
      .replace("const MAX_DISPLAY_LABEL_LENGTH = 80;", "const MAX_DISPLAY_LABEL_LENGTH = 800;")
      .replace("!trimmed || trimmed.length > MAX_DISPLAY_LABEL_LENGTH", "false")
      .replace(".replace(/[^a-z0-9]+/gi, \" \")", ".replace(/_/g, \" \")")
      .replace("if (!normalized) {\n    return \"\";\n  }\n", "")
      .replace(".toLowerCase()\n    ", "")
  );

  assert.deepEqual(errors, [
    "Display-label formatter must keep labels length-bounded.",
    "Display-label formatter must return blank for missing or oversized values.",
    "Display-label formatter must sanitize non-alphanumeric separators.",
    "Display-label formatter must return blank when sanitization removes all display text.",
    "Display-label formatter must render title-cased display labels."
  ]);
});

test("rejects unbounded mobile chip labels", () => {
  const errors = validateMobileChipLabelBoundsText({
    discoveryFilters: sourceText("mobile/src/modules/discovery/components/DiscoveryFilters.tsx")
      .replaceAll(
        "<Text numberOfLines={1} style={[styles.label, selected && styles.selectedLabel]}>",
        "<Text style={[styles.label, selected && styles.selectedLabel]}>"
      ),
    discoveryScreen: sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace(
        /<Text\s+numberOfLines=\{1\}\s+style=\{\[\s+styles\.preferenceChipLabel/,
        "<Text\n        style={[\n          styles.preferenceChipLabel"
      ),
    preferencesScreen: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
      .replace(
        "<Text numberOfLines={1} style={[styles.chipLabel, selected && styles.selectedLabel]}>",
        "<Text style={[styles.chipLabel, selected && styles.selectedLabel]}>"
      )
  });

  assert.deepEqual(errors, [
    "Discovery filter chips must line-bound radius labels.",
    "Discovery filter chips must line-bound option labels.",
    "Discovery onboarding preference chips must line-bound labels.",
    "Preferences screen chips must line-bound labels."
  ]);
});

test("rejects mobile chips without accessible labels", () => {
  const errors = validateMobileChipLabelBoundsText({
    discoveryFilters: sourceText("mobile/src/modules/discovery/components/DiscoveryFilters.tsx")
      .replace("            accessibilityLabel={formatRadiusAccessibilityLabel(option)}\n", "")
      .replace('            accessibilityHint="Updates the recommendation search radius."\n', "")
      .replace(
        '            accessibilityLabel={`${selected ? "Remove" : "Apply"} ${option.label} filter`}\n',
        ""
      )
      .replace('            accessibilityHint="Updates the recommendation filters."\n', ""),
    discoveryScreen: sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace('      accessibilityLabel={`${selected ? "Remove" : "Select"} ${label}`}\n', "")
      .replace('      accessibilityHint="Updates your travel style preferences."\n', ""),
    preferencesScreen: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
      .replace('      accessibilityLabel={`${selected ? "Remove" : "Select"} ${label}`}\n', "")
      .replace('      accessibilityHint="Updates your saved travel preferences."\n', "")
  });

  assert.deepEqual(errors, [
    "Discovery radius chips must expose accessible labels and hints.",
    "Discovery filter chips must expose accessible labels and hints.",
    "Discovery onboarding preference chips must expose accessible labels and hints.",
    "Preferences screen chips must expose accessible labels and hints."
  ]);
});

test("rejects discovery filters without plan smart-filter labels", () => {
  const errors = validateMobileChipLabelBoundsText({
    discoveryFilters: sourceText("mobile/src/modules/discovery/components/DiscoveryFilters.tsx")
      .replace('{ key: "open_now", label: "Open now" },', '{ key: "open_now", label: "Open" },')
      .replace('{ key: "free", label: "Free" },', '{ key: "free", label: "No cost" },')
      .replace('{ key: "walkable", label: "Walkable" },', '{ key: "walkable", label: "Nearby" },')
      .replace(
        '{ key: "top_rated", label: "Top rated" },',
        '{ key: "top_rated", label: "Best rated" },'
      )
      .replace(
        '{ key: "hidden_gems", label: "Hidden gems" },',
        '{ key: "hidden_gems", label: "Hidden" },'
      )
      .replace('{ key: "food", label: "Food" },', '{ key: "food", label: "Eat" },')
      .replace('{ key: "culture", label: "Culture" },', '{ key: "culture", label: "Arts" },')
      .replace(
        '{ key: "photo_spots", label: "Views/photos" },',
        '{ key: "photo_spots", label: "Photos" },'
      )
      .replace(
        '{ key: "nightlife", label: "Nightlife" },',
        '{ key: "nightlife", label: "Night" },'
      )
      .replace('{ key: "family", label: "Family" },', '{ key: "family", label: "Kids" },')
      .replace(
        '{ key: "rainy_day", label: "Rainy day" },',
        '{ key: "rainy_day", label: "Indoor" },'
      )
      .replace(
        '{ key: "romantic", label: "Romantic" },',
        '{ key: "romantic", label: "Date" },'
      )
      .replace(
        '{ key: "short_visit", label: "Short visit" }',
        '{ key: "short_visit", label: "Quick" }'
      ),
    discoveryScreen: sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx"),
    preferencesScreen: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Discovery smart filters must include Open now.",
    "Discovery smart filters must include Free.",
    "Discovery smart filters must include Walkable.",
    "Discovery smart filters must include Top rated.",
    "Discovery smart filters must include Hidden gems.",
    "Discovery smart filters must include Food.",
    "Discovery smart filters must include Culture.",
    "Discovery smart filters must include Views/photos.",
    "Discovery smart filters must include Nightlife.",
    "Discovery smart filters must include Family.",
    "Discovery smart filters must include Rainy day.",
    "Discovery smart filters must include Romantic.",
    "Discovery smart filters must include Short visit."
  ]);
});

test("rejects discovery radius chips without visible near-me labeling", () => {
  const errors = validateMobileChipLabelBoundsText({
    discoveryFilters: sourceText("mobile/src/modules/discovery/components/DiscoveryFilters.tsx")
      .replace('      {formatRadiusLabel(option)}', "      {formatDistanceRadius(option)}")
      .replace(
        'function formatRadiusLabel(radiusMeters: number) {\n' +
          "  if (radiusMeters === 1000) {\n" +
          '    return "Near me";\n' +
          "  }\n" +
          "  return formatDistanceRadius(radiusMeters);\n" +
          "}\n\n",
        ""
      )
      .replace(
        "function formatRadiusAccessibilityLabel(radiusMeters: number) {\n" +
          "  if (radiusMeters === 1000) {\n" +
          "    return `Search near me within ${formatDistanceRadius(radiusMeters)}`;\n" +
          "  }\n" +
          "  return `Search within ${formatDistanceRadius(radiusMeters)}`;\n" +
          "}\n\n",
        "function formatRadiusAccessibilityLabel(radiusMeters: number) {\n" +
          "  return `Search within ${formatDistanceRadius(radiusMeters)}`;\n" +
          "}\n\n"
      ),
    discoveryScreen: sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx"),
    preferencesScreen: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Discovery filter chips must line-bound radius labels.",
    "Discovery radius chips must expose the 1 km search as Near me.",
    "Discovery near-me radius chips must keep distance in accessible labels."
  ]);
});

test("rejects mobile text inputs without accessible labels", () => {
  const manualLocationErrors = validateMobileManualLocationInputBoundsText(
    sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace('            accessibilityLabel="Search location input"\n', "")
      .replace(
        '            accessibilityHint="Enter a city, address, or landmark for recommendations."\n',
        ""
      )
  );
  const authInputErrors = validateMobileAuthInputBoundsText(
    sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx")
      .replace('        accessibilityLabel="Email address"\n', "")
      .replace('        accessibilityHint="Enter the email address for this account."\n', "")
      .replace('        accessibilityLabel="Display name"\n', "")
      .replace(
        '        accessibilityHint="Enter the display name for new account registration."\n',
        ""
      )
      .replace('        accessibilityLabel="Password"\n', "")
      .replace('        accessibilityHint="Enter the password for this account."\n', "")
  );
  const preferenceInputErrors = validateMobilePreferenceInputBoundsText(
    sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
      .replace('        accessibilityLabel="Food restrictions"\n', "")
      .replace(
        '        accessibilityHint="Enter comma-separated food restrictions for recommendations."\n',
        ""
      )
      .replace('        accessibilityLabel="Avoided categories"\n', "")
      .replace('        accessibilityHint="Enter comma-separated categories to avoid."\n', "")
      .replace('        accessibilityLabel="Accessibility needs"\n', "")
      .replace(
        '        accessibilityHint="Enter accessibility needs to consider in recommendations."\n',
        ""
      )
  );
  const customCollectionErrors = validateMobileSavedCollectionInputBoundsText(
    sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace(
        '            accessibilityLabel={`Custom collection name for ${displayPlaceName}`}\n',
        ""
      )
      .replace(
        '            accessibilityHint="Enter a collection name for saving this place."\n',
        ""
      )
  );
  const reportInputErrors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace(
        '              accessibilityLabel={`Report description for ${displayPlaceName}`}\n',
        ""
      )
      .replace(
        '              accessibilityHint="Describe what information needs correction."\n',
        ""
      )
  });

  assert.deepEqual(
    [
      ...manualLocationErrors,
      ...authInputErrors,
      ...preferenceInputErrors,
      ...customCollectionErrors,
      ...reportInputErrors
    ],
    [
      "DiscoveryScreen manual location input must expose an accessible label and hint.",
      "AccountScreen email input must expose an accessible label and hint.",
      "AccountScreen display-name input must expose an accessible label and hint.",
      "AccountScreen password input must expose an accessible label and hint.",
      "PreferencesScreen food-restrictions input must expose an accessible label and hint.",
      "PreferencesScreen avoided-categories input must expose an accessible label and hint.",
      "PreferencesScreen accessibility-needs input must expose an accessible label and hint.",
      "PlaceDetailsScreen custom collection input must expose a bounded accessible label and hint.",
      "PlaceDetailsScreen report description input must expose a bounded accessible label and hint."
    ]
  );
});

test("rejects unbounded mobile preference text inputs", () => {
  const errors = validateMobilePreferenceInputBoundsText(
    sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
      .replace(
        "  maxAccessibilityValueLength,\n" +
          "  maxAvoidedCategories,\n" +
          "  maxFoodRestrictions,\n" +
          "  maxFreeFormPreferenceLength,\n",
        ""
      )
      .replace(
        "const foodRestrictionsInputMaxLength = commaListInputMaxLength(maxFoodRestrictions);\n",
        "const foodRestrictionsInputMaxLength = 5000;\n"
      )
      .replace(
        "const avoidedCategoriesInputMaxLength = commaListInputMaxLength(maxAvoidedCategories);\n",
        "const avoidedCategoriesInputMaxLength = 5000;\n"
      )
      .replace("        maxLength={foodRestrictionsInputMaxLength}\n", "")
      .replace("        maxLength={avoidedCategoriesInputMaxLength}\n", "")
      .replace("        maxLength={maxAccessibilityValueLength}\n", "")
      .replace("notes: boundedAccessibilityNote(value)", "notes: value")
      .replace(
        "  return maxItems * maxFreeFormPreferenceLength + Math.max(0, maxItems - 1) * 2;",
        "  return maxItems * 1000;"
      )
      .replace(
        "food_restrictions: splitCommaList(value, maxFoodRestrictions)",
        "food_restrictions: splitCommaList(value)"
      )
      .replace(
        "avoided_categories: splitCommaList(value, maxAvoidedCategories)",
        "avoided_categories: splitCommaList(value)"
      )
      .replace(
        "function splitCommaList(value: string, maxItems: number)",
        "function splitCommaList(value: string)"
      )
      .replace(".slice(0, maxFreeFormPreferenceLength).trim()", "")
      .replace("  const seen = new Set<string>();\n", "")
      .replace(
        "    const dedupeKey = bounded.toLowerCase();\n" +
          "    if (seen.has(dedupeKey)) {\n" +
          "      continue;\n" +
          "    }\n" +
          "    seen.add(dedupeKey);\n",
        ""
      )
      .replace(
        "    if (normalized.length >= maxItems) {\n" +
          "      break;\n" +
          "    }\n",
        ""
      )
      .replace(
        "function boundedAccessibilityNote(value: string) {\n" +
          "  return value.slice(0, maxAccessibilityValueLength);\n" +
          "}\n\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "PreferencesScreen must import schema-owned preference input bounds.",
    "PreferencesScreen must derive comma-list input lengths from schema item limits.",
    "PreferencesScreen must normalize and cap food restriction draft input.",
    "PreferencesScreen must normalize and cap avoided category draft input.",
    "PreferencesScreen must cap accessibility note input text.",
    "PreferencesScreen must compute comma-list bounds from schema item length and separators.",
    "PreferencesScreen must trim, item-bound, dedupe, and count-bound comma-list draft values.",
    "PreferencesScreen must bound accessibility draft text with the shared limit."
  ]);
});

test("rejects unbounded mobile manual location input", () => {
  const errors = validateMobileManualLocationInputBoundsText(
    sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace("  MAX_MANUAL_LOCATION_QUERY_LENGTH,\n", "")
      .replace(
        "onChangeText={(value) => setCityQuery(boundedManualLocationQuery(value))}",
        "onChangeText={setCityQuery}"
      )
      .replace("            maxLength={MAX_MANUAL_LOCATION_QUERY_LENGTH}\n", "")
      .replace(
        "function boundedManualLocationQuery(value: string) {\n" +
          "  return value.slice(0, MAX_MANUAL_LOCATION_QUERY_LENGTH);\n" +
          "}\n\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "DiscoveryScreen must import the shared manual-location query bound.",
    "DiscoveryScreen must cap manual location input before storing state.",
    "DiscoveryScreen manual location input must declare the shared UI maxLength.",
    "DiscoveryScreen must bound manual location draft text with the shared limit."
  ]);
});

test("rejects discovery actions without accessible labels", () => {
  const errors = validateMobileDiscoveryActionAccessibilityText(
    sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx")
      .replace(
        "            accessibilityLabel={\n" +
          "              locationRequesting ? \"Finding current location\" : \"Use current location\"\n" +
          "            }\n",
        ""
      )
      .replace(
        '            accessibilityHint="Requests location permission for nearby recommendations."\n',
        ""
      )
      .replace(
        '            accessibilityLabel={manualSearchSubmitting ? "Searching location" : "Search location"}\n',
        ""
      )
      .replace(
        '            accessibilityHint="Searches recommendations near the entered city or address."\n',
        ""
      )
      .replace(
        '              accessibilityLabel={showMap ? "Show recommendation list" : "Show recommendation map"}\n',
        ""
      )
      .replace('              accessibilityHint="Switches between map and list results."\n', "")
      .replace(
        '          accessibilityLabel={saving ? "Saving travel style" : "Save travel style"}\n',
        ""
      )
      .replace('          accessibilityHint="Saves these onboarding preferences."\n', "")
      .replace('          accessibilityLabel="Dismiss travel style setup"\n', "")
      .replace('          accessibilityHint="Skips preference setup for now."\n', "")
  );

  assert.deepEqual(errors, [
    "DiscoveryScreen current-location action must expose an accessible label and hint.",
    "DiscoveryScreen manual-location action must expose an accessible label and hint.",
    "DiscoveryScreen map-toggle action must expose an accessible label and hint.",
    "DiscoveryScreen onboarding save action must expose an accessible label and hint.",
    "DiscoveryScreen onboarding dismiss action must expose an accessible label and hint."
  ]);
});

test("rejects unbounded mobile custom collection input", () => {
  const errors = validateMobileSavedCollectionInputBoundsText(
    sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace(
        "  collectionNameMaxLength,\n  normalizeCollectionName\n",
        "  normalizeCollectionName\n"
      )
      .replace(
        "onChangeText={(value) => setCustomCollectionName(boundedCollectionInputValue(value))}",
        "onChangeText={setCustomCollectionName}"
      )
      .replace("            maxLength={collectionNameMaxLength}\n", "")
      .replace("const collectionName = normalizeCollectionName(customCollectionName);", "const collectionName = customCollectionName;")
      .replace(
        "function boundedCollectionInputValue(value: string) {\n" +
          "  return value.slice(0, collectionNameMaxLength);\n" +
          "}\n\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "PlaceDetailsScreen must import saved collection-name bounds and normalization.",
    "PlaceDetailsScreen must cap custom collection input before storing state.",
    "PlaceDetailsScreen must normalize custom collection names before saving.",
    "PlaceDetailsScreen must bound custom collection draft text with the shared limit."
  ]);
});

test("rejects unbounded mobile auth inputs", () => {
  const errors = validateMobileAuthInputBoundsText(
    sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx")
      .replace(
        "  AUTH_DISPLAY_NAME_MAX_LENGTH,\n" +
          "  AUTH_EMAIL_MAX_LENGTH,\n" +
          "  AUTH_PASSWORD_MAX_LENGTH,\n",
        ""
      )
      .replace(
        "onChangeText={(value) => setEmail(boundedAuthInputValue(value, AUTH_EMAIL_MAX_LENGTH))}",
        "onChangeText={setEmail}"
      )
      .replace("        maxLength={AUTH_EMAIL_MAX_LENGTH}\n", "")
      .replace(
        "        onChangeText={(value) =>\n" +
          "          setDisplayName(boundedAuthInputValue(value, AUTH_DISPLAY_NAME_MAX_LENGTH))\n" +
          "        }\n",
        "        onChangeText={setDisplayName}\n"
      )
      .replace("        maxLength={AUTH_DISPLAY_NAME_MAX_LENGTH}\n", "")
      .replace(
        "        onChangeText={(value) =>\n" +
          "          setPassword(boundedAuthInputValue(value, AUTH_PASSWORD_MAX_LENGTH))\n" +
          "        }\n",
        "        onChangeText={setPassword}\n"
      )
      .replace("        maxLength={AUTH_PASSWORD_MAX_LENGTH}\n", "")
      .replace(
        "function boundedAuthInputValue(value: string, maxLength: number) {\n" +
          "  return value.slice(0, maxLength);\n" +
          "}\n\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "AccountScreen must import schema-owned auth input bounds.",
    "AccountScreen must cap email input before storing state.",
    "AccountScreen must cap display-name input before storing state.",
    "AccountScreen must cap password input before storing state.",
    "AccountScreen must bound auth draft text with shared limits."
  ]);
});

test("rejects account and preference actions without accessible labels", () => {
  const errors = validateMobileAccountPreferenceActionAccessibilityText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx")
      .replace('          accessibilityLabel={busy ? "Signing in" : "Sign in"}\n', "")
      .replace('          accessibilityHint="Signs in with the entered email and password."\n', "")
      .replace('          accessibilityLabel="Create account"\n', "")
      .replace(
        '          accessibilityHint="Creates an account with the entered email, display name, and password."\n',
        ""
      )
      .replace('        accessibilityLabel="Use guest mode"\n', "")
      .replace('        accessibilityHint="Clears this session and continues as a guest."\n', "")
      .replace('        accessibilityLabel="Delete account data"\n', "")
      .replace(
        '        accessibilityHint="Opens a confirmation before deleting this account data."\n',
        ""
      ),
    preferencesScreen: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
      .replace(
        '        accessibilityLabel={update.isPending ? "Saving preferences" : "Save preferences"}\n',
        ""
      )
      .replace('        accessibilityHint="Saves your travel preferences."\n', "")
      .replace(
        '        accessibilityLabel={deletingAccountData ? "Deleting account data" : "Delete account data"}\n',
        ""
      )
      .replace(
        '        accessibilityHint="Opens a confirmation before deleting this account data."\n',
        ""
      )
  });

  assert.deepEqual(errors, [
    "AccountScreen sign-in action must expose an accessible label and hint.",
    "AccountScreen registration action must expose an accessible label and hint.",
    "AccountScreen guest action must expose an accessible label and hint.",
    "AccountScreen delete-data action must expose an accessible label and hint.",
    "PreferencesScreen save action must expose an accessible label and hint.",
    "PreferencesScreen delete-data action must expose an accessible label and hint."
  ]);
});

test("rejects unbounded shared mobile UI text", () => {
  const errors = validateMobileSharedUiTextBoundsText({
    sharedButton: sourceText("mobile/src/shared/ui/Button.tsx")
      .replace("  accessibilityLabel?: string;\n  accessibilityHint?: string;\n", "")
      .replace("  accessibilityLabel,\n  accessibilityHint,\n", "")
      .replace("      accessibilityHint={accessibilityHint}\n      accessibilityLabel={accessibilityLabel}\n", "")
      .replace(
        "<Text numberOfLines={1} style={[styles.label, variant !== \"primary\" && styles.darkLabel]}>",
        "<Text style={[styles.label, variant !== \"primary\" && styles.darkLabel]}>"
      ),
    sharedEmptyState: sourceText("mobile/src/shared/ui/EmptyState.tsx")
      .replace("<Text numberOfLines={2} style={styles.title}>", "<Text style={styles.title}>")
      .replace("<Text numberOfLines={3} style={styles.detail}>", "<Text style={styles.detail}>")
  });

  assert.deepEqual(errors, [
    "Shared mobile buttons must accept optional accessibility labels and hints.",
    "Shared mobile buttons must pass optional accessibility labels and hints to Pressable.",
    "Shared mobile buttons must line-bound labels.",
    "Shared mobile empty-state titles must line-bound text.",
    "Shared mobile empty-state details must line-bound text."
  ]);
});

test("rejects unbounded mobile screen text", () => {
  const errors = validateMobileScreenTextBoundsText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx").replace(
      "<Text numberOfLines={3} style={styles.error}>",
      "<Text style={styles.error}>"
    ),
    discoveryScreen: sourceText("mobile/src/modules/discovery/screens/DiscoveryScreen.tsx").replace(
      "<Text numberOfLines={1} style={styles.subtitle}>",
      "<Text style={styles.subtitle}>"
    )
  });

  assert.deepEqual(errors, [
    "AccountScreen must line-bound inline error text.",
    "DiscoveryScreen must line-bound the active location subtitle."
  ]);
});

test("rejects unbounded compact place labels", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx")
      .replace("<Text numberOfLines={1} style={styles.rating}>", "<Text style={styles.rating}>")
      .replaceAll(
        "<Text numberOfLines={1} style={styles.fact}>",
        "<Text style={styles.fact}>"
      ),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace(
        "<Text numberOfLines={2} style={styles.categoryLine}>",
        "<Text style={styles.categoryLine}>"
      )
      .replace("<Text numberOfLines={1} style={styles.meta}>", "<Text style={styles.meta}>")
      .replace(
        "<Text numberOfLines={1} style={styles.rating}>",
        "<Text style={styles.rating}>"
      )
      .replace(
        "<Text key={item} numberOfLines={1} style={styles.tag}>",
        "<Text key={item} style={styles.tag}>"
      )
      .replace(
        "<Text numberOfLines={2} style={styles.sectionTitle}>",
        "<Text style={styles.sectionTitle}>"
      )
      .replace(
        "<Text numberOfLines={1} style={styles.factLabel}>",
        "<Text style={styles.factLabel}>"
      )
      .replace(
        "<Text numberOfLines={2} style={styles.factValue}>",
        "<Text style={styles.factValue}>"
      )
      .replace(
        /<Text\s+numberOfLines=\{1\}\s+style=\{\[styles\.reportReasonLabel/,
        "<Text\n        style={[styles.reportReasonLabel"
      )
      .replace(
        /<Text\s+numberOfLines=\{1\}\s+style=\{\[styles\.collectionChipLabel/,
        "<Text\n        style={[styles.collectionChipLabel"
      )
      .replace(
        /<Text\s+numberOfLines=\{1\}\s+style=\{\[styles\.ratingChipLabel/,
        "<Text\n        style={[styles.ratingChipLabel"
      )
  });

  assert.deepEqual(errors, [
    "PlaceCard must line-bound rating labels.",
    "PlaceCard must line-bound visit-duration fact labels.",
    "PlaceCard must line-bound price fact labels.",
    "PlaceDetailsScreen must line-bound header category labels.",
    "PlaceDetailsScreen must line-bound header distance/status labels.",
    "PlaceDetailsScreen must line-bound header rating labels.",
    "PlaceDetailsScreen must line-bound best-for tag labels.",
    "PlaceDetailsScreen must line-bound section titles.",
    "PlaceDetailsScreen must line-bound fact labels and values.",
    "PlaceDetailsScreen must line-bound report reason chip labels.",
    "PlaceDetailsScreen must line-bound collection chip labels.",
    "PlaceDetailsScreen must line-bound rating chip labels."
  ]);
});

test("rejects mobile route-local auth provider display labels", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx")
      .replace('import { formatDisplayLabel } from "@/shared/utils/formatDisplayLabel";\n', "")
      .replace(
        '  const displayAuthProvider = formatDisplayLabel(user?.auth_provider) || "Account";',
        "  const displayAuthProvider = user.auth_provider;"
      ),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
  });

  assert.deepEqual(errors, [
    "AccountScreen must not render raw auth provider values.",
    "AccountScreen must import the shared display-label formatter.",
    "AccountScreen must format auth provider labels through the shared formatter."
  ]);
});

test("rejects mobile route-local account identity text", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx")
      .replace('import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";\n', "")
      .replace(
        "  const displayAccountIdentity =\n" +
          "    formatTextSnippet(user?.display_name) ||\n" +
          "    formatTextSnippet(user?.email) ||\n" +
          '    "Guest traveler";',
        '  const displayAccountIdentity = user.email ?? "Guest traveler";'
      ),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
  });

  assert.deepEqual(errors, [
    "AccountScreen must not render raw account identity values.",
    "AccountScreen must import the shared text snippet formatter.",
    "AccountScreen must format account identity through the shared text snippet formatter."
  ]);
});

test("rejects weakened text snippet formatting bounds", () => {
  const errors = validateFormatTextSnippetText(
    sourceText("mobile/src/shared/utils/formatTextSnippet.ts")
      .replace("const MAX_TEXT_SNIPPET_LENGTH = 240;", "const MAX_TEXT_SNIPPET_LENGTH = 2400;")
      .replace(
        "const trimmed =\n" +
          "    value\n" +
          "      ?.replace(/[\\u0000-\\u001F\\u007F]+/g, \" \")\n" +
          "      .replace(/\\s+/g, \" \")\n" +
          "      .trim() ?? \"\";",
        "const trimmed = value ?? \"\";"
      )
      .replace("if (!trimmed) {\n    return \"\";\n  }\n", "")
      .replace("trimmed.length <= MAX_TEXT_SNIPPET_LENGTH", "true")
      .replace("trimmed.slice(0, MAX_TEXT_SNIPPET_LENGTH).trimEnd()", "trimmed")
  );

  assert.deepEqual(errors, [
    "Text snippet formatter must keep displayed text bounded.",
    "Text snippet formatter must trim and drop blank text.",
    "Text snippet formatter must return bounded text unchanged.",
    "Text snippet formatter must truncate oversized text snippets."
  ]);
});

test("rejects mobile route-local place text rendering", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx")
      .replace('import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";\n', "")
      .replace('const markerTitle = formatTextSnippet(place.name) || "Place";', "")
      .replace("const markerDescription = formatTextSnippet(place.reason);", "")
      .replace("title={markerTitle}", "title={place.name}")
      .replace("description={markerDescription || undefined}", "description={place.reason ?? undefined}")
      .replace('          accessibilityLabel="Current location"\n', "")
      .replace(
        '              accessibilityLabel={`Show ${markerCategoryLabel} recommendation preview for ${markerTitle}`}\n',
        ""
      )
      .replace('              accessibilityHint="Selects this place on the map."\n', "")
      .replaceAll('formatTextSnippet(selected.name) || "Place"', "selected.name")
      .replace(
        'formatTextSnippet(selected.reason ?? selected.category_labels.join(", "))',
        'selected.reason ?? selected.category_labels.join(", ")'
      ),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx")
      .replace('import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";\n', "")
      .replace('const displayPlaceName = formatTextSnippet(place.name) || "Place";', "")
      .replace("const displayPhotoAttribution = formatTextSnippet(place.photo_attribution);", "")
      .replace("const displaySummary = formatTextSnippet(place.summary);", "")
      .replace("const displayPracticalNote = formatTextSnippet(place.practical_note);", "")
      .replace("const displayReason = formatTextSnippet(place.reason);", "")
      .replaceAll("{displayPhotoAttribution}", "{place.photo_attribution}")
      .replace(/\{displayPlaceName\}(\r?\n\s*<\/Text>)/, "{place.name}$1")
      .replace("{displaySummary}", "{place.summary}")
      .replace("{displayPracticalNote}", "{place.practical_note}")
      .replace("{displayReason}", "{place.reason}"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace('import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";\n', "")
      .replace("const displayHeroPhotoAttribution = formatTextSnippet(heroPhoto?.attribution);", "")
      .replace('const displayPlaceName = formatTextSnippet(detail.name) || "Place";', "")
      .replace("const displayAddress = formatTextSnippet(detail.address);", "")
      .replaceAll("{displayHeroPhotoAttribution}", "{heroPhoto.attribution}")
      .replace("{displayPlaceName}", "{detail.name}")
      .replace("{displayAddress}", "{detail.address}")
      .replace('formatTextSnippet(nearby.name) || "Place"', "nearby.name")
      .replace(
        "sharePlace(displayPlaceName, directionsUrl, normalizedPlaceId)",
        "sharePlace(detail.name, directionsUrl, normalizedPlaceId)"
      )
  });

  assert.deepEqual(errors, [
    "DiscoveryMap must not pass raw place names to native map markers.",
    "DiscoveryMap must not pass raw recommendation reasons to native map markers.",
    "PlaceCard must not render raw place names.",
    "PlaceCard must not render raw photo attributions.",
    "PlaceCard must not render raw summaries.",
    "PlaceCard must not render raw practical notes.",
    "PlaceCard must not render raw recommendation reasons.",
    "PlaceDetailsScreen must not render raw place names in the header.",
    "PlaceDetailsScreen must not render raw place addresses in the header.",
    "PlaceDetailsScreen must not render raw hero photo attributions.",
    "PlaceDetailsScreen must not render raw nearby place names.",
    "PlaceDetailsScreen must not share raw place names.",
    "DiscoveryMap must import the shared text snippet formatter.",
    "DiscoveryMap must format marker titles through the shared text snippet formatter.",
    "DiscoveryMap must format marker descriptions through the shared text snippet formatter.",
    "DiscoveryMap current-location markers must expose accessible labels.",
    "DiscoveryMap place markers must expose bounded accessible preview labels.",
    "DiscoveryMap must format selected preview titles through the shared text snippet formatter.",
    "DiscoveryMap must format selected preview descriptions through the shared text snippet formatter.",
    "DiscoveryMap selected previews must expose bounded accessible link labels.",
    "PlaceCard must import the shared text snippet formatter.",
    "PlaceCard must format place names through the shared text snippet formatter.",
    "PlaceCard must format photo attributions through the shared text snippet formatter.",
    "PlaceCard must format summaries through the shared text snippet formatter.",
    "PlaceCard must format practical notes through the shared text snippet formatter.",
    "PlaceCard must format recommendation reasons through the shared text snippet formatter.",
    "PlaceCard must bound rendered photo-attribution lines.",
    "PlaceCard must bound rendered place-name lines.",
    "PlaceCard must bound rendered summary lines.",
    "PlaceCard must bound rendered practical-note lines.",
    "PlaceCard must bound rendered recommendation-reason lines.",
    "PlaceDetailsScreen must import the shared text snippet formatter.",
    "PlaceDetailsScreen must format header place names through the shared text snippet formatter.",
    "PlaceDetailsScreen must format header addresses through the shared text snippet formatter.",
    "PlaceDetailsScreen must format hero photo attributions through the shared text snippet formatter.",
    "PlaceDetailsScreen must bound rendered header place-name lines.",
    "PlaceDetailsScreen must bound rendered header address lines.",
    "PlaceDetailsScreen must bound rendered hero photo-attribution lines.",
    "PlaceDetailsScreen photo-attribution links must expose accessible labels and hints.",
    "PlaceDetailsScreen must format nearby place names through the shared text snippet formatter.",
    "PlaceDetailsScreen must share bounded place names."
  ]);
});

test("rejects discovery maps without accessible marker labels", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx")
      .replace('          accessibilityLabel="Current location"\n', "")
      .replace(
        '              accessibilityLabel={`Show ${markerCategoryLabel} recommendation preview for ${markerTitle}`}\n',
        ""
      )
      .replace('              accessibilityHint="Selects this place on the map."\n', ""),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
  });

  assert.deepEqual(errors, [
    "DiscoveryMap current-location markers must expose accessible labels.",
    "DiscoveryMap place markers must expose bounded accessible preview labels."
  ]);
});

test("rejects discovery maps without category grouping legend", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx")
      .replace('import { formatDisplayLabel } from "@/shared/utils/formatDisplayLabel";\n', "")
      .replace(/const otherMapCategoryGroup:[\s\S]*?\n};\n\n/, "")
      .replace(
        /const mapCategoryGroups: readonly MapCategoryGroup\[\] = \[[\s\S]*?\n\];\n\n/,
        ""
      )
      .replace(
        /  const visibleCategoryGroups = useMemo\(\(\) => \{[\s\S]*?  }, \[mapPlaces\]\);\n/,
        ""
      )
      .replace(
        "          const markerCategoryLabel =\n" +
          "            formatDisplayLabel(categoryGroupFor(place.category_labels[0]).label) ||\n" +
          "            otherMapCategoryGroup.label;\n",
        '          const markerCategoryLabel = place.category_labels[0] ?? "Other";\n'
      )
      .replace(
        /      \{visibleCategoryGroups\.length > 0 \? \([\s\S]*?      \) : null\}\n/,
        ""
      )
      .replace(
        "  return categoryGroupFor(category).color;",
        '  return category ? "#111827" : "#111827";'
      )
      .replace(/\nfunction categoryGroupFor\(category: string \| undefined\)[\s\S]*?\n}\n/, "\n"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
  });

  assert.deepEqual(errors, [
    "DiscoveryMap must import the shared display-label formatter for category groups.",
    "DiscoveryMap must keep an explicit fallback category group for uncategorized pins.",
    "DiscoveryMap must define stable tourist category groups for color-coded pins.",
    "DiscoveryMap must derive visible category groups from valid rendered map places.",
    "DiscoveryMap must derive bounded category labels for marker accessibility.",
    "DiscoveryMap must render a line-bounded visible category legend for color-coded pins.",
    "DiscoveryMap marker colors must come from the shared category grouping helper.",
    "DiscoveryMap must assign marker category groups from slug-normalized categories."
  ]);
});

test("rejects discovery maps without tourist category groups and slug normalization", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx")
      .replace('key: "views_photos"', 'key: "photos"')
      .replace(
        "  const normalizedCategory = normalizedMapCategory(category);",
        '  const normalizedCategory = category?.trim().toLowerCase() ?? "";'
      )
      .replace(
        /\nfunction normalizedMapCategory\(category: string \| undefined\)[\s\S]*?\n}\n/,
        "\n"
      ),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
  });

  assert.deepEqual(errors, [
    "DiscoveryMap must define stable tourist category groups for color-coded pins.",
    "DiscoveryMap must assign marker category groups from slug-normalized categories.",
    "DiscoveryMap must slug-normalize marker categories before grouping."
  ]);
});

test("rejects discovery place cards without accessible action labels", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx")
      .replace('          accessibilityRole="link"\n', "")
      .replace('          accessibilityLabel={`Open details for ${displayPlaceName}`}\n', "")
      .replace(
        '          accessibilityHint="Shows place details, actions, and reporting options."\n',
        ""
      )
      .replace('                  accessibilityLabel={`Get directions to ${displayPlaceName}`}\n', "")
      .replace('                  accessibilityHint="Opens this place in maps."\n', "")
      .replace('                    accessibilityLabel={`Hide ${displayPlaceName}`}\n', "")
      .replace(
        '                    accessibilityHint="Removes this recommendation from the current list."\n',
        ""
      )
      .replace(
        "                  accessibilityLabel={\n" +
          "                    saved ? `Remove saved ${displayPlaceName}` : `Save ${displayPlaceName}`\n" +
          "                  }\n" +
          "                  accessibilityHint={\n" +
          "                    saved\n" +
          "                      ? \"Removes this place from your saved places.\"\n" +
          "                      : \"Adds this place to your saved places.\"\n" +
          "                  }\n",
        ""
      ),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
  });

  assert.deepEqual(errors, [
    "PlaceCard must expose bounded accessible details link labels.",
    "PlaceCard directions action must expose bounded accessible labels.",
    "PlaceCard skip action must expose bounded accessible labels.",
    "PlaceCard save action must expose bounded accessible labels."
  ]);
});

test("rejects discovery place cards without visible decision labels", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx")
      .replace(
        "                      <Text numberOfLines={1} style={styles.signalLabel}>\n" +
          "                        Practical note\n" +
          "                      </Text>\n",
        ""
      )
      .replace(
        "                      <Text numberOfLines={1} style={styles.signalLabel}>\n" +
          "                        Why recommended\n" +
          "                      </Text>\n",
        ""
      ),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
  });

  assert.deepEqual(errors, [
    "PlaceCard must visibly label practical notes.",
    "PlaceCard must visibly label recommendation reasons as why recommended."
  ]);
});

test("rejects place details without accessible action labels", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace('          accessibilityLabel={`Get directions to ${displayPlaceName}`}\n', "")
      .replace('          accessibilityHint="Opens this place in maps."\n', "")
      .replace(
        "          accessibilityLabel={\n" +
          "            isSaved ? `Remove saved ${displayPlaceName}` : `Save ${displayPlaceName}`\n" +
          "          }\n" +
          "          accessibilityHint={\n" +
          "            isSaved\n" +
          "              ? \"Removes this place from your saved places.\"\n" +
          "              : \"Adds this place to your saved places.\"\n" +
          "          }\n",
        ""
      )
      .replace('          accessibilityLabel={`Share ${displayPlaceName}`}\n', "")
      .replace('          accessibilityHint="Opens the native share sheet."\n', "")
      .replace('            accessibilityLabel={`Add ${displayPlaceName} to custom list`}\n', "")
      .replace('            accessibilityHint="Saves this place to the named collection."\n', "")
      .replace('              accessibilityLabel={`Submit report for ${displayPlaceName}`}\n', "")
      .replace('              accessibilityHint="Sends this place correction report."\n', "")
      .replace('            accessibilityLabel={`Report inaccurate info for ${displayPlaceName}`}\n', "")
      .replace('            accessibilityHint="Opens the place correction report form."\n', "")
  });

  assert.deepEqual(errors, [
    "PlaceDetailsScreen directions action must expose bounded accessible labels.",
    "PlaceDetailsScreen save action must expose bounded accessible labels.",
    "PlaceDetailsScreen share action must expose bounded accessible labels.",
    "PlaceDetailsScreen custom-list action must expose bounded accessible labels.",
    "PlaceDetailsScreen submit-report action must expose bounded accessible labels.",
    "PlaceDetailsScreen report-open action must expose bounded accessible labels."
  ]);
});

test("rejects place details without accessible link and chip labels", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace('              accessibilityHint="Opens the photo attribution link."\n', "")
      .replace('              accessibilityLabel={`Open website for ${displayPlaceName}`}\n', "")
      .replace('              accessibilityHint="Opens this place\'s website."\n', "")
      .replace('              accessibilityLabel={`Call ${displayPlaceName} at ${displayPhoneNumber}`}\n', "")
      .replace('              accessibilityHint="Opens this phone number."\n', "")
      .replace('      accessibilityLabel={`Report reason: ${label}`}\n', "")
      .replace('      accessibilityHint="Selects this correction reason."\n', "")
      .replace(
        '      accessibilityLabel={`${selected ? "Remove from" : "Save to"} ${label}`}\n',
        ""
      )
      .replace('      accessibilityHint="Updates this place in your saved collections."\n', "")
      .replace('      accessibilityHint="Records your rating for this place."\n', "")
  });

  assert.deepEqual(errors, [
    "PlaceDetailsScreen photo-attribution links must expose accessible labels and hints.",
    "PlaceDetailsScreen website links must expose accessible labels and hints.",
    "PlaceDetailsScreen phone links must expose bounded accessible labels and hints.",
    "PlaceDetailsScreen report reason chips must expose accessible labels and hints.",
    "PlaceDetailsScreen collection chips must expose accessible labels and hints.",
    "PlaceDetailsScreen rating chips must expose accessible labels and hints."
  ]);
});

test("rejects saved places without accessible route and collection labels", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx"),
    savedPlacesScreen: sourceText("mobile/src/modules/saved/screens/SavedPlacesScreen.tsx")
      .replace("  const routeStopCount = routeResults.length;\n", "")
      .replace(
        "            accessibilityLabel={`Plan route for ${routeStopCount} saved ${\n" +
          "              routeStopCount === 1 ? \"place\" : \"places\"\n" +
          "            }`}\n",
        ""
      )
      .replace(
        '            accessibilityHint="Shows walking and transit route options."\n',
        ""
      )
      .replace(
        "  const accessibilityLabel = `${label} collection, ${count} ${savedPlaceCountLabel(count)}`;\n\n",
        ""
      )
      .replace("      accessibilityLabel={accessibilityLabel}\n", "")
      .replace('      accessibilityHint="Filters the saved places list."\n', "")
      .replace(
        'function savedPlaceCountLabel(count: number) {\n  return count === 1 ? "saved place" : "saved places";\n}\n\n',
        ""
      )
  });

  assert.deepEqual(errors, [
    "SavedPlacesScreen must derive a bounded route stop count for accessible labels.",
    "SavedPlacesScreen route action must expose bounded accessible labels.",
    "SavedPlacesScreen collection tabs must derive bounded accessible labels.",
    "SavedPlacesScreen collection tabs must expose accessible filter labels.",
    "SavedPlacesScreen collection tab counts must use bounded singular and plural labels."
  ]);
});

test("rejects discovery maps without accessible selected preview links", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx")
      .replace('            accessibilityRole="link"\n', "")
      .replace(
        '            accessibilityLabel={`Open details for ${formatTextSnippet(selected.name) || "Place"}`}\n',
        ""
      )
      .replace(
        '            accessibilityHint="Shows place details, actions, and reporting options."\n',
        ""
      ),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
  });

  assert.deepEqual(errors, [
    "DiscoveryMap selected previews must expose bounded accessible link labels."
  ]);
});

test("rejects mobile route-local place detail body text rendering", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
      .replace("const displaySummary = formatTextSnippet(detail.summary);\n", "")
      .replace("const displayTouristAppeal = formatTextSnippet(detail.tourist_appeal);\n", "")
      .replace(
        "  const displayBestTimeToVisit = formatTextSnippet(detail.best_time_to_visit);\n",
        ""
      )
      .replace(
        "  const displayPracticalNotes = detail.practical_notes\n" +
          "    .map(formatTextSnippet)\n" +
          "    .filter((note): note is string => Boolean(note));\n",
        ""
      )
      .replace(
        "  const displayAccessibilityNotes = formatTextSnippet(detail.accessibility_notes);\n",
        ""
      )
      .replace("  const displayPhoneNumber = formatTextSnippet(detail.phone_number);\n", "")
      .replace('<Section title="Overview" text={displaySummary} />', '<Section title="Overview" text={detail.summary} />')
      .replace(
        '<Section title="Why tourists like it" text={displayTouristAppeal} />',
        '<Section title="Why tourists like it" text={detail.tourist_appeal} />'
      )
      .replace(
        '<Fact label="Best time" value={displayBestTimeToVisit} />',
        '<Fact label="Best time" value={detail.best_time_to_visit} />'
      )
      .replace("displayPracticalNotes.length > 0", "detail.practical_notes.length > 0")
      .replace("displayPracticalNotes.map((note, index) => (", "detail.practical_notes.map((note) => (")
      .replace(
        '<Section title="Accessibility" text={displayAccessibilityNotes} />',
        '<Section title="Accessibility" text={detail.accessibility_notes} />'
      )
      .replace("detail.phone_number && displayPhoneNumber", "detail.phone_number")
      .replace(
        "<Text numberOfLines={1} style={styles.contactLink}>\n" +
          "                {displayPhoneNumber}\n" +
          "              </Text>",
        '<Text style={styles.contactLink}>{detail.phone_number}</Text>'
      )
      .replace("      <Text numberOfLines={6} style={styles.sectionText}>", "      <Text style={styles.sectionText}>")
      .replaceAll(
        "\n      .map(formatTextSnippet)\n      .filter((line): line is string => Boolean(line))",
        ""
      )
      .replace("openingHours.map((line, index) => (", "openingHours.map((line) => (")
      .replace('key={`${index}-${line}`} numberOfLines={2}', "key={line}")
  });

  assert.deepEqual(errors, [
    "PlaceDetailsScreen must not render raw place detail body text.",
    "PlaceDetailsScreen must not render raw best-time text.",
    "PlaceDetailsScreen must not render raw practical notes.",
    "PlaceDetailsScreen must not render raw phone numbers.",
    "PlaceDetailsScreen must format overview text through the shared text snippet formatter.",
    "PlaceDetailsScreen must format tourist-appeal text through the shared text snippet formatter.",
    "PlaceDetailsScreen must format best-time text through the shared text snippet formatter.",
    "PlaceDetailsScreen must format practical notes through the shared text snippet formatter.",
    "PlaceDetailsScreen must format accessibility text through the shared text snippet formatter.",
    "PlaceDetailsScreen must format phone-number labels through the shared text snippet formatter.",
    "PlaceDetailsScreen must render formatted overview text.",
    "PlaceDetailsScreen must render formatted tourist-appeal text.",
    "PlaceDetailsScreen must render formatted best-time text.",
    "PlaceDetailsScreen must render bounded formatted practical notes.",
    "PlaceDetailsScreen must render formatted accessibility text.",
    "PlaceDetailsScreen must render bounded formatted phone-number labels.",
    "PlaceDetailsScreen must bound rendered section body lines.",
    "PlaceDetailsScreen must format opening-hour lines before rendering.",
    "PlaceDetailsScreen must render bounded opening-hour lines with stable duplicate-safe keys."
  ]);
});

test("rejects discovery maps that keep stale selected previews", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx")
      .replace(
        "  const mapPlaces = useMemo(() => places.filter(validMapPoint), [places]);\n",
        ""
      )
      .replace(
        "  useEffect(() => {\n" +
          "    if (!selected) {\n" +
          "      return;\n" +
          "    }\n" +
          "    if (!validMapPoint(coordinates)) {\n" +
          "      setSelected(null);\n" +
          "      return;\n" +
          "    }\n" +
          "    if (!mapPlaces.some((place) => place.place_id === selected.place_id)) {\n" +
          "      setSelected(null);\n" +
          "    }\n" +
          "  }, [coordinates, mapPlaces, selected]);\n\n",
        ""
      )
      .replace("        {mapPlaces.map((place) => {", "        {places.filter(validMapPoint).map((place) => {"),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
  });

  assert.deepEqual(errors, [
    "DiscoveryMap must memoize valid map places before rendering markers.",
    "DiscoveryMap must clear stale selected previews when the map result set changes."
  ]);
});

test("rejects discovery maps that do not reset region after location changes", () => {
  const errors = validateMobileFormatterUsageText({
    accountScreen: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    discoveryMap: sourceText("mobile/src/modules/discovery/components/DiscoveryMap.tsx")
      .replace(
        "  const mapRegion = useMemo(\n" +
          "    () => ({\n" +
          "      latitude: coordinates.latitude,\n" +
          "      longitude: coordinates.longitude,\n" +
          "      latitudeDelta: 0.035,\n" +
          "      longitudeDelta: 0.035\n" +
          "    }),\n" +
          "    [coordinates.latitude, coordinates.longitude]\n" +
          "  );\n" +
          "  const mapRegionKey = useMemo(\n" +
          "    () => mapRegionKeyForCoordinates(coordinates),\n" +
          "    [coordinates.latitude, coordinates.longitude]\n" +
          "  );\n\n",
        ""
      )
      .replace("        key={mapRegionKey}\n", "")
      .replace(
        "        initialRegion={mapRegion}",
        "        initialRegion={{\n" +
          "          latitude: coordinates.latitude,\n" +
          "          longitude: coordinates.longitude,\n" +
          "          latitudeDelta: 0.035,\n" +
          "          longitudeDelta: 0.035\n" +
          "        }}"
      )
      .replace(
        "\nfunction mapRegionKeyForCoordinates(coordinates: Coordinates) {\n" +
          "  if (!validMapPoint(coordinates)) {\n" +
          "    return \"invalid\";\n" +
          "  }\n" +
          "  return `${coordinates.latitude.toFixed(5)}:${coordinates.longitude.toFixed(5)}`;\n" +
          "}\n",
        "\n"
      ),
    placeCard: sourceText("mobile/src/modules/discovery/components/PlaceCard.tsx"),
    placeDetailsScreen: sourceText("mobile/src/modules/places/screens/PlaceDetailsScreen.tsx")
  });

  assert.deepEqual(errors, [
    "DiscoveryMap must memoize its map region from the active coordinates.",
    "DiscoveryMap must derive a stable map remount key from the active coordinates.",
    "DiscoveryMap must reset the native map initial region when coordinates change.",
    "DiscoveryMap must build map remount keys only from valid rounded coordinates."
  ]);
});

test("rejects weakened mobile category-label schema bounds", () => {
  const errors = validateMobileCategoryLabelSchemaText(
    sourceText("mobile/src/modules/discovery/discovery.schemas.ts")
      .replace("const maxCategoryLabelLength = 80;", "const maxCategoryLabelLength = 800;")
      .replace(
        "category_labels: categoryLabelsSchema",
        "category_labels: z.array(z.string()).max(maxPlaceCategories)"
      )
      .replace("value.trim()", "value")
      .replace("if (!stripped) {\n      continue;\n    }\n", "")
      .replace("stripped.length > maxItemLength", "false")
      .replace("const dedupeKey = stripped.toLowerCase();", "const dedupeKey = stripped;"),
    "Discovery"
  );

  assert.deepEqual(errors, [
    "Discovery category labels must keep item length bounds.",
    "Discovery schemas must use the shared category-label boundary.",
    "Discovery string-list normalization must trim, drop blanks, bound items, and deduplicate."
  ]);
});

test("rejects weakened mobile discovery external URL schemas", () => {
  const errors = validateMobilePublicUrlSchemaText(
    sourceText("mobile/src/modules/discovery/discovery.schemas.ts")
      .replace("const publicHttpUrlSchema = httpUrlSchema.refine((value) => isPublicHttpUrl(value));\n", "")
      .replace(
        "photo_attribution_uri: publicHttpUrlSchema.nullable().default(null)",
        "photo_attribution_uri: httpUrlSchema.nullable().default(null)"
      )
      .replace(
        /function isPublicHttpUrl\(value: string\)[\s\S]*?\n(?=function discoveryCoordinateSchema)/,
        ""
      ),
    "Discovery"
  );

  assert.deepEqual(errors, [
    "Discovery schemas must define a public-host HTTP(S) boundary for external links.",
    "Discovery schemas must reject credentialed, localhost, private-host, and malformed-DNS external links.",
    "Discovery schemas must keep API photo URLs local-capable while requiring public attribution links."
  ]);
});

test("rejects weakened mobile auth external URL schemas", () => {
  const errors = validateMobilePublicUrlSchemaText(
    sourceText("mobile/src/modules/auth/auth.schemas.ts")
      .replace("const publicHttpUrlSchema = httpUrlSchema.refine((value) => isPublicHttpUrl(value));\n", "")
      .replace("avatar_url: publicHttpUrlSchema.nullable(),", "avatar_url: httpUrlSchema.nullable(),")
      .replace(
        /function isPublicHttpUrl\(value: string\)[\s\S]*?\n(?=export type User)/,
        ""
      ),
    "Auth"
  );

  assert.deepEqual(errors, [
    "Auth schemas must define a public-host HTTP(S) boundary for external links.",
    "Auth schemas must reject credentialed, localhost, private-host, and malformed-DNS external links.",
    "Auth schemas must validate avatar URLs as public external links."
  ]);
});

test("rejects weakened mobile place-detail external URL schemas", () => {
  const errors = validateMobilePublicUrlSchemaText(
    sourceText("mobile/src/modules/places/places.schemas.ts")
      .replace("const publicHttpUrlSchema = httpUrlSchema.refine((value) => isPublicHttpUrl(value));\n", "")
      .replace(
        "attribution_uri: publicHttpUrlSchema.nullable().default(null)",
        "attribution_uri: httpUrlSchema.nullable().default(null)"
      )
      .replace("website_uri: publicHttpUrlSchema.nullable(),", "website_uri: httpUrlSchema.nullable(),")
      .replace(
        /function isPublicHttpUrl\(value: string\)[\s\S]*?\n(?=function normalizedWeekdayLines)/,
        ""
      ),
    "Place detail"
  );

  assert.deepEqual(errors, [
    "Place detail schemas must define a public-host HTTP(S) boundary for external links.",
    "Place detail schemas must reject credentialed, localhost, private-host, and malformed-DNS external links.",
    "Place detail photo schemas must keep API photo URLs local-capable while requiring public attribution links.",
    "Place detail schemas must validate website URLs as public external links."
  ]);
});

test("rejects weakened mobile opening-hours schema normalization", () => {
  const errors = validateMobileOpeningHoursSchemaText(
    sourceText("mobile/src/modules/places/places.schemas.ts")
      .replace("const maxOpeningHourLines = 7;", "const maxOpeningHourLines = 70;")
      .replace("const maxOpeningHourLineLength = 160;", "const maxOpeningHourLineLength = 1600;")
      .replace("const controlTextPattern = /[\\u0000-\\u001F\\u007F]+/g;\n", "")
      .replace("const whitespaceTextPattern = /\\s+/g;\n", "")
      .replace(
        "      .replace(controlTextPattern, \" \")\n      .replace(whitespaceTextPattern, \" \")\n",
        ""
      )
      .replace("normalizedWeekdayLines(value.weekday_text)", "[]")
  );

  assert.deepEqual(errors, [
    "Place detail opening hours must keep weekday line count bounded.",
    "Place detail opening hours must keep weekday line length bounded.",
    "Place detail opening hours must normalize control characters.",
    "Place detail opening hours must normalize repeated whitespace.",
    "Place detail opening hours must trim, normalize, drop blanks, and bound weekday lines.",
    "Place detail opening hours must normalize current and legacy weekday text."
  ]);
});

test("rejects weakened rating formatting bounds", () => {
  const errors = validateFormatRatingText(
    sourceText("mobile/src/shared/utils/formatRating.ts")
      .replace("const MAX_REVIEW_COUNT_DISPLAY = 999_999_999;\n\n", "")
      .replace("maximumFractionDigits: 0,", "maximumFractionDigits: 2,")
      .replace("!Number.isFinite(rating) ||\n    ", "")
      .replace("rating > 5", "false")
      .replace("const ratingLabel = rating.toFixed(1);", "")
      .replace("!Number.isSafeInteger(reviewCount) ||\n    ", "")
      .replace("reviewCount > MAX_REVIEW_COUNT_DISPLAY", "false")
      .replace(
        "return `${ratingLabel} (${reviewCountFormatter.format(reviewCount)})`;",
        "return `${rating.toFixed(1)} (${reviewCount.toLocaleString()})`;"
      )
  );

  assert.deepEqual(errors, [
    "Rating formatter must keep displayed review counts bounded.",
    "Rating formatter must render deterministic grouped review counts.",
    "Rating formatter must reject missing, non-finite, non-positive, and out-of-range ratings.",
    "Rating formatter must derive the rating label once before review-count formatting.",
    "Rating formatter must ignore missing, unsafe, non-integer, and non-positive review counts.",
    "Rating formatter must cap oversized review counts.",
    "Rating formatter must render valid rating and review-count values consistently."
  ]);
});

test("rejects weakened price-level formatting bounds", () => {
  const errors = validateFormatPriceLevelText(
    sourceText("mobile/src/shared/utils/formatPriceLevel.ts")
      .replace("const MAX_PRICE_LEVEL_LENGTH = 80;", "const MAX_PRICE_LEVEL_LENGTH = 800;")
      .replace("!trimmed || trimmed.length > MAX_PRICE_LEVEL_LENGTH", "false")
      .replace(".replace(/^PRICE_LEVEL_/i, \"\")\n    ", "")
      .replace(".replace(/[^a-z0-9]+/gi, \" \")", ".replace(/_/g, \" \")")
      .replace("if (!normalized) {\n    return \"\";\n  }\n", "")
      .replace(".toLowerCase()\n    ", "")
  );

  assert.deepEqual(errors, [
    "Price-level formatter must keep provider price labels length-bounded.",
    "Price-level formatter must return blank for missing or oversized values.",
    "Price-level formatter must strip provider prefixes and sanitize separators.",
    "Price-level formatter must return blank when sanitization removes all display text.",
    "Price-level formatter must render title-cased display labels."
  ]);
});

test("rejects weakened visit-duration formatting bounds", () => {
  const errors = validateFormatVisitDurationText(
    sourceText("mobile/src/shared/utils/formatVisitDuration.ts")
      .replace("const MIN_VISIT_DURATION_MINUTES = 10;", "const MIN_VISIT_DURATION_MINUTES = 1;")
      .replace("const MAX_VISIT_DURATION_MINUTES = 480;", "const MAX_VISIT_DURATION_MINUTES = 1440;")
      .replace("!Number.isFinite(minutes) ||\n    ", "")
      .replace("!Number.isInteger(minutes) ||\n    ", "")
      .replace("minutes < MIN_VISIT_DURATION_MINUTES ||\n    ", "")
      .replace("minutes > MAX_VISIT_DURATION_MINUTES", "false")
      .replace("return `${minutes} min visit`;", "return `${minutes} minutes`;")
      .replace("const hours = Math.floor(minutes / 60);", "const hours = minutes / 60;")
      .replace("const remainingMinutes = minutes % 60;", "const remainingMinutes = 0;")
      .replace("return `${hours} hr visit`;", "return `${hours} hr 0 min visit`;")
      .replace(
        "return `${hours} hr ${remainingMinutes} min visit`;",
        "return `${minutes} min visit`;"
      )
  );

  assert.deepEqual(errors, [
    "Visit-duration formatter must keep schema-aligned duration bounds.",
    "Visit-duration formatter must return blank for missing, non-finite, non-integer, and out-of-range durations.",
    "Visit-duration formatter must render sub-hour visits as minutes.",
    "Visit-duration formatter must derive hours and remaining minutes deterministically.",
    "Visit-duration formatter must render whole-hour visits without zero minutes.",
    "Visit-duration formatter must render mixed hour and minute visits."
  ]);
});

test("validates mobile UI formatters from a root directory", () => {
  assert.deepEqual(validateMobileUiFormatters({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-mobile-formatters-"));
  for (const relativePath of [
    "mobile/src/modules/auth/screens/AccountScreen.tsx",
    "mobile/src/modules/auth/auth.schemas.ts",
    "mobile/src/modules/discovery/discovery.schemas.ts",
    "mobile/src/modules/discovery/components/DiscoveryFilters.tsx",
    "mobile/src/modules/discovery/components/DiscoveryMap.tsx",
    "mobile/src/modules/discovery/screens/DiscoveryScreen.tsx",
    "mobile/src/modules/discovery/components/PlaceCard.tsx",
    "mobile/src/modules/places/places.schemas.ts",
    "mobile/src/modules/places/screens/PlaceDetailsScreen.tsx",
    "mobile/src/modules/saved/screens/SavedPlacesScreen.tsx",
    "mobile/src/modules/preferences/screens/PreferencesScreen.tsx",
    "mobile/src/shared/ui/Button.tsx",
    "mobile/src/shared/ui/EmptyState.tsx",
    "mobile/src/shared/utils/formatDisplayLabel.ts",
    "mobile/src/shared/utils/formatDistance.ts",
    "mobile/src/shared/utils/formatPriceLevel.ts",
    "mobile/src/shared/utils/formatRating.ts",
    "mobile/src/shared/utils/formatTextSnippet.ts",
    "mobile/src/shared/utils/formatVisitDuration.ts"
  ]) {
    writeFixture(root, relativePath, sourceText(relativePath));
  }
  return root;
}

function writeFixture(root, relativePath, text) {
  const path = join(root, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function sourceText(relativePath) {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}
