#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateMobileUiFormatters({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`mobile_ui_formatter_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("mobile_ui_formatters_ok");
}

export function validateMobileUiFormatters({ root }) {
  const files = {
    accountScreen: resolve(
      root,
      "mobile",
      "src",
      "modules",
      "auth",
      "screens",
      "AccountScreen.tsx"
    ),
    authSchemas: resolve(root, "mobile", "src", "modules", "auth", "auth.schemas.ts"),
    discoverySchemas: resolve(root, "mobile", "src", "modules", "discovery", "discovery.schemas.ts"),
    discoveryFilters: resolve(
      root,
      "mobile",
      "src",
      "modules",
      "discovery",
      "components",
      "DiscoveryFilters.tsx"
    ),
    discoveryMap: resolve(root, "mobile", "src", "modules", "discovery", "components", "DiscoveryMap.tsx"),
    discoveryScreen: resolve(
      root,
      "mobile",
      "src",
      "modules",
      "discovery",
      "screens",
      "DiscoveryScreen.tsx"
    ),
    placeCard: resolve(root, "mobile", "src", "modules", "discovery", "components", "PlaceCard.tsx"),
    placeSchemas: resolve(root, "mobile", "src", "modules", "places", "places.schemas.ts"),
    placeDetailsScreen: resolve(
      root,
      "mobile",
      "src",
      "modules",
      "places",
      "screens",
      "PlaceDetailsScreen.tsx"
    ),
    savedPlacesScreen: resolve(
      root,
      "mobile",
      "src",
      "modules",
      "saved",
      "screens",
      "SavedPlacesScreen.tsx"
    ),
    preferencesScreen: resolve(
      root,
      "mobile",
      "src",
      "modules",
      "preferences",
      "screens",
      "PreferencesScreen.tsx"
    ),
    sharedButton: resolve(root, "mobile", "src", "shared", "ui", "Button.tsx"),
    sharedEmptyState: resolve(root, "mobile", "src", "shared", "ui", "EmptyState.tsx"),
    formatDisplayLabel: resolve(
      root,
      "mobile",
      "src",
      "shared",
      "utils",
      "formatDisplayLabel.ts"
    ),
    formatDistance: resolve(root, "mobile", "src", "shared", "utils", "formatDistance.ts"),
    formatPriceLevel: resolve(root, "mobile", "src", "shared", "utils", "formatPriceLevel.ts"),
    formatRating: resolve(root, "mobile", "src", "shared", "utils", "formatRating.ts"),
    formatTextSnippet: resolve(root, "mobile", "src", "shared", "utils", "formatTextSnippet.ts"),
    formatVisitDuration: resolve(
      root,
      "mobile",
      "src",
      "shared",
      "utils",
      "formatVisitDuration.ts"
    )
  };
  const labels = {
    accountScreen: "mobile/src/modules/auth/screens/AccountScreen.tsx",
    authSchemas: "mobile/src/modules/auth/auth.schemas.ts",
    discoverySchemas: "mobile/src/modules/discovery/discovery.schemas.ts",
    discoveryFilters: "mobile/src/modules/discovery/components/DiscoveryFilters.tsx",
    discoveryMap: "mobile/src/modules/discovery/components/DiscoveryMap.tsx",
    discoveryScreen: "mobile/src/modules/discovery/screens/DiscoveryScreen.tsx",
    placeCard: "mobile/src/modules/discovery/components/PlaceCard.tsx",
    placeSchemas: "mobile/src/modules/places/places.schemas.ts",
    placeDetailsScreen: "mobile/src/modules/places/screens/PlaceDetailsScreen.tsx",
    savedPlacesScreen: "mobile/src/modules/saved/screens/SavedPlacesScreen.tsx",
    preferencesScreen: "mobile/src/modules/preferences/screens/PreferencesScreen.tsx",
    sharedButton: "mobile/src/shared/ui/Button.tsx",
    sharedEmptyState: "mobile/src/shared/ui/EmptyState.tsx",
    formatDisplayLabel: "mobile/src/shared/utils/formatDisplayLabel.ts",
    formatDistance: "mobile/src/shared/utils/formatDistance.ts",
    formatPriceLevel: "mobile/src/shared/utils/formatPriceLevel.ts",
    formatRating: "mobile/src/shared/utils/formatRating.ts",
    formatTextSnippet: "mobile/src/shared/utils/formatTextSnippet.ts",
    formatVisitDuration: "mobile/src/shared/utils/formatVisitDuration.ts"
  };
  const errors = [];

  for (const [key, path] of Object.entries(files)) {
    if (!existsSync(path)) {
      errors.push(`${labels[key]} is required.`);
    }
  }
  if (errors.length > 0) {
    return errors;
  }

  return [
    ...validateMobileCategoryLabelSchemaText(
      readFileSync(files.discoverySchemas, "utf8"),
      "Discovery"
    ),
    ...validateMobileCategoryLabelSchemaText(
      readFileSync(files.placeSchemas, "utf8"),
      "Place detail"
    ),
    ...validateMobilePublicUrlSchemaText(readFileSync(files.authSchemas, "utf8"), "Auth"),
    ...validateMobilePublicUrlSchemaText(
      readFileSync(files.discoverySchemas, "utf8"),
      "Discovery"
    ),
    ...validateMobilePublicUrlSchemaText(
      readFileSync(files.placeSchemas, "utf8"),
      "Place detail"
    ),
    ...validateMobileOpeningHoursSchemaText(readFileSync(files.placeSchemas, "utf8")),
    ...validateFormatDisplayLabelText(readFileSync(files.formatDisplayLabel, "utf8")),
    ...validateFormatDistanceText(readFileSync(files.formatDistance, "utf8")),
    ...validateFormatPriceLevelText(readFileSync(files.formatPriceLevel, "utf8")),
    ...validateFormatRatingText(readFileSync(files.formatRating, "utf8")),
    ...validateFormatTextSnippetText(readFileSync(files.formatTextSnippet, "utf8")),
    ...validateFormatVisitDurationText(readFileSync(files.formatVisitDuration, "utf8")),
    ...validateMobileChipLabelBoundsText({
      discoveryFilters: readFileSync(files.discoveryFilters, "utf8"),
      discoveryScreen: readFileSync(files.discoveryScreen, "utf8"),
      preferencesScreen: readFileSync(files.preferencesScreen, "utf8")
    }),
    ...validateMobileDiscoveryActionAccessibilityText(readFileSync(files.discoveryScreen, "utf8")),
    ...validateMobilePreferenceInputBoundsText(readFileSync(files.preferencesScreen, "utf8")),
    ...validateMobileManualLocationInputBoundsText(readFileSync(files.discoveryScreen, "utf8")),
    ...validateMobileSavedCollectionInputBoundsText(readFileSync(files.placeDetailsScreen, "utf8")),
    ...validateMobileAuthInputBoundsText(readFileSync(files.accountScreen, "utf8")),
    ...validateMobileAccountPreferenceActionAccessibilityText({
      accountScreen: readFileSync(files.accountScreen, "utf8"),
      preferencesScreen: readFileSync(files.preferencesScreen, "utf8")
    }),
    ...validateMobileSharedUiTextBoundsText({
      sharedButton: readFileSync(files.sharedButton, "utf8"),
      sharedEmptyState: readFileSync(files.sharedEmptyState, "utf8")
    }),
    ...validateMobileScreenTextBoundsText({
      accountScreen: readFileSync(files.accountScreen, "utf8"),
      discoveryScreen: readFileSync(files.discoveryScreen, "utf8")
    }),
    ...validateMobileFormatterUsageText({
      accountScreen: readFileSync(files.accountScreen, "utf8"),
      discoveryMap: readFileSync(files.discoveryMap, "utf8"),
      placeCard: readFileSync(files.placeCard, "utf8"),
      placeDetailsScreen: readFileSync(files.placeDetailsScreen, "utf8"),
      savedPlacesScreen: readFileSync(files.savedPlacesScreen, "utf8")
    })
  ];
}

export function validateMobileScreenTextBoundsText({ accountScreen, discoveryScreen }) {
  const errors = [];

  requireAllPatterns(errors, accountScreen, [
    [
      /<Text\s+numberOfLines=\{3\}\s+style=\{styles\.error\}>[\s\S]*\{error\}/,
      "AccountScreen must line-bound inline error text."
    ]
  ]);

  requireAllPatterns(errors, discoveryScreen, [
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{styles\.subtitle\}>[\s\S]*\{displayLocationLabel\}/,
      "DiscoveryScreen must line-bound the active location subtitle."
    ]
  ]);

  return errors;
}

export function validateMobileManualLocationInputBoundsText(discoveryScreen) {
  const errors = [];

  requireAllPatterns(errors, discoveryScreen, [
    [
      /import\s+\{[\s\S]*MAX_MANUAL_LOCATION_QUERY_LENGTH[\s\S]*geocodeLocation[\s\S]*requestCurrentLocation[\s\S]*\}\s+from\s+["']@\/modules\/location\/location\.permissions["']/,
      "DiscoveryScreen must import the shared manual-location query bound."
    ],
    [
      /onChangeText=\{\(value\)\s*=>\s*setCityQuery\(boundedManualLocationQuery\(value\)\)\}/,
      "DiscoveryScreen must cap manual location input before storing state."
    ],
    [
      /maxLength=\{MAX_MANUAL_LOCATION_QUERY_LENGTH\}/,
      "DiscoveryScreen manual location input must declare the shared UI maxLength."
    ],
    [
      /<TextInput[\s\S]*accessibilityLabel=["']Search location input["'][\s\S]*accessibilityHint=["']Enter a city, address, or landmark for recommendations\.["'][\s\S]*value=\{cityQuery\}/,
      "DiscoveryScreen manual location input must expose an accessible label and hint."
    ],
    [
      /function\s+boundedManualLocationQuery\(value:\s*string\)[\s\S]*return\s+value\.slice\(0,\s*MAX_MANUAL_LOCATION_QUERY_LENGTH\)/,
      "DiscoveryScreen must bound manual location draft text with the shared limit."
    ]
  ]);

  return errors;
}

export function validateMobileAuthInputBoundsText(accountScreen) {
  const errors = [];

  requireAllPatterns(errors, accountScreen, [
    [
      /import\s+\{[\s\S]*AUTH_DISPLAY_NAME_MAX_LENGTH,[\s\S]*AUTH_EMAIL_MAX_LENGTH,[\s\S]*AUTH_PASSWORD_MAX_LENGTH,[\s\S]*loginAccount,[\s\S]*registerAccount[\s\S]*\}\s+from\s+["']\.\.\/auth\.api["']/,
      "AccountScreen must import schema-owned auth input bounds."
    ],
    [
      /onChangeText=\{\(value\)\s*=>\s*setEmail\(boundedAuthInputValue\(value,\s*AUTH_EMAIL_MAX_LENGTH\)\)\}[\s\S]*maxLength=\{AUTH_EMAIL_MAX_LENGTH\}/,
      "AccountScreen must cap email input before storing state."
    ],
    [
      /<TextInput[\s\S]*accessibilityLabel=["']Email address["'][\s\S]*accessibilityHint=["']Enter the email address for this account\.["'][\s\S]*value=\{email\}/,
      "AccountScreen email input must expose an accessible label and hint."
    ],
    [
      /onChangeText=\{\(value\)\s*=>\s*setDisplayName\(boundedAuthInputValue\(value,\s*AUTH_DISPLAY_NAME_MAX_LENGTH\)\)\s*\}[\s\S]*maxLength=\{AUTH_DISPLAY_NAME_MAX_LENGTH\}/,
      "AccountScreen must cap display-name input before storing state."
    ],
    [
      /<TextInput[\s\S]*accessibilityLabel=["']Display name["'][\s\S]*accessibilityHint=["']Enter the display name for new account registration\.["'][\s\S]*value=\{displayName\}/,
      "AccountScreen display-name input must expose an accessible label and hint."
    ],
    [
      /onChangeText=\{\(value\)\s*=>\s*setPassword\(boundedAuthInputValue\(value,\s*AUTH_PASSWORD_MAX_LENGTH\)\)\s*\}[\s\S]*maxLength=\{AUTH_PASSWORD_MAX_LENGTH\}/,
      "AccountScreen must cap password input before storing state."
    ],
    [
      /<TextInput[\s\S]*accessibilityLabel=["']Password["'][\s\S]*accessibilityHint=["']Enter the password for this account\.["'][\s\S]*value=\{password\}/,
      "AccountScreen password input must expose an accessible label and hint."
    ],
    [
      /function\s+boundedAuthInputValue\(value:\s*string,\s*maxLength:\s*number\)[\s\S]*return\s+value\.slice\(0,\s*maxLength\)/,
      "AccountScreen must bound auth draft text with shared limits."
    ]
  ]);

  return errors;
}

export function validateMobileSavedCollectionInputBoundsText(placeDetailsScreen) {
  const errors = [];

  requireAllPatterns(errors, placeDetailsScreen, [
    [
      /import\s+\{[\s\S]*collectionNameMaxLength,[\s\S]*normalizeCollectionName[\s\S]*\}\s+from\s+["']@\/modules\/saved\/collectionNames["']/,
      "PlaceDetailsScreen must import saved collection-name bounds and normalization."
    ],
    [
      /onChangeText=\{\(value\)\s*=>\s*setCustomCollectionName\(boundedCollectionInputValue\(value\)\)\}[\s\S]*maxLength=\{collectionNameMaxLength\}/,
      "PlaceDetailsScreen must cap custom collection input before storing state."
    ],
    [
      /<TextInput[\s\S]*accessibilityLabel=\{`Custom collection name for \$\{displayPlaceName\}`\}[\s\S]*accessibilityHint=["']Enter a collection name for saving this place\.["'][\s\S]*value=\{customCollectionName\}/,
      "PlaceDetailsScreen custom collection input must expose a bounded accessible label and hint."
    ],
    [
      /const\s+collectionName\s*=\s*normalizeCollectionName\(customCollectionName\)[\s\S]*if\s*\(!collectionName\)[\s\S]*Collection required[\s\S]*savePlace\.mutate\([\s\S]*collectionName/,
      "PlaceDetailsScreen must normalize custom collection names before saving."
    ],
    [
      /function\s+boundedCollectionInputValue\(value:\s*string\)[\s\S]*return\s+value\.slice\(0,\s*collectionNameMaxLength\)/,
      "PlaceDetailsScreen must bound custom collection draft text with the shared limit."
    ]
  ]);

  return errors;
}

export function validateMobileAccountPreferenceActionAccessibilityText({
  accountScreen,
  preferencesScreen
}) {
  const errors = [];

  requireAllPatterns(errors, accountScreen, [
    [
      /label=\{busy\s*\?\s*["']Working["']\s*:\s*["']Sign in["']\}[\s\S]*accessibilityLabel=\{busy\s*\?\s*["']Signing in["']\s*:\s*["']Sign in["']\}[\s\S]*accessibilityHint=["']Signs in with the entered email and password\.["']/,
      "AccountScreen sign-in action must expose an accessible label and hint."
    ],
    [
      /label=["']Create account["'][\s\S]*accessibilityLabel=["']Create account["'][\s\S]*accessibilityHint=["']Creates an account with the entered email, display name, and password\.["']/,
      "AccountScreen registration action must expose an accessible label and hint."
    ],
    [
      /label=["']Use guest mode["'][\s\S]*accessibilityLabel=["']Use guest mode["'][\s\S]*accessibilityHint=["']Clears this session and continues as a guest\.["']/,
      "AccountScreen guest action must expose an accessible label and hint."
    ],
    [
      /label=["']Delete account data["'][\s\S]*accessibilityLabel=["']Delete account data["'][\s\S]*accessibilityHint=["']Opens a confirmation before deleting this account data\.["']/,
      "AccountScreen delete-data action must expose an accessible label and hint."
    ]
  ]);

  requireAllPatterns(errors, preferencesScreen, [
    [
      /label=\{update\.isPending\s*\?\s*["']Saving["']\s*:\s*["']Save preferences["']\}[\s\S]*accessibilityLabel=\{update\.isPending\s*\?\s*["']Saving preferences["']\s*:\s*["']Save preferences["']\}[\s\S]*accessibilityHint=["']Saves your travel preferences\.["']/,
      "PreferencesScreen save action must expose an accessible label and hint."
    ],
    [
      /label=\{deletingAccountData\s*\?\s*["']Deleting["']\s*:\s*["']Delete account data["']\}[\s\S]*accessibilityLabel=\{deletingAccountData\s*\?\s*["']Deleting account data["']\s*:\s*["']Delete account data["']\}[\s\S]*accessibilityHint=["']Opens a confirmation before deleting this account data\.["']/,
      "PreferencesScreen delete-data action must expose an accessible label and hint."
    ]
  ]);

  return errors;
}

export function validateMobileSharedUiTextBoundsText({ sharedButton, sharedEmptyState }) {
  const errors = [];

  requireAllPatterns(errors, sharedButton, [
    [
      /accessibilityLabel\?:\s*string;[\s\S]*accessibilityHint\?:\s*string;/,
      "Shared mobile buttons must accept optional accessibility labels and hints."
    ],
    [
      /<Pressable[\s\S]*accessibilityHint=\{accessibilityHint\}[\s\S]*accessibilityLabel=\{accessibilityLabel\}[\s\S]*accessibilityRole=["']button["']/,
      "Shared mobile buttons must pass optional accessibility labels and hints to Pressable."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{\[styles\.label,\s*variant\s*!==\s*["']primary["']\s+&&\s+styles\.darkLabel\]\}>[\s\S]*\{label\}/,
      "Shared mobile buttons must line-bound labels."
    ]
  ]);

  requireAllPatterns(errors, sharedEmptyState, [
    [
      /<Text\s+numberOfLines=\{2\}\s+style=\{styles\.title\}>[\s\S]*\{title\}/,
      "Shared mobile empty-state titles must line-bound text."
    ],
    [
      /<Text\s+numberOfLines=\{3\}\s+style=\{styles\.detail\}>[\s\S]*\{detail\}/,
      "Shared mobile empty-state details must line-bound text."
    ]
  ]);

  return errors;
}

export function validateMobileChipLabelBoundsText({
  discoveryFilters,
  discoveryScreen,
  preferencesScreen
}) {
  const errors = [];
  const requiredDiscoverySmartFilterLabels = [
    "Open now",
    "Free",
    "Walkable",
    "Top rated",
    "Hidden gems",
    "Food",
    "Culture",
    "Views/photos",
    "Nightlife",
    "Family",
    "Rainy day",
    "Romantic",
    "Short visit"
  ];

  requireAllPatterns(errors, discoveryFilters, [
    [
      /accessibilityLabel=\{formatRadiusAccessibilityLabel\(option\)\}[\s\S]*accessibilityHint=["']Updates the recommendation search radius\.["']/,
      "Discovery radius chips must expose accessible labels and hints."
    ],
    [
      /accessibilityLabel=\{`\$\{selected\s*\?\s*["']Remove["']\s*:\s*["']Apply["']\} \$\{option\.label\} filter`\}[\s\S]*accessibilityHint=["']Updates the recommendation filters\.["']/,
      "Discovery filter chips must expose accessible labels and hints."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{\[styles\.label,\s*selected\s+&&\s+styles\.selectedLabel\]\}>[\s\S]*formatRadiusLabel\(option\)/,
      "Discovery filter chips must line-bound radius labels."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{\[styles\.label,\s*selected\s+&&\s+styles\.selectedLabel\]\}>[\s\S]*\{option\.label\}/,
      "Discovery filter chips must line-bound option labels."
    ],
    [
      /function\s+formatRadiusLabel\(radiusMeters:\s*number\)[\s\S]*radiusMeters\s*===\s*1000[\s\S]*return\s+["']Near me["'][\s\S]*return\s+formatDistanceRadius\(radiusMeters\)/,
      "Discovery radius chips must expose the 1 km search as Near me."
    ],
    [
      /function\s+formatRadiusAccessibilityLabel\(radiusMeters:\s*number\)[\s\S]*radiusMeters\s*===\s*1000[\s\S]*Search near me within \$\{formatDistanceRadius\(radiusMeters\)\}[\s\S]*Search within \$\{formatDistanceRadius\(radiusMeters\)\}/,
      "Discovery near-me radius chips must keep distance in accessible labels."
    ]
  ]);
  for (const label of requiredDiscoverySmartFilterLabels) {
    if (!discoveryFilters.includes(`label: "${label}"`)) {
      errors.push(`Discovery smart filters must include ${label}.`);
    }
  }

  requireAllPatterns(errors, discoveryScreen, [
    [
      /accessibilityLabel=\{`\$\{selected\s*\?\s*["']Remove["']\s*:\s*["']Select["']\} \$\{label\}`\}[\s\S]*accessibilityHint=["']Updates your travel style preferences\.["']/,
      "Discovery onboarding preference chips must expose accessible labels and hints."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{\[\s*styles\.preferenceChipLabel,[\s\S]*selected\s+&&\s+styles\.preferenceChipLabelSelected\s*\]\}\s*>\s*\{label\}/,
      "Discovery onboarding preference chips must line-bound labels."
    ]
  ]);

  requireAllPatterns(errors, preferencesScreen, [
    [
      /accessibilityLabel=\{`\$\{selected\s*\?\s*["']Remove["']\s*:\s*["']Select["']\} \$\{label\}`\}[\s\S]*accessibilityHint=["']Updates your saved travel preferences\.["']/,
      "Preferences screen chips must expose accessible labels and hints."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{\[styles\.chipLabel,\s*selected\s+&&\s+styles\.selectedLabel\]\}>[\s\S]*\{label\}/,
      "Preferences screen chips must line-bound labels."
    ]
  ]);

  return errors;
}

export function validateMobileDiscoveryActionAccessibilityText(discoveryScreen) {
  const errors = [];

  requireAllPatterns(errors, discoveryScreen, [
    [
      /label=\{locationRequesting\s*\?\s*["']Locating["']\s*:\s*["']Use current location["']\}[\s\S]*accessibilityLabel=\{[\s\S]*locationRequesting\s*\?\s*["']Finding current location["']\s*:\s*["']Use current location["'][\s\S]*\}[\s\S]*accessibilityHint=["']Requests location permission for nearby recommendations\.["']/,
      "DiscoveryScreen current-location action must expose an accessible label and hint."
    ],
    [
      /label=\{manualSearchSubmitting\s*\?\s*["']Searching["']\s*:\s*["']Search["']\}[\s\S]*accessibilityLabel=\{manualSearchSubmitting\s*\?\s*["']Searching location["']\s*:\s*["']Search location["']\}[\s\S]*accessibilityHint=["']Searches recommendations near the entered city or address\.["']/,
      "DiscoveryScreen manual-location action must expose an accessible label and hint."
    ],
    [
      /label=\{showMap\s*\?\s*["']List["']\s*:\s*["']Map["']\}[\s\S]*accessibilityLabel=\{showMap\s*\?\s*["']Show recommendation list["']\s*:\s*["']Show recommendation map["']\}[\s\S]*accessibilityHint=["']Switches between map and list results\.["']/,
      "DiscoveryScreen map-toggle action must expose an accessible label and hint."
    ],
    [
      /label=\{saving\s*\?\s*["']Saving["']\s*:\s*["']Save["']\}[\s\S]*accessibilityLabel=\{saving\s*\?\s*["']Saving travel style["']\s*:\s*["']Save travel style["']\}[\s\S]*accessibilityHint=["']Saves these onboarding preferences\.["']/,
      "DiscoveryScreen onboarding save action must expose an accessible label and hint."
    ],
    [
      /label=["']Not now["'][\s\S]*accessibilityLabel=["']Dismiss travel style setup["'][\s\S]*accessibilityHint=["']Skips preference setup for now\.["']/,
      "DiscoveryScreen onboarding dismiss action must expose an accessible label and hint."
    ]
  ]);

  return errors;
}

export function validateMobilePreferenceInputBoundsText(preferencesScreen) {
  const errors = [];

  requireAllPatterns(errors, preferencesScreen, [
    [
      /import\s+\{[\s\S]*maxAccessibilityValueLength,[\s\S]*maxAvoidedCategories,[\s\S]*maxFoodRestrictions,[\s\S]*maxFreeFormPreferenceLength,[\s\S]*\}\s+from\s+["']\.\.\/preferences\.schemas["']/,
      "PreferencesScreen must import schema-owned preference input bounds."
    ],
    [
      /const\s+foodRestrictionsInputMaxLength\s*=\s*commaListInputMaxLength\(maxFoodRestrictions\);[\s\S]*const\s+avoidedCategoriesInputMaxLength\s*=\s*commaListInputMaxLength\(maxAvoidedCategories\);/,
      "PreferencesScreen must derive comma-list input lengths from schema item limits."
    ],
    [
      /value=\{draft\.food_restrictions\.join\(["'],\s["']\)\}[\s\S]*food_restrictions:\s*splitCommaList\(value,\s*maxFoodRestrictions\)[\s\S]*maxLength=\{foodRestrictionsInputMaxLength\}/,
      "PreferencesScreen must normalize and cap food restriction draft input."
    ],
    [
      /<TextInput[\s\S]*accessibilityLabel=["']Food restrictions["'][\s\S]*accessibilityHint=["']Enter comma-separated food restrictions for recommendations\.["'][\s\S]*value=\{draft\.food_restrictions\.join\(["'],\s["']\)\}/,
      "PreferencesScreen food-restrictions input must expose an accessible label and hint."
    ],
    [
      /value=\{draft\.avoided_categories\.join\(["'],\s["']\)\}[\s\S]*avoided_categories:\s*splitCommaList\(value,\s*maxAvoidedCategories\)[\s\S]*maxLength=\{avoidedCategoriesInputMaxLength\}/,
      "PreferencesScreen must normalize and cap avoided category draft input."
    ],
    [
      /<TextInput[\s\S]*accessibilityLabel=["']Avoided categories["'][\s\S]*accessibilityHint=["']Enter comma-separated categories to avoid\.["'][\s\S]*value=\{draft\.avoided_categories\.join\(["'],\s["']\)\}/,
      "PreferencesScreen avoided-categories input must expose an accessible label and hint."
    ],
    [
      /value=\{draft\.accessibility_needs\.notes\s*\?\?\s*["']["']\}[\s\S]*accessibility_needs:\s*\{[\s\S]*\.\.\.draft\.accessibility_needs,[\s\S]*notes:\s*boundedAccessibilityNote\(value\)[\s\S]*\}[\s\S]*maxLength=\{maxAccessibilityValueLength\}/,
      "PreferencesScreen must cap accessibility note input text."
    ],
    [
      /<TextInput[\s\S]*accessibilityLabel=["']Accessibility needs["'][\s\S]*accessibilityHint=["']Enter accessibility needs to consider in recommendations\.["'][\s\S]*value=\{draft\.accessibility_needs\.notes\s*\?\?\s*["']["']\}/,
      "PreferencesScreen accessibility-needs input must expose an accessible label and hint."
    ],
    [
      /function\s+commaListInputMaxLength\(maxItems:\s*number\)[\s\S]*return\s+maxItems\s*\*\s*maxFreeFormPreferenceLength\s*\+\s*Math\.max\(0,\s*maxItems\s*-\s*1\)\s*\*\s*2/,
      "PreferencesScreen must compute comma-list bounds from schema item length and separators."
    ],
    [
      /function\s+splitCommaList\(value:\s*string,\s*maxItems:\s*number\)[\s\S]*const\s+normalized:\s*string\[\]\s*=\s*\[\][\s\S]*const\s+seen\s*=\s*new\s+Set<string>\(\)[\s\S]*item\.trim\(\)\.slice\(0,\s*maxFreeFormPreferenceLength\)\.trim\(\)[\s\S]*const\s+dedupeKey\s*=\s*bounded\.toLowerCase\(\)[\s\S]*seen\.has\(dedupeKey\)[\s\S]*normalized\.push\(bounded\)[\s\S]*normalized\.length\s*>=\s*maxItems[\s\S]*break/,
      "PreferencesScreen must trim, item-bound, dedupe, and count-bound comma-list draft values."
    ],
    [
      /function\s+boundedAccessibilityNote\(value:\s*string\)[\s\S]*return\s+value\.slice\(0,\s*maxAccessibilityValueLength\)/,
      "PreferencesScreen must bound accessibility draft text with the shared limit."
    ]
  ]);

  return errors;
}

export function validateMobileFormatterUsageText({
  accountScreen,
  discoveryMap,
  placeCard,
  placeDetailsScreen,
  savedPlacesScreen = ""
}) {
  const errors = [];

  if (
    /\{\s*user\??\.auth_provider\s*\}/.test(accountScreen) ||
    /displayAuthProvider\s*=\s*user\??\.auth_provider\b/.test(accountScreen)
  ) {
    errors.push("AccountScreen must not render raw auth provider values.");
  }
  if (
    /\{\s*user\??\.(?:email|display_name)\b/.test(accountScreen) ||
    /displayAccountIdentity\s*=\s*user\??\.(?:email|display_name)\b/.test(accountScreen)
  ) {
    errors.push("AccountScreen must not render raw account identity values.");
  }
  if (/title=\{place\.name\}/.test(discoveryMap)) {
    errors.push("DiscoveryMap must not pass raw place names to native map markers.");
  }
  if (/description=\{place\.reason\s*\?\?\s*undefined\}/.test(discoveryMap)) {
    errors.push("DiscoveryMap must not pass raw recommendation reasons to native map markers.");
  }
  if (/\{\s*place\.name\s*\}/.test(placeCard)) {
    errors.push("PlaceCard must not render raw place names.");
  }
  if (/\{\s*place\.photo_attribution\s*\}/.test(placeCard)) {
    errors.push("PlaceCard must not render raw photo attributions.");
  }
  if (/\{\s*place\.summary\s*\}/.test(placeCard)) {
    errors.push("PlaceCard must not render raw summaries.");
  }
  if (/\{\s*place\.practical_note\s*\}/.test(placeCard)) {
    errors.push("PlaceCard must not render raw practical notes.");
  }
  if (/\{\s*place\.reason\s*\}/.test(placeCard)) {
    errors.push("PlaceCard must not render raw recommendation reasons.");
  }
  if (/\{\s*detail\.name\s*\}/.test(placeDetailsScreen)) {
    errors.push("PlaceDetailsScreen must not render raw place names in the header.");
  }
  if (/\{\s*detail\.address\s*\}/.test(placeDetailsScreen)) {
    errors.push("PlaceDetailsScreen must not render raw place addresses in the header.");
  }
  if (/\{\s*heroPhoto\.attribution\s*\}/.test(placeDetailsScreen)) {
    errors.push("PlaceDetailsScreen must not render raw hero photo attributions.");
  }
  if (/\{\s*nearby\.name\s*\}/.test(placeDetailsScreen)) {
    errors.push("PlaceDetailsScreen must not render raw nearby place names.");
  }
  if (/sharePlace\(detail\.name,\s*directionsUrl,\s*normalizedPlaceId\)/.test(placeDetailsScreen)) {
    errors.push("PlaceDetailsScreen must not share raw place names.");
  }
  if (
    /<Section\s+title=["']Overview["']\s+text=\{detail\.summary\}/.test(placeDetailsScreen) ||
    /<Section\s+title=["']Why tourists like it["']\s+text=\{detail\.tourist_appeal\}/.test(placeDetailsScreen) ||
    /<Section\s+title=["']Accessibility["']\s+text=\{detail\.accessibility_notes\}/.test(placeDetailsScreen)
  ) {
    errors.push("PlaceDetailsScreen must not render raw place detail body text.");
  }
  if (/value=\{detail\.best_time_to_visit\}/.test(placeDetailsScreen)) {
    errors.push("PlaceDetailsScreen must not render raw best-time text.");
  }
  if (/detail\.practical_notes\.map\(\(note\)/.test(placeDetailsScreen)) {
    errors.push("PlaceDetailsScreen must not render raw practical notes.");
  }
  if (/\{\s*detail\.phone_number\s*\}/.test(placeDetailsScreen)) {
    errors.push("PlaceDetailsScreen must not render raw phone numbers.");
  }

  requireAllPatterns(errors, accountScreen, [
    [
      /import\s+\{\s*formatDisplayLabel\s*\}\s+from\s+["']@\/shared\/utils\/formatDisplayLabel["']/,
      "AccountScreen must import the shared display-label formatter."
    ],
    [
      /import\s+\{\s*formatTextSnippet\s*\}\s+from\s+["']@\/shared\/utils\/formatTextSnippet["']/,
      "AccountScreen must import the shared text snippet formatter."
    ],
    [
      /const\s+displayAccountIdentity\s*=[\s\S]*formatTextSnippet\(user\?\.display_name\)[\s\S]*formatTextSnippet\(user\?\.email\)[\s\S]*["']Guest traveler["']/,
      "AccountScreen must format account identity through the shared text snippet formatter."
    ],
    [
      /const\s+displayAuthProvider\s*=\s*formatDisplayLabel\(user\?\.auth_provider\)\s*\|\|\s*["']Account["']/,
      "AccountScreen must format auth provider labels through the shared formatter."
    ],
    [
      /<Text\s+numberOfLines=\{2\}\s+style=\{styles\.currentValue\}>[\s\S]*\{displayAccountIdentity\}/,
      "AccountScreen must bound rendered account identity lines."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{styles\.currentMeta\}>[\s\S]*\{displayAuthProvider\}/,
      "AccountScreen must bound rendered auth provider lines."
    ]
  ]);

  requireAllPatterns(errors, discoveryMap, [
    [
      /import\s+\{\s*formatTextSnippet\s*\}\s+from\s+["']@\/shared\/utils\/formatTextSnippet["']/,
      "DiscoveryMap must import the shared text snippet formatter."
    ],
    [
      /import\s+\{\s*formatDisplayLabel\s*\}\s+from\s+["']@\/shared\/utils\/formatDisplayLabel["']/,
      "DiscoveryMap must import the shared display-label formatter for category groups."
    ],
    [
      /const\s+otherMapCategoryGroup:\s*MapCategoryGroup\s*=\s*\{[\s\S]*key:\s*["']other["'][\s\S]*label:\s*["']Other["'][\s\S]*color:\s*["']#111827["'][\s\S]*categories:\s*\[\][\s\S]*\}/,
      "DiscoveryMap must keep an explicit fallback category group for uncategorized pins."
    ],
    [
      /const\s+mapCategoryGroups:\s*readonly\s+MapCategoryGroup\[\]\s*=\s*\[[\s\S]*key:\s*["']food["'][\s\S]*key:\s*["']culture["'][\s\S]*key:\s*["']nature["'][\s\S]*key:\s*["']views_photos["'][\s\S]*key:\s*["']hidden_gems["'][\s\S]*key:\s*["']shopping["'][\s\S]*key:\s*["']family["'][\s\S]*key:\s*["']rainy_day["'][\s\S]*key:\s*["']romantic["'][\s\S]*key:\s*["']nightlife["'][\s\S]*otherMapCategoryGroup[\s\S]*\]/,
      "DiscoveryMap must define stable tourist category groups for color-coded pins."
    ],
    [
      /const\s+mapPlaces\s*=\s*useMemo\(\(\)\s*=>\s*places\.filter\(validMapPoint\),\s*\[places\]\)/,
      "DiscoveryMap must memoize valid map places before rendering markers."
    ],
    [
      /const\s+visibleCategoryGroups\s*=\s*useMemo\(\(\)\s*=>\s*\{[\s\S]*new\s+Set\([\s\S]*mapPlaces\.map\(\(place\)\s*=>\s*categoryGroupFor\(place\.category_labels\[0\]\)\.key\)[\s\S]*mapCategoryGroups\.filter\(\(group\)\s*=>\s*groupKeys\.has\(group\.key\)\)[\s\S]*\},\s*\[mapPlaces\]\)/,
      "DiscoveryMap must derive visible category groups from valid rendered map places."
    ],
    [
      /const\s+mapRegion\s*=\s*useMemo\(\s*\(\)\s*=>\s*\(\{[\s\S]*latitude:\s*coordinates\.latitude[\s\S]*longitude:\s*coordinates\.longitude[\s\S]*latitudeDelta:\s*0\.035[\s\S]*longitudeDelta:\s*0\.035[\s\S]*\}\),\s*\[coordinates\.latitude,\s*coordinates\.longitude\]\s*\)/,
      "DiscoveryMap must memoize its map region from the active coordinates."
    ],
    [
      /const\s+mapRegionKey\s*=\s*useMemo\([\s\S]*mapRegionKeyForCoordinates\(coordinates\)[\s\S]*\[coordinates\.latitude,\s*coordinates\.longitude\][\s\S]*\)/,
      "DiscoveryMap must derive a stable map remount key from the active coordinates."
    ],
    [
      /<ClusteredMapView[\s\S]*key=\{mapRegionKey\}[\s\S]*initialRegion=\{mapRegion\}/,
      "DiscoveryMap must reset the native map initial region when coordinates change."
    ],
    [
      /useEffect\(\(\)\s*=>\s*\{[\s\S]*if\s*\(!selected\)[\s\S]*validMapPoint\(coordinates\)[\s\S]*setSelected\(null\)[\s\S]*mapPlaces\.some\(\(place\)\s*=>\s*place\.place_id\s*===\s*selected\.place_id\)[\s\S]*setSelected\(null\)[\s\S]*\},\s*\[coordinates,\s*mapPlaces,\s*selected\]\)/,
      "DiscoveryMap must clear stale selected previews when the map result set changes."
    ],
    [
      /const\s+markerTitle\s*=\s*formatTextSnippet\(place\.name\)\s*\|\|\s*["']Place["']/,
      "DiscoveryMap must format marker titles through the shared text snippet formatter."
    ],
    [
      /const\s+markerDescription\s*=\s*formatTextSnippet\(place\.reason\)/,
      "DiscoveryMap must format marker descriptions through the shared text snippet formatter."
    ],
    [
      /const\s+markerCategoryLabel\s*=[\s\S]*formatDisplayLabel\(categoryGroupFor\(place\.category_labels\[0\]\)\.label\)[\s\S]*otherMapCategoryGroup\.label/,
      "DiscoveryMap must derive bounded category labels for marker accessibility."
    ],
    [
      /title=["']Current location["'][\s\S]*accessibilityLabel=["']Current location["']/,
      "DiscoveryMap current-location markers must expose accessible labels."
    ],
    [
      /accessibilityLabel=\{`Show \$\{markerCategoryLabel\} recommendation preview for \$\{markerTitle\}`\}[\s\S]*accessibilityHint=["']Selects this place on the map\.["']/,
      "DiscoveryMap place markers must expose bounded accessible preview labels."
    ],
    [
      /visibleCategoryGroups\.length\s*>\s*0[\s\S]*<View[\s\S]*accessible[\s\S]*accessibilityLabel=["']Map category groups["'][\s\S]*visibleCategoryGroups\.map\(\(group\)\s*=>[\s\S]*style=\{\[styles\.legendSwatch,\s*\{\s*backgroundColor:\s*group\.color\s*\}\]\}[\s\S]*<Text\s+numberOfLines=\{1\}\s+style=\{styles\.legendLabel\}>[\s\S]*formatDisplayLabel\(group\.label\)\s*\|\|\s*group\.label/,
      "DiscoveryMap must render a line-bounded visible category legend for color-coded pins."
    ],
    [
      /formatTextSnippet\(selected\.name\)\s*\|\|\s*["']Place["']/,
      "DiscoveryMap must format selected preview titles through the shared text snippet formatter."
    ],
    [
      /formatTextSnippet\(selected\.reason\s*\?\?\s*selected\.category_labels\.join\(["'],\s["']\)\)/,
      "DiscoveryMap must format selected preview descriptions through the shared text snippet formatter."
    ],
    [
      /<Pressable[\s\S]*accessibilityRole=["']link["'][\s\S]*accessibilityLabel=\{`Open details for \$\{formatTextSnippet\(selected\.name\)\s*\|\|\s*["']Place["']\}`\}[\s\S]*accessibilityHint=["']Shows place details, actions, and reporting options\.["']/,
      "DiscoveryMap selected previews must expose bounded accessible link labels."
    ],
    [
      /function\s+mapRegionKeyForCoordinates\(coordinates:\s*Coordinates\)[\s\S]*if\s*\(!validMapPoint\(coordinates\)\)[\s\S]*return\s+["']invalid["'][\s\S]*coordinates\.latitude\.toFixed\(5\)[\s\S]*coordinates\.longitude\.toFixed\(5\)/,
      "DiscoveryMap must build map remount keys only from valid rounded coordinates."
    ],
    [
      /function\s+pinColor\(category:\s*string\s*\|\s*undefined\)[\s\S]*return\s+categoryGroupFor\(category\)\.color/,
      "DiscoveryMap marker colors must come from the shared category grouping helper."
    ],
    [
      /function\s+categoryGroupFor\(category:\s*string\s*\|\s*undefined\)[\s\S]*const\s+normalizedCategory\s*=\s*normalizedMapCategory\(category\)[\s\S]*return\s+otherMapCategoryGroup[\s\S]*mapCategoryGroups\.find\(\(group\)\s*=>\s*group\.categories\.includes\(normalizedCategory\)\)[\s\S]*otherMapCategoryGroup/,
      "DiscoveryMap must assign marker category groups from slug-normalized categories."
    ],
    [
      /function\s+normalizedMapCategory\(category:\s*string\s*\|\s*undefined\)[\s\S]*category[\s\S]*\.trim\(\)[\s\S]*\.toLowerCase\(\)[\s\S]*\.replace\(\s*\/\[\^a-z0-9\]\+\/g,\s*["_']_["_']\s*\)[\s\S]*\.replace\(\s*\/\^_\+\|_\+\$\/g,\s*["']["']\s*\)[\s\S]*\.replace\(\s*\/_\+\/g,\s*["_']_["_']\s*\)[\s\S]*\?\?\s*["']["']/,
      "DiscoveryMap must slug-normalize marker categories before grouping."
    ]
  ]);

  requireAllPatterns(errors, placeCard, [
    [
      /import\s+\{\s*formatTextSnippet\s*\}\s+from\s+["']@\/shared\/utils\/formatTextSnippet["']/,
      "PlaceCard must import the shared text snippet formatter."
    ],
    [
      /const\s+displayPlaceName\s*=\s*formatTextSnippet\(place\.name\)\s*\|\|\s*["']Place["']/,
      "PlaceCard must format place names through the shared text snippet formatter."
    ],
    [
      /const\s+displayPhotoAttribution\s*=\s*formatTextSnippet\(place\.photo_attribution\)/,
      "PlaceCard must format photo attributions through the shared text snippet formatter."
    ],
    [
      /const\s+photoAttributionUri\s*=\s*place\.photo_attribution_uri/,
      "PlaceCard must read photo-attribution URIs from the parsed API schema."
    ],
    [
      /const\s+displaySummary\s*=\s*formatTextSnippet\(place\.summary\)/,
      "PlaceCard must format summaries through the shared text snippet formatter."
    ],
    [
      /const\s+displayPracticalNote\s*=\s*formatTextSnippet\(place\.practical_note\)/,
      "PlaceCard must format practical notes through the shared text snippet formatter."
    ],
    [
      /const\s+displayReason\s*=\s*formatTextSnippet\(place\.reason\)/,
      "PlaceCard must format recommendation reasons through the shared text snippet formatter."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{styles\.signalLabel\}>\s*Practical note\s*<\/Text>/,
      "PlaceCard must visibly label practical notes."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{styles\.signalLabel\}>\s*Why recommended\s*<\/Text>/,
      "PlaceCard must visibly label recommendation reasons as why recommended."
    ],
    [
      /<Pressable[\s\S]*accessibilityRole=["']link["'][\s\S]*accessibilityLabel=\{`Open details for \$\{displayPlaceName\}`\}[\s\S]*accessibilityHint=["']Shows place details, actions, and reporting options\.["']/,
      "PlaceCard must expose bounded accessible details link labels."
    ],
    [
      /accessibilityLabel=\{`Get directions to \$\{displayPlaceName\}`\}[\s\S]*accessibilityHint=["']Opens this place in maps\.["']/,
      "PlaceCard directions action must expose bounded accessible labels."
    ],
    [
      /accessibilityLabel=\{`Hide \$\{displayPlaceName\}`\}[\s\S]*accessibilityHint=["']Removes this recommendation from the current list\.["']/,
      "PlaceCard skip action must expose bounded accessible labels."
    ],
    [
      /accessibilityLabel=\{\s*saved\s*\?\s*`Remove saved \$\{displayPlaceName\}`\s*:\s*`Save \$\{displayPlaceName\}`\s*\}[\s\S]*accessibilityHint=\{\s*saved\s*\?\s*["']Removes this place from your saved places\.["']\s*:\s*["']Adds this place to your saved places\.["']\s*\}/,
      "PlaceCard save action must expose bounded accessible labels."
    ],
    [
      /numberOfLines=\{1\}[\s\S]*\{displayPhotoAttribution\}/,
      "PlaceCard must bound rendered photo-attribution lines."
    ],
    [
      /openPhotoAttributionUrl\(photoAttributionUri\)/,
      "PlaceCard must open photo-attribution URIs through a safe URL helper."
    ],
    [
      /<Text\s+numberOfLines=\{2\}\s+style=\{styles\.name\}>\s*\{displayPlaceName\}\s*<\/Text>/,
      "PlaceCard must bound rendered place-name lines."
    ],
    [
      /numberOfLines=\{2\}[\s\S]*\{displaySummary\}/,
      "PlaceCard must bound rendered summary lines."
    ],
    [
      /numberOfLines=\{2\}[\s\S]*\{displayPracticalNote\}/,
      "PlaceCard must bound rendered practical-note lines."
    ],
    [
      /numberOfLines=\{2\}[\s\S]*\{displayReason\}/,
      "PlaceCard must bound rendered recommendation-reason lines."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{styles\.rating\}>[\s\S]*formatRating\(place\.rating,\s*place\.review_count\)/,
      "PlaceCard must line-bound rating labels."
    ],
    [
      /visitDuration\s*\?\s*\([\s\S]*<Text\s+numberOfLines=\{1\}\s+style=\{styles\.fact\}>[\s\S]*\{visitDuration\}/,
      "PlaceCard must line-bound visit-duration fact labels."
    ],
    [
      /priceLevel\s*\?\s*\([\s\S]*<Text\s+numberOfLines=\{1\}\s+style=\{styles\.fact\}>[\s\S]*\{priceLevel\}/,
      "PlaceCard must line-bound price fact labels."
    ]
  ]);

  requireAllPatterns(errors, placeDetailsScreen, [
    [
      /import\s+\{\s*formatTextSnippet\s*\}\s+from\s+["']@\/shared\/utils\/formatTextSnippet["']/,
      "PlaceDetailsScreen must import the shared text snippet formatter."
    ],
    [
      /const\s+displayPlaceName\s*=\s*formatTextSnippet\(detail\.name\)\s*\|\|\s*["']Place["']/,
      "PlaceDetailsScreen must format header place names through the shared text snippet formatter."
    ],
    [
      /const\s+displayAddress\s*=\s*formatTextSnippet\(detail\.address\)/,
      "PlaceDetailsScreen must format header addresses through the shared text snippet formatter."
    ],
    [
      /const\s+displayHeroPhotoAttribution\s*=\s*formatTextSnippet\(heroPhoto\?\.attribution\)/,
      "PlaceDetailsScreen must format hero photo attributions through the shared text snippet formatter."
    ],
    [
      /const\s+displaySummary\s*=\s*formatTextSnippet\(detail\.summary\)/,
      "PlaceDetailsScreen must format overview text through the shared text snippet formatter."
    ],
    [
      /const\s+displayTouristAppeal\s*=\s*formatTextSnippet\(detail\.tourist_appeal\)/,
      "PlaceDetailsScreen must format tourist-appeal text through the shared text snippet formatter."
    ],
    [
      /const\s+displayBestTimeToVisit\s*=\s*formatTextSnippet\(detail\.best_time_to_visit\)/,
      "PlaceDetailsScreen must format best-time text through the shared text snippet formatter."
    ],
    [
      /const\s+displayPracticalNotes\s*=\s*detail\.practical_notes[\s\S]*\.map\(formatTextSnippet\)[\s\S]*\.filter\(\(note\):\s*note\s+is\s+string\s*=>\s*Boolean\(note\)\)/,
      "PlaceDetailsScreen must format practical notes through the shared text snippet formatter."
    ],
    [
      /const\s+displayAccessibilityNotes\s*=\s*formatTextSnippet\(detail\.accessibility_notes\)/,
      "PlaceDetailsScreen must format accessibility text through the shared text snippet formatter."
    ],
    [
      /const\s+displayPhoneNumber\s*=\s*formatTextSnippet\(detail\.phone_number\)/,
      "PlaceDetailsScreen must format phone-number labels through the shared text snippet formatter."
    ],
    [
      /<Text\s+numberOfLines=\{3\}\s+style=\{styles\.name\}>\s*\{displayPlaceName\}\s*<\/Text>/,
      "PlaceDetailsScreen must bound rendered header place-name lines."
    ],
    [
      /numberOfLines=\{3\}[\s\S]*\{displayAddress\}/,
      "PlaceDetailsScreen must bound rendered header address lines."
    ],
    [
      /categoryLabels\.length\s*>\s*0[\s\S]*<Text\s+numberOfLines=\{2\}\s+style=\{styles\.categoryLine\}>[\s\S]*categoryLabels\.join\(["'],\s["']\)/,
      "PlaceDetailsScreen must line-bound header category labels."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{styles\.meta\}>[\s\S]*formatDistance\(detail\.distance_meters\)[\s\S]*openStatus\(detail\.is_open_now\)/,
      "PlaceDetailsScreen must line-bound header distance/status labels."
    ],
    [
      /<Text\s+numberOfLines=\{1\}\s+style=\{styles\.rating\}>[\s\S]*formatRating\(detail\.rating,\s*detail\.review_count\)/,
      "PlaceDetailsScreen must line-bound header rating labels."
    ],
    [
      /numberOfLines=\{1\}[\s\S]*\{displayHeroPhotoAttribution\}/,
      "PlaceDetailsScreen must bound rendered hero photo-attribution lines."
    ],
    [
      /accessibilityLabel=\{`Photo attribution: \$\{displayHeroPhotoAttribution\}`\}[\s\S]*accessibilityHint=["']Opens the photo attribution link\.["'][\s\S]*accessibilityRole=["']link["']/,
      "PlaceDetailsScreen photo-attribution links must expose accessible labels and hints."
    ],
    [
      /label=["']Directions["'][\s\S]*accessibilityLabel=\{`Get directions to \$\{displayPlaceName\}`\}[\s\S]*accessibilityHint=["']Opens this place in maps\.["']/,
      "PlaceDetailsScreen directions action must expose bounded accessible labels."
    ],
    [
      /label=\{isSaved\s*\?\s*["']Saved["']\s*:\s*["']Save["']\}[\s\S]*accessibilityLabel=\{\s*isSaved\s*\?\s*`Remove saved \$\{displayPlaceName\}`\s*:\s*`Save \$\{displayPlaceName\}`\s*\}[\s\S]*accessibilityHint=\{\s*isSaved\s*\?\s*["']Removes this place from your saved places\.["']\s*:\s*["']Adds this place to your saved places\.["']\s*\}/,
      "PlaceDetailsScreen save action must expose bounded accessible labels."
    ],
    [
      /label=["']Share["'][\s\S]*accessibilityLabel=\{`Share \$\{displayPlaceName\}`\}[\s\S]*accessibilityHint=["']Opens the native share sheet\.["']/,
      "PlaceDetailsScreen share action must expose bounded accessible labels."
    ],
    [
      /label=["']Add["'][\s\S]*accessibilityLabel=\{`Add \$\{displayPlaceName\} to custom list`\}[\s\S]*accessibilityHint=["']Saves this place to the named collection\.["']/,
      "PlaceDetailsScreen custom-list action must expose bounded accessible labels."
    ],
    [
      /<TextInput[\s\S]*accessibilityLabel=\{`Report description for \$\{displayPlaceName\}`\}[\s\S]*accessibilityHint=["']Describe what information needs correction\.["'][\s\S]*value=\{reportDescription\}/,
      "PlaceDetailsScreen report description input must expose a bounded accessible label and hint."
    ],
    [
      /label=\{reportSubmitting\s*\?\s*["']Submitting["']\s*:\s*["']Submit report["']\}[\s\S]*accessibilityLabel=\{`Submit report for \$\{displayPlaceName\}`\}[\s\S]*accessibilityHint=["']Sends this place correction report\.["']/,
      "PlaceDetailsScreen submit-report action must expose bounded accessible labels."
    ],
    [
      /label=["']Report inaccurate info["'][\s\S]*accessibilityLabel=\{`Report inaccurate info for \$\{displayPlaceName\}`\}[\s\S]*accessibilityHint=["']Opens the place correction report form\.["']/,
      "PlaceDetailsScreen report-open action must expose bounded accessible labels."
    ],
    [
      /openExternalUrl\([\s\S]*heroPhoto\.attribution_uri[\s\S]*["']Attribution unavailable["']/,
      "PlaceDetailsScreen must open hero photo-attribution URIs through the safe URL helper."
    ],
    [
      /formatTextSnippet\(nearby\.name\)\s*\|\|\s*["']Place["']/,
      "PlaceDetailsScreen must format nearby place names through the shared text snippet formatter."
    ],
    [
      /<Section\s+title=["']Overview["']\s+text=\{displaySummary\}/,
      "PlaceDetailsScreen must render formatted overview text."
    ],
    [
      /<Section\s+title=["']Why tourists like it["']\s+text=\{displayTouristAppeal\}/,
      "PlaceDetailsScreen must render formatted tourist-appeal text."
    ],
    [
      /<Fact\s+label=["']Best time["']\s+value=\{displayBestTimeToVisit\}/,
      "PlaceDetailsScreen must render formatted best-time text."
    ],
    [
      /displayPracticalNotes\.map\(\(note,\s*index\)\s*=>[\s\S]*numberOfLines=\{3\}[\s\S]*\{note\}/,
      "PlaceDetailsScreen must render bounded formatted practical notes."
    ],
    [
      /bestForLabels\.map\(\(item\)\s*=>[\s\S]*<Text\s+key=\{item\}\s+numberOfLines=\{1\}\s+style=\{styles\.tag\}>[\s\S]*\{item\}/,
      "PlaceDetailsScreen must line-bound best-for tag labels."
    ],
    [
      /<Section\s+title=["']Accessibility["']\s+text=\{displayAccessibilityNotes\}/,
      "PlaceDetailsScreen must render formatted accessibility text."
    ],
    [
      /detail\.phone_number\s*&&\s*displayPhoneNumber[\s\S]*<Text\s+numberOfLines=\{1\}\s+style=\{styles\.contactLink\}>[\s\S]*\{displayPhoneNumber\}/,
      "PlaceDetailsScreen must render bounded formatted phone-number labels."
    ],
    [
      /accessibilityLabel=\{`Open website for \$\{displayPlaceName\}`\}[\s\S]*accessibilityHint=["']Opens this place's website\.["'][\s\S]*accessibilityRole=["']link["']/,
      "PlaceDetailsScreen website links must expose accessible labels and hints."
    ],
    [
      /accessibilityLabel=\{`Call \$\{displayPlaceName\} at \$\{displayPhoneNumber\}`\}[\s\S]*accessibilityHint=["']Opens this phone number\.["'][\s\S]*accessibilityRole=["']link["']/,
      "PlaceDetailsScreen phone links must expose bounded accessible labels and hints."
    ],
    [
      /function\s+Section\([\s\S]*<Text\s+numberOfLines=\{6\}\s+style=\{styles\.sectionText\}>/,
      "PlaceDetailsScreen must bound rendered section body lines."
    ],
    [
      /function\s+Section\([\s\S]*<Text\s+numberOfLines=\{2\}\s+style=\{styles\.sectionTitle\}>[\s\S]*\{title\}/,
      "PlaceDetailsScreen must line-bound section titles."
    ],
    [
      /function\s+Fact\([\s\S]*<Text\s+numberOfLines=\{1\}\s+style=\{styles\.factLabel\}>[\s\S]*\{label\}[\s\S]*<Text\s+numberOfLines=\{2\}\s+style=\{styles\.factValue\}>[\s\S]*\{value\}/,
      "PlaceDetailsScreen must line-bound fact labels and values."
    ],
    [
      /function\s+ReportReasonChip\([\s\S]*<Text\s+numberOfLines=\{1\}[\s\S]*styles\.reportReasonLabel[\s\S]*\{label\}/,
      "PlaceDetailsScreen must line-bound report reason chip labels."
    ],
    [
      /function\s+ReportReasonChip\([\s\S]*accessibilityLabel=\{`Report reason: \$\{label\}`\}[\s\S]*accessibilityHint=["']Selects this correction reason\.["']/,
      "PlaceDetailsScreen report reason chips must expose accessible labels and hints."
    ],
    [
      /function\s+CollectionChip\([\s\S]*<Text\s+numberOfLines=\{1\}[\s\S]*styles\.collectionChipLabel[\s\S]*\{label\}/,
      "PlaceDetailsScreen must line-bound collection chip labels."
    ],
    [
      /function\s+CollectionChip\([\s\S]*accessibilityLabel=\{`\$\{selected\s*\?\s*["']Remove from["']\s*:\s*["']Save to["']\} \$\{label\}`\}[\s\S]*accessibilityHint=["']Updates this place in your saved collections\.["']/,
      "PlaceDetailsScreen collection chips must expose accessible labels and hints."
    ],
    [
      /function\s+RatingChip\([\s\S]*<Text\s+numberOfLines=\{1\}[\s\S]*styles\.ratingChipLabel[\s\S]*\{label\}/,
      "PlaceDetailsScreen must line-bound rating chip labels."
    ],
    [
      /accessibilityLabel=\{`Rate \$\{label\} out of 5`\}[\s\S]*accessibilityHint=["']Records your rating for this place\.["']/,
      "PlaceDetailsScreen rating chips must expose accessible labels and hints."
    ],
    [
      /function\s+openingHourLines\([\s\S]*\.map\(formatTextSnippet\)[\s\S]*\.filter\(\(line\):\s*line\s+is\s+string\s*=>\s*Boolean\(line\)\)/,
      "PlaceDetailsScreen must format opening-hour lines before rendering."
    ],
    [
      /openingHours\.map\(\(line,\s*index\)\s*=>[\s\S]*key=\{`\$\{index\}-\$\{line\}`\}[\s\S]*numberOfLines=\{2\}/,
      "PlaceDetailsScreen must render bounded opening-hour lines with stable duplicate-safe keys."
    ],
    [
      /sharePlace\(displayPlaceName,\s*directionsUrl,\s*normalizedPlaceId\)/,
      "PlaceDetailsScreen must share bounded place names."
    ]
  ]);

  if (savedPlacesScreen) {
    requireAllPatterns(errors, savedPlacesScreen, [
      [
        /const\s+routeStopCount\s*=\s*routeResults\.length/,
        "SavedPlacesScreen must derive a bounded route stop count for accessible labels."
      ],
      [
        /label=["']Plan route["'][\s\S]*accessibilityLabel=\{`Plan route for \$\{routeStopCount\} saved \$\{\s*routeStopCount === 1\s*\?\s*["']place["']\s*:\s*["']places["']\s*\}`\}[\s\S]*accessibilityHint=["']Shows walking and transit route options\.["']/,
        "SavedPlacesScreen route action must expose bounded accessible labels."
      ],
      [
        /const\s+accessibilityLabel\s*=\s*`\$\{label\} collection, \$\{count\} \$\{savedPlaceCountLabel\(count\)\}`/,
        "SavedPlacesScreen collection tabs must derive bounded accessible labels."
      ],
      [
        /<Pressable[\s\S]*accessibilityLabel=\{accessibilityLabel\}[\s\S]*accessibilityHint=["']Filters the saved places list\.["'][\s\S]*accessibilityRole=["']button["']/,
        "SavedPlacesScreen collection tabs must expose accessible filter labels."
      ],
      [
        /function\s+savedPlaceCountLabel\(count:\s*number\)[\s\S]*return\s+count === 1\s*\?\s*["']saved place["']\s*:\s*["']saved places["']/,
        "SavedPlacesScreen collection tab counts must use bounded singular and plural labels."
      ]
    ]);
  }

  return errors;
}

export function validateMobileCategoryLabelSchemaText(text, label) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+maxCategoryLabelLength\s*=\s*80\b/,
      `${label} category labels must keep item length bounds.`
    ],
    [
      /const\s+categoryLabelsSchema\s*=\s*z\s*\.\s*array\(z\.string\(\)\)[\s\S]*\.max\(maxPlaceCategories\)[\s\S]*normalizeStringList\(values,\s*ctx,\s*["']category_labels["'],\s*maxCategoryLabelLength,\s*true\)/,
      `${label} category labels must be normalized, deduplicated, and bounded.`
    ],
    [
      /category_labels:\s*categoryLabelsSchema/,
      `${label} schemas must use the shared category-label boundary.`
    ],
    [
      /function\s+normalizeStringList\([\s\S]*maxItemLength:\s*number[\s\S]*unique:\s*boolean[\s\S]*const\s+stripped\s*=\s*value\.trim\(\)[\s\S]*if\s*\(!stripped\)[\s\S]*continue[\s\S]*stripped\.length\s*>\s*maxItemLength[\s\S]*ctx\.addIssue[\s\S]*const\s+dedupeKey\s*=\s*stripped\.toLowerCase\(\)/,
      `${label} string-list normalization must trim, drop blanks, bound items, and deduplicate.`
    ]
  ]);

  return errors;
}

export function validateMobileOpeningHoursSchemaText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+maxOpeningHourLines\s*=\s*7\b/,
      "Place detail opening hours must keep weekday line count bounded."
    ],
    [
      /const\s+maxOpeningHourLineLength\s*=\s*160\b/,
      "Place detail opening hours must keep weekday line length bounded."
    ],
    [
      /const\s+controlTextPattern\s*=\s*\/\[\\u0000-\\u001F\\u007F\]\+\/g/,
      "Place detail opening hours must normalize control characters."
    ],
    [
      /const\s+whitespaceTextPattern\s*=\s*\/\\s\+\/g/,
      "Place detail opening hours must normalize repeated whitespace."
    ],
    [
      /function\s+normalizedWeekdayLines\([\s\S]*item\s*\.replace\(controlTextPattern,\s*["']\s["']\)\s*\.replace\(whitespaceTextPattern,\s*["']\s["']\)\s*\.trim\(\)[\s\S]*line\.length\s*>\s*maxOpeningHourLineLength[\s\S]*lines\.length\s*>=\s*maxOpeningHourLines/,
      "Place detail opening hours must trim, normalize, drop blanks, and bound weekday lines."
    ],
    [
      /const\s+primaryWeekdayLines\s*=\s*normalizedWeekdayLines\(value\.weekdayDescriptions\)[\s\S]*normalizedWeekdayLines\(value\.weekday_text\)/,
      "Place detail opening hours must normalize current and legacy weekday text."
    ]
  ]);

  return errors;
}

export function validateMobilePublicUrlSchemaText(text, label) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+publicHttpUrlSchema\s*=\s*httpUrlSchema\.refine\(\(value\)\s*=>\s*isPublicHttpUrl\(value\)\)/,
      `${label} schemas must define a public-host HTTP(S) boundary for external links.`
    ],
    [
      /function\s+isPublicHttpUrl\(value:\s*string\)[\s\S]*new\s+URL\(value\)[\s\S]*\[(?:["'])http:(?:["']),\s*(?:["'])https:(?:["'])\]\.includes\(parsed\.protocol\)[\s\S]*!parsed\.username[\s\S]*!parsed\.password[\s\S]*isPublicHostname\(parsed\.hostname\)[\s\S]*function\s+isPublicHostname\(hostname:\s*string\)[\s\S]*normalized\s*===\s*["']localhost["'][\s\S]*normalized\.endsWith\(["']\.localhost["']\)[\s\S]*isPrivateIpv4Address\(normalized\)[\s\S]*isPrivateIpv6Address\(normalized\)[\s\S]*isValidDnsHostname\(normalized\)/,
      `${label} schemas must reject credentialed, localhost, private-host, and malformed-DNS external links.`
    ]
  ]);

  if (label === "Discovery") {
    requireAllPatterns(errors, text, [
      [
        /placeSummarySchema[\s\S]*photo_url:\s*httpUrlSchema\.nullable\(\)[\s\S]*photo_attribution_uri:\s*publicHttpUrlSchema\.nullable\(\)\.default\(null\)/,
        "Discovery schemas must keep API photo URLs local-capable while requiring public attribution links."
      ]
    ]);
  }

  if (label === "Auth") {
    requireAllPatterns(errors, text, [
      [
        /userSchema[\s\S]*avatar_url:\s*publicHttpUrlSchema\.nullable\(\)/,
        "Auth schemas must validate avatar URLs as public external links."
      ]
    ]);
  }

  if (label === "Place detail") {
    requireAllPatterns(errors, text, [
      [
        /placePhotoSchema[\s\S]*url:\s*httpUrlSchema[\s\S]*attribution_uri:\s*publicHttpUrlSchema\.nullable\(\)\.default\(null\)/,
        "Place detail photo schemas must keep API photo URLs local-capable while requiring public attribution links."
      ],
      [
        /placeDetailSchema[\s\S]*website_uri:\s*publicHttpUrlSchema\.nullable\(\)/,
        "Place detail schemas must validate website URLs as public external links."
      ]
    ]);
  }

  return errors;
}

export function validateFormatDisplayLabelText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+MAX_DISPLAY_LABEL_LENGTH\s*=\s*80\b/,
      "Display-label formatter must keep labels length-bounded."
    ],
    [
      /export\s+function\s+formatDisplayLabel\(value:\s*string\s*\|\s*null\s*\|\s*undefined\):\s*string/,
      "Display-label formatter must keep a nullable string boundary."
    ],
    [
      /const\s+trimmed\s*=\s*value\?\.trim\(\)\s*\?\?\s*["'][\s\S]*!trimmed\s*\|\|\s*trimmed\.length\s*>\s*MAX_DISPLAY_LABEL_LENGTH[\s\S]*return\s+["']["']/,
      "Display-label formatter must return blank for missing or oversized values."
    ],
    [
      /\.replace\(\s*\/\[\^a-z0-9\]\+\/gi,\s*["']\s["']\s*\)[\s\S]*\.trim\(\)/,
      "Display-label formatter must sanitize non-alphanumeric separators."
    ],
    [
      /if\s*\(!normalized\)[\s\S]*return\s+["']["']/,
      "Display-label formatter must return blank when sanitization removes all display text."
    ],
    [
      /\.toLowerCase\(\)[\s\S]*\.replace\(\s*\/\\b\[a-z0-9\]\/g,\s*\(letter\)\s*=>\s*letter\.toUpperCase\(\)\s*\)/,
      "Display-label formatter must render title-cased display labels."
    ]
  ]);

  return errors;
}

export function validateFormatDistanceText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /export\s+function\s+formatDistance\(meters:\s*number\s*\|\s*null\s*\|\s*undefined\):\s*string/,
      "Distance formatter must keep a nullable numeric boundary."
    ],
    [
      /meters\s*===\s*null[\s\S]*meters\s*===\s*undefined[\s\S]*!Number\.isFinite\(meters\)[\s\S]*meters\s*<\s*0[\s\S]*return\s+["']["']/,
      "Distance formatter must return blank for missing, non-finite, and negative distances."
    ],
    [
      /if\s*\(meters\s*<\s*1000\)[\s\S]*return\s+`\$\{Math\.round\(meters\)\}\s*m`/,
      "Distance formatter must render sub-kilometer distances as rounded meters."
    ],
    [
      /return\s+`\$\{\(meters\s*\/\s*1000\)\.toFixed\(1\)\}\s*km`/,
      "Distance formatter must render kilometer distances to one decimal place."
    ]
  ]);

  return errors;
}

export function validateFormatPriceLevelText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+MAX_PRICE_LEVEL_LENGTH\s*=\s*80\b/,
      "Price-level formatter must keep provider price labels length-bounded."
    ],
    [
      /export\s+function\s+formatPriceLevel\(value:\s*string\s*\|\s*null\s*\|\s*undefined\):\s*string/,
      "Price-level formatter must keep a nullable string boundary."
    ],
    [
      /const\s+trimmed\s*=\s*value\?\.trim\(\)\s*\?\?\s*["'][\s\S]*!trimmed\s*\|\|\s*trimmed\.length\s*>\s*MAX_PRICE_LEVEL_LENGTH[\s\S]*return\s+["']["']/,
      "Price-level formatter must return blank for missing or oversized values."
    ],
    [
      /\.replace\(\s*\/\^PRICE_LEVEL_\/i,\s*["']["']\s*\)[\s\S]*\.replace\(\s*\/\[\^a-z0-9\]\+\/gi,\s*["']\s["']\s*\)[\s\S]*\.trim\(\)/,
      "Price-level formatter must strip provider prefixes and sanitize separators."
    ],
    [
      /if\s*\(!normalized\)[\s\S]*return\s+["']["']/,
      "Price-level formatter must return blank when sanitization removes all display text."
    ],
    [
      /\.toLowerCase\(\)[\s\S]*\.replace\(\s*\/\\b\[a-z0-9\]\/g,\s*\(letter\)\s*=>\s*letter\.toUpperCase\(\)\s*\)/,
      "Price-level formatter must render title-cased display labels."
    ]
  ]);

  return errors;
}

export function validateFormatRatingText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+MAX_REVIEW_COUNT_DISPLAY\s*=\s*999_999_999\b/,
      "Rating formatter must keep displayed review counts bounded."
    ],
    [
      /new\s+Intl\.NumberFormat\(\s*["']en-US["'][\s\S]*maximumFractionDigits:\s*0[\s\S]*useGrouping:\s*true/,
      "Rating formatter must render deterministic grouped review counts."
    ],
    [
      /export\s+function\s+formatRating\([\s\S]*rating:\s*number\s*\|\s*null\s*\|\s*undefined,[\s\S]*reviewCount:\s*number\s*\|\s*null\s*\|\s*undefined[\s\S]*\):\s*string/,
      "Rating formatter must keep nullable numeric rating and review-count boundaries."
    ],
    [
      /rating\s*===\s*null[\s\S]*rating\s*===\s*undefined[\s\S]*!Number\.isFinite\(rating\)[\s\S]*rating\s*<=\s*0[\s\S]*rating\s*>\s*5[\s\S]*return\s+["']No rating["']/,
      "Rating formatter must reject missing, non-finite, non-positive, and out-of-range ratings."
    ],
    [
      /const\s+ratingLabel\s*=\s*rating\.toFixed\(1\)/,
      "Rating formatter must derive the rating label once before review-count formatting."
    ],
    [
      /reviewCount\s*===\s*null[\s\S]*reviewCount\s*===\s*undefined[\s\S]*!Number\.isSafeInteger\(reviewCount\)[\s\S]*reviewCount\s*<=\s*0[\s\S]*return\s+ratingLabel/,
      "Rating formatter must ignore missing, unsafe, non-integer, and non-positive review counts."
    ],
    [
      /reviewCount\s*>\s*MAX_REVIEW_COUNT_DISPLAY[\s\S]*reviewCountFormatter\.format\(MAX_REVIEW_COUNT_DISPLAY\)[\s\S]*\+/,
      "Rating formatter must cap oversized review counts."
    ],
    [
      /return\s+`\$\{ratingLabel\}\s*\(\$\{reviewCountFormatter\.format\(reviewCount\)\}\)`/,
      "Rating formatter must render valid rating and review-count values consistently."
    ]
  ]);

  return errors;
}

export function validateFormatTextSnippetText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+MAX_TEXT_SNIPPET_LENGTH\s*=\s*240\b/,
      "Text snippet formatter must keep displayed text bounded."
    ],
    [
      /export\s+function\s+formatTextSnippet\(value:\s*string\s*\|\s*null\s*\|\s*undefined\):\s*string/,
      "Text snippet formatter must keep a nullable string boundary."
    ],
    [
      /const\s+trimmed\s*=[\s\S]*value[\s\S]*\?\.replace\(\/\[\\u0000-\\u001F\\u007F\]\+\/g,\s*["']\s["']\)[\s\S]*\.replace\(\/\\s\+\/g,\s*["']\s["']\)[\s\S]*\.trim\(\)\s*\?\?\s*["'][\s\S]*if\s*\(!trimmed\)[\s\S]*return\s+["']["']/,
      "Text snippet formatter must trim and drop blank text."
    ],
    [
      /trimmed\.length\s*<=\s*MAX_TEXT_SNIPPET_LENGTH[\s\S]*return\s+trimmed/,
      "Text snippet formatter must return bounded text unchanged."
    ],
    [
      /trimmed\.slice\(0,\s*MAX_TEXT_SNIPPET_LENGTH\)\.trimEnd\(\)[\s\S]*\.\.\./,
      "Text snippet formatter must truncate oversized text snippets."
    ]
  ]);

  return errors;
}

export function validateFormatVisitDurationText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+MIN_VISIT_DURATION_MINUTES\s*=\s*10\b[\s\S]*const\s+MAX_VISIT_DURATION_MINUTES\s*=\s*480\b/,
      "Visit-duration formatter must keep schema-aligned duration bounds."
    ],
    [
      /export\s+function\s+formatVisitDuration\(\s*minutes:\s*number\s*\|\s*null\s*\|\s*undefined\s*\):\s*string/,
      "Visit-duration formatter must keep a nullable numeric boundary."
    ],
    [
      /minutes\s*===\s*null[\s\S]*minutes\s*===\s*undefined[\s\S]*!Number\.isFinite\(minutes\)[\s\S]*!Number\.isInteger\(minutes\)[\s\S]*minutes\s*<\s*MIN_VISIT_DURATION_MINUTES[\s\S]*minutes\s*>\s*MAX_VISIT_DURATION_MINUTES[\s\S]*return\s+["']["']/,
      "Visit-duration formatter must return blank for missing, non-finite, non-integer, and out-of-range durations."
    ],
    [
      /if\s*\(minutes\s*<\s*60\)\s*\{\s*return\s+`\$\{minutes\}\s*min visit`;\s*\}/,
      "Visit-duration formatter must render sub-hour visits as minutes."
    ],
    [
      /const\s+hours\s*=\s*Math\.floor\(minutes\s*\/\s*60\)[\s\S]*const\s+remainingMinutes\s*=\s*minutes\s*%\s*60/,
      "Visit-duration formatter must derive hours and remaining minutes deterministically."
    ],
    [
      /if\s*\(remainingMinutes\s*===\s*0\)[\s\S]*return\s+`\$\{hours\}\s*hr visit`/,
      "Visit-duration formatter must render whole-hour visits without zero minutes."
    ],
    [
      /return\s+`\$\{hours\}\s*hr\s+\$\{remainingMinutes\}\s*min visit`/,
      "Visit-duration formatter must render mixed hour and minute visits."
    ]
  ]);

  return errors;
}

function requireAllPatterns(errors, text, requiredPatterns) {
  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(message);
    }
  }
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
