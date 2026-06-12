import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateAdminActionAccessibilityText,
  validateAdminApiSchemasText,
  validateAdminAuthRequestUsageText,
  validateAdminAuditMetadataText,
  validateAdminAuditMetadataUsageText,
  validateAdminNumberText,
  validateAdminNumberUsageText,
  validateAdminPlaceFilterUsageText,
  validateAdminProviderBudgetText,
  validateAdminProviderBudgetUsageText,
  validateAdminQueryRetriesText,
  validateAdminQueryClientText,
  validateAdminDisplayLabelText,
  validateAdminDisplayLabelUsageText,
  validateAdminLoginCredentialPrivacyText,
  validateAdminLoginInputBoundsText,
  validateAdminModerationPanelNumericInputsText,
  validateAdminModerationPanelTextInputsText,
  validateAdminTextText,
  validateAdminTextUsageText,
  validateAdminTimestampText,
  validateAdminTimestampUsageText,
  validateAdminUiSchemas,
  validateBackendAdminSchemasText,
  validateBackendAuditMetadataText,
  validateBackendAdminRepositoryText,
  validateBackendAdminServiceText
} from "./validate-admin-ui-schemas.mjs";

test("accepts hardened admin UI schemas", () => {
  assert.deepEqual(validateAdminUiSchemas({ root: fixtureRoot() }), []);
});

test("rejects weakened admin category-label schema bounds", () => {
  const errors = validateAdminApiSchemasText(
    sourceText("admin/src/api/schemas.ts")
      .replace("const maxCategoryLabelLength = 80;", "const maxCategoryLabelLength = 800;")
      .replace(
        "category_labels: categoryLabelsSchema",
        "category_labels: z.array(z.string()).max(maxPlaceCategories)"
      )
      .replace(
        "category_labels: categoryLabelsSchema",
        "category_labels: z.array(z.string()).max(maxPlaceCategories)"
      )
      .replace("const stripped = value.trim();", "const stripped = value;")
      .replace("if (!stripped) {\n      continue;\n    }\n", "")
      .replace("stripped.length > maxItemLength", "false")
      .replace("const dedupeKey = stripped.toLowerCase();", "const dedupeKey = stripped;")
  );

  assert.deepEqual(errors, [
    "Admin category labels must keep item length bounds.",
    "Admin place summaries must use the shared category-label boundary.",
    "Admin place details must use the shared category-label boundary.",
    "Admin string-list normalization must trim, drop blanks, bound items, and deduplicate."
  ]);
});

test("rejects weakened admin opening-hours schema normalization", () => {
  const errors = validateAdminApiSchemasText(
    sourceText("admin/src/api/schemas.ts")
      .replace("const maxOpeningHourLines = 7;", "const maxOpeningHourLines = 70;")
      .replace("const maxOpeningHourLineLength = 160;", "const maxOpeningHourLineLength = 1600;")
      .replace("const controlTextPattern = /[\\u0000-\\u001F\\u007F]+/g;\n", "")
      .replace("const whitespaceTextPattern = /\\s+/g;\n", "")
      .replace(
        "      .replace(controlTextPattern, \" \")\n      .replace(whitespaceTextPattern, \" \")\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Admin opening hours must keep weekday line count bounded.",
    "Admin opening hours must keep weekday line length bounded.",
    "Admin opening hours must normalize control characters.",
    "Admin opening hours must normalize repeated whitespace.",
    "Admin opening hours must trim, normalize, drop blanks, and bound weekday lines."
  ]);
});

test("rejects weakened admin auth user schema bounds", () => {
  const errors = validateAdminApiSchemasText(
    sourceText("admin/src/api/schemas.ts")
      .replace("export const AUTH_EMAIL_MAX_LENGTH = 320;", "export const AUTH_EMAIL_MAX_LENGTH = 3200;")
      .replace(
        "export const AUTH_DISPLAY_NAME_MAX_LENGTH = 120;",
        "export const AUTH_DISPLAY_NAME_MAX_LENGTH = 1200;"
      )
      .replace(".max(AUTH_DISPLAY_NAME_MAX_LENGTH)", ".max(1200)")
      .replace(
        "email: z.string().max(AUTH_EMAIL_MAX_LENGTH).email().nullable(),",
        "email: z.string().email().nullable(),"
      )
  );

  assert.deepEqual(errors, [
    "Admin user schemas must keep email response bounds aligned with auth requests.",
    "Admin user schemas must keep display-name response bounds aligned with auth responses.",
    "Admin user schemas must reuse the display-name response bound.",
    "Admin user schemas must bound response emails before caching sessions."
  ]);
});

test("rejects weakened admin external URL schemas", () => {
  const errors = validateAdminApiSchemasText(
    sourceText("admin/src/api/schemas.ts")
      .replace("const publicHttpUrlSchema = httpUrlSchema.refine((value) => isPublicHttpUrl(value));\n", "")
      .replace("avatar_url: publicHttpUrlSchema.nullable(),", "avatar_url: httpUrlSchema.nullable(),")
      .replace(
        "photo_attribution_uri: publicHttpUrlSchema.nullable().default(null)",
        "photo_attribution_uri: httpUrlSchema.nullable().default(null)"
      )
      .replace("website_uri: publicHttpUrlSchema.nullable(),", "website_uri: httpUrlSchema.nullable(),")
      .replace(
        "attribution_uri: publicHttpUrlSchema.nullable().default(null)",
        "attribution_uri: httpUrlSchema.nullable().default(null)"
      )
      .replace(
        /function isPublicHttpUrl\(value: string\)[\s\S]*?\n(?=const providerCategorySchema)/,
        ""
      )
  );

  assert.deepEqual(errors, [
    "Admin URL schemas must define a public-host HTTP(S) boundary for external links.",
    "Admin URL schemas must reject credentialed, localhost, private-host, and malformed-DNS external links.",
    "Admin user schemas must validate avatar URLs as public external links.",
    "Admin place summaries must keep API photo URLs local-capable while requiring public attribution links.",
    "Admin place details must keep API photo URLs local-capable while requiring public website and attribution links."
  ]);
});

test("rejects admin logout requests without refresh-token validation", () => {
  const errors = validateAdminAuthRequestUsageText({
    adminApi: sourceText("admin/src/api/adminApi.ts")
      .replace("  refreshTokenRequestSchema,\n", "")
      .replace(
        "  const parsed = refreshTokenRequestSchema.parse({ refresh_token: refreshToken });\n",
        ""
      )
      .replace("body: parsed", "body: { refresh_token: refreshToken }")
  });

  assert.deepEqual(errors, [
    "Admin API must import the shared refresh-token request schema.",
    "Admin logout API must validate refresh-token request bodies before sending."
  ]);
});

test("rejects admin quality metric schemas without provider budget consistency", () => {
  const errors = validateAdminApiSchemasText(
    sourceText("admin/src/api/schemas.ts").replace(
      "  .superRefine((value, ctx) => {",
      "  .transform((value) => value);"
    )
  );

  assert.deepEqual(errors, [
    "Admin quality metric schemas must reject inconsistent Google Places budget counts."
  ]);
});

test("rejects backend admin repository without joined place-record list queries", () => {
  const errors = validateBackendAdminRepositoryText(
    sourceText("backend/app/modules/admin/admin_repository.py")
      .replace("async def pending_place_records", "async def pending_place_ids")
      .replace("async def place_records", "async def place_ids")
      .replace("def admin_place_records_query", "def admin_place_ids_query")
  );

  assert.deepEqual(errors, [
    "Backend admin repository must fetch pending place records with one joined query.",
    "Backend admin repository must fetch filtered place records with one joined query.",
    "Backend admin repository must build bounded joined place-record queries with bound filters."
  ]);
});

test("rejects backend admin audit context without shared text normalization", () => {
  const metadataErrors = validateBackendAuditMetadataText(
    sourceText("backend/app/modules/admin/audit_metadata.py")
      .replace("import re\n", "")
      .replace("AUDIT_TEXT_CONTROL_PATTERN", "REMOVED_TEXT_CONTROL_PATTERN")
      .replace("def normalize_audit_text", "def unsafe_audit_text")
  );
  const repositoryErrors = validateBackendAdminRepositoryText(
    sourceText("backend/app/modules/admin/admin_repository.py")
      .replace(", normalize_audit_text", "")
      .replace("normalized = normalize_audit_text(value)", "normalized = strip_optional_string(value)")
  );
  const schemaErrors = validateBackendAdminSchemasText(
    sourceText("backend/app/modules/admin/admin_schemas.py")
      .replace(", normalize_audit_text", "")
      .replace("return normalize_audit_text(value)", "return strip_optional_string(value)")
  );

  assert.deepEqual(metadataErrors, [
    "Backend audit metadata must expose shared audit text normalization for request context."
  ]);
  assert.deepEqual(repositoryErrors, [
    "Backend admin repository must import the shared audit text normalizer.",
    "Backend admin repository must normalize and bound audit user agents before persistence."
  ]);
  assert.deepEqual(schemaErrors, [
    "Backend admin schemas must import the shared audit text normalizer.",
    "Backend admin audit responses must normalize audit user agents before validation."
  ]);
});

test("rejects backend admin service per-place list lookups", () => {
  const errors = validateBackendAdminServiceText(
    sourceText("backend/app/modules/admin/admin_service.py")
      .replace(
        "for record in await self.admin_repository.pending_place_records(limit)",
        "for place_id in await self.admin_repository.pending_place_ids(limit)\n" +
          "                for record in [await self.places_repository.get_place_by_id(place_id)]"
      )
      .replace(
        "for record in await self.admin_repository.place_records(",
        "for place_id in await self.admin_repository.place_ids("
      )
  );

  assert.deepEqual(errors, [
    "Backend admin pending-place listing must format joined place records directly.",
    "Backend admin place listing must format joined filtered place records directly.",
    "Backend admin place listings must not perform per-place lookups after fetching list rows."
  ]);
});

test("rejects weakened admin provider budget helper", () => {
  const errors = validateAdminProviderBudgetText(
    sourceText("admin/src/utils/providerBudget.ts")
      .replace('import type { QualityMetrics } from "../api/schemas";\n\n', "")
      .replace("unavailable or exhausted", "exhausted")
      .replace(",\n  status: { isError?: boolean; isLoading?: boolean } = {}", "")
      .replace("    status.isError ||\n      status.isLoading ||\n      ", "    ")
      .replace("metrics?.google_places_daily_call_limit != null", "true")
      .replace("metrics.google_places_calls_remaining_today == null ||\n        ", "")
  );

  assert.deepEqual(errors, [
    "Admin provider budget helper must use the shared quality metrics type.",
    "Admin provider budget helper must expose the shared blocked-refresh warning.",
    "Admin provider budget helper must block refresh when budget status is loading, unavailable, or exhausted."
  ]);
});

test("rejects admin provider refresh controls without shared budget blocking", () => {
  const providerBudgetImport =
    'import {\n' +
    '  isProviderRefreshBudgetBlocked,\n' +
    '  providerRefreshBudgetBlockedMessage\n' +
    '} from "../utils/providerBudget";\n';
  const placesBudgetWarning =
    "      {providerRefreshBudgetBlocked ? (\n" +
    "        <p className=\"mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700\">\n" +
    "          {providerRefreshBudgetBlockedMessage}\n" +
    "        </p>\n" +
    "      ) : null}\n";

  const errors = validateAdminProviderBudgetUsageText({
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx")
      .replace(providerBudgetImport, "")
      .replace(
        "  const providerBudgetBlocked = isProviderRefreshBudgetBlocked(metrics.data, {\n" +
          "    isError: metrics.isError,\n" +
          "    isLoading: metrics.isLoading\n" +
          "  });\n",
        "  const providerBudgetBlocked = Boolean(metrics.data);\n"
      )
      .replace("{providerRefreshBudgetBlockedMessage}", "Budget blocked"),
    placesRoute: sourceText("admin/src/routes/PlacesRoute.tsx")
      .replace("fetchPlaces, fetchQualityMetrics, normalizeAdminPlaceFilters", "fetchPlaces, normalizeAdminPlaceFilters")
      .replace(providerBudgetImport, "")
      .replace(
        "  const metrics = useQuery({\n" +
          "    queryKey: [\"admin-quality\"],\n" +
          "    queryFn: fetchQualityMetrics\n" +
          "  });\n",
        ""
      )
      .replace(
        "  const providerRefreshBudgetBlocked = isProviderRefreshBudgetBlocked(metrics.data, {\n" +
          "    isError: metrics.isError,\n" +
          "    isLoading: metrics.isLoading\n" +
          "  });\n",
        "  const providerRefreshBudgetBlocked = false;\n"
      )
      .replace(placesBudgetWarning, "")
      .replace("            providerRefreshBudgetBlocked={providerRefreshBudgetBlocked}\n", ""),
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx")
      .replace("  providerRefreshBudgetBlocked?: boolean;\n", "")
      .replace(",\n  providerRefreshBudgetBlocked = false", "")
      .replace(
        "            if (providerRefreshBudgetBlocked) {\n" +
          "              return;\n" +
          "            }\n",
        ""
      )
      .replace(" || providerRefreshBudgetBlocked", "")
  });

  assert.deepEqual(errors, [
    "QualityRoute must import the shared provider budget helper.",
    "QualityRoute must derive provider refresh blocking through the shared helper.",
    "QualityRoute must show the shared provider budget warning and disable stale-provider refresh actions.",
    "PlacesRoute must import quality metrics for provider budget controls.",
    "PlacesRoute must import the shared provider budget helper.",
    "PlacesRoute must fetch quality metrics before rendering moderation provider refresh controls.",
    "PlacesRoute must derive provider refresh blocking through the shared helper.",
    "PlacesRoute must show the shared provider budget warning.",
    "PlacesRoute must pass provider budget blocking into moderation panels.",
    "PlaceModerationPanel must accept provider refresh budget blocking state.",
    "PlaceModerationPanel must default provider refresh budget blocking safely.",
    "PlaceModerationPanel must not start provider refresh when the budget is blocked.",
    "PlaceModerationPanel must disable provider refresh when budget is unavailable or exhausted."
  ]);
});

test("rejects admin auth requests with local email length drift", () => {
  const errors = validateAdminAuthRequestUsageText({
    adminApi: sourceText("admin/src/api/adminApi.ts")
      .replace("  AUTH_EMAIL_MAX_LENGTH,\n", "")
      .replace("export { AUTH_EMAIL_MAX_LENGTH };\n", "export const AUTH_EMAIL_MAX_LENGTH = 3200;\n")
  });

  assert.deepEqual(errors, ["Admin API must import the shared auth email length limit."]);
});

test("rejects unbounded admin login inputs", () => {
  const errors = validateAdminLoginInputBoundsText(
    sourceText("admin/src/components/LoginPanel.tsx")
      .replace("  AUTH_EMAIL_MAX_LENGTH,\n  AUTH_PASSWORD_MAX_LENGTH,\n", "")
      .replace(
        "setEmail(boundedLoginInputValue(event.target.value, AUTH_EMAIL_MAX_LENGTH))",
        "setEmail(event.target.value)"
      )
      .replace(
        "setPassword(boundedLoginInputValue(event.target.value, AUTH_PASSWORD_MAX_LENGTH))",
        "setPassword(event.target.value)"
      )
      .replace("          maxLength={AUTH_EMAIL_MAX_LENGTH}\n", "")
      .replace("          maxLength={AUTH_PASSWORD_MAX_LENGTH}\n", "")
      .replace(
        "\nfunction boundedLoginInputValue(value: string, maxLength: number) {\n  return value.slice(0, maxLength);\n}\n",
        "\n"
      )
  );

  assert.deepEqual(errors, [
    "LoginPanel must import shared admin auth input bounds.",
    "LoginPanel must cap email input before storing state.",
    "LoginPanel must cap password input before storing state.",
    "LoginPanel must declare UI maxLength bounds for login inputs.",
    "LoginPanel must bound login input state with shared limits."
  ]);
});

test("rejects admin login panels that retain credential input state", () => {
  const errors = validateAdminLoginCredentialPrivacyText(
    sourceText("admin/src/components/LoginPanel.tsx")
      .replace(
        "  function clearLoginFormInputs() {\n    setEmail(\"\");\n    setPassword(\"\");\n  }\n\n",
        ""
      )
      .replace(
        "  function clearLoginPasswordInput() {\n    setPassword(\"\");\n  }\n\n",
        ""
      )
      .replace(
        "        clearLoginFormInputs();\n        await logout(session.refresh_token).catch(() => undefined);",
        "        await logout(session.refresh_token).catch(() => undefined);"
      )
      .replace("      clearLoginFormInputs();\n      onLogin();", "      onLogin();")
      .replace("      clearLoginPasswordInput();\n      setError(errorMessage(error, \"Login failed.\"));", "      setError(errorMessage(error, \"Login failed.\"));")
  );

  assert.deepEqual(errors, [
    "LoginPanel must clear email and password form state through one helper.",
    "LoginPanel must clear password input state through one helper.",
    "LoginPanel must clear login form inputs before logging out rejected non-admin sessions.",
    "LoginPanel must clear login form inputs after storing admin tokens.",
    "LoginPanel must clear password input before rendering login errors."
  ]);
});

test("rejects admin login panels that leave failed session refresh tokens active", () => {
  const errors = validateAdminLoginCredentialPrivacyText(
    sourceText("admin/src/components/LoginPanel.tsx").replace(
      "        await logout(session.refresh_token).catch(() => undefined);\n        throw error;",
      "        throw error;"
    )
  );

  assert.deepEqual(errors, [
    "LoginPanel must revoke newly issued admin refresh tokens when token storage fails."
  ]);
});

test("rejects admin actions without contextual accessible labels", () => {
  const errors = validateAdminActionAccessibilityText({
    adminShell: sourceText("admin/src/components/AdminShell.tsx").replaceAll(
      '          aria-label="Log out of admin"\n',
      ""
    ),
    loginPanel: sourceText("admin/src/components/LoginPanel.tsx").replace(
      '          aria-label="Sign in to admin dashboard"\n',
      ""
    ),
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx")
      .replace(
        "              aria-label={`Set ${displayPlaceName} moderation status to ${formatDisplayLabel(status)}`}\n",
        ""
      )
      .replace("          aria-label={`Save enrichment for ${displayPlaceName}`}\n", "")
      .replace("          aria-label={`Save metadata for ${displayPlaceName}`}\n", "")
      .replace("          aria-label={`Refresh provider data for ${displayPlaceName}`}\n", ""),
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx").replace(
      "                        aria-label={`Refresh provider data for ${\n" +
        "                          formatAdminTextSnippet(place.name) || \"Unknown place\"\n" +
        "                        }`}\n",
      ""
    ),
    reportsRoute: sourceText("admin/src/routes/ReportsRoute.tsx")
      .replace(
        "                      aria-label={`Resolve ${formatDisplayLabel(report.reason)} report for ${\n" +
          "                        formatAdminTextSnippet(report.place_name) || \"Unknown place\"\n" +
          "                      }`}\n",
        ""
      )
      .replace(
        "                      aria-label={`Reject ${formatDisplayLabel(report.reason)} report for ${\n" +
          "                        formatAdminTextSnippet(report.place_name) || \"Unknown place\"\n" +
          "                      }`}\n",
        ""
      )
  });

  assert.deepEqual(errors, [
    "AdminShell must label desktop and mobile logout actions for assistive technology.",
    "LoginPanel must label the admin sign-in action for assistive technology.",
    "PlaceModerationPanel moderation status actions must include bounded place and status context in accessible labels.",
    "PlaceModerationPanel enrichment save action must include bounded place context in its accessible label.",
    "PlaceModerationPanel metadata save action must include bounded place context in its accessible label.",
    "PlaceModerationPanel provider refresh action must include bounded place context in its accessible label.",
    "ReportsRoute resolve actions must include bounded report reason and place context in accessible labels.",
    "ReportsRoute reject actions must include bounded report reason and place context in accessible labels.",
    "QualityRoute stale-provider refresh actions must include bounded place context in accessible labels."
  ]);
});

test("rejects admin roots without shared query retry helpers", () => {
  const errors = validateAdminQueryClientText(
    sourceText("admin/src/main.tsx")
      .replace(
        "import {\n" +
          "  adminQueryRetryDelay,\n" +
          "  shouldRetryAdminQuery\n" +
          "} from \"./api/queryRetries\";\n",
        ""
      )
      .replace("retry: shouldRetryAdminQuery", "retry: true")
      .replace("retryDelay: adminQueryRetryDelay", "retryDelay: 1000")
      .replace("retry: false", "retry: true")
  );

  assert.deepEqual(errors, [
    "Admin root must import shared query retry helpers.",
    "Admin root must configure recoverable-only query retries and non-retried mutations."
  ]);
});

test("rejects admin roots without fail-soft auth-expired subscriptions", () => {
  const errors = validateAdminQueryClientText(
    sourceText("admin/src/main.tsx")
      .replace(", subscribeToAdminAuthExpired", "")
      .replace(
        "    return subscribeToAdminAuthExpired(handleAuthExpired);",
        "    window.addEventListener(\"admin-auth-expired\", handleAuthExpired);\n    return () => window.removeEventListener(\"admin-auth-expired\", handleAuthExpired);"
      )
  );

  assert.deepEqual(errors, [
    "Admin root must subscribe to auth-expired events through the fail-soft API client helper."
  ]);
});

test("rejects admin roots with unchecked DOM root casts", () => {
  const errors = validateAdminQueryClientText(
    sourceText("admin/src/main.tsx")
      .replace(
        "const rootElement = document.getElementById(\"root\");\n" +
          "if (!rootElement) {\n" +
          "  throw new Error(\"Admin root element was not found.\");\n" +
          "}\n\n" +
          "ReactDOM.createRoot(rootElement).render(",
        "ReactDOM.createRoot(document.getElementById(\"root\") as HTMLElement).render("
      )
  );

  assert.deepEqual(errors, [
    "Admin root must validate the root DOM element before mounting React."
  ]);
});

test("rejects weakened admin query retry helper", () => {
  const errors = validateAdminQueryRetriesText(
    sourceText("admin/src/api/queryRetries.ts")
      .replace('import { ApiError } from "./client";\n\n', "")
      .replace("export const adminQueryRetryLimit = 1;", "export const adminQueryRetryLimit = 10;")
      .replace("const adminQueryRetryDelayMaxMs = 10_000;", "const adminQueryRetryDelayMaxMs = 100_000;")
      .replace(
        "return failureCount < adminQueryRetryLimit && isRecoverableAdminApiError(error);",
        "return true;"
      )
      .replace(
        "return Math.min(1000 * 2 ** attemptIndex, adminQueryRetryDelayMaxMs);",
        "return 1000;"
      )
      .replace(
        "    error instanceof ApiError &&\n" +
          "    ((error.status === 0 &&\n" +
          "      (error.code === \"network_error\" || error.code === \"request_timeout\")) ||\n" +
          "      error.status === 408 ||\n" +
          "      error.status === 429 ||\n" +
          "      error.status >= 500)\n",
        "    true\n"
      )
  );

  assert.deepEqual(errors, [
    "Admin query retries must classify API client failures explicitly.",
    "Admin query retry helper must keep retry attempts explicitly bounded.",
    "Admin query retry helper must use capped exponential backoff.",
    "Admin query retry helper must stop after the bounded retry limit.",
    "Admin query retry helper must retry only recoverable transport, timeout, rate-limit, and server failures while excluding local client validation errors."
  ]);
});

test("rejects weakened admin audit metadata formatting bounds", () => {
  const errors = validateAdminAuditMetadataText(
    sourceText("admin/src/utils/formatAuditMetadata.ts")
      .replace(
        "const MAX_AUDIT_METADATA_DISPLAY_LENGTH = 2_000;",
        "const MAX_AUDIT_METADATA_DISPLAY_LENGTH = 20_000;"
      )
      .replace("value: unknown", "value: Record<string, unknown>")
      .replace("serialized.length <= MAX_AUDIT_METADATA_DISPLAY_LENGTH", "true")
      .replace("serialized.slice(0, MAX_AUDIT_METADATA_DISPLAY_LENGTH)", "serialized")
      .replace("return \"{\\\"unavailable\\\":true}\";", "return \"\";")
  );

  assert.deepEqual(errors, [
    "Admin audit metadata formatter must keep displayed metadata length-bounded.",
    "Admin audit metadata formatter must keep an unknown-value boundary.",
    "Admin audit metadata formatter must return bounded serialized metadata unchanged.",
    "Admin audit metadata formatter must truncate oversized metadata display strings.",
    "Admin audit metadata formatter must return a stable fallback for unserializable metadata."
  ]);
});

test("rejects weakened admin number formatting bounds", () => {
  const errors = validateAdminNumberText(
    sourceText("admin/src/utils/formatAdminNumber.ts")
      .replace("const MAX_ADMIN_DISPLAY_NUMBER = 999_999_999;", "")
      .replace("maximumFractionDigits: 0,", "maximumFractionDigits: 2,")
      .replace("minimumFractionDigits: 1,", "minimumFractionDigits: 0,")
      .replace("value < 0 || !Number.isInteger(value)", "false")
      .replace("value < 0) {", "false) {")
      .replaceAll("value > MAX_ADMIN_DISPLAY_NUMBER", "false")
  );

  assert.deepEqual(errors, [
    "Admin number formatter must keep displayed number values bounded.",
    "Admin integer formatter must render deterministic grouped integers.",
    "Admin decimal formatter must render deterministic one-decimal values.",
    "Admin integer formatter must reject non-finite, negative, or fractional values.",
    "Admin decimal formatter must reject non-finite or negative values.",
    "Admin integer formatter must cap oversized values.",
    "Admin decimal formatter must cap oversized values."
  ]);
});

test("rejects weakened admin display-label formatting bounds", () => {
  const errors = validateAdminDisplayLabelText(
    sourceText("admin/src/utils/formatDisplayLabel.ts")
      .replace("const MAX_DISPLAY_LABEL_LENGTH = 80;", "const MAX_DISPLAY_LABEL_LENGTH = 800;")
      .replace("!trimmed || trimmed.length > MAX_DISPLAY_LABEL_LENGTH", "false")
      .replace(".replace(/[^a-z0-9]+/gi, \" \")", ".replace(/_/g, \" \")")
      .replace("if (!normalized) {\n    return \"\";\n  }\n", "")
      .replace(".toLowerCase()\n    ", "")
  );

  assert.deepEqual(errors, [
    "Admin display-label formatter must keep labels length-bounded.",
    "Admin display-label formatter must return blank for missing or oversized values.",
    "Admin display-label formatter must sanitize non-alphanumeric separators.",
    "Admin display-label formatter must return blank when sanitization removes all display text.",
    "Admin display-label formatter must render title-cased display labels."
  ]);
});

test("rejects weakened admin text snippet formatting bounds", () => {
  const errors = validateAdminTextText(
    sourceText("admin/src/utils/formatAdminText.ts")
      .replace(
        "const MAX_ADMIN_TEXT_SNIPPET_LENGTH = 240;",
        "const MAX_ADMIN_TEXT_SNIPPET_LENGTH = 2_400;"
      )
      .replace(
        "const trimmed =\n" +
          "    value\n" +
          "      ?.replace(/[\\u0000-\\u001F\\u007F]+/g, \" \")\n" +
          "      .replace(/\\s+/g, \" \")\n" +
          "      .trim() ?? \"\";",
        "const trimmed = value ?? \"\";"
      )
      .replace("if (!trimmed) {\n    return \"\";\n  }\n", "")
      .replace("trimmed.length <= MAX_ADMIN_TEXT_SNIPPET_LENGTH", "true")
      .replace("trimmed.slice(0, MAX_ADMIN_TEXT_SNIPPET_LENGTH).trimEnd()", "trimmed")
  );

  assert.deepEqual(errors, [
    "Admin text formatter must keep table snippets length-bounded.",
    "Admin text formatter must trim and drop blank text.",
    "Admin text formatter must return bounded text unchanged.",
    "Admin text formatter must truncate oversized text snippets."
  ]);
});

test("rejects admin route-local display-label formatting", () => {
  const errors = validateAdminDisplayLabelUsageText({
    auditRoute: sourceText("admin/src/routes/AuditRoute.tsx")
      .replace('import { formatDisplayLabel } from "../utils/formatDisplayLabel";\n', "")
      .replace("formatDisplayLabel(log.action)", "log.action")
      .replace("formatDisplayLabel(log.entity_type)", "log.entity_type"),
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx")
      .replace(
        'import { formatDisplayLabel } from "../utils/formatDisplayLabel";\n',
        ""
      )
      .replace("formatDisplayLabel(place.moderation_status)", "place.moderation_status")
      .replaceAll("formatDisplayLabel(status)", 'status.replaceAll("_", " ")'),
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx")
      .replace('import { formatDisplayLabel } from "../utils/formatDisplayLabel";\n', "")
      .replace(
        "formatDisplayLabel(place.moderation_status)",
        'place.moderation_status.replaceAll("_", " ")'
      )
      .replace(
        "formatDisplayLabel(place.provider_primary)",
        'place.provider_primary.replaceAll("_", " ")'
      ),
    reportsRoute: sourceText("admin/src/routes/ReportsRoute.tsx")
      .replace('import { formatDisplayLabel } from "../utils/formatDisplayLabel";\n', "")
      .replaceAll("formatDisplayLabel(report.reason)", 'report.reason.replaceAll("_", " ")')
      .replace("formatDisplayLabel(report.status)", 'report.status.replaceAll("_", " ")')
      .replace(
        "formatDisplayLabel(report.place_moderation_status) || \"Unknown\"",
        '(report.place_moderation_status ?? "unknown").replaceAll("_", " ")'
      )
  });

  assert.deepEqual(errors, [
    "AuditRoute must use the shared admin display-label formatter.",
    "PlaceModerationPanel must use the shared admin display-label formatter.",
    "PlaceModerationPanel must not use ad hoc underscore replacement for display labels.",
    "QualityRoute must use the shared admin display-label formatter.",
    "QualityRoute must not use ad hoc underscore replacement for display labels.",
    "ReportsRoute must use the shared admin display-label formatter.",
    "ReportsRoute must not use ad hoc underscore replacement for display labels.",
    "AuditRoute must import the shared admin display-label formatter.",
    "AuditRoute must format audit action and entity labels through the shared formatter.",
    "PlaceModerationPanel must import the shared admin display-label formatter.",
    "PlaceModerationPanel must format moderation action labels through the shared formatter.",
    "PlaceModerationPanel must format the current moderation status through the shared formatter.",
    "QualityRoute must import the shared admin display-label formatter.",
    "QualityRoute must format moderation statuses through the shared formatter.",
    "QualityRoute must format provider labels through the shared formatter.",
    "ReportsRoute must import the shared admin display-label formatter.",
    "ReportsRoute must format report and moderation labels through the shared formatter."
  ]);
});

test("rejects admin quality routes without provider budget blocking controls", () => {
  const errors = validateAdminActionAccessibilityText({
    adminShell: sourceText("admin/src/components/AdminShell.tsx"),
    loginPanel: sourceText("admin/src/components/LoginPanel.tsx"),
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx"),
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx")
      .replace(
        "  const providerBudgetBlocked = isProviderRefreshBudgetBlocked(metrics.data, {\n" +
          "    isError: metrics.isError,\n" +
          "    isLoading: metrics.isLoading\n" +
          "  });\n",
        ""
      )
      .replace(
        "      {providerBudgetBlocked ? (\n" +
          "        <p className=\"mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700\">\n" +
          "          {providerRefreshBudgetBlockedMessage}\n" +
          "        </p>\n" +
          "      ) : null}\n",
        ""
      )
      .replace(
        "                        disabled={refresh.isPending || providerBudgetBlocked}\n",
        "                        disabled={refresh.isPending}\n"
      ),
    reportsRoute: sourceText("admin/src/routes/ReportsRoute.tsx")
  });

  assert.deepEqual(errors, [
    "QualityRoute must derive provider budget blocking through the shared provider budget helper.",
    "QualityRoute must show a provider budget unavailable-or-exhausted warning.",
    "QualityRoute must disable stale-provider refresh actions when provider budget is unavailable or exhausted."
  ]);
});

test("rejects admin route-local audit metadata serialization", () => {
  const errors = validateAdminAuditMetadataUsageText({
    auditRoute: sourceText("admin/src/routes/AuditRoute.tsx")
      .replace('import { formatAuditMetadata } from "../utils/formatAuditMetadata";\n', "")
      .replace("formatAuditMetadata(log.metadata)", "JSON.stringify(log.metadata)")
  });

  assert.deepEqual(errors, [
    "AuditRoute must not serialize audit metadata inline.",
    "AuditRoute must import the shared admin audit metadata formatter.",
    "AuditRoute must format audit metadata through the shared formatter."
  ]);
});

test("rejects admin route-local number formatting", () => {
  const errors = validateAdminNumberUsageText({
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx")
      .replace(
        'import { formatAdminDecimal, formatAdminInteger } from "../utils/formatAdminNumber";\n',
        ""
      )
      .replace("formatAdminInteger(metrics.data?.open_reports)", "metrics.data?.open_reports")
      .replace(
        "formatAdminInteger(metrics.data?.needs_review_places)",
        "metrics.data?.needs_review_places"
      )
      .replace("formatAdminInteger(metrics.data?.hidden_places)", "metrics.data?.hidden_places")
      .replace(
        "formatAdminInteger(metrics.data?.stale_provider_places)",
        "metrics.data?.stale_provider_places"
      )
      .replace(
        "formatAdminInteger(metrics.data?.trending_places)",
        "metrics.data?.trending_places"
      )
      .replace(
        "formatAdminInteger(metrics.data?.google_places_calls_today)",
        "metrics.data?.google_places_calls_today"
      )
      .replace(
        "formatAdminInteger(metrics.data.google_places_daily_call_limit)",
        "metrics.data.google_places_daily_call_limit"
      )
      .replace(
        "formatAdminInteger(metrics.data.google_places_calls_remaining_today)",
        "metrics.data.google_places_calls_remaining_today"
      )
      .replace("formatAdminDecimal(place.score_7d)", "place.score_7d.toFixed(1)")
      .replace("formatAdminDecimal(place.score_24h)", "place.score_24h.toFixed(1)")
  });

  assert.deepEqual(errors, [
    "QualityRoute must not format numbers with route-local numeric methods.",
    "QualityRoute must import the shared admin number formatters.",
    "QualityRoute must format quality metric counts through the shared integer formatter.",
    "QualityRoute must format provider budget counts through the shared integer formatter.",
    "QualityRoute must format trending scores through the shared decimal formatter."
  ]);
});

test("rejects unbounded admin moderation numeric inputs", () => {
  const errors = validateAdminModerationPanelNumericInputsText({
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx")
      .replace("const visitMinutesInputMaxLength = 3;\n", "")
      .replace("const scoreInputMaxLength = 6;\n", "")
      .replaceAll("boundedNumericInputValue(event.target.value, visitMinutesInputMaxLength)", "event.target.value")
      .replaceAll("boundedNumericInputValue(event.target.value, scoreInputMaxLength)", "event.target.value")
      .replace("function boundedNumericInputValue(value: string, maxLength: number) {\n  return value.slice(0, maxLength);\n}\n\n", "")
      .replace("            maxLength={visitMinutesInputMaxLength}\n", "")
      .replaceAll("            maxLength={scoreInputMaxLength}\n", "")
  });

  assert.deepEqual(errors, [
    "PlaceModerationPanel must bound visit-duration numeric input text.",
    "PlaceModerationPanel must bound score numeric input text.",
    "PlaceModerationPanel must normalize numeric input state through one bounded helper.",
    "PlaceModerationPanel must bound estimated-minute input state before storing it.",
    "PlaceModerationPanel must bound all score input state before storing it.",
    "PlaceModerationPanel numeric inputs must declare UI maxLength bounds."
  ]);
});

test("rejects unbounded admin moderation text inputs", () => {
  const errors = validateAdminModerationPanelTextInputsText({
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx")
      .replaceAll(
        "boundedTextInputValue(event.target.value, maxEnrichmentSummaryLength)",
        "event.target.value"
      )
      .replaceAll(
        "boundedTextInputValue(event.target.value, maxTouristAppealLength)",
        "event.target.value"
      )
      .replaceAll(
        "boundedTextInputValue(event.target.value, bestForInputMaxLength)",
        "event.target.value"
      )
      .replaceAll(
        "boundedTextInputValue(event.target.value, maxBestTimeLength)",
        "event.target.value"
      )
      .replaceAll(
        "boundedTextInputValue(event.target.value, practicalNotesInputMaxLength)",
        "event.target.value"
      )
      .replaceAll(
        "boundedTextInputValue(event.target.value, maxAccessibilityNotesLength)",
        "event.target.value"
      )
      .replaceAll(
        "boundedTextInputValue(event.target.value, editorialTagsInputMaxLength)",
        "event.target.value"
      )
      .replace("            maxLength={maxEnrichmentSummaryLength}\n", "")
      .replace("            maxLength={maxTouristAppealLength}\n", "")
      .replace("            maxLength={bestForInputMaxLength}\n", "")
      .replace("            maxLength={maxBestTimeLength}\n", "")
      .replace("            maxLength={practicalNotesInputMaxLength}\n", "")
      .replace("            maxLength={maxAccessibilityNotesLength}\n", "")
      .replace("            maxLength={editorialTagsInputMaxLength}\n", "")
      .replace(
        "function boundedTextInputValue(value: string, maxLength: number) {\n  return value.slice(0, maxLength);\n}\n\n",
        ""
      )
  });

  assert.deepEqual(errors, [
    "PlaceModerationPanel must normalize text input state through one bounded helper.",
    "PlaceModerationPanel must bound summary and tourist-appeal input state before storing it.",
    "PlaceModerationPanel must bound enrichment list input state before storing it.",
    "PlaceModerationPanel must bound best-time and accessibility input state before storing it.",
    "PlaceModerationPanel must bound editorial-tag input state before storing it.",
    "PlaceModerationPanel text inputs must declare UI maxLength bounds."
  ]);
});

test("rejects admin route-local text rendering", () => {
  const errors = validateAdminTextUsageText({
    auditRoute: sourceText("admin/src/routes/AuditRoute.tsx")
      .replace('import { formatAdminTextSnippet } from "../utils/formatAdminText";\n', "")
      .replace("formatAdminTextSnippet(log.ip_address)", 'log.ip_address ?? ""'),
    loginPanel: sourceText("admin/src/components/LoginPanel.tsx")
      .replace('import { formatAdminTextSnippet } from "../utils/formatAdminText";\n', "")
      .replace(
        "formatAdminTextSnippet(error instanceof Error ? error.message : null) || fallback",
        "error instanceof Error ? error.message : fallback"
      ),
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx")
      .replace('import { formatAdminTextSnippet } from "../utils/formatAdminText";\n', "")
      .replace(
        'const displayPlaceName = formatAdminTextSnippet(place.name) || "Unknown place";',
        ""
      )
      .replace(
        'const displayAddress = formatAdminTextSnippet(place.address) || "No address";',
        ""
      )
      .replace("{displayPlaceName}", "{place.name}")
      .replace("{displayAddress}", '{place.address ?? "No address"}'),
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx")
      .replace('import { formatAdminTextSnippet } from "../utils/formatAdminText";\n', "")
      .replaceAll(
        'formatAdminTextSnippet(place.name) || "Unknown place"',
        "place.name"
      )
      .replaceAll(
        'formatAdminTextSnippet(place.city) || "Unknown city"',
        'place.city ?? "Unknown city"'
      ),
    reportsRoute: sourceText("admin/src/routes/ReportsRoute.tsx")
      .replace('import { formatAdminTextSnippet } from "../utils/formatAdminText";\n', "")
      .replace("formatAdminTextSnippet(report.description)", 'report.description ?? ""')
      .replaceAll(
        'formatAdminTextSnippet(report.place_name) || "Unknown place"',
        'report.place_name ?? "Unknown place"'
      )
  });

  assert.deepEqual(errors, [
    "AuditRoute must not render raw audit IP addresses.",
    "ReportsRoute must not render raw report descriptions.",
    "ReportsRoute must not render raw report place names.",
    "QualityRoute must not render raw place names.",
    "QualityRoute must not render raw place cities.",
    "PlaceModerationPanel must not render raw place names.",
    "PlaceModerationPanel must not render raw place addresses.",
    "LoginPanel must import the shared admin text formatter.",
    "LoginPanel must format login errors through the shared text formatter.",
    "AuditRoute must import the shared admin text formatter.",
    "AuditRoute must format audit IP addresses through the shared text formatter.",
    "AuditRoute must truncate audit IP address display.",
    "ReportsRoute must import the shared admin text formatter.",
    "ReportsRoute must format report descriptions through the shared text formatter.",
    "ReportsRoute must format report place names through the shared text formatter.",
    "ReportsRoute must truncate report descriptions in the table.",
    "ReportsRoute must constrain report place names and wrap place IDs.",
    "QualityRoute must import the shared admin text formatter.",
    "QualityRoute must format trending and stale-provider place names through the shared text formatter.",
    "QualityRoute must format trending and stale-provider city labels through the shared text formatter.",
    "QualityRoute must constrain trending place and city labels.",
    "QualityRoute must constrain stale-provider place/city labels and provider labels.",
    "PlaceModerationPanel must import the shared admin text formatter.",
    "PlaceModerationPanel must format place names through the shared text formatter.",
    "PlaceModerationPanel must format place addresses through the shared text formatter.",
    "PlaceModerationPanel must constrain moderation-card place name and address display."
  ]);
});

test("rejects unbounded admin table text cells", () => {
  const errors = validateAdminTextUsageText({
    auditRoute: sourceText("admin/src/routes/AuditRoute.tsx")
      .replace("max-w-40 truncate p-3 font-bold", "p-3 font-bold")
      .replace("max-w-48 p-3", "p-3")
      .replace("block break-all font-mono text-xs", "block font-mono text-xs")
      .replace("max-w-36 truncate p-3", "p-3")
      .replace("max-w-96 break-all p-3 font-mono text-xs", "p-3 font-mono text-xs"),
    loginPanel: sourceText("admin/src/components/LoginPanel.tsx"),
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx"),
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx")
      .replaceAll("max-w-56 p-2", "p-2")
      .replaceAll("truncate font-bold", "font-bold")
      .replaceAll("truncate text-xs text-muted", "text-xs text-muted")
      .replaceAll("max-w-32 truncate p-2", "p-2"),
    reportsRoute: sourceText("admin/src/routes/ReportsRoute.tsx")
      .replace("max-w-36 truncate p-3 font-bold", "p-3 font-bold")
      .replace("max-w-64 truncate p-3 text-muted", "p-3 text-muted")
      .replace("max-w-56 p-3", "p-3")
      .replace("truncate font-bold", "font-bold")
      .replace("mt-1 break-all font-mono text-xs text-muted", "mt-1 font-mono text-xs text-muted")
      .replace("max-w-32 truncate p-3 font-bold", "p-3 font-bold")
      .replace("max-w-36 truncate p-3 font-bold capitalize", "p-3 font-bold capitalize")
  });

  assert.deepEqual(errors, [
    "AuditRoute must truncate audit action labels in the table.",
    "AuditRoute must constrain audit entity labels and wrap entity IDs.",
    "AuditRoute must truncate audit IP address display.",
    "AuditRoute must constrain audit metadata display.",
    "ReportsRoute must truncate report reason labels in the table.",
    "ReportsRoute must truncate report descriptions in the table.",
    "ReportsRoute must constrain report place names and wrap place IDs.",
    "ReportsRoute must truncate report status labels.",
    "ReportsRoute must truncate report place-status labels.",
    "QualityRoute must constrain trending place and city labels.",
    "QualityRoute must truncate trending moderation labels.",
    "QualityRoute must constrain stale-provider place/city labels and provider labels."
  ]);
});

test("rejects unbounded admin quality metric cards", () => {
  const errors = validateAdminTextUsageText({
    auditRoute: sourceText("admin/src/routes/AuditRoute.tsx"),
    loginPanel: sourceText("admin/src/components/LoginPanel.tsx"),
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx"),
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx")
      .replace(
        "min-w-0 rounded-lg border border-line bg-white p-4",
        "rounded-lg border border-line bg-white p-4"
      )
      .replace(
        "max-w-full truncate text-sm font-bold text-muted",
        "text-sm font-bold text-muted"
      )
      .replace(
        "mt-2 max-w-full truncate text-2xl font-black tabular-nums",
        "mt-2 text-2xl font-black"
      ),
    reportsRoute: sourceText("admin/src/routes/ReportsRoute.tsx")
  });

  assert.deepEqual(errors, [
    "QualityRoute must constrain summary metric card labels and values."
  ]);
});

test("rejects unwrapped admin login errors", () => {
  const errors = validateAdminTextUsageText({
    auditRoute: sourceText("admin/src/routes/AuditRoute.tsx"),
    loginPanel: sourceText("admin/src/components/LoginPanel.tsx").replace(
      "mt-3 max-w-full break-words text-sm font-bold text-red-700",
      "mt-3 text-sm font-bold text-red-700"
    ),
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx"),
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx"),
    reportsRoute: sourceText("admin/src/routes/ReportsRoute.tsx")
  });

  assert.deepEqual(errors, [
    "LoginPanel must wrap bounded login error messages."
  ]);
});

test("rejects unbounded admin moderation-card text", () => {
  const errors = validateAdminTextUsageText({
    auditRoute: sourceText("admin/src/routes/AuditRoute.tsx"),
    loginPanel: sourceText("admin/src/components/LoginPanel.tsx"),
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx")
      .replace("min-w-0 max-w-full", "")
      .replace("max-w-xl truncate text-lg font-black", "text-lg font-black")
      .replace(
        "max-w-xl truncate text-sm font-semibold text-muted",
        "text-sm font-semibold text-muted"
      )
      .replace(
        "mt-1 max-w-xs truncate text-xs font-bold text-muted",
        "mt-1 text-xs font-bold text-muted"
      )
      .replace(
        "mt-4 max-w-full break-words text-sm font-bold text-red-700",
        "mt-4 text-sm font-bold text-red-700"
      ),
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx"),
    reportsRoute: sourceText("admin/src/routes/ReportsRoute.tsx")
  });

  assert.deepEqual(errors, [
    "PlaceModerationPanel must constrain moderation-card place name and address display.",
    "PlaceModerationPanel must truncate current moderation status display.",
    "PlaceModerationPanel must wrap bounded action error messages."
  ]);
});

test("rejects admin place query keys built from raw filters", () => {
  const errors = validateAdminPlaceFilterUsageText({
    placesRoute: sourceText("admin/src/routes/PlacesRoute.tsx")
      .replace(", normalizeAdminPlaceFilters", "")
      .replace(
        "  const normalizedFilters = normalizeAdminPlaceFilters({ status, city, category });\n",
        ""
      )
      .replace("normalizedFilters.status ?? \"\"", "status")
      .replace("normalizedFilters.city ?? \"\"", "city")
      .replace("normalizedFilters.category ?? \"\"", "category")
      .replace("fetchPlaces(normalizedFilters)", "fetchPlaces({ status, city, category })")
  });

  assert.deepEqual(errors, [
    "PlacesRoute must import the shared admin place-filter normalizer.",
    "PlacesRoute must normalize place filters before deriving query state.",
    "PlacesRoute must derive the admin places query key from normalized filters.",
    "PlacesRoute must fetch admin places with the normalized filter object."
  ]);
});

test("rejects unbounded admin place filter inputs", () => {
  const errors = validateAdminPlaceFilterUsageText({
    placesRoute: sourceText("admin/src/routes/PlacesRoute.tsx")
      .replace(
        "setCity(boundedPlaceFilterInputValue(event.target.value, maxAdminCityLength))",
        "setCity(event.target.value)"
      )
      .replace(
        "boundedPlaceFilterInputValue(event.target.value, maxProviderCategoryLength)",
        "event.target.value"
      )
      .replace("            maxLength={maxAdminCityLength}\n", "")
      .replace("            maxLength={maxProviderCategoryLength}\n", "")
      .replace(
        "\nfunction boundedPlaceFilterInputValue(value: string, maxLength: number) {\n  return value.slice(0, maxLength);\n}\n",
        "\n"
      )
  });

  assert.deepEqual(errors, [
    "PlacesRoute must normalize text filter state through one bounded helper.",
    "PlacesRoute must bound city filter input before storing state.",
    "PlacesRoute must bound category filter input before storing state.",
    "PlacesRoute text filters must declare UI maxLength bounds."
  ]);
});

test("rejects weakened admin timestamp formatting bounds", () => {
  const errors = validateAdminTimestampText(
    sourceText("admin/src/utils/formatTimestamp.ts")
      .replace("const MAX_TIMESTAMP_LENGTH = 64;", "const MAX_TIMESTAMP_LENGTH = 640;")
      .replace(
        "const ISO_OFFSET_TIMESTAMP_PATTERN =\n  /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,6})?(?:Z|[+-]\\d{2}:\\d{2})$/;\n",
        ""
      )
      .replaceAll("timeZone: \"UTC\",", "")
      .replace("!trimmed || trimmed.length > MAX_TIMESTAMP_LENGTH", "false")
      .replace("  if (!ISO_OFFSET_TIMESTAMP_PATTERN.test(trimmed)) {\n    return null;\n  }\n", "")
      .replace("Number.isFinite(timestamp.getTime()) ? timestamp : null", "timestamp")
  );

  assert.deepEqual(errors, [
    "Admin timestamp formatter must keep timestamp input length bounded.",
    "Admin timestamp formatter must require ISO date-times with explicit UTC or offset designators.",
    "Admin datetime formatter must render deterministic UTC date-times.",
    "Admin date formatter must render deterministic UTC dates.",
    "Admin timestamp formatter must reject missing or oversized timestamp inputs.",
    "Admin timestamp formatter must reject non-ISO or offset-less timestamp inputs before Date parsing.",
    "Admin timestamp formatter must reject invalid parsed dates."
  ]);
});

test("rejects admin route-local timestamp formatting", () => {
  const errors = validateAdminTimestampUsageText({
    auditRoute: sourceText("admin/src/routes/AuditRoute.tsx")
      .replace('import { formatAdminDateTime } from "../utils/formatTimestamp";\n', "")
      .replace(
        "formatAdminDateTime(log.created_at)",
        "new Date(log.created_at).toLocaleString()"
      ),
    moderationPanel: sourceText("admin/src/components/PlaceModerationPanel.tsx")
      .replace('import { formatAdminDateTime } from "../utils/formatTimestamp";\n', "")
      .replace(
        "formatAdminDateTime(place.data_freshness_at)",
        "new Date(place.data_freshness_at).toLocaleString()"
      ),
    qualityRoute: sourceText("admin/src/routes/QualityRoute.tsx")
      .replace('import { formatAdminDate } from "../utils/formatTimestamp";\n', "")
      .replace(
        "formatAdminDate(place.data_freshness_at)",
        "new Date(place.data_freshness_at).toLocaleDateString()"
      )
  });

  assert.deepEqual(errors, [
    "AuditRoute must not render admin timestamps with route-local Date formatting.",
    "PlaceModerationPanel must not render admin timestamps with route-local Date formatting.",
    "QualityRoute must not render admin timestamps with route-local Date formatting.",
    "AuditRoute must import the shared admin timestamp formatter.",
    "AuditRoute must format audit timestamps through the shared formatter.",
    "PlaceModerationPanel must import the shared admin timestamp formatter.",
    "PlaceModerationPanel must format freshness timestamps through the shared formatter.",
    "QualityRoute must import the shared admin date formatter.",
    "QualityRoute must format stale-provider dates through the shared formatter."
  ]);
});

test("validates admin UI schemas from a root directory", () => {
  assert.deepEqual(validateAdminUiSchemas({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-admin-ui-schemas-"));
  for (const relativePath of [
    "admin/src/api/adminApi.ts",
    "admin/src/api/queryRetries.ts",
    "backend/app/modules/admin/admin_repository.py",
    "backend/app/modules/admin/admin_schemas.py",
    "backend/app/modules/admin/audit_metadata.py",
    "backend/app/modules/admin/admin_service.py",
    "admin/src/main.tsx",
    "admin/src/api/schemas.ts",
    "admin/src/utils/formatAuditMetadata.ts",
    "admin/src/utils/formatAdminNumber.ts",
    "admin/src/utils/formatAdminText.ts",
    "admin/src/utils/formatDisplayLabel.ts",
    "admin/src/utils/providerBudget.ts",
    "admin/src/utils/formatTimestamp.ts",
    "admin/src/components/AdminShell.tsx",
    "admin/src/components/LoginPanel.tsx",
    "admin/src/components/PlaceModerationPanel.tsx",
    "admin/src/routes/AuditRoute.tsx",
    "admin/src/routes/PlacesRoute.tsx",
    "admin/src/routes/QualityRoute.tsx",
    "admin/src/routes/ReportsRoute.tsx"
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
