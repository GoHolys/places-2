import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateAuthRegistrationConcurrencyText,
  validateAuthSessionMutationConcurrencyText,
  validateDeletedUserAuthGuardText,
  validateDeletedUserPersistenceSourceText,
  validateMobilePrivacyText,
  validatePrivacyContract,
  validatePrivacyDocsText,
  validateUserDeletionRepositoryText,
  validateUserDeletionRouterText,
  validateUserScopedWriteLocksText
} from "./validate-privacy-contract.mjs";

test("accepts the account deletion and privacy contract", () => {
  assert.deepEqual(validatePrivacyContract({ root: fixtureRoot() }), []);
});

test("rejects weakened backend account deletion route controls", () => {
  const errors = validateUserDeletionRouterText(
    sourceText("backend/app/modules/users/users_router.py")
      .replace("user=Depends(current_user_id)", "user=Depends(optional_user)")
      .replace('action="delete_account"', 'action="delete"')
      .replace("limit=3", "limit=30")
  );

  assert.deepEqual(errors, [
    "Account deletion route must require the current authenticated user.",
    "Account deletion route must enforce a strict per-user delete_account write limit."
  ]);
});

test("rejects weakened repository deletion and anonymization", () => {
  const errors = validateUserDeletionRepositoryText(
    sourceText("backend/app/modules/users/users_repository.py")
      .replace(
        "        await self.session.execute(\n            delete(RefreshToken).where(RefreshToken.user_id == user_id)\n        )\n",
        ""
      )
      .replace('"metadata_json": {},', '"metadata_json": {"kept": True},')
      .replace('"role": "user",', '"role": "admin",')
  );

  assert.deepEqual(errors, [
    "User deletion must delete server-side refresh tokens.",
    "Deleted user analytics anonymization must clear metadata.",
    "Deleted user row must reset role to user."
  ]);
});

test("rejects deleted-user auth and persistence drift", () => {
  const authErrors = validateDeletedUserAuthGuardText(
    sourceText("backend/app/modules/common.py").replace(
      "if user is None or user.deleted_at is not None:",
      "if user is None:"
    ),
    sourceText("backend/app/modules/auth/repository.py")
      .replace("User.email == email.lower(), User.deleted_at.is_(None)", "User.email == email.lower()")
      .replace("User.id == user_id, User.deleted_at.is_(None)", "User.id == user_id")
      .replace(
        "            .with_for_update()\n" +
          "        )\n" +
          "        return result.scalar_one_or_none()\n\n" +
          "    async def get_any_refresh_token",
        "        )\n" +
          "        return result.scalar_one_or_none()\n\n" +
          "    async def get_any_refresh_token"
      )
  );
  const persistenceErrors = validateDeletedUserPersistenceSourceText(
    sourceText("backend/app/models.py").replace("role = 'user' and ", "role = 'admin' and "),
    "model"
  );

  assert.deepEqual(authErrors, [
    "Current-user dependency must reject deleted users.",
    "Auth repository email lookup must ignore deleted users.",
    "Auth repository id lookup must ignore deleted users.",
    "Auth repository must row-lock active refresh tokens during rotation."
  ]);
  assert.deepEqual(persistenceErrors, [
    "Deleted-user model must constrain deleted users to cleared PII, user role, and deleted_at."
  ]);
});

test("rejects unbounded bearer access token decoding", () => {
  const errors = validateDeletedUserAuthGuardText(
    sourceText("backend/app/modules/common.py")
      .replace(
        "token = bearer_token_from_authorization(authorization)",
        'token = authorization.removeprefix("Bearer ").strip()'
      )
      .replace("len(token) < 32 or len(token) > MAX_JWT_LENGTH or any(", "len(token) < 32 or any("),
    sourceText("backend/app/modules/auth/repository.py")
  );

  assert.deepEqual(errors, [
    "Current-user dependency must normalize bearer access tokens before JWT decoding.",
    "Current-user dependency must bound bearer access tokens before JWT decoding."
  ]);
});

test("rejects weakened auth registration concurrency handling", () => {
  const errors = validateAuthRegistrationConcurrencyText(
    sourceText("backend/app/modules/auth/repository.py").replace(
      "    async def get_user_by_id_for_update(self, user_id: UUID) -> User | None:\n" +
        "        result = await self.session.execute(\n" +
        "            select(User)\n" +
        "            .where(User.id == user_id, User.deleted_at.is_(None))\n" +
        "            .with_for_update()\n" +
        "        )\n" +
        "        return result.scalar_one_or_none()\n\n",
      ""
    ),
    sourceText("backend/app/modules/auth/auth_service.py")
      .replace("from sqlalchemy.exc import IntegrityError\n", "")
      .replace(
        "locked_user = await self.repository.get_user_by_id_for_update(current_user.id)",
        "locked_user = current_user"
      )
      .replace("user=locked_user", "user=current_user")
      .replaceAll(
        "            except IntegrityError as exc:\n                await self._raise_email_exists_after_integrity_error(exc)\n",
        ""
      )
      .replace(
        "    async def _raise_email_exists_after_integrity_error(self, exc: IntegrityError) -> NoReturn:\n" +
          "        await self.repository.session.rollback()\n" +
          "        raise ApiError(\n" +
          "            409,\n" +
          "            \"email_exists\",\n" +
          "            \"An account with this email already exists.\",\n" +
          "        ) from exc\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Auth repository must expose a deleted-user-aware row lock for guest account upgrades.",
    "Auth service must import IntegrityError for registration uniqueness races.",
    "Guest registration upgrades must lock and re-check the current user before writing account credentials.",
    "Auth registration must roll back uniqueness races and return email_exists.",
    "Auth registration must handle uniqueness races for both new-account and guest-upgrade writes.",
    "Guest registration upgrades must acquire the row lock before updating the user."
  ]);
});

test("rejects weakened auth session/deletion lock ordering", () => {
  const errors = validateAuthSessionMutationConcurrencyText(
    sourceText("backend/app/modules/users/users_repository.py").replace(
      "        if not await active_user_exists_for_update(self.session, user_id):\n" +
        "            return\n",
      "        if False:\n            return\n"
    ),
    sourceText("backend/app/modules/auth/repository.py").replace(
      "    async def get_user_by_id_for_update(self, user_id: UUID) -> User | None:\n" +
        "        result = await self.session.execute(\n" +
        "            select(User)\n" +
        "            .where(User.id == user_id, User.deleted_at.is_(None))\n" +
        "            .with_for_update()\n" +
        "        )\n" +
        "        return result.scalar_one_or_none()\n\n",
      ""
    ),
    sourceText("backend/app/modules/auth/auth_service.py")
      .replace("locked_user = await self.repository.get_user_by_id_for_update(user.id)", "locked_user = user")
      .replace("user = await self.repository.get_user_by_id_for_update(payload.sub)", "user = await self.repository.get_user_by_id(payload.sub)")
      .replace(
        "        if stored.user_id != user.id:\n" +
          "            raise ApiError(401, \"invalid_token\", \"Refresh token is invalid or expired.\")\n",
        ""
      )
  );

  assert.deepEqual(errors, [
    "Account deletion must row-lock the active user before deleting related session state.",
    "Account deletion must no-op after a concurrent deletion removes the active user.",
    "Auth repository must expose a deleted-user-aware user row lock for session mutations.",
    "Login must re-lock the user before issuing refresh tokens.",
    "Refresh must lock the user before rotating refresh tokens and reject user/token mismatches.",
    "Login must acquire the user row lock before token issuance.",
    "Refresh must acquire the user row lock before locking the submitted refresh token."
  ]);
});

test("rejects user-scoped writes that can race account deletion", () => {
  const errors = validateUserScopedWriteLocksText({
    userLocksText: sourceText("backend/app/modules/user_locks.py")
      .replace("        .with_for_update()\n", "")
      .replace(
        "        raise ApiError(401, \"not_authenticated\", \"Authentication is required.\")",
        "        return"
      ),
    usersRepositoryText: sourceText("backend/app/modules/users/users_repository.py").replace(
      "        if not await active_user_exists_for_update(self.session, user_id):\n" +
        "            return\n",
      "        if False:\n            return\n"
    ),
    savedServiceText: sourceText("backend/app/modules/saved/saved_service.py").replaceAll(
      "        await require_active_user_for_update(self.repository.session, user_id)\n",
      ""
    ),
    preferencesServiceText: sourceText("backend/app/modules/preferences/preferences_service.py").replace(
      "        await require_active_user_for_update(self.repository.session, user_id)\n",
      ""
    ),
    analyticsServiceText: sourceText("backend/app/modules/analytics/analytics_service.py").replace(
      "        if user_id is not None and not await active_user_exists_for_update(\n" +
        "            self.repository.session,\n" +
        "            user_id,\n" +
        "        ):\n" +
        "            return\n",
      ""
    ),
    placesServiceText: sourceText("backend/app/modules/places/places_service.py")
      .replace(
        "        if user_id is not None:\n" +
          "            await require_active_user_for_update(self.repository.session, user_id)\n",
        ""
      )
      .replace(
        "        await require_active_user_for_update(self.repository.session, actor_user_id)\n",
        ""
      ),
    adminServiceText: sourceText("backend/app/modules/admin/admin_service.py").replaceAll(
      "        await require_active_user_for_update(\n" +
        "            self.admin_repository.session,\n" +
        "            actor_user_id,\n" +
        "        )\n",
      ""
    )
  });

  assert.deepEqual(errors, [
    "Shared user lock helper must row-lock active users before user-scoped writes.",
    "Shared required-user lock helper must fail closed when the user was deleted.",
    "Account deletion must use the shared active-user row lock before deleting related data.",
    "Saved-place save must lock the active user before writing saved data.",
    "Saved-place unsave must lock the active user before mutating saved data.",
    "Preference updates must lock the active user before upserting preferences.",
    "Authenticated analytics writes must lock the active user and skip deleted users before recording events.",
    "Authenticated report writes must lock the active user before creating reports.",
    "Admin provider refresh must lock the actor after provider fetch and before persistence or audit writes.",
    "Admin moderation, enrichment, metadata, and report-status writes must lock the actor before audited mutations."
  ]);
});

test("rejects weakened mobile privacy flow", () => {
  const errors = validateMobilePrivacyText({
    apiText: sourceText("mobile/src/modules/auth/auth.api.ts").replace('method: "DELETE"', 'method: "POST"'),
    privacyText: sourceText("mobile/src/modules/auth/privacy.ts")
      .replace('"anonymous_session_id", ', "")
      .replace("  await deleteAccount();\n  clearLocalUserData();", "  clearLocalUserData();\n  await deleteAccount();"),
    authStoreText: sourceText("mobile/src/modules/auth/auth.store.ts").replace(
      "((caught.status === 0 &&\n" +
        "      (caught.code === \"network_error\" || caught.code === \"request_timeout\")) ||\n" +
        "      caught.status === 429 ||\n" +
        "      caught.status >= 500)",
      "caught.status === 0 || caught.status === 429 || caught.status >= 500"
    ),
    accountScreenText: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    preferencesScreenText: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Mobile auth API must call DELETE /users/me for account deletion.",
    "Mobile privacy must clear anonymous session and cached authenticated user keys.",
    "Mobile account deletion must not clear local data before backend deletion succeeds.",
    "Mobile auth bootstrap cache fallback must be limited to network, timeout, rate-limit, and server failures."
  ]);
});

test("rejects mobile logout requests without refresh-token validation", () => {
  const errors = validateMobilePrivacyText({
    apiText: sourceText("mobile/src/modules/auth/auth.api.ts")
      .replace("  refreshTokenRequestSchema,\n", "")
      .replace("  const parsed = refreshTokenRequestSchema.parse({ refresh_token: refreshToken });\n", "")
      .replace("body: parsed", "body: { refresh_token: refreshToken }"),
    privacyText: sourceText("mobile/src/modules/auth/privacy.ts"),
    authStoreText: sourceText("mobile/src/modules/auth/auth.store.ts"),
    accountScreenText: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    preferencesScreenText: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Mobile auth API must import the shared refresh-token request schema.",
    "Mobile logout API must validate refresh-token request bodies before sending."
  ]);
});

test("rejects mobile auth stores that wait for logout before clearing local session state", () => {
  const errors = validateMobilePrivacyText({
    apiText: sourceText("mobile/src/modules/auth/auth.api.ts"),
    privacyText: sourceText("mobile/src/modules/auth/privacy.ts"),
    authStoreText: sourceText("mobile/src/modules/auth/auth.store.ts").replace(
      "      await clearTokens();\n" +
        "      clearCachedAuthenticatedUser();\n" +
        "      clearLocalSessionCaches();\n" +
        "      set({ user: null, ready: true });\n" +
        "      if (refreshToken) {\n" +
        "        await logout(refreshToken).catch(() => undefined);\n" +
        "      }\n",
      "      if (refreshToken) {\n" +
        "        await logout(refreshToken).catch(() => undefined);\n" +
        "      }\n" +
        "      await clearTokens();\n" +
        "      clearCachedAuthenticatedUser();\n" +
        "      clearLocalSessionCaches();\n" +
        "      set({ user: null, ready: true });\n"
    ),
    accountScreenText: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    preferencesScreenText: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Mobile auth store clearSession must clear local session state before awaiting server logout."
  ]);
});

test("rejects mobile auth stores that wait for previous-token logout before publishing replacement sessions", () => {
  const errors = validateMobilePrivacyText({
    apiText: sourceText("mobile/src/modules/auth/auth.api.ts"),
    privacyText: sourceText("mobile/src/modules/auth/privacy.ts"),
    authStoreText: sourceText("mobile/src/modules/auth/auth.store.ts").replace(
      "    if (previousUserId && previousUserId !== session.user.id) {\n" +
        "      clearLocalSessionCaches();\n" +
        "    }\n" +
        "    cacheAuthenticatedUser(session.user);\n" +
        "    set({ user: session.user, ready: true });\n" +
        "    if (previousRefreshToken && previousRefreshToken !== session.refresh_token) {\n" +
        "      void logout(previousRefreshToken).catch(() => undefined);\n" +
        "    }\n",
      "    if (previousRefreshToken && previousRefreshToken !== session.refresh_token) {\n" +
        "      await logout(previousRefreshToken).catch(() => undefined);\n" +
        "    }\n" +
        "    if (previousUserId && previousUserId !== session.user.id) {\n" +
        "      clearLocalSessionCaches();\n" +
        "    }\n" +
        "    cacheAuthenticatedUser(session.user);\n" +
        "    set({ user: session.user, ready: true });\n"
    ),
    accountScreenText: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    preferencesScreenText: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Mobile auth store must clear previous-user caches and publish replacement sessions before best-effort previous-token logout."
  ]);
});

test("rejects mobile auth stores that keep stale state when session token storage fails", () => {
  const errors = validateMobilePrivacyText({
    apiText: sourceText("mobile/src/modules/auth/auth.api.ts"),
    privacyText: sourceText("mobile/src/modules/auth/privacy.ts"),
    authStoreText: sourceText("mobile/src/modules/auth/auth.store.ts").replace(
      "    try {\n" +
        "      await storeTokens({\n" +
        "        accessToken: session.access_token,\n" +
        "        refreshToken: session.refresh_token\n" +
        "      });\n" +
        "    } catch (caught) {\n" +
        "      await clearTokens();\n" +
        "      clearCachedAuthenticatedUser();\n" +
        "      clearLocalSessionCaches();\n" +
        "      set({ user: null, ready: true });\n" +
        "      void logout(session.refresh_token).catch(() => undefined);\n" +
        "      if (previousRefreshToken && previousRefreshToken !== session.refresh_token) {\n" +
        "        void logout(previousRefreshToken).catch(() => undefined);\n" +
        "      }\n" +
        "      throw caught;\n" +
        "    }\n",
      "    await storeTokens({\n" +
        "      accessToken: session.access_token,\n" +
        "      refreshToken: session.refresh_token\n" +
        "    });\n"
    ),
    accountScreenText: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    preferencesScreenText: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Mobile auth store must clear local session state and revoke failed new and previous refresh tokens when session token storage fails."
  ]);
});

test("rejects mobile auth stores that leave failed new session refresh tokens active", () => {
  const errors = validateMobilePrivacyText({
    apiText: sourceText("mobile/src/modules/auth/auth.api.ts"),
    privacyText: sourceText("mobile/src/modules/auth/privacy.ts"),
    authStoreText: sourceText("mobile/src/modules/auth/auth.store.ts").replace(
      "      void logout(session.refresh_token).catch(() => undefined);\n",
      ""
    ),
    accountScreenText: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    preferencesScreenText: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Mobile auth store must clear local session state and revoke failed new and previous refresh tokens when session token storage fails."
  ]);
});

test("rejects mobile auth stores that allow stale bootstraps to mutate session state", () => {
  const errors = validateMobilePrivacyText({
    apiText: sourceText("mobile/src/modules/auth/auth.api.ts"),
    privacyText: sourceText("mobile/src/modules/auth/privacy.ts"),
    authStoreText: sourceText("mobile/src/modules/auth/auth.store.ts")
      .replace("let sessionBootstrapGeneration = 0;\n", "")
      .replace("let sessionMutationQueue: Promise<unknown> = Promise.resolve();\n", "")
      .replace("    invalidateSessionBootstrap();\n    return applySession(set, get, session);\n", "    return applySession(set, get, session);\n")
      .replace("    const bootstrapGeneration = sessionBootstrapGeneration;\n", "")
      .replace("    const promise = bootstrapSession(set, get, bootstrapGeneration);\n", "    const promise = bootstrapSession(set, get, 0);\n")
      .replace("    invalidateSessionBootstrap();\n    await runSessionMutation(async () => {\n", "    await (async () => {\n")
      .replace("  invalidateSessionBootstrap();\n  clearCachedAuthenticatedUser();", "  clearCachedAuthenticatedUser();")
      .replace(
        "function runSessionMutation<T>(operation: () => Promise<T>) {\n" +
          "  const queued = sessionMutationQueue.then(operation, operation);\n" +
          "  sessionMutationQueue = queued.catch(() => undefined);\n" +
          "  return queued;\n" +
          "}\n\n",
        ""
      )
      .replace(
        "function assertCurrentBootstrap(bootstrapGeneration: number) {\n" +
          "  if (bootstrapGeneration !== sessionBootstrapGeneration) {\n" +
          "    throw new SessionBootstrapSupersededError();\n" +
          "  }\n" +
          "}\n\n",
        ""
      ),
    accountScreenText: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx"),
    preferencesScreenText: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Mobile auth store must version session bootstraps so stale async work can be invalidated.",
    "Mobile auth store must serialize session mutations.",
    "Mobile auth store must invalidate in-flight bootstraps before storing a new session.",
    "Mobile auth bootstrap must capture a generation before async session work.",
    "Mobile auth store clearSession must invalidate in-flight bootstraps and serialize clearing.",
    "Mobile auth store must invalidate bootstraps and clear cached user/session caches on authentication expiry.",
    "Mobile auth store must queue session mutations even after prior mutation failures.",
    "Mobile auth bootstrap must reject stale async results before mutating session state."
  ]);
});

test("rejects mobile account screens that retain auth form input state after session changes", () => {
  const errors = validateMobilePrivacyText({
    apiText: sourceText("mobile/src/modules/auth/auth.api.ts"),
    privacyText: sourceText("mobile/src/modules/auth/privacy.ts"),
    authStoreText: sourceText("mobile/src/modules/auth/auth.store.ts"),
    accountScreenText: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx")
      .replace(
        "  function clearAuthFormInputs() {\n" +
          "    setEmail(\"\");\n" +
          "    setDisplayName(\"\");\n" +
          "    setPassword(\"\");\n" +
          "  }\n\n",
        ""
      )
      .replace("      clearAuthFormInputs();\n", "")
      .replace("      clearAuthFormInputs();\n", "")
      .replace("      clearAuthFormInputs();\n", ""),
    preferencesScreenText: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Mobile account screen must clear auth form input state through one helper.",
    "Mobile account screen must clear auth form inputs after a session is stored.",
    "Mobile account screen must clear auth form inputs after account deletion.",
    "Mobile account screen must clear auth form inputs after switching to guest mode."
  ]);
});

test("rejects mobile account screens that retain passwords after failed account requests", () => {
  const errors = validateMobilePrivacyText({
    apiText: sourceText("mobile/src/modules/auth/auth.api.ts"),
    privacyText: sourceText("mobile/src/modules/auth/privacy.ts"),
    authStoreText: sourceText("mobile/src/modules/auth/auth.store.ts"),
    accountScreenText: sourceText("mobile/src/modules/auth/screens/AccountScreen.tsx")
      .replace(
        "  function clearAuthPasswordInput() {\n" +
          "    setPassword(\"\");\n" +
          "  }\n\n",
        ""
      )
      .replace(
        "      clearAuthPasswordInput();\n" +
          "      setError(errorMessage(caught, \"Account request failed.\"));",
        "      setError(errorMessage(caught, \"Account request failed.\"));"
      ),
    preferencesScreenText: sourceText("mobile/src/modules/preferences/screens/PreferencesScreen.tsx")
  });

  assert.deepEqual(errors, [
    "Mobile account screen must clear auth password input through a dedicated helper.",
    "Mobile account screen must clear auth password input after failed account requests."
  ]);
});

test("rejects incomplete privacy documentation", () => {
  const errors = validatePrivacyDocsText(
    sourceText("docs/privacy-security.md")
      .replace("Account deletion removes saved places", "Account deletion handles user requests")
      .replace("server-side refresh tokens", "server tokens")
      .replace("anonymizes analytics/report/audit references", "updates linked references")
  );

  assert.deepEqual(errors, [
    "Privacy documentation must mention Account deletion removes saved places.",
    "Privacy documentation must mention server-side refresh tokens.",
    "Privacy documentation must mention anonymizes analytics/report/audit references."
  ]);
});

test("validates privacy contract from a root directory", () => {
  assert.deepEqual(validatePrivacyContract({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-privacy-contract-"));
  for (const relativePath of [
    "backend/app/modules/users/users_router.py",
    "backend/app/modules/users/users_service.py",
    "backend/app/modules/users/users_repository.py",
    "backend/app/modules/common.py",
    "backend/app/modules/auth/repository.py",
    "backend/app/modules/auth/auth_service.py",
    "backend/app/modules/user_locks.py",
    "backend/app/modules/saved/saved_service.py",
    "backend/app/modules/preferences/preferences_service.py",
    "backend/app/modules/analytics/analytics_service.py",
    "backend/app/modules/places/places_service.py",
    "backend/app/modules/admin/admin_service.py",
    "backend/app/models.py",
    "mobile/src/modules/auth/auth.api.ts",
    "mobile/src/modules/auth/privacy.ts",
    "mobile/src/modules/auth/auth.store.ts",
    "mobile/src/modules/auth/screens/AccountScreen.tsx",
    "mobile/src/modules/preferences/screens/PreferencesScreen.tsx",
    "docs/privacy-security.md",
    "backend/migrations/versions/0001_initial.py"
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
