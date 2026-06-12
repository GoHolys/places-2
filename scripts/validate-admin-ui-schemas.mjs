#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateAdminUiSchemas({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`admin_ui_schema_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("admin_ui_schemas_ok");
}

export function validateAdminUiSchemas({ root }) {
  const files = {
    adminApi: resolve(root, "admin", "src", "api", "adminApi.ts"),
    adminQueryRetries: resolve(root, "admin", "src", "api", "queryRetries.ts"),
    backendAdminRepository: resolve(
      root,
      "backend",
      "app",
      "modules",
      "admin",
      "admin_repository.py"
    ),
    backendAdminSchemas: resolve(
      root,
      "backend",
      "app",
      "modules",
      "admin",
      "admin_schemas.py"
    ),
    backendAuditMetadata: resolve(
      root,
      "backend",
      "app",
      "modules",
      "admin",
      "audit_metadata.py"
    ),
    backendAdminService: resolve(
      root,
      "backend",
      "app",
      "modules",
      "admin",
      "admin_service.py"
    ),
    main: resolve(root, "admin", "src", "main.tsx"),
    auditRoute: resolve(root, "admin", "src", "routes", "AuditRoute.tsx"),
    auditMetadata: resolve(root, "admin", "src", "utils", "formatAuditMetadata.ts"),
    adminNumber: resolve(root, "admin", "src", "utils", "formatAdminNumber.ts"),
    schemas: resolve(root, "admin", "src", "api", "schemas.ts"),
    displayLabel: resolve(root, "admin", "src", "utils", "formatDisplayLabel.ts"),
    providerBudget: resolve(root, "admin", "src", "utils", "providerBudget.ts"),
    text: resolve(root, "admin", "src", "utils", "formatAdminText.ts"),
    timestamp: resolve(root, "admin", "src", "utils", "formatTimestamp.ts"),
    adminShell: resolve(root, "admin", "src", "components", "AdminShell.tsx"),
    loginPanel: resolve(root, "admin", "src", "components", "LoginPanel.tsx"),
    moderationPanel: resolve(root, "admin", "src", "components", "PlaceModerationPanel.tsx"),
    placesRoute: resolve(root, "admin", "src", "routes", "PlacesRoute.tsx"),
    qualityRoute: resolve(root, "admin", "src", "routes", "QualityRoute.tsx"),
    reportsRoute: resolve(root, "admin", "src", "routes", "ReportsRoute.tsx")
  };
  const labels = {
    adminApi: "admin/src/api/adminApi.ts",
    adminQueryRetries: "admin/src/api/queryRetries.ts",
    backendAdminRepository: "backend/app/modules/admin/admin_repository.py",
    backendAdminSchemas: "backend/app/modules/admin/admin_schemas.py",
    backendAuditMetadata: "backend/app/modules/admin/audit_metadata.py",
    backendAdminService: "backend/app/modules/admin/admin_service.py",
    main: "admin/src/main.tsx",
    auditRoute: "admin/src/routes/AuditRoute.tsx",
    auditMetadata: "admin/src/utils/formatAuditMetadata.ts",
    adminNumber: "admin/src/utils/formatAdminNumber.ts",
    schemas: "admin/src/api/schemas.ts",
    displayLabel: "admin/src/utils/formatDisplayLabel.ts",
    providerBudget: "admin/src/utils/providerBudget.ts",
    text: "admin/src/utils/formatAdminText.ts",
    timestamp: "admin/src/utils/formatTimestamp.ts",
    adminShell: "admin/src/components/AdminShell.tsx",
    loginPanel: "admin/src/components/LoginPanel.tsx",
    moderationPanel: "admin/src/components/PlaceModerationPanel.tsx",
    placesRoute: "admin/src/routes/PlacesRoute.tsx",
    qualityRoute: "admin/src/routes/QualityRoute.tsx",
    reportsRoute: "admin/src/routes/ReportsRoute.tsx"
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
    ...validateBackendAuditMetadataText(readFileSync(files.backendAuditMetadata, "utf8")),
    ...validateBackendAdminRepositoryText(readFileSync(files.backendAdminRepository, "utf8")),
    ...validateBackendAdminSchemasText(readFileSync(files.backendAdminSchemas, "utf8")),
    ...validateBackendAdminServiceText(readFileSync(files.backendAdminService, "utf8")),
    ...validateAdminApiSchemasText(readFileSync(files.schemas, "utf8")),
    ...validateAdminAuthRequestUsageText({
      adminApi: readFileSync(files.adminApi, "utf8")
    }),
    ...validateAdminLoginInputBoundsText(readFileSync(files.loginPanel, "utf8")),
    ...validateAdminLoginCredentialPrivacyText(readFileSync(files.loginPanel, "utf8")),
    ...validateAdminActionAccessibilityText({
      adminShell: readFileSync(files.adminShell, "utf8"),
      loginPanel: readFileSync(files.loginPanel, "utf8"),
      moderationPanel: readFileSync(files.moderationPanel, "utf8"),
      qualityRoute: readFileSync(files.qualityRoute, "utf8"),
      reportsRoute: readFileSync(files.reportsRoute, "utf8")
    }),
    ...validateAdminQueryRetriesText(readFileSync(files.adminQueryRetries, "utf8")),
    ...validateAdminQueryClientText(readFileSync(files.main, "utf8")),
    ...validateAdminAuditMetadataText(readFileSync(files.auditMetadata, "utf8")),
    ...validateAdminNumberText(readFileSync(files.adminNumber, "utf8")),
    ...validateAdminDisplayLabelText(readFileSync(files.displayLabel, "utf8")),
    ...validateAdminProviderBudgetText(readFileSync(files.providerBudget, "utf8")),
    ...validateAdminTextText(readFileSync(files.text, "utf8")),
    ...validateAdminTimestampText(readFileSync(files.timestamp, "utf8")),
    ...validateAdminDisplayLabelUsageText({
      auditRoute: readFileSync(files.auditRoute, "utf8"),
      moderationPanel: readFileSync(files.moderationPanel, "utf8"),
      qualityRoute: readFileSync(files.qualityRoute, "utf8"),
      reportsRoute: readFileSync(files.reportsRoute, "utf8")
    }),
    ...validateAdminAuditMetadataUsageText({
      auditRoute: readFileSync(files.auditRoute, "utf8")
    }),
    ...validateAdminNumberUsageText({
      qualityRoute: readFileSync(files.qualityRoute, "utf8")
    }),
    ...validateAdminModerationPanelNumericInputsText({
      moderationPanel: readFileSync(files.moderationPanel, "utf8")
    }),
    ...validateAdminModerationPanelTextInputsText({
      moderationPanel: readFileSync(files.moderationPanel, "utf8")
    }),
    ...validateAdminTextUsageText({
      auditRoute: readFileSync(files.auditRoute, "utf8"),
      loginPanel: readFileSync(files.loginPanel, "utf8"),
      moderationPanel: readFileSync(files.moderationPanel, "utf8"),
      qualityRoute: readFileSync(files.qualityRoute, "utf8"),
      reportsRoute: readFileSync(files.reportsRoute, "utf8")
    }),
    ...validateAdminPlaceFilterUsageText({
      placesRoute: readFileSync(files.placesRoute, "utf8")
    }),
    ...validateAdminProviderBudgetUsageText({
      moderationPanel: readFileSync(files.moderationPanel, "utf8"),
      placesRoute: readFileSync(files.placesRoute, "utf8"),
      qualityRoute: readFileSync(files.qualityRoute, "utf8")
    }),
    ...validateAdminTimestampUsageText({
      auditRoute: readFileSync(files.auditRoute, "utf8"),
      moderationPanel: readFileSync(files.moderationPanel, "utf8"),
      qualityRoute: readFileSync(files.qualityRoute, "utf8")
    })
  ];
}

export function validateBackendAuditMetadataText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+re\b[\s\S]*AUDIT_TEXT_CONTROL_PATTERN\s*=\s*re\.compile\([\s\S]*\\x00-\\x1f\\x7f[\s\S]*AUDIT_TEXT_WHITESPACE_PATTERN\s*=\s*re\.compile\([\s\S]*\\s\+[\s\S]*def\s+normalize_audit_text\(value:\s*object\)\s*->\s*str\s*\|\s*None:[\s\S]*not\s+isinstance\(value,\s*str\)[\s\S]*AUDIT_TEXT_CONTROL_PATTERN\.sub\([\s\S]*AUDIT_TEXT_WHITESPACE_PATTERN\.sub\([\s\S]*\.strip\(\)[\s\S]*return\s+normalized\s+or\s+None/,
      "Backend audit metadata must expose shared audit text normalization for request context."
    ]
  ]);

  return errors;
}

export function validateBackendAdminRepositoryText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /from\s+app\.modules\.admin\.audit_metadata\s+import\s+normalize_audit_metadata,\s*normalize_audit_text/,
      "Backend admin repository must import the shared audit text normalizer."
    ],
    [
      /from\s+app\.modules\.places\.places_repository\s+import\s+PlaceRecord,\s*place_record_from_mapping/,
      "Backend admin repository must reuse the shared PlaceRecord mapper."
    ],
    [
      /async\s+def\s+pending_place_records\(self,\s*limit:\s*int\)\s*->\s*list\[PlaceRecord\]:[\s\S]*pending_place_records_query\(limit\)[\s\S]*place_record_from_mapping\(row\)[\s\S]*rows\.mappings\(\)\.all\(\)/,
      "Backend admin repository must fetch pending place records with one joined query."
    ],
    [
      /async\s+def\s+place_records\([\s\S]*\)\s*->\s*list\[PlaceRecord\]:[\s\S]*place_records_query\([\s\S]*limit=limit[\s\S]*status=status[\s\S]*city=city[\s\S]*category=category[\s\S]*place_record_from_mapping\(row\)[\s\S]*rows\.mappings\(\)\.all\(\)/,
      "Backend admin repository must fetch filtered place records with one joined query."
    ],
    [
      /def\s+pending_place_records_query\(limit:\s*int\):[\s\S]*p\.moderation_status in \('pending', 'needs_review'\)[\s\S]*def\s+place_records_query\([\s\S]*p\.moderation_status = :status[\s\S]*p\.city ilike :city_pattern escape[\s\S]*like_contains_pattern\(city\)[\s\S]*p\.categories @> cast\(:category_filter as jsonb\)[\s\S]*json\.dumps\(\[category\]\)[\s\S]*def\s+admin_place_records_query\([\s\S]*select[\s\S]*p\.id as place_id[\s\S]*coalesce\(t\.score_7d,\s*0\) as trending_score_7d[\s\S]*coalesce\(r\.open_report_count,\s*0\)::integer as open_report_count[\s\S]*from places p[\s\S]*left join place_enrichments e on e\.place_id = p\.id[\s\S]*left join place_trending_scores t on t\.place_id = p\.id[\s\S]*place_reports[\s\S]*order by p\.updated_at desc[\s\S]*limit :limit[\s\S]*\.bindparams\(\*\*params\)/,
      "Backend admin repository must build bounded joined place-record queries with bound filters."
    ],
    [
      /def\s+normalize_audit_user_agent\(value:\s*object\)\s*->\s*str\s*\|\s*None:[\s\S]*normalized\s*=\s*normalize_audit_text\(value\)[\s\S]*return\s+normalized\[:MAX_AUDIT_USER_AGENT_LENGTH\]/,
      "Backend admin repository must normalize and bound audit user agents before persistence."
    ]
  ]);

  return errors;
}

export function validateBackendAdminSchemasText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /from\s+app\.modules\.admin\.audit_metadata\s+import\s+normalize_audit_metadata,\s*normalize_audit_text/,
      "Backend admin schemas must import the shared audit text normalizer."
    ],
    [
      /@field_validator\(["']user_agent["'],\s*mode\s*=\s*["']before["']\)[\s\S]*def\s+normalize_optional_context\(cls,\s*value:\s*object\)\s*->\s*object\s*\|\s*None:[\s\S]*return\s+normalize_audit_text\(value\)/,
      "Backend admin audit responses must normalize audit user agents before validation."
    ]
  ]);

  return errors;
}

export function validateBackendAdminServiceText(text) {
  const errors = [];
  const pendingPlacesText =
    text.match(/async\s+def\s+pending_places\([\s\S]*?(?=\n    async\s+def\s+\w+\(|\nclass\s+\w+|\s*$)/)?.[0] ?? "";
  const listPlacesText =
    text.match(/async\s+def\s+list_places\([\s\S]*?(?=\n    async\s+def\s+\w+\(|\nclass\s+\w+|\s*$)/)?.[0] ?? "";

  requireAllPatterns(errors, text, [
    [
      /async\s+def\s+pending_places\([\s\S]*AdminPlaceListResponse\([\s\S]*admin_detail_response\(record\)[\s\S]*self\.admin_repository\.pending_place_records\(limit\)/,
      "Backend admin pending-place listing must format joined place records directly."
    ],
    [
      /async\s+def\s+list_places\([\s\S]*AdminPlaceListResponse\([\s\S]*admin_detail_response\(record\)[\s\S]*self\.admin_repository\.place_records\([\s\S]*limit=limit[\s\S]*status=filters\.status[\s\S]*city=filters\.city[\s\S]*category=filters\.category/,
      "Backend admin place listing must format joined filtered place records directly."
    ]
  ]);

  if (/get_place_by_id|pending_place_ids|place_ids/.test(`${pendingPlacesText}\n${listPlacesText}`)) {
    errors.push("Backend admin place listings must not perform per-place lookups after fetching list rows.");
  }

  return errors;
}

export function validateAdminQueryRetriesText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{\s*ApiError\s*\}\s+from\s+["']\.\/client["']/,
      "Admin query retries must classify API client failures explicitly."
    ],
    [
      /export\s+const\s+adminQueryRetryLimit\s*=\s*1\b/,
      "Admin query retry helper must keep retry attempts explicitly bounded."
    ],
    [
      /const\s+adminQueryRetryDelayMaxMs\s*=\s*10_000\b[\s\S]*export\s+function\s+adminQueryRetryDelay\(attemptIndex:\s*number\)[\s\S]*Math\.min\(1000\s*\*\s*2\s*\*\*\s*attemptIndex,\s*adminQueryRetryDelayMaxMs\)/,
      "Admin query retry helper must use capped exponential backoff."
    ],
    [
      /export\s+function\s+shouldRetryAdminQuery\(failureCount:\s*number,\s*error:\s*unknown\)[\s\S]*failureCount\s*<\s*adminQueryRetryLimit[\s\S]*isRecoverableAdminApiError\(error\)/,
      "Admin query retry helper must stop after the bounded retry limit."
    ],
    [
      /function\s+isRecoverableAdminApiError\(error:\s*unknown\)[\s\S]*error\s+instanceof\s+ApiError[\s\S]*error\.status\s*===\s*0[\s\S]*error\.code\s*===\s*["']network_error["'][\s\S]*error\.code\s*===\s*["']request_timeout["'][\s\S]*error\.status\s*===\s*408[\s\S]*error\.status\s*===\s*429[\s\S]*error\.status\s*>=\s*500/,
      "Admin query retry helper must retry only recoverable transport, timeout, rate-limit, and server failures while excluding local client validation errors."
    ]
  ]);

  return errors;
}

export function validateAdminQueryClientText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+\{[\s\S]*adminQueryRetryDelay[\s\S]*shouldRetryAdminQuery[\s\S]*\}\s+from\s+["']\.\/api\/queryRetries["']/,
      "Admin root must import shared query retry helpers."
    ],
    [
      /const\s+queryClient\s*=\s*new\s+QueryClient\(\{[\s\S]*defaultOptions:\s*\{[\s\S]*queries:\s*\{[\s\S]*retry:\s*shouldRetryAdminQuery[\s\S]*retryDelay:\s*adminQueryRetryDelay[\s\S]*mutations:\s*\{[\s\S]*retry:\s*false/,
      "Admin root must configure recoverable-only query retries and non-retried mutations."
    ],
    [
      /import\s+\{[\s\S]*hasStoredAdminAccessToken,[\s\S]*subscribeToAdminAuthExpired[\s\S]*\}\s+from\s+["']\.\/api\/client["'][\s\S]*return\s+subscribeToAdminAuthExpired\(handleAuthExpired\)/,
      "Admin root must subscribe to auth-expired events through the fail-soft API client helper."
    ],
    [
      /const\s+rootElement\s*=\s*document\.getElementById\(["']root["']\);[\s\S]*if\s*\(!rootElement\)\s*\{[\s\S]*throw\s+new\s+Error\(["']Admin root element was not found\.["']\)[\s\S]*ReactDOM\.createRoot\(rootElement\)\.render/,
      "Admin root must validate the root DOM element before mounting React."
    ]
  ]);

  return errors;
}

export function validateAdminAuthRequestUsageText({ adminApi }) {
  const errors = [];

  requireAllPatterns(errors, adminApi, [
    [
      /import\s+\{[\s\S]*AUTH_EMAIL_MAX_LENGTH[\s\S]*\}\s+from\s+["']\.\/schemas["']/,
      "Admin API must import the shared auth email length limit."
    ],
    [
      /import\s+\{[\s\S]*refreshTokenRequestSchema[\s\S]*\}\s+from\s+["']\.\/schemas["']/,
      "Admin API must import the shared refresh-token request schema."
    ],
    [
      /export\s+function\s+logout\(refreshToken:\s*string\)[\s\S]*const\s+parsed\s*=\s*refreshTokenRequestSchema\.parse\(\{\s*refresh_token:\s*refreshToken\s*\}\)[\s\S]*body:\s*parsed/,
      "Admin logout API must validate refresh-token request bodies before sending."
    ]
  ]);

  return errors;
}

export function validateAdminLoginInputBoundsText(loginPanel) {
  const errors = [];

  requireAllPatterns(errors, loginPanel, [
    [
      /import\s+\{[\s\S]*AUTH_EMAIL_MAX_LENGTH[\s\S]*AUTH_PASSWORD_MAX_LENGTH[\s\S]*\}\s+from\s+["']\.\.\/api\/adminApi["']/,
      "LoginPanel must import shared admin auth input bounds."
    ],
    [
      /onChange=\{\(event\)\s*=>\s*[\s\S]*setEmail\(boundedLoginInputValue\(event\.target\.value,\s*AUTH_EMAIL_MAX_LENGTH\)\)[\s\S]*\}/,
      "LoginPanel must cap email input before storing state."
    ],
    [
      /onChange=\{\(event\)\s*=>\s*[\s\S]*setPassword\(boundedLoginInputValue\(event\.target\.value,\s*AUTH_PASSWORD_MAX_LENGTH\)\)[\s\S]*\}/,
      "LoginPanel must cap password input before storing state."
    ],
    [
      /maxLength=\{AUTH_EMAIL_MAX_LENGTH\}[\s\S]*maxLength=\{AUTH_PASSWORD_MAX_LENGTH\}/,
      "LoginPanel must declare UI maxLength bounds for login inputs."
    ],
    [
      /function\s+boundedLoginInputValue\(value:\s*string,\s*maxLength:\s*number\)[\s\S]*return\s+value\.slice\(0,\s*maxLength\)/,
      "LoginPanel must bound login input state with shared limits."
    ]
  ]);

  return errors;
}

export function validateAdminLoginCredentialPrivacyText(loginPanel) {
  const errors = [];

  requireAllPatterns(errors, loginPanel, [
    [
      /function\s+clearLoginFormInputs\(\)\s*\{\s*setEmail\(\s*["']["']\s*\);\s*setPassword\(\s*["']["']\s*\);\s*\}/,
      "LoginPanel must clear email and password form state through one helper."
    ],
    [
      /function\s+clearLoginPasswordInput\(\)\s*\{\s*setPassword\(\s*["']["']\s*\);\s*\}/,
      "LoginPanel must clear password input state through one helper."
    ],
    [
      /if\s*\(session\.user\.role\s*!==\s*["']admin["']\)\s*\{\s*clearLoginFormInputs\(\);\s*await\s+logout\(session\.refresh_token\)\.catch\(\(\)\s*=>\s*undefined\);\s*setError\(["']Admin role is required\./,
      "LoginPanel must clear login form inputs before logging out rejected non-admin sessions."
    ],
    [
      /storeAdminTokens\(\{\s*accessToken:\s*session\.access_token,\s*refreshToken:\s*session\.refresh_token\s*\}\);[\s\S]*clearLoginFormInputs\(\);\s*onLogin\(\);/,
      "LoginPanel must clear login form inputs after storing admin tokens."
    ],
    [
      /try\s*\{\s*storeAdminTokens\(\{\s*accessToken:\s*session\.access_token,\s*refreshToken:\s*session\.refresh_token\s*\}\);\s*\}\s*catch\s*\(error\)\s*\{\s*await\s+logout\(session\.refresh_token\)\.catch\(\(\)\s*=>\s*undefined\);\s*throw\s+error;\s*\}/,
      "LoginPanel must revoke newly issued admin refresh tokens when token storage fails."
    ],
    [
      /catch\s*\(error\)\s*\{\s*clearLoginPasswordInput\(\);\s*setError\(errorMessage\(error,\s*["']Login failed\./,
      "LoginPanel must clear password input before rendering login errors."
    ]
  ]);

  return errors;
}

export function validateAdminActionAccessibilityText({
  adminShell,
  loginPanel,
  moderationPanel,
  qualityRoute,
  reportsRoute
}) {
  const errors = [];

  requireAllPatterns(errors, adminShell, [
    [
      /aria-label=["']Log out of admin["'][\s\S]*aria-label=["']Log out of admin["']/,
      "AdminShell must label desktop and mobile logout actions for assistive technology."
    ]
  ]);

  requireAllPatterns(errors, loginPanel, [
    [
      /aria-label=["']Sign in to admin dashboard["'][\s\S]*type=["']submit["']/,
      "LoginPanel must label the admin sign-in action for assistive technology."
    ]
  ]);

  requireAllPatterns(errors, moderationPanel, [
    [
      /aria-label=\{`Set \$\{displayPlaceName\} moderation status to \$\{formatDisplayLabel\(status\)\}`\}/,
      "PlaceModerationPanel moderation status actions must include bounded place and status context in accessible labels."
    ],
    [
      /aria-label=\{`Save enrichment for \$\{displayPlaceName\}`\}/,
      "PlaceModerationPanel enrichment save action must include bounded place context in its accessible label."
    ],
    [
      /aria-label=\{`Save metadata for \$\{displayPlaceName\}`\}/,
      "PlaceModerationPanel metadata save action must include bounded place context in its accessible label."
    ],
    [
      /aria-label=\{`Refresh provider data for \$\{displayPlaceName\}`\}/,
      "PlaceModerationPanel provider refresh action must include bounded place context in its accessible label."
    ]
  ]);

  requireAllPatterns(errors, reportsRoute, [
    [
      /aria-label=\{`Resolve \$\{formatDisplayLabel\(report\.reason\)\} report for \$\{\s*formatAdminTextSnippet\(report\.place_name\)\s*\|\|\s*["']Unknown place["']\s*\}`\}/,
      "ReportsRoute resolve actions must include bounded report reason and place context in accessible labels."
    ],
    [
      /aria-label=\{`Reject \$\{formatDisplayLabel\(report\.reason\)\} report for \$\{\s*formatAdminTextSnippet\(report\.place_name\)\s*\|\|\s*["']Unknown place["']\s*\}`\}/,
      "ReportsRoute reject actions must include bounded report reason and place context in accessible labels."
    ]
  ]);

  requireAllPatterns(errors, qualityRoute, [
    [
      /aria-label=\{`Refresh provider data for \$\{\s*formatAdminTextSnippet\(place\.name\)\s*\|\|\s*["']Unknown place["']\s*\}`\}/,
      "QualityRoute stale-provider refresh actions must include bounded place context in accessible labels."
    ],
    [
      /const\s+providerBudgetBlocked\s*=\s*isProviderRefreshBudgetBlocked\(metrics\.data,\s*\{[\s\S]*isError:\s*metrics\.isError,[\s\S]*isLoading:\s*metrics\.isLoading[\s\S]*\}\)/,
      "QualityRoute must derive provider budget blocking through the shared provider budget helper."
    ],
    [
      /providerBudgetBlocked\s*\?\s*\([\s\S]*providerRefreshBudgetBlockedMessage[\s\S]*\)\s*:\s*null/,
      "QualityRoute must show a provider budget unavailable-or-exhausted warning."
    ],
    [
      /disabled=\{refresh\.isPending\s*\|\|\s*providerBudgetBlocked\}/,
      "QualityRoute must disable stale-provider refresh actions when provider budget is unavailable or exhausted."
    ]
  ]);

  return errors;
}

export function validateAdminPlaceFilterUsageText({ placesRoute }) {
  const errors = [];

  requireAllPatterns(errors, placesRoute, [
    [
      /import\s+\{[\s\S]*fetchPlaces,[\s\S]*normalizeAdminPlaceFilters[\s\S]*\}\s+from\s+["']\.\.\/api\/adminApi["']/,
      "PlacesRoute must import the shared admin place-filter normalizer."
    ],
    [
      /const\s+normalizedFilters\s*=\s*normalizeAdminPlaceFilters\(\{\s*status,\s*city,\s*category\s*\}\)/,
      "PlacesRoute must normalize place filters before deriving query state."
    ],
    [
      /queryKey:\s*\[[\s\S]*["']admin-places["'][\s\S]*normalizedFilters\.status\s*\?\?\s*["'][\s\S]*normalizedFilters\.city\s*\?\?\s*["'][\s\S]*normalizedFilters\.category\s*\?\?\s*["'][\s\S]*\]/,
      "PlacesRoute must derive the admin places query key from normalized filters."
    ],
    [
      /queryFn:\s*\(\)\s*=>\s*fetchPlaces\(normalizedFilters\)/,
      "PlacesRoute must fetch admin places with the normalized filter object."
    ],
    [
      /function\s+boundedPlaceFilterInputValue\(value:\s*string,\s*maxLength:\s*number\)[\s\S]*return\s+value\.slice\(0,\s*maxLength\)/,
      "PlacesRoute must normalize text filter state through one bounded helper."
    ],
    [
      /setCity\(boundedPlaceFilterInputValue\(event\.target\.value,\s*maxAdminCityLength\)\)/,
      "PlacesRoute must bound city filter input before storing state."
    ],
    [
      /setCategory\(\s*boundedPlaceFilterInputValue\(event\.target\.value,\s*maxProviderCategoryLength\)\s*\)/,
      "PlacesRoute must bound category filter input before storing state."
    ],
    [
      /maxLength=\{maxAdminCityLength\}[\s\S]*maxLength=\{maxProviderCategoryLength\}/,
      "PlacesRoute text filters must declare UI maxLength bounds."
    ]
  ]);

  return errors;
}

export function validateAdminTextText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+MAX_ADMIN_TEXT_SNIPPET_LENGTH\s*=\s*240\b/,
      "Admin text formatter must keep table snippets length-bounded."
    ],
    [
      /export\s+function\s+formatAdminTextSnippet\(value:\s*string\s*\|\s*null\s*\|\s*undefined\):\s*string/,
      "Admin text formatter must keep a nullable string boundary."
    ],
    [
      /const\s+trimmed\s*=[\s\S]*value[\s\S]*\?\.replace\(\/\[\\u0000-\\u001F\\u007F\]\+\/g,\s*["']\s["']\)[\s\S]*\.replace\(\/\\s\+\/g,\s*["']\s["']\)[\s\S]*\.trim\(\)\s*\?\?\s*["'][\s\S]*if\s*\(!trimmed\)[\s\S]*return\s+["']["']/,
      "Admin text formatter must trim and drop blank text."
    ],
    [
      /trimmed\.length\s*<=\s*MAX_ADMIN_TEXT_SNIPPET_LENGTH[\s\S]*return\s+trimmed/,
      "Admin text formatter must return bounded text unchanged."
    ],
    [
      /trimmed\.slice\(0,\s*MAX_ADMIN_TEXT_SNIPPET_LENGTH\)\.trimEnd\(\)[\s\S]*\.\.\./,
      "Admin text formatter must truncate oversized text snippets."
    ]
  ]);

  return errors;
}

export function validateAdminNumberText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+MAX_ADMIN_DISPLAY_NUMBER\s*=\s*999_999_999\b/,
      "Admin number formatter must keep displayed number values bounded."
    ],
    [
      /new\s+Intl\.NumberFormat\(\s*["']en-US["'][\s\S]*maximumFractionDigits:\s*0[\s\S]*useGrouping:\s*true/,
      "Admin integer formatter must render deterministic grouped integers."
    ],
    [
      /new\s+Intl\.NumberFormat\(\s*["']en-US["'][\s\S]*maximumFractionDigits:\s*1[\s\S]*minimumFractionDigits:\s*1[\s\S]*useGrouping:\s*true/,
      "Admin decimal formatter must render deterministic one-decimal values."
    ],
    [
      /export\s+function\s+formatAdminInteger\(value:\s*number\s*\|\s*null\s*\|\s*undefined\):\s*string/,
      "Admin integer formatter must keep a nullable number boundary."
    ],
    [
      /export\s+function\s+formatAdminDecimal\(value:\s*number\s*\|\s*null\s*\|\s*undefined\):\s*string/,
      "Admin decimal formatter must keep a nullable number boundary."
    ],
    [
      /!Number\.isFinite\(value\)[\s\S]*value\s*<\s*0[\s\S]*!Number\.isInteger\(value\)/,
      "Admin integer formatter must reject non-finite, negative, or fractional values."
    ],
    [
      /!Number\.isFinite\(value\)[\s\S]*value\s*<\s*0/,
      "Admin decimal formatter must reject non-finite or negative values."
    ],
    [
      /value\s*>\s*MAX_ADMIN_DISPLAY_NUMBER[\s\S]*integerFormatter\.format\(MAX_ADMIN_DISPLAY_NUMBER\)[\s\S]*\+/,
      "Admin integer formatter must cap oversized values."
    ],
    [
      /value\s*>\s*MAX_ADMIN_DISPLAY_NUMBER[\s\S]*decimalFormatter\.format\(MAX_ADMIN_DISPLAY_NUMBER\)[\s\S]*\+/,
      "Admin decimal formatter must cap oversized values."
    ]
  ]);

  return errors;
}

export function validateAdminAuditMetadataText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+MAX_AUDIT_METADATA_DISPLAY_LENGTH\s*=\s*2_000\b/,
      "Admin audit metadata formatter must keep displayed metadata length-bounded."
    ],
    [
      /export\s+function\s+formatAuditMetadata\(value:\s*unknown\):\s*string/,
      "Admin audit metadata formatter must keep an unknown-value boundary."
    ],
    [
      /const\s+serialized\s*=\s*JSON\.stringify\(value\)/,
      "Admin audit metadata formatter must serialize metadata in one shared utility."
    ],
    [
      /serialized\.length\s*<=\s*MAX_AUDIT_METADATA_DISPLAY_LENGTH[\s\S]*return\s+serialized/,
      "Admin audit metadata formatter must return bounded serialized metadata unchanged."
    ],
    [
      /serialized\.slice\(0,\s*MAX_AUDIT_METADATA_DISPLAY_LENGTH\)[\s\S]*\.\.\./,
      "Admin audit metadata formatter must truncate oversized metadata display strings."
    ],
    [
      /catch\s*\{[\s\S]*return\s+["']\{\\"unavailable\\":true\}["']/,
      "Admin audit metadata formatter must return a stable fallback for unserializable metadata."
    ]
  ]);

  return errors;
}

export function validateAdminApiSchemasText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+maxCategoryLabelLength\s*=\s*80\b/,
      "Admin category labels must keep item length bounds."
    ],
    [
      /export\s+const\s+AUTH_EMAIL_MAX_LENGTH\s*=\s*320\b/,
      "Admin user schemas must keep email response bounds aligned with auth requests."
    ],
    [
      /export\s+const\s+AUTH_DISPLAY_NAME_MAX_LENGTH\s*=\s*120\b/,
      "Admin user schemas must keep display-name response bounds aligned with auth responses."
    ],
    [
      /const\s+displayNameSchema\s*=\s*z[\s\S]*\.max\(AUTH_DISPLAY_NAME_MAX_LENGTH\)[\s\S]*\.refine\(\(value\)\s*=>\s*value\s*===\s*value\.trim\(\)\)/,
      "Admin user schemas must reuse the display-name response bound."
    ],
    [
      /userSchema[\s\S]*email:\s*z\.string\(\)\.max\(AUTH_EMAIL_MAX_LENGTH\)\.email\(\)\.nullable\(\)/,
      "Admin user schemas must bound response emails before caching sessions."
    ],
    [
      /const\s+publicHttpUrlSchema\s*=\s*httpUrlSchema\.refine\(\(value\)\s*=>\s*isPublicHttpUrl\(value\)\)/,
      "Admin URL schemas must define a public-host HTTP(S) boundary for external links."
    ],
    [
      /function\s+isPublicHttpUrl\(value:\s*string\)[\s\S]*new\s+URL\(value\)[\s\S]*\[(?:["'])http:(?:["']),\s*(?:["'])https:(?:["'])\]\.includes\(parsed\.protocol\)[\s\S]*!parsed\.username[\s\S]*!parsed\.password[\s\S]*isPublicHostname\(parsed\.hostname\)[\s\S]*function\s+isPublicHostname\(hostname:\s*string\)[\s\S]*normalized\s*===\s*["']localhost["'][\s\S]*normalized\.endsWith\(["']\.localhost["']\)[\s\S]*isPrivateIpv4Address\(normalized\)[\s\S]*isPrivateIpv6Address\(normalized\)[\s\S]*isValidDnsHostname\(normalized\)/,
      "Admin URL schemas must reject credentialed, localhost, private-host, and malformed-DNS external links."
    ],
    [
      /userSchema[\s\S]*avatar_url:\s*publicHttpUrlSchema\.nullable\(\)/,
      "Admin user schemas must validate avatar URLs as public external links."
    ],
    [
      /placeSummarySchema[\s\S]*photo_url:\s*httpUrlSchema\.nullable\(\)[\s\S]*photo_attribution_uri:\s*publicHttpUrlSchema\.nullable\(\)\.default\(null\)/,
      "Admin place summaries must keep API photo URLs local-capable while requiring public attribution links."
    ],
    [
      /placeDetailSchema[\s\S]*website_uri:\s*publicHttpUrlSchema\.nullable\(\)[\s\S]*url:\s*httpUrlSchema[\s\S]*attribution_uri:\s*publicHttpUrlSchema\.nullable\(\)\.default\(null\)/,
      "Admin place details must keep API photo URLs local-capable while requiring public website and attribution links."
    ],
    [
      /const\s+categoryLabelsSchema\s*=\s*z\s*\.\s*array\(z\.string\(\)\)[\s\S]*\.max\(maxPlaceCategories\)[\s\S]*normalizeStringList\(\{[\s\S]*values,[\s\S]*ctx,[\s\S]*fieldName:\s*["']category_labels["'],[\s\S]*maxItemLength:\s*maxCategoryLabelLength,[\s\S]*unique:\s*true/,
      "Admin category labels must be normalized, deduplicated, and bounded."
    ],
    [
      /placeSummarySchema[\s\S]*category_labels:\s*categoryLabelsSchema/,
      "Admin place summaries must use the shared category-label boundary."
    ],
    [
      /placeDetailSchema[\s\S]*category_labels:\s*categoryLabelsSchema/,
      "Admin place details must use the shared category-label boundary."
    ],
    [
      /const\s+maxOpeningHourLines\s*=\s*7\b/,
      "Admin opening hours must keep weekday line count bounded."
    ],
    [
      /const\s+maxOpeningHourLineLength\s*=\s*160\b/,
      "Admin opening hours must keep weekday line length bounded."
    ],
    [
      /const\s+controlTextPattern\s*=\s*\/\[\\u0000-\\u001F\\u007F\]\+\/g/,
      "Admin opening hours must normalize control characters."
    ],
    [
      /const\s+whitespaceTextPattern\s*=\s*\/\\s\+\/g/,
      "Admin opening hours must normalize repeated whitespace."
    ],
    [
      /function\s+normalizedWeekdayLines\([\s\S]*item\s*\.replace\(controlTextPattern,\s*["']\s["']\)\s*\.replace\(whitespaceTextPattern,\s*["']\s["']\)\s*\.trim\(\)[\s\S]*line\.length\s*>\s*maxOpeningHourLineLength[\s\S]*lines\.length\s*>=\s*maxOpeningHourLines/,
      "Admin opening hours must trim, normalize, drop blanks, and bound weekday lines."
    ],
    [
      /function\s+normalizeStringList\([\s\S]*const\s+stripped\s*=\s*value\.trim\(\)[\s\S]*if\s*\(!stripped\)[\s\S]*continue[\s\S]*stripped\.length\s*>\s*maxItemLength[\s\S]*ctx\.addIssue[\s\S]*const\s+dedupeKey\s*=\s*stripped\.toLowerCase\(\)/,
      "Admin string-list normalization must trim, drop blanks, bound items, and deduplicate."
    ],
    [
      /z\s*\.\s*array\(providerCategorySchema\)[\s\S]*\.max\(maxProviderCategories\)[\s\S]*seen\.has\(value\)/,
      "Admin provider category schemas must keep slug-normalized category arrays bounded and deduplicated."
    ],
    [
      /export\s+const\s+refreshTokenRequestSchema\s*=\s*z\.object\(\{\s*refresh_token:\s*authTokenSchema\s*\}\)\.strict\(\)/,
      "Admin auth request schemas must reuse the bounded token schema for refresh-token bodies."
    ],
    [
      /qualityMetricsSchema\s*=\s*z[\s\S]*\.object\(\{[\s\S]*google_places_daily_call_limit:\s*z\.number\(\)\.int\(\)\.positive\(\)\.nullable\(\)\.optional\(\)[\s\S]*google_places_calls_remaining_today:\s*z\.number\(\)\.int\(\)\.nonnegative\(\)\.nullable\(\)\.optional\(\)[\s\S]*\}\)[\s\S]*\.strict\(\)[\s\S]*\.superRefine\(\(value,\s*ctx\)\s*=>\s*\{[\s\S]*value\.google_places_daily_call_limit\s*==\s*null[\s\S]*value\.google_places_calls_remaining_today\s*!=\s*null[\s\S]*ctx\.addIssue\(\{[\s\S]*path:\s*\[\s*["']google_places_calls_remaining_today["']\s*\][\s\S]*value\.google_places_calls_remaining_today\s*>\s*value\.google_places_daily_call_limit[\s\S]*ctx\.addIssue/,
      "Admin quality metric schemas must reject inconsistent Google Places budget counts."
    ]
  ]);

  return errors;
}

export function validateAdminDisplayLabelText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+MAX_DISPLAY_LABEL_LENGTH\s*=\s*80\b/,
      "Admin display-label formatter must keep labels length-bounded."
    ],
    [
      /export\s+function\s+formatDisplayLabel\(value:\s*string\s*\|\s*null\s*\|\s*undefined\):\s*string/,
      "Admin display-label formatter must keep a nullable string boundary."
    ],
    [
      /const\s+trimmed\s*=\s*value\?\.trim\(\)\s*\?\?\s*["'][\s\S]*!trimmed\s*\|\|\s*trimmed\.length\s*>\s*MAX_DISPLAY_LABEL_LENGTH[\s\S]*return\s+["']["']/,
      "Admin display-label formatter must return blank for missing or oversized values."
    ],
    [
      /\.replace\(\s*\/\[\^a-z0-9\]\+\/gi,\s*["']\s["']\s*\)[\s\S]*\.trim\(\)/,
      "Admin display-label formatter must sanitize non-alphanumeric separators."
    ],
    [
      /if\s*\(!normalized\)[\s\S]*return\s+["']["']/,
      "Admin display-label formatter must return blank when sanitization removes all display text."
    ],
    [
      /\.toLowerCase\(\)[\s\S]*\.replace\(\s*\/\\b\[a-z0-9\]\/g,\s*\(letter\)\s*=>\s*letter\.toUpperCase\(\)\s*\)/,
      "Admin display-label formatter must render title-cased display labels."
    ]
  ]);

  return errors;
}

export function validateAdminProviderBudgetText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /import\s+type\s+\{\s*QualityMetrics\s*\}\s+from\s+["']\.\.\/api\/schemas["']/,
      "Admin provider budget helper must use the shared quality metrics type."
    ],
    [
      /export\s+const\s+providerRefreshBudgetBlockedMessage\s*=[\s\S]*Google Places daily provider budget status is unavailable or exhausted[\s\S]*Provider refresh is disabled/,
      "Admin provider budget helper must expose the shared blocked-refresh warning."
    ],
    [
      /export\s+function\s+isProviderRefreshBudgetBlocked\(\s*metrics:\s*QualityMetrics\s*\|\s*null\s*\|\s*undefined,\s*status:\s*\{\s*isError\?:\s*boolean;\s*isLoading\?:\s*boolean\s*\}\s*=\s*\{\s*\}\s*\)[\s\S]*status\.isError[\s\S]*status\.isLoading[\s\S]*metrics\?\.google_places_daily_call_limit\s*!=\s*null[\s\S]*metrics\.google_places_calls_remaining_today\s*==\s*null[\s\S]*metrics\.google_places_calls_remaining_today\s*===\s*0/,
      "Admin provider budget helper must block refresh when budget status is loading, unavailable, or exhausted."
    ]
  ]);

  return errors;
}

export function validateAdminProviderBudgetUsageText({
  moderationPanel,
  placesRoute,
  qualityRoute
}) {
  const errors = [];

  requireAllPatterns(errors, qualityRoute, [
    [
      /import\s+\{[\s\S]*isProviderRefreshBudgetBlocked,[\s\S]*providerRefreshBudgetBlockedMessage[\s\S]*\}\s+from\s+["']\.\.\/utils\/providerBudget["']/,
      "QualityRoute must import the shared provider budget helper."
    ],
    [
      /const\s+providerBudgetBlocked\s*=\s*isProviderRefreshBudgetBlocked\(metrics\.data,\s*\{[\s\S]*isError:\s*metrics\.isError,[\s\S]*isLoading:\s*metrics\.isLoading[\s\S]*\}\)/,
      "QualityRoute must derive provider refresh blocking through the shared helper."
    ],
    [
      /providerRefreshBudgetBlockedMessage[\s\S]*disabled=\{refresh\.isPending\s*\|\|\s*providerBudgetBlocked\}/,
      "QualityRoute must show the shared provider budget warning and disable stale-provider refresh actions."
    ]
  ]);

  requireAllPatterns(errors, placesRoute, [
    [
      /import\s+\{\s*fetchPlaces,\s*fetchQualityMetrics,\s*normalizeAdminPlaceFilters\s*\}\s+from\s+["']\.\.\/api\/adminApi["']/,
      "PlacesRoute must import quality metrics for provider budget controls."
    ],
    [
      /import\s+\{[\s\S]*isProviderRefreshBudgetBlocked,[\s\S]*providerRefreshBudgetBlockedMessage[\s\S]*\}\s+from\s+["']\.\.\/utils\/providerBudget["']/,
      "PlacesRoute must import the shared provider budget helper."
    ],
    [
      /const\s+metrics\s*=\s*useQuery\(\{[\s\S]*queryKey:\s*\[\s*["']admin-quality["']\s*\][\s\S]*queryFn:\s*fetchQualityMetrics[\s\S]*\}\)/,
      "PlacesRoute must fetch quality metrics before rendering moderation provider refresh controls."
    ],
    [
      /const\s+providerRefreshBudgetBlocked\s*=\s*isProviderRefreshBudgetBlocked\(metrics\.data,\s*\{[\s\S]*isError:\s*metrics\.isError,[\s\S]*isLoading:\s*metrics\.isLoading[\s\S]*\}\)/,
      "PlacesRoute must derive provider refresh blocking through the shared helper."
    ],
    [
      /providerRefreshBudgetBlocked\s*\?\s*\([\s\S]*providerRefreshBudgetBlockedMessage[\s\S]*\)\s*:\s*null/,
      "PlacesRoute must show the shared provider budget warning."
    ],
    [
      /<PlaceModerationPanel[\s\S]*providerRefreshBudgetBlocked=\{providerRefreshBudgetBlocked\}/,
      "PlacesRoute must pass provider budget blocking into moderation panels."
    ]
  ]);

  requireAllPatterns(errors, moderationPanel, [
    [
      /type\s+Props\s*=\s*\{[\s\S]*providerRefreshBudgetBlocked\?:\s*boolean[\s\S]*\}/,
      "PlaceModerationPanel must accept provider refresh budget blocking state."
    ],
    [
      /providerRefreshBudgetBlocked\s*=\s*false/,
      "PlaceModerationPanel must default provider refresh budget blocking safely."
    ],
    [
      /if\s*\(\s*providerRefreshBudgetBlocked\s*\)\s*\{[\s\S]*return[\s\S]*\}[\s\S]*refresh\.mutate\(\)/,
      "PlaceModerationPanel must not start provider refresh when the budget is blocked."
    ],
    [
      /disabled=\{refresh\.isPending\s*\|\|\s*providerRefreshBudgetBlocked\}/,
      "PlaceModerationPanel must disable provider refresh when budget is unavailable or exhausted."
    ]
  ]);

  return errors;
}

export function validateAdminDisplayLabelUsageText({
  auditRoute,
  moderationPanel,
  qualityRoute,
  reportsRoute
}) {
  const errors = [];

  for (const [label, text] of [
    ["AuditRoute", auditRoute],
    ["PlaceModerationPanel", moderationPanel],
    ["QualityRoute", qualityRoute],
    ["ReportsRoute", reportsRoute]
  ]) {
    if (!/formatDisplayLabel/.test(text)) {
      errors.push(`${label} must use the shared admin display-label formatter.`);
    }
    if (/\.replaceAll\(\s*["']_["']\s*,\s*["']\s["']\s*\)/.test(text)) {
      errors.push(`${label} must not use ad hoc underscore replacement for display labels.`);
    }
  }

  requireAllPatterns(errors, auditRoute, [
    [
      /import\s+\{\s*formatDisplayLabel\s*\}\s+from\s+["']\.\.\/utils\/formatDisplayLabel["']/,
      "AuditRoute must import the shared admin display-label formatter."
    ],
    [
      /formatDisplayLabel\(log\.action\)[\s\S]*formatDisplayLabel\(log\.entity_type\)/,
      "AuditRoute must format audit action and entity labels through the shared formatter."
    ]
  ]);

  requireAllPatterns(errors, moderationPanel, [
    [
      /import\s+\{\s*formatDisplayLabel\s*\}\s+from\s+["']\.\.\/utils\/formatDisplayLabel["']/,
      "PlaceModerationPanel must import the shared admin display-label formatter."
    ],
    [
      /\{formatDisplayLabel\(status\)\}/,
      "PlaceModerationPanel must format moderation action labels through the shared formatter."
    ],
    [
      /formatDisplayLabel\(place\.moderation_status\)/,
      "PlaceModerationPanel must format the current moderation status through the shared formatter."
    ]
  ]);

  requireAllPatterns(errors, qualityRoute, [
    [
      /import\s+\{\s*formatDisplayLabel\s*\}\s+from\s+["']\.\.\/utils\/formatDisplayLabel["']/,
      "QualityRoute must import the shared admin display-label formatter."
    ],
    [
      /formatDisplayLabel\(place\.moderation_status\)/,
      "QualityRoute must format moderation statuses through the shared formatter."
    ],
    [
      /formatDisplayLabel\(place\.provider_primary\)/,
      "QualityRoute must format provider labels through the shared formatter."
    ]
  ]);

  requireAllPatterns(errors, reportsRoute, [
    [
      /import\s+\{\s*formatDisplayLabel\s*\}\s+from\s+["']\.\.\/utils\/formatDisplayLabel["']/,
      "ReportsRoute must import the shared admin display-label formatter."
    ],
    [
      /formatDisplayLabel\(report\.reason\)[\s\S]*formatDisplayLabel\(report\.status\)[\s\S]*formatDisplayLabel\(report\.place_moderation_status\)/,
      "ReportsRoute must format report and moderation labels through the shared formatter."
    ]
  ]);

  return errors;
}

export function validateAdminAuditMetadataUsageText({ auditRoute }) {
  const errors = [];

  if (/JSON\.stringify\(log\.metadata\)/.test(auditRoute)) {
    errors.push("AuditRoute must not serialize audit metadata inline.");
  }

  requireAllPatterns(errors, auditRoute, [
    [
      /import\s+\{\s*formatAuditMetadata\s*\}\s+from\s+["']\.\.\/utils\/formatAuditMetadata["']/,
      "AuditRoute must import the shared admin audit metadata formatter."
    ],
    [
      /formatAuditMetadata\(log\.metadata\)/,
      "AuditRoute must format audit metadata through the shared formatter."
    ]
  ]);

  return errors;
}

export function validateAdminNumberUsageText({ qualityRoute }) {
  const errors = [];

  if (/\.toFixed\(/.test(qualityRoute) || /\.toLocaleString\(/.test(qualityRoute)) {
    errors.push("QualityRoute must not format numbers with route-local numeric methods.");
  }

  requireAllPatterns(errors, qualityRoute, [
    [
      /import\s+\{\s*formatAdminDecimal,\s*formatAdminInteger\s*\}\s+from\s+["']\.\.\/utils\/formatAdminNumber["']/,
      "QualityRoute must import the shared admin number formatters."
    ],
    [
      /formatAdminInteger\(metrics\.data\?\.open_reports\)[\s\S]*formatAdminInteger\(metrics\.data\?\.needs_review_places\)[\s\S]*formatAdminInteger\(metrics\.data\?\.hidden_places\)[\s\S]*formatAdminInteger\(metrics\.data\?\.stale_provider_places\)[\s\S]*formatAdminInteger\(metrics\.data\?\.trending_places\)[\s\S]*formatAdminInteger\(metrics\.data\?\.google_places_calls_today\)/,
      "QualityRoute must format quality metric counts through the shared integer formatter."
    ],
    [
      /formatAdminInteger\(metrics\.data\.google_places_daily_call_limit\)[\s\S]*formatAdminInteger\(metrics\.data\.google_places_calls_remaining_today\)/,
      "QualityRoute must format provider budget counts through the shared integer formatter."
    ],
    [
      /formatAdminDecimal\(place\.score_7d\)[\s\S]*formatAdminDecimal\(place\.score_24h\)/,
      "QualityRoute must format trending scores through the shared decimal formatter."
    ]
  ]);

  return errors;
}

export function validateAdminModerationPanelNumericInputsText({ moderationPanel }) {
  const errors = [];

  requireAllPatterns(errors, moderationPanel, [
    [
      /const\s+visitMinutesInputMaxLength\s*=\s*3\b/,
      "PlaceModerationPanel must bound visit-duration numeric input text."
    ],
    [
      /const\s+scoreInputMaxLength\s*=\s*6\b/,
      "PlaceModerationPanel must bound score numeric input text."
    ],
    [
      /function\s+boundedNumericInputValue\(value:\s*string,\s*maxLength:\s*number\)[\s\S]*return\s+value\.slice\(0,\s*maxLength\)/,
      "PlaceModerationPanel must normalize numeric input state through one bounded helper."
    ],
    [
      /setVisitMinutes\(boundedNumericInputValue\(event\.target\.value,\s*visitMinutesInputMaxLength\)\)/,
      "PlaceModerationPanel must bound estimated-minute input state before storing it."
    ],
    [
      /setHiddenGemScore\(boundedNumericInputValue\(event\.target\.value,\s*scoreInputMaxLength\)\)[\s\S]*setPhotoSpotScore\(boundedNumericInputValue\(event\.target\.value,\s*scoreInputMaxLength\)\)[\s\S]*setTouristQualityScore\(\s*boundedNumericInputValue\(event\.target\.value,\s*scoreInputMaxLength\)\s*\)[\s\S]*setSafetyScore\(boundedNumericInputValue\(event\.target\.value,\s*scoreInputMaxLength\)\)/,
      "PlaceModerationPanel must bound all score input state before storing it."
    ],
    [
      /maxLength=\{visitMinutesInputMaxLength\}[\s\S]*maxLength=\{scoreInputMaxLength\}[\s\S]*maxLength=\{scoreInputMaxLength\}[\s\S]*maxLength=\{scoreInputMaxLength\}[\s\S]*maxLength=\{scoreInputMaxLength\}/,
      "PlaceModerationPanel numeric inputs must declare UI maxLength bounds."
    ]
  ]);

  return errors;
}

export function validateAdminModerationPanelTextInputsText({ moderationPanel }) {
  const errors = [];

  requireAllPatterns(errors, moderationPanel, [
    [
      /function\s+boundedTextInputValue\(value:\s*string,\s*maxLength:\s*number\)[\s\S]*return\s+value\.slice\(0,\s*maxLength\)/,
      "PlaceModerationPanel must normalize text input state through one bounded helper."
    ],
    [
      /setSummary\(boundedTextInputValue\(event\.target\.value,\s*maxEnrichmentSummaryLength\)\)[\s\S]*setTouristAppeal\(boundedTextInputValue\(event\.target\.value,\s*maxTouristAppealLength\)\)/,
      "PlaceModerationPanel must bound summary and tourist-appeal input state before storing it."
    ],
    [
      /setBestFor\(boundedTextInputValue\(event\.target\.value,\s*bestForInputMaxLength\)\)[\s\S]*setNotes\(boundedTextInputValue\(event\.target\.value,\s*practicalNotesInputMaxLength\)\)/,
      "PlaceModerationPanel must bound enrichment list input state before storing it."
    ],
    [
      /setBestTime\(boundedTextInputValue\(event\.target\.value,\s*maxBestTimeLength\)\)[\s\S]*setAccessibilityNotes\(\s*boundedTextInputValue\(event\.target\.value,\s*maxAccessibilityNotesLength\)\s*\)/,
      "PlaceModerationPanel must bound best-time and accessibility input state before storing it."
    ],
    [
      /setEditorialTags\(\s*boundedTextInputValue\(event\.target\.value,\s*editorialTagsInputMaxLength\)\s*\)/,
      "PlaceModerationPanel must bound editorial-tag input state before storing it."
    ],
    [
      /maxLength=\{maxEnrichmentSummaryLength\}[\s\S]*maxLength=\{maxTouristAppealLength\}[\s\S]*maxLength=\{bestForInputMaxLength\}[\s\S]*maxLength=\{maxBestTimeLength\}[\s\S]*maxLength=\{practicalNotesInputMaxLength\}[\s\S]*maxLength=\{maxAccessibilityNotesLength\}[\s\S]*maxLength=\{editorialTagsInputMaxLength\}/,
      "PlaceModerationPanel text inputs must declare UI maxLength bounds."
    ]
  ]);

  return errors;
}

export function validateAdminTextUsageText({
  auditRoute,
  loginPanel,
  moderationPanel,
  qualityRoute,
  reportsRoute
}) {
  const errors = [];

  if (/log\.ip_address\s*\?\?\s*["']["']/.test(auditRoute)) {
    errors.push("AuditRoute must not render raw audit IP addresses.");
  }
  if (/report\.description\s*\?\?\s*["']["']/.test(reportsRoute)) {
    errors.push("ReportsRoute must not render raw report descriptions.");
  }
  if (/report\.place_name\s*\?\?\s*["']Unknown place["']/.test(reportsRoute)) {
    errors.push("ReportsRoute must not render raw report place names.");
  }
  if (/\{\s*place\.name\s*\}/.test(qualityRoute)) {
    errors.push("QualityRoute must not render raw place names.");
  }
  if (/place\.city\s*\?\?\s*["']Unknown city["']/.test(qualityRoute)) {
    errors.push("QualityRoute must not render raw place cities.");
  }
  if (/\{\s*place\.name\s*\}/.test(moderationPanel)) {
    errors.push("PlaceModerationPanel must not render raw place names.");
  }
  if (/place\.address\s*\?\?\s*["']No address["']/.test(moderationPanel)) {
    errors.push("PlaceModerationPanel must not render raw place addresses.");
  }

  requireAllPatterns(errors, loginPanel, [
    [
      /import\s+\{\s*formatAdminTextSnippet\s*\}\s+from\s+["']\.\.\/utils\/formatAdminText["']/,
      "LoginPanel must import the shared admin text formatter."
    ],
    [
      /formatAdminTextSnippet\(error\s+instanceof\s+Error\s+\?\s+error\.message\s+:\s+null\)\s*\|\|\s*fallback/,
      "LoginPanel must format login errors through the shared text formatter."
    ],
    [
      /error\s*\?\s*\([\s\S]*<p\s+className=["']mt-3 max-w-full break-words text-sm font-bold text-red-700["']\s+role=["']alert["'][\s\S]*\{error\}/,
      "LoginPanel must wrap bounded login error messages."
    ]
  ]);

  requireAllPatterns(errors, auditRoute, [
    [
      /import\s+\{\s*formatAdminTextSnippet\s*\}\s+from\s+["']\.\.\/utils\/formatAdminText["']/,
      "AuditRoute must import the shared admin text formatter."
    ],
    [
      /formatAdminTextSnippet\(log\.ip_address\)/,
      "AuditRoute must format audit IP addresses through the shared text formatter."
    ],
    [
      /className=["']max-w-40 truncate p-3 font-bold["'][\s\S]*formatDisplayLabel\(log\.action\)/,
      "AuditRoute must truncate audit action labels in the table."
    ],
    [
      /className=["']max-w-48 p-3["'][\s\S]*formatDisplayLabel\(log\.entity_type\)[\s\S]*className=["']block break-all font-mono text-xs["'][\s\S]*\{log\.entity_id\}/,
      "AuditRoute must constrain audit entity labels and wrap entity IDs."
    ],
    [
      /className=["']max-w-36 truncate p-3["'][\s\S]*formatAdminTextSnippet\(log\.ip_address\)/,
      "AuditRoute must truncate audit IP address display."
    ],
    [
      /className=["']max-w-96 break-all p-3 font-mono text-xs["'][\s\S]*formatAuditMetadata\(log\.metadata\)/,
      "AuditRoute must constrain audit metadata display."
    ]
  ]);

  requireAllPatterns(errors, reportsRoute, [
    [
      /import\s+\{\s*formatAdminTextSnippet\s*\}\s+from\s+["']\.\.\/utils\/formatAdminText["']/,
      "ReportsRoute must import the shared admin text formatter."
    ],
    [
      /formatAdminTextSnippet\(report\.description\)/,
      "ReportsRoute must format report descriptions through the shared text formatter."
    ],
    [
      /formatAdminTextSnippet\(report\.place_name\)\s*\|\|\s*["']Unknown place["']/,
      "ReportsRoute must format report place names through the shared text formatter."
    ],
    [
      /className=["']max-w-36 truncate p-3 font-bold["'][\s\S]*formatDisplayLabel\(report\.reason\)/,
      "ReportsRoute must truncate report reason labels in the table."
    ],
    [
      /className=["']max-w-64 truncate p-3 text-muted["'][\s\S]*formatAdminTextSnippet\(report\.description\)/,
      "ReportsRoute must truncate report descriptions in the table."
    ],
    [
      /className=["']max-w-56 p-3["'][\s\S]*className=["']truncate font-bold["'][\s\S]*formatAdminTextSnippet\(report\.place_name\)[\s\S]*className=["']mt-1 break-all font-mono text-xs text-muted["'][\s\S]*\{report\.place_id\}/,
      "ReportsRoute must constrain report place names and wrap place IDs."
    ],
    [
      /className=["']max-w-32 truncate p-3 font-bold["'][\s\S]*formatDisplayLabel\(report\.status\)/,
      "ReportsRoute must truncate report status labels."
    ],
    [
      /className=["']max-w-36 truncate p-3 font-bold capitalize["'][\s\S]*formatDisplayLabel\(report\.place_moderation_status\)/,
      "ReportsRoute must truncate report place-status labels."
    ]
  ]);

  requireAllPatterns(errors, qualityRoute, [
    [
      /import\s+\{\s*formatAdminTextSnippet\s*\}\s+from\s+["']\.\.\/utils\/formatAdminText["']/,
      "QualityRoute must import the shared admin text formatter."
    ],
    [
      /<section\s+key=\{item\.label\}\s+className=["']min-w-0 rounded-lg border border-line bg-white p-4["'][\s\S]*<p\s+className=["']max-w-full truncate text-sm font-bold text-muted["']>\{item\.label\}<\/p>[\s\S]*<p\s+className=["']mt-2 max-w-full truncate text-2xl font-black tabular-nums["'][\s\S]*\{item\.value\s*\|\|\s*["']\.\.\.["']\}/,
      "QualityRoute must constrain summary metric card labels and values."
    ],
    [
      /formatAdminTextSnippet\(place\.name\)\s*\|\|\s*["']Unknown place["'][\s\S]*formatAdminTextSnippet\(place\.name\)\s*\|\|\s*["']Unknown place["']/,
      "QualityRoute must format trending and stale-provider place names through the shared text formatter."
    ],
    [
      /formatAdminTextSnippet\(place\.city\)\s*\|\|\s*["']Unknown city["'][\s\S]*formatAdminTextSnippet\(place\.city\)\s*\|\|\s*["']Unknown city["']/,
      "QualityRoute must format trending and stale-provider city labels through the shared text formatter."
    ],
    [
      /className=["']max-w-56 p-2["'][\s\S]*className=["']truncate font-bold["'][\s\S]*formatAdminTextSnippet\(place\.name\)[\s\S]*className=["']truncate text-xs text-muted["'][\s\S]*formatAdminTextSnippet\(place\.city\)/,
      "QualityRoute must constrain trending place and city labels."
    ],
    [
      /className=["']max-w-32 truncate p-2["'][\s\S]*formatDisplayLabel\(place\.moderation_status\)/,
      "QualityRoute must truncate trending moderation labels."
    ],
    [
      /className=["']max-w-56 p-2["'][\s\S]*className=["']truncate font-bold["'][\s\S]*formatAdminTextSnippet\(place\.name\)[\s\S]*className=["']truncate text-xs text-muted["'][\s\S]*formatAdminTextSnippet\(place\.city\)[\s\S]*className=["']max-w-32 truncate p-2["'][\s\S]*formatDisplayLabel\(place\.provider_primary\)/,
      "QualityRoute must constrain stale-provider place/city labels and provider labels."
    ]
  ]);

  requireAllPatterns(errors, moderationPanel, [
    [
      /import\s+\{\s*formatAdminTextSnippet\s*\}\s+from\s+["']\.\.\/utils\/formatAdminText["']/,
      "PlaceModerationPanel must import the shared admin text formatter."
    ],
    [
      /formatAdminTextSnippet\(place\.name\)\s*\|\|\s*["']Unknown place["']/,
      "PlaceModerationPanel must format place names through the shared text formatter."
    ],
    [
      /formatAdminTextSnippet\(place\.address\)\s*\|\|\s*["']No address["']/,
      "PlaceModerationPanel must format place addresses through the shared text formatter."
    ],
    [
      /className=["']min-w-0 max-w-full["'][\s\S]*<h2\s+className=["']max-w-xl truncate text-lg font-black["'][\s\S]*\{displayPlaceName\}[\s\S]*<p\s+className=["']max-w-xl truncate text-sm font-semibold text-muted["'][\s\S]*\{displayAddress\}/,
      "PlaceModerationPanel must constrain moderation-card place name and address display."
    ],
    [
      /className=["']mt-1 max-w-xs truncate text-xs font-bold text-muted["'][\s\S]*formatDisplayLabel\(place\.moderation_status\)/,
      "PlaceModerationPanel must truncate current moderation status display."
    ],
    [
      /actionError\s*\?\s*\([\s\S]*<p\s+className=["']mt-4 max-w-full break-words text-sm font-bold text-red-700["'][\s\S]*errorMessage\(actionError\)/,
      "PlaceModerationPanel must wrap bounded action error messages."
    ]
  ]);

  return errors;
}

export function validateAdminTimestampText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [
      /const\s+MAX_TIMESTAMP_LENGTH\s*=\s*64\b/,
      "Admin timestamp formatter must keep timestamp input length bounded."
    ],
    [
      /const\s+ISO_OFFSET_TIMESTAMP_PATTERN\s*=[\s\S]*\\d\{4\}[\s\S]*T[\s\S]*\(?:Z\|\[\+-\]\\d\{2\}:\\d\{2\}\)/,
      "Admin timestamp formatter must require ISO date-times with explicit UTC or offset designators."
    ],
    [
      /new\s+Intl\.DateTimeFormat\(\s*["']en-GB["'][\s\S]*timeZone:\s*["']UTC["'][\s\S]*timeZoneName:\s*["']short["']/,
      "Admin datetime formatter must render deterministic UTC date-times."
    ],
    [
      /new\s+Intl\.DateTimeFormat\(\s*["']en-GB["'][\s\S]*timeZone:\s*["']UTC["'][\s\S]*year:\s*["']numeric["'][\s\S]*\)/,
      "Admin date formatter must render deterministic UTC dates."
    ],
    [
      /export\s+function\s+formatAdminDateTime\(value:\s*string\s*\|\s*null\s*\|\s*undefined\):\s*string/,
      "Admin timestamp formatter must expose a nullable date-time boundary."
    ],
    [
      /export\s+function\s+formatAdminDate\(value:\s*string\s*\|\s*null\s*\|\s*undefined\):\s*string/,
      "Admin timestamp formatter must expose a nullable date boundary."
    ],
    [
      /const\s+trimmed\s*=\s*value\?\.trim\(\)\s*\?\?\s*["'][\s\S]*!trimmed\s*\|\|\s*trimmed\.length\s*>\s*MAX_TIMESTAMP_LENGTH[\s\S]*return\s+null/,
      "Admin timestamp formatter must reject missing or oversized timestamp inputs."
    ],
    [
      /if\s*\(!ISO_OFFSET_TIMESTAMP_PATTERN\.test\(trimmed\)\)\s*\{[\s\S]*return\s+null[\s\S]*\}/,
      "Admin timestamp formatter must reject non-ISO or offset-less timestamp inputs before Date parsing."
    ],
    [
      /const\s+timestamp\s*=\s*new\s+Date\(trimmed\)[\s\S]*Number\.isFinite\(timestamp\.getTime\(\)\)\s*\?\s*timestamp\s*:\s*null/,
      "Admin timestamp formatter must reject invalid parsed dates."
    ]
  ]);

  return errors;
}

export function validateAdminTimestampUsageText({
  auditRoute,
  moderationPanel,
  qualityRoute
}) {
  const errors = [];

  for (const [label, text] of [
    ["AuditRoute", auditRoute],
    ["PlaceModerationPanel", moderationPanel],
    ["QualityRoute", qualityRoute]
  ]) {
    if (/new\s+Date\s*\(/.test(text) || /\.toLocale(?:Date)?String\(/.test(text)) {
      errors.push(`${label} must not render admin timestamps with route-local Date formatting.`);
    }
  }

  requireAllPatterns(errors, auditRoute, [
    [
      /import\s+\{\s*formatAdminDateTime\s*\}\s+from\s+["']\.\.\/utils\/formatTimestamp["']/,
      "AuditRoute must import the shared admin timestamp formatter."
    ],
    [
      /formatAdminDateTime\(log\.created_at\)/,
      "AuditRoute must format audit timestamps through the shared formatter."
    ]
  ]);

  requireAllPatterns(errors, moderationPanel, [
    [
      /import\s+\{\s*formatAdminDateTime\s*\}\s+from\s+["']\.\.\/utils\/formatTimestamp["']/,
      "PlaceModerationPanel must import the shared admin timestamp formatter."
    ],
    [
      /formatAdminDateTime\(place\.data_freshness_at\)/,
      "PlaceModerationPanel must format freshness timestamps through the shared formatter."
    ]
  ]);

  requireAllPatterns(errors, qualityRoute, [
    [
      /import\s+\{\s*formatAdminDate\s*\}\s+from\s+["']\.\.\/utils\/formatTimestamp["']/,
      "QualityRoute must import the shared admin date formatter."
    ],
    [
      /formatAdminDate\(place\.data_freshness_at\)/,
      "QualityRoute must format stale-provider dates through the shared formatter."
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
