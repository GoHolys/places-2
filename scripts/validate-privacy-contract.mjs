#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validatePrivacyContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`privacy_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("privacy_contract_ok");
}

export function validatePrivacyContract({ root }) {
  const files = {
    usersRouter: resolve(root, "backend", "app", "modules", "users", "users_router.py"),
    usersService: resolve(root, "backend", "app", "modules", "users", "users_service.py"),
    usersRepository: resolve(root, "backend", "app", "modules", "users", "users_repository.py"),
    common: resolve(root, "backend", "app", "modules", "common.py"),
    authRepository: resolve(root, "backend", "app", "modules", "auth", "repository.py"),
    authService: resolve(root, "backend", "app", "modules", "auth", "auth_service.py"),
    userLocks: resolve(root, "backend", "app", "modules", "user_locks.py"),
    savedService: resolve(root, "backend", "app", "modules", "saved", "saved_service.py"),
    preferencesService: resolve(root, "backend", "app", "modules", "preferences", "preferences_service.py"),
    analyticsService: resolve(root, "backend", "app", "modules", "analytics", "analytics_service.py"),
    placesService: resolve(root, "backend", "app", "modules", "places", "places_service.py"),
    adminService: resolve(root, "backend", "app", "modules", "admin", "admin_service.py"),
    models: resolve(root, "backend", "app", "models.py"),
    mobileAuthApi: resolve(root, "mobile", "src", "modules", "auth", "auth.api.ts"),
    mobilePrivacy: resolve(root, "mobile", "src", "modules", "auth", "privacy.ts"),
    mobileAuthStore: resolve(root, "mobile", "src", "modules", "auth", "auth.store.ts"),
    accountScreen: resolve(root, "mobile", "src", "modules", "auth", "screens", "AccountScreen.tsx"),
    preferencesScreen: resolve(root, "mobile", "src", "modules", "preferences", "screens", "PreferencesScreen.tsx"),
    privacyDocs: resolve(root, "docs", "privacy-security.md")
  };
  const labels = {
    usersRouter: "backend/app/modules/users/users_router.py",
    usersService: "backend/app/modules/users/users_service.py",
    usersRepository: "backend/app/modules/users/users_repository.py",
    common: "backend/app/modules/common.py",
    authRepository: "backend/app/modules/auth/repository.py",
    authService: "backend/app/modules/auth/auth_service.py",
    userLocks: "backend/app/modules/user_locks.py",
    savedService: "backend/app/modules/saved/saved_service.py",
    preferencesService: "backend/app/modules/preferences/preferences_service.py",
    analyticsService: "backend/app/modules/analytics/analytics_service.py",
    placesService: "backend/app/modules/places/places_service.py",
    adminService: "backend/app/modules/admin/admin_service.py",
    models: "backend/app/models.py",
    mobileAuthApi: "mobile/src/modules/auth/auth.api.ts",
    mobilePrivacy: "mobile/src/modules/auth/privacy.ts",
    mobileAuthStore: "mobile/src/modules/auth/auth.store.ts",
    accountScreen: "mobile/src/modules/auth/screens/AccountScreen.tsx",
    preferencesScreen: "mobile/src/modules/preferences/screens/PreferencesScreen.tsx",
    privacyDocs: "docs/privacy-security.md"
  };
  const errors = [];

  for (const [key, path] of Object.entries(files)) {
    if (!existsSync(path)) {
      errors.push(`${labels[key]} is required.`);
    }
  }
  const migrationText = readMigrationText(root, errors);
  if (errors.length > 0) {
    return errors;
  }

  return [
    ...validateUserDeletionRouterText(readFileSync(files.usersRouter, "utf8")),
    ...validateUserDeletionServiceText(readFileSync(files.usersService, "utf8")),
    ...validateUserDeletionRepositoryText(readFileSync(files.usersRepository, "utf8")),
    ...validateDeletedUserAuthGuardText(readFileSync(files.common, "utf8"), readFileSync(files.authRepository, "utf8")),
    ...validateAuthRegistrationConcurrencyText(
      readFileSync(files.authRepository, "utf8"),
      readFileSync(files.authService, "utf8")
    ),
    ...validateAuthSessionMutationConcurrencyText(
      readFileSync(files.usersRepository, "utf8"),
      readFileSync(files.authRepository, "utf8"),
      readFileSync(files.authService, "utf8")
    ),
    ...validateUserScopedWriteLocksText({
      userLocksText: readFileSync(files.userLocks, "utf8"),
      usersRepositoryText: readFileSync(files.usersRepository, "utf8"),
      savedServiceText: readFileSync(files.savedService, "utf8"),
      preferencesServiceText: readFileSync(files.preferencesService, "utf8"),
      analyticsServiceText: readFileSync(files.analyticsService, "utf8"),
      placesServiceText: readFileSync(files.placesService, "utf8"),
      adminServiceText: readFileSync(files.adminService, "utf8")
    }),
    ...validateDeletedUserPersistenceText(readFileSync(files.models, "utf8"), migrationText),
    ...validateMobilePrivacyText({
      apiText: readFileSync(files.mobileAuthApi, "utf8"),
      privacyText: readFileSync(files.mobilePrivacy, "utf8"),
      authStoreText: readFileSync(files.mobileAuthStore, "utf8"),
      accountScreenText: readFileSync(files.accountScreen, "utf8"),
      preferencesScreenText: readFileSync(files.preferencesScreen, "utf8")
    }),
    ...validatePrivacyDocsText(readFileSync(files.privacyDocs, "utf8"))
  ];
}

export function validateUserDeletionRouterText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/@router\.delete\(\s*["']\/me["']\s*,\s*status_code\s*=\s*204\s*\)/, "Account deletion route must be DELETE /users/me with a 204 response."],
    [/user\s*=\s*Depends\(current_user_id\)/, "Account deletion route must require the current authenticated user."],
    [/redis\s*=\s*Depends\(get_redis\)/, "Account deletion route must use Redis-backed write limiting."],
    [/service:\s*UsersService\s*=\s*Depends\(users_service\)/, "Account deletion route must use the users service dependency."],
    [/await\s+enforce_user_write_limit\([\s\S]*user_id\s*=\s*user\.id[\s\S]*action\s*=\s*["']delete_account["'][\s\S]*limit\s*=\s*3[\s\S]*window_seconds\s*=\s*60\s*\*\s*60[\s\S]*\)/, "Account deletion route must enforce a strict per-user delete_account write limit."],
    [/await\s+service\.delete_account\(user\.id\)/, "Account deletion route must delegate deletion to the users service."]
  ]);

  if (
    !appearsBefore(
      text,
      "await enforce_user_write_limit(",
      "await service.delete_account(user.id)"
    )
  ) {
    errors.push("Account deletion route must enforce the write limit before deleting account data.");
  }

  return errors;
}

export function validateUserDeletionServiceText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/async\s+def\s+delete_account\(self,\s*user_id:\s*UUID\)\s*->\s*None:/, "Users service must expose delete_account for account deletion."],
    [/await\s+self\.repository\.soft_delete_user\(user_id\)/, "Users service must call repository soft_delete_user."],
    [/await\s+self\.repository\.session\.commit\(\)/, "Users service must commit account deletion changes."]
  ]);

  if (
    !appearsBefore(
      text,
      "await self.repository.soft_delete_user(user_id)",
      "await self.repository.session.commit()"
    )
  ) {
    errors.push("Users service must commit only after account deletion repository work completes.");
  }

  return errors;
}

export function validateUserDeletionRepositoryText(text) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/now\s*=\s*datetime\.now\(UTC\)/, "User deletion repository must timestamp deletion in UTC."],
    [/delete\(SavedPlace\)\.where\(SavedPlace\.user_id\s*==\s*user_id\)/, "User deletion must remove saved places."],
    [/delete\(UserPreferences\)\.where\(UserPreferences\.user_id\s*==\s*user_id\)/, "User deletion must remove user preferences."],
    [/update\(UserPlaceEvent\)[\s\S]*\.where\(UserPlaceEvent\.user_id\s*==\s*user_id\)[\s\S]*\.values\(\*\*deleted_user_event_anonymization_values\(\)\)/, "User deletion must anonymize user analytics events."],
    [/update\(PlaceReport\)\.where\(PlaceReport\.user_id\s*==\s*user_id\)\.values\(user_id\s*=\s*None\)/, "User deletion must remove user identity from place reports."],
    [/update\(AuditLog\)\.where\(AuditLog\.actor_user_id\s*==\s*user_id\)\.values\(actor_user_id\s*=\s*None\)/, "User deletion must remove actor identity from audit logs."],
    [/update\(User\)[\s\S]*\.where\(User\.id\s*==\s*user_id\)[\s\S]*\.values\(\*\*deleted_user_values\(now\)\)/, "User deletion must clear the user identity row through deleted_user_values."],
    [/delete\(RefreshToken\)\.where\(RefreshToken\.user_id\s*==\s*user_id\)/, "User deletion must delete server-side refresh tokens."],
    [/def\s+deleted_user_event_anonymization_values\(\)\s*->\s*dict\[str,\s*object\]:/, "User deletion must centralize analytics anonymization values."],
    [/"user_id"\s*:\s*None/, "Deleted user analytics anonymization must clear user_id."],
    [/"anonymous_session_id"\s*:\s*None/, "Deleted user analytics anonymization must clear anonymous_session_id."],
    [/"place_id"\s*:\s*None/, "Deleted user analytics anonymization must clear place_id."],
    [/"latitude"\s*:\s*None/, "Deleted user analytics anonymization must clear latitude."],
    [/"longitude"\s*:\s*None/, "Deleted user analytics anonymization must clear longitude."],
    [/"metadata_json"\s*:\s*\{\}/, "Deleted user analytics anonymization must clear metadata."],
    [/def\s+deleted_user_values\(deleted_at:\s*datetime\)\s*->\s*dict\[str,\s*object\]:/, "User deletion must centralize deleted user row values."],
    [/"email"\s*:\s*None/, "Deleted user row must clear email."],
    [/"password_hash"\s*:\s*None/, "Deleted user row must clear password_hash."],
    [/"display_name"\s*:\s*None/, "Deleted user row must clear display_name."],
    [/"avatar_url"\s*:\s*None/, "Deleted user row must clear avatar_url."],
    [/"auth_provider"\s*:\s*["']deleted["']/, "Deleted user row must mark auth_provider as deleted."],
    [/"role"\s*:\s*["']user["']/, "Deleted user row must reset role to user."],
    [/"deleted_at"\s*:\s*deleted_at/, "Deleted user row must set deleted_at."],
    [/"updated_at"\s*:\s*deleted_at/, "Deleted user row must update updated_at."]
  ]);

  return errors;
}

export function validateDeletedUserAuthGuardText(commonText, authRepositoryText) {
  const errors = [];

  requireAllPatterns(errors, commonText, [
    [/if\s+user\s+is\s+None\s+or\s+user\.deleted_at\s+is\s+not\s+None:[\s\S]*raise\s+ApiError\(\s*401\s*,\s*["']not_authenticated["']/, "Current-user dependency must reject deleted users."],
    [/if\s+payload\.token_type\s*!=\s*TokenType\.access:[\s\S]*raise\s+ApiError\(\s*401\s*,\s*["']invalid_token["']/, "Current-user dependency must require access tokens."],
    [/token\s*=\s*bearer_token_from_authorization\(authorization\)[\s\S]*decode_token\(token\)/, "Current-user dependency must normalize bearer access tokens before JWT decoding."],
    [/from\s+app\.modules\.auth\.auth_schemas\s+import\s+MAX_JWT_LENGTH[\s\S]*def\s+bearer_token_from_authorization\(authorization:\s*str\s*\|\s*None\)\s*->\s*str:[\s\S]*len\(token\)\s*<\s*32[\s\S]*len\(token\)\s*>\s*MAX_JWT_LENGTH[\s\S]*any\([\s\S]*character\.isspace\(\)\s+for\s+character\s+in\s+token[\s\S]*raise\s+ApiError\(\s*401\s*,\s*["']invalid_token["']/, "Current-user dependency must bound bearer access tokens before JWT decoding."],
    [/async\s+def\s+admin_user\(user=Depends\(current_user_id\)\):[\s\S]*if\s+user\.role\s*!=\s*UserRole\.admin\.value:/, "Admin dependency must be layered on the deleted-user-aware current_user dependency."]
  ]);
  requireAllPatterns(errors, authRepositoryText, [
    [/select\(User\)\.where\(User\.email\s*==\s*email\.lower\(\),\s*User\.deleted_at\.is_\(None\)\)/, "Auth repository email lookup must ignore deleted users."],
    [/select\(User\)\.where\(User\.id\s*==\s*user_id,\s*User\.deleted_at\.is_\(None\)\)/, "Auth repository id lookup must ignore deleted users."],
    [/select\(RefreshToken\)[\s\S]*RefreshToken\.token_hash\s*==\s*token_hash[\s\S]*RefreshToken\.revoked_at\.is_\(None\)[\s\S]*RefreshToken\.expires_at\s*>\s*datetime\.now\(UTC\)[\s\S]*\.with_for_update\(\)/, "Auth repository must row-lock active refresh tokens during rotation."]
  ]);

  return errors;
}

export function validateDeletedUserPersistenceText(modelText, migrationText) {
  return [
    ...validateDeletedUserPersistenceSourceText(modelText, "model"),
    ...validateDeletedUserPersistenceSourceText(migrationText, "migration")
  ];
}

export function validateAuthRegistrationConcurrencyText(authRepositoryText, authServiceText) {
  const errors = [];

  requireAllPatterns(errors, authRepositoryText, [
    [/async\s+def\s+get_user_by_id_for_update\(self,\s*user_id:\s*UUID\)\s*->\s*User\s*\|\s*None:[\s\S]*select\(User\)[\s\S]*User\.id\s*==\s*user_id,\s*User\.deleted_at\.is_\(None\)[\s\S]*\.with_for_update\(\)/, "Auth repository must expose a deleted-user-aware row lock for guest account upgrades."]
  ]);
  requireAllPatterns(errors, authServiceText, [
    [/from\s+sqlalchemy\.exc\s+import\s+IntegrityError/, "Auth service must import IntegrityError for registration uniqueness races."],
    [/locked_user\s*=\s*await\s+self\.repository\.get_user_by_id_for_update\(current_user\.id\)[\s\S]*user_can_be_upgraded_from_guest\(locked_user\)[\s\S]*upgrade_guest_user\([\s\S]*user\s*=\s*locked_user/, "Guest registration upgrades must lock and re-check the current user before writing account credentials."],
    [/async\s+def\s+_raise_email_exists_after_integrity_error\(self,\s*exc:\s*IntegrityError\)\s*->\s*NoReturn:[\s\S]*await\s+self\.repository\.session\.rollback\(\)[\s\S]*raise\s+ApiError\(\s*409\s*,\s*["']email_exists["']/, "Auth registration must roll back uniqueness races and return email_exists."]
  ]);

  const integrityHandlers = authServiceText.match(/except\s+IntegrityError\s+as\s+exc:/g) ?? [];
  if (integrityHandlers.length < 2) {
    errors.push("Auth registration must handle uniqueness races for both new-account and guest-upgrade writes.");
  }
  if (
    !appearsBefore(
      authServiceText,
      "locked_user = await self.repository.get_user_by_id_for_update(current_user.id)",
      "await self.repository.upgrade_guest_user("
    )
  ) {
    errors.push("Guest registration upgrades must acquire the row lock before updating the user.");
  }

  return errors;
}

export function validateAuthSessionMutationConcurrencyText(
  usersRepositoryText,
  authRepositoryText,
  authServiceText
) {
  const errors = [];

  requireAllPatterns(errors, usersRepositoryText, [
    [/if\s+not\s+await\s+active_user_exists_for_update\(self\.session,\s*user_id\):[\s\S]*return/, "Account deletion must row-lock the active user before deleting related session state."],
    [/if\s+not\s+await\s+active_user_exists_for_update\(self\.session,\s*user_id\):[\s\S]*return/, "Account deletion must no-op after a concurrent deletion removes the active user."]
  ]);
  requireAllPatterns(errors, authRepositoryText, [
    [/async\s+def\s+get_user_by_id_for_update\(self,\s*user_id:\s*UUID\)\s*->\s*User\s*\|\s*None:[\s\S]*select\(User\)[\s\S]*User\.id\s*==\s*user_id,\s*User\.deleted_at\.is_\(None\)[\s\S]*\.with_for_update\(\)/, "Auth repository must expose a deleted-user-aware user row lock for session mutations."]
  ]);
  requireAllPatterns(errors, authServiceText, [
    [/async\s+def\s+login\([\s\S]*verify_password\(request\.password,\s*user\.password_hash\)[\s\S]*locked_user\s*=\s*await\s+self\.repository\.get_user_by_id_for_update\(user\.id\)[\s\S]*issue_tokens\(locked_user\)/, "Login must re-lock the user before issuing refresh tokens."],
    [/async\s+def\s+refresh\([\s\S]*user\s*=\s*await\s+self\.repository\.get_user_by_id_for_update\(payload\.sub\)[\s\S]*stored\s*=\s*await\s+self\.repository\.get_refresh_token\(token_hash\(refresh_token\)\)[\s\S]*stored\.user_id\s*!=\s*user\.id[\s\S]*issue_tokens\(user\)/, "Refresh must lock the user before rotating refresh tokens and reject user/token mismatches."]
  ]);

  if (
    !appearsBefore(
      authServiceText,
      "locked_user = await self.repository.get_user_by_id_for_update(user.id)",
      "response = await self.issue_tokens(locked_user)"
    )
  ) {
    errors.push("Login must acquire the user row lock before token issuance.");
  }
  if (
    !appearsBefore(
      authServiceText,
      "user = await self.repository.get_user_by_id_for_update(payload.sub)",
      "stored = await self.repository.get_refresh_token(token_hash(refresh_token))"
    )
  ) {
    errors.push("Refresh must acquire the user row lock before locking the submitted refresh token.");
  }

  return errors;
}

export function validateUserScopedWriteLocksText({
  userLocksText,
  usersRepositoryText,
  savedServiceText,
  preferencesServiceText,
  analyticsServiceText,
  placesServiceText,
  adminServiceText
}) {
  const errors = [];

  requireAllPatterns(errors, userLocksText, [
    [/async\s+def\s+active_user_exists_for_update\(session:\s*AsyncSession,\s*user_id:\s*UUID\)\s*->\s*bool:[\s\S]*select\(User\.id\)[\s\S]*User\.id\s*==\s*user_id,\s*User\.deleted_at\.is_\(None\)[\s\S]*\.with_for_update\(\)/, "Shared user lock helper must row-lock active users before user-scoped writes."],
    [/async\s+def\s+require_active_user_for_update\(session:\s*AsyncSession,\s*user_id:\s*UUID\)\s*->\s*None:[\s\S]*active_user_exists_for_update\(session,\s*user_id\)[\s\S]*raise\s+ApiError\(\s*401\s*,\s*["']not_authenticated["']/, "Shared required-user lock helper must fail closed when the user was deleted."]
  ]);
  requireAllPatterns(errors, usersRepositoryText, [
    [/if\s+not\s+await\s+active_user_exists_for_update\(self\.session,\s*user_id\):[\s\S]*return/, "Account deletion must use the shared active-user row lock before deleting related data."]
  ]);
  requireAllPatterns(errors, savedServiceText, [
    [/async\s+def\s+save\([\s\S]*await\s+require_active_user_for_update\(self\.repository\.session,\s*user_id\)[\s\S]*await\s+self\.repository\.save\(/, "Saved-place save must lock the active user before writing saved data."],
    [/async\s+def\s+unsave\([\s\S]*await\s+require_active_user_for_update\(self\.repository\.session,\s*user_id\)[\s\S]*await\s+self\.repository\.unsave\(/, "Saved-place unsave must lock the active user before mutating saved data."]
  ]);
  requireAllPatterns(errors, preferencesServiceText, [
    [/async\s+def\s+update\(self,\s*user_id:\s*UUID,\s*request:\s*PreferencesUpdate\)[\s\S]*await\s+require_active_user_for_update\(self\.repository\.session,\s*user_id\)[\s\S]*await\s+self\.repository\.upsert\(user_id,\s*request\)/, "Preference updates must lock the active user before upserting preferences."]
  ]);
  requireAllPatterns(errors, analyticsServiceText, [
    [/if\s+user_id\s+is\s+not\s+None\s+and\s+not\s+await\s+active_user_exists_for_update\([\s\S]*self\.repository\.session[\s\S]*user_id[\s\S]*\):[\s\S]*return[\s\S]*await\s+self\.repository\.record_place_event\(user_id=user_id,\s*request=request\)/, "Authenticated analytics writes must lock the active user and skip deleted users before recording events."]
  ]);
  requireAllPatterns(errors, placesServiceText, [
    [/async\s+def\s+report\([\s\S]*if\s+user_id\s+is\s+not\s+None:[\s\S]*await\s+require_active_user_for_update\(self\.repository\.session,\s*user_id\)[\s\S]*await\s+self\.repository\.create_report\(/, "Authenticated report writes must lock the active user before creating reports."],
    [/async\s+def\s+refresh_for_admin\([\s\S]*external\s*=\s*await\s+self\._fetch_refresh_external_place\(place_id,\s*language_code\)[\s\S]*await\s+require_active_user_for_update\(self\.repository\.session,\s*actor_user_id\)[\s\S]*response\s*=\s*await\s+self\._persist_refreshed_place\(external\)[\s\S]*await\s+audit_repository\.audit\(/, "Admin provider refresh must lock the actor after provider fetch and before persistence or audit writes."]
  ]);

  const adminWriteLocks =
    adminServiceText.match(/await\s+require_active_user_for_update\(\s*self\.admin_repository\.session,\s*actor_user_id,\s*\)/g) ?? [];
  if (adminWriteLocks.length < 4) {
    errors.push("Admin moderation, enrichment, metadata, and report-status writes must lock the actor before audited mutations.");
  }

  return errors;
}

export function validateDeletedUserPersistenceSourceText(text, sourceLabel) {
  const errors = [];

  requireAllPatterns(errors, text, [
    [/users_auth_state_ck/, `Deleted-user ${sourceLabel} must include the users_auth_state_ck constraint.`],
    [/auth_provider\s*=\s*'email'[\s\S]*email\s+is\s+not\s+null[\s\S]*password_hash\s+is\s+not\s+null[\s\S]*deleted_at\s+is\s+null/, `Deleted-user ${sourceLabel} must constrain active email users.`],
    [/auth_provider\s*=\s*'guest'[\s\S]*email\s+is\s+null[\s\S]*password_hash\s+is\s+null[\s\S]*deleted_at\s+is\s+null/, `Deleted-user ${sourceLabel} must constrain active guest users.`],
    [/auth_provider\s*=\s*'deleted'[\s\S]*email\s+is\s+null[\s\S]*password_hash\s+is\s+null[\s\S]*display_name\s+is\s+null[\s\S]*avatar_url\s+is\s+null[\s\S]*role\s*=\s*'user'[\s\S]*deleted_at\s+is\s+not\s+null/, `Deleted-user ${sourceLabel} must constrain deleted users to cleared PII, user role, and deleted_at.`]
  ]);

  return errors;
}

export function validateMobilePrivacyText({
  apiText,
  privacyText,
  authStoreText,
  accountScreenText,
  preferencesScreenText
}) {
  const errors = [];

  requireAllPatterns(errors, apiText, [
    [/export\s+function\s+deleteAccount\(\)[\s\S]*apiRequest\(\s*["']\/users\/me["']\s*,\s*z\.undefined\(\)\s*,\s*\{[\s\S]*method\s*:\s*["']DELETE["'][\s\S]*\}\s*\)/, "Mobile auth API must call DELETE /users/me for account deletion."],
    [/import\s+\{[\s\S]*refreshTokenRequestSchema[\s\S]*\}\s+from\s+["']\.\/auth\.schemas["']/, "Mobile auth API must import the shared refresh-token request schema."],
    [/export\s+function\s+logout\(refreshToken:\s*string\)[\s\S]*const\s+parsed\s*=\s*refreshTokenRequestSchema\.parse\(\{\s*refresh_token:\s*refreshToken\s*\}\)[\s\S]*body:\s*parsed/, "Mobile logout API must validate refresh-token request bodies before sending."]
  ]);

  requireAllPatterns(errors, privacyText, [
    [/const\s+localSessionKeys\s*=\s*\[[\s\S]*["']anonymous_session_id["'][\s\S]*cachedAuthenticatedUserKey[\s\S]*\]/, "Mobile privacy must clear anonymous session and cached authenticated user keys."],
    [/const\s+sessionCachePrefixes\s*=\s*\[[\s\S]*["']last_discovery_response_v3:["'][\s\S]*["']last_discovery_response_v4:["'][\s\S]*["']last_discovery_response_v5:["'][\s\S]*["']last_discovery_response_v6:["'][\s\S]*["']place_detail_["'][\s\S]*["']preferences_onboarding_dismissed_v2:["'][\s\S]*["']preferences_onboarding_dismissed_v3:["'][\s\S]*["']saved_places_cache_v2:["'][\s\S]*\]/, "Mobile privacy must know all user/session cache prefixes."],
    [/export\s+function\s+clearLocalUserData\(\)[\s\S]*clearLocalValues\(\)/, "Mobile account deletion must clear all local user data."],
    [/readLocalKeys\(\)\.forEach\(\(key\)\s*=>\s*\{[\s\S]*localSessionKeys\.includes\(key\)[\s\S]*keyHasPrefix\(key,\s*sessionCachePrefixes\)[\s\S]*deleteLocalValue\(key\)/, "Mobile session-cache clearing must delete known session keys and cache prefixes through safe storage helpers."],
    [/await\s+deleteAccount\(\)/, "Mobile account deletion must call the backend deletion API."],
    [/clearLocalUserData\(\)/, "Mobile account deletion must clear local user data after backend deletion."],
    [/await\s+input\.clearSession\(\)/, "Mobile account deletion must clear the current session."],
    [/await\s+input\.ensureGuestSession\(\)/, "Mobile account deletion must create a replacement guest session."],
    [/return\s+prefixes\.some\(\(prefix\)\s*=>\s*key\.startsWith\(prefix\)\)/, "Mobile privacy must clear cache keys by safe prefix matching."]
  ]);
  if (!/export\s+async\s+function\s+deleteCurrentAccountData[\s\S]*await\s+deleteAccount\(\)[\s\S]*clearLocalUserData\(\)/.test(privacyText)) {
    errors.push("Mobile account deletion must not clear local data before backend deletion succeeds.");
  }
  if (!/export\s+async\s+function\s+deleteCurrentAccountData[\s\S]*clearLocalUserData\(\)[\s\S]*await\s+input\.clearSession\(\)/.test(privacyText)) {
    errors.push("Mobile account deletion must clear local data before rebuilding session state.");
  }

  requireAllPatterns(errors, authStoreText, [
    [/let\s+sessionBootstrapGeneration\s*=\s*0/, "Mobile auth store must version session bootstraps so stale async work can be invalidated."],
    [/let\s+sessionMutationQueue:\s*Promise<unknown>\s*=\s*Promise\.resolve\(\)/, "Mobile auth store must serialize session mutations."],
    [/storeSession:\s*async\s*\(session\)\s*=>\s*\{[\s\S]*invalidateSessionBootstrap\(\)[\s\S]*return\s+applySession\(set,\s*get,\s*session\)/, "Mobile auth store must invalidate in-flight bootstraps before storing a new session."],
    [/const\s+bootstrapGeneration\s*=\s*sessionBootstrapGeneration[\s\S]*bootstrapSession\(set,\s*get,\s*bootstrapGeneration\)/, "Mobile auth bootstrap must capture a generation before async session work."],
    [/clearSession:\s*async\s*\(\)\s*=>\s*\{[\s\S]*invalidateSessionBootstrap\(\)[\s\S]*await\s+runSessionMutation\(async\s*\(\)\s*=>/, "Mobile auth store clearSession must invalidate in-flight bootstraps and serialize clearing."],
    [/if\s+\(previousUserId\s+&&\s+previousUserId\s*!==\s*session\.user\.id\)\s*\{[\s\S]*clearLocalSessionCaches\(\)/, "Mobile auth store must clear session caches when the user changes."],
    [/await\s+clearTokens\(\)[\s\S]*clearCachedAuthenticatedUser\(\)[\s\S]*clearLocalSessionCaches\(\)[\s\S]*set\(\{\s*user:\s*null,\s*ready:\s*true\s*\}\)/, "Mobile auth store clearSession must clear tokens, cached user, and local session caches."],
    [/clearSession:\s*async\s*\(\)\s*=>\s*\{[\s\S]*const\s+refreshToken\s*=\s*await\s+getRefreshToken\(\);[\s\S]*await\s+clearTokens\(\)[\s\S]*clearCachedAuthenticatedUser\(\)[\s\S]*clearLocalSessionCaches\(\)[\s\S]*set\(\{\s*user:\s*null,\s*ready:\s*true\s*\}\);[\s\S]*if\s*\(refreshToken\)\s*\{[\s\S]*await\s+logout\(refreshToken\)\.catch\(\(\)\s*=>\s*undefined\)/, "Mobile auth store clearSession must clear local session state before awaiting server logout."],
    [/await\s+storeTokens\(\{[\s\S]*accessToken:\s*session\.access_token,[\s\S]*refreshToken:\s*session\.refresh_token[\s\S]*\}\);[\s\S]*if\s+\(previousUserId\s+&&\s+previousUserId\s*!==\s*session\.user\.id\)\s*\{[\s\S]*clearLocalSessionCaches\(\)[\s\S]*\}[\s\S]*cacheAuthenticatedUser\(session\.user\);[\s\S]*set\(\{\s*user:\s*session\.user,\s*ready:\s*true\s*\}\);[\s\S]*if\s*\(previousRefreshToken\s+&&\s+previousRefreshToken\s*!==\s*session\.refresh_token\)\s*\{[\s\S]*void\s+logout\(previousRefreshToken\)\.catch\(\(\)\s*=>\s*undefined\)/, "Mobile auth store must clear previous-user caches and publish replacement sessions before best-effort previous-token logout."],
    [/try\s*\{[\s\S]*await\s+storeTokens\(\{[\s\S]*accessToken:\s*session\.access_token,[\s\S]*refreshToken:\s*session\.refresh_token[\s\S]*\}\);[\s\S]*\}\s*catch\s*\(caught\)\s*\{[\s\S]*await\s+clearTokens\(\);[\s\S]*clearCachedAuthenticatedUser\(\);[\s\S]*clearLocalSessionCaches\(\);[\s\S]*set\(\{\s*user:\s*null,\s*ready:\s*true\s*\}\);[\s\S]*void\s+logout\(session\.refresh_token\)\.catch\(\(\)\s*=>\s*undefined\);[\s\S]*if\s*\(previousRefreshToken\s+&&\s+previousRefreshToken\s*!==\s*session\.refresh_token\)\s*\{[\s\S]*void\s+logout\(previousRefreshToken\)\.catch\(\(\)\s*=>\s*undefined\);[\s\S]*throw\s+caught;/, "Mobile auth store must clear local session state and revoke failed new and previous refresh tokens when session token storage fails."],
    [/async\s+function\s+clearPersistedSessionState\(\)[\s\S]*await\s+clearTokens\(\)[\s\S]*clearCachedAuthenticatedUser\(\)[\s\S]*clearLocalSessionCaches\(\)/, "Mobile auth bootstrap must clear persisted session state when token state is invalid."],
    [/subscribeAuthenticationExpired\(\(\)\s*=>\s*\{[\s\S]*invalidateSessionBootstrap\(\)[\s\S]*clearCachedAuthenticatedUser\(\)[\s\S]*clearLocalSessionCaches\(\)[\s\S]*useAuthStore\.setState\(\{\s*user:\s*null,\s*ready:\s*true\s*\}\)/, "Mobile auth store must invalidate bootstraps and clear cached user/session caches on authentication expiry."],
    [/function\s+runSessionMutation<T>\(operation:\s*\(\)\s*=>\s*Promise<T>\)[\s\S]*sessionMutationQueue\.then\(operation,\s*operation\)[\s\S]*sessionMutationQueue\s*=\s*queued\.catch\(\(\)\s*=>\s*undefined\)/, "Mobile auth store must queue session mutations even after prior mutation failures."],
    [/function\s+assertCurrentBootstrap\(bootstrapGeneration:\s*number\)[\s\S]*bootstrapGeneration\s*!==\s*sessionBootstrapGeneration[\s\S]*throw\s+new\s+SessionBootstrapSupersededError\(\)/, "Mobile auth bootstrap must reject stale async results before mutating session state."],
    [/function\s+shouldUseCachedUserAfterBootstrapFailure\(caught:\s*unknown\)[\s\S]*caught\s+instanceof\s+ApiClientError[\s\S]*caught\.status\s*===\s*0[\s\S]*caught\.code\s*===\s*["']network_error["'][\s\S]*caught\.code\s*===\s*["']request_timeout["'][\s\S]*caught\.status\s*===\s*429[\s\S]*caught\.status\s*>=\s*500/, "Mobile auth bootstrap cache fallback must be limited to network, timeout, rate-limit, and server failures."]
  ]);

  requireAllPatterns(errors, accountScreenText, [
    [/deleteCurrentAccountData\(\{\s*clearSession,\s*ensureGuestSession\s*\}\)/, "Mobile account screen must use the shared account deletion helper."],
    [/function\s+clearAuthFormInputs\(\)[\s\S]*setEmail\(\s*["']["']\s*\)[\s\S]*setDisplayName\(\s*["']["']\s*\)[\s\S]*setPassword\(\s*["']["']\s*\)/, "Mobile account screen must clear auth form input state through one helper."],
    [/function\s+clearAuthPasswordInput\(\)[\s\S]*setPassword\(\s*["']["']\s*\)/, "Mobile account screen must clear auth password input through a dedicated helper."],
    [/await\s+storeSession\(session\);\s*clearAuthFormInputs\(\);/, "Mobile account screen must clear auth form inputs after a session is stored."],
    [/async\s+function\s+submit\([\s\S]*catch\s*\(caught\)\s*\{\s*clearAuthPasswordInput\(\);\s*setError\(errorMessage\(caught,\s*["']Account request failed\.["']\)\);/, "Mobile account screen must clear auth password input after failed account requests."],
    [/await\s+deleteCurrentAccountData\(\{\s*clearSession,\s*ensureGuestSession\s*\}\);\s*clearAuthFormInputs\(\);/, "Mobile account screen must clear auth form inputs after account deletion."],
    [/await\s+ensureGuestSession\(\);\s*clearAuthFormInputs\(\);/, "Mobile account screen must clear auth form inputs after switching to guest mode."]
  ]);
  requireAllPatterns(errors, preferencesScreenText, [
    [/Alert\.alert\(\s*["']Delete account data["'][\s\S]*style:\s*["']destructive["'][\s\S]*deleteCurrentAccountData\(\{\s*clearSession,\s*ensureGuestSession\s*\}\)/, "Mobile preferences screen must confirm destructive account deletion and use the shared helper."]
  ]);

  return errors;
}

export function validatePrivacyDocsText(text) {
  const errors = [];
  const normalizedText = text.replace(/\s+/g, " ");
  const requiredTerms = [
    "Account deletion removes saved places",
    "preferences",
    "server-side refresh tokens",
    "clears user PII",
    "resets elevated role state",
    "anonymizes analytics/report/audit references",
    "lose their anonymous session identifier",
    "place link",
    "coordinates",
    "metadata",
    "ANALYTICS_EVENT_RETENTION_DAYS"
  ];

  for (const term of requiredTerms) {
    if (!normalizedText.includes(term)) {
      errors.push(`Privacy documentation must mention ${term}.`);
    }
  }

  return errors;
}

function readMigrationText(root, errors) {
  const migrationsDirectory = resolve(root, "backend", "migrations", "versions");
  if (!existsSync(migrationsDirectory)) {
    errors.push("backend/migrations/versions is required.");
    return "";
  }
  const migrationFiles = readdirSync(migrationsDirectory)
    .filter((fileName) => fileName.endsWith(".py"))
    .sort((left, right) => left.localeCompare(right));
  if (migrationFiles.length === 0) {
    errors.push("backend/migrations/versions must contain migration files.");
    return "";
  }
  return migrationFiles
    .map((fileName) => readFileSync(resolve(migrationsDirectory, fileName), "utf8"))
    .join("\n");
}

function requireAllPatterns(errors, text, requiredPatterns) {
  for (const [pattern, message] of requiredPatterns) {
    requirePattern(errors, text, pattern, message);
  }
}

function requirePattern(errors, text, pattern, message) {
  if (!pattern.test(text)) {
    errors.push(message);
  }
}

function appearsBefore(text, first, second) {
  const firstIndex = text.indexOf(first);
  const secondIndex = text.indexOf(second);
  return firstIndex >= 0 && secondIndex >= 0 && firstIndex < secondIndex;
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
