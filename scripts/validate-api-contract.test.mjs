import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  extractApiRequestCalls,
  normalizeFrontendPathLiteral,
  parseDecoratedRoutes,
  validateApiContract
} from "./validate-api-contract.mjs";

test("accepts registered backend routes and frontend API calls", () => {
  const root = fixtureRoot();

  assert.deepEqual(validateApiContract({ root }), []);
});

test("rejects missing required backend endpoints", () => {
  const root = fixtureRoot({
    authRouter: authRouterText().replace('@router.post("/guest", status_code=201)\n', "")
  });

  assert.deepEqual(validateApiContract({ root }), [
    "backend API is missing required endpoint POST /auth/guest.",
    "mobile/src/api.ts calls POST /auth/guest, but no matching backend route is registered."
  ]);
});

test("rejects frontend API calls without matching backend routes", () => {
  const root = fixtureRoot({
    mobileApi: 'apiRequest("/missing/route", schema);\n'
  });

  assert.deepEqual(validateApiContract({ root }), [
    "mobile/src/api.ts calls GET /missing/route, but no matching backend route is registered."
  ]);
});

test("normalizes frontend template paths and query suffixes", () => {
  assert.equal(
    normalizeFrontendPathLiteral("/saved-places/${uuidPathSegment(placeId)}${query ? `?${query}` : \"\"}"),
    "/saved-places/{param}"
  );
  assert.equal(
    normalizeFrontendPathLiteral("/admin/places/${uuidPathSegment(placeId)}/moderation"),
    "/admin/places/{param}/moderation"
  );
  assert.equal(normalizeFrontendPathLiteral("/places/${placeId}"), null);
  assert.equal(normalizeFrontendPathLiteral("/places/${encodeURIComponent(placeId)}"), null);
  assert.equal(
    normalizeFrontendPathLiteral("/places/${query ? `?${query}` : \"\"}/unsafe"),
    null
  );
});

test("extracts apiRequest calls with inferred and explicit methods", () => {
  const parsed = extractApiRequestCalls(
    'apiRequest("/auth/me", schema);\n' +
      'apiRequest(`/places/${uuidPathSegment(placeId)}/report`, z.undefined(), { method: "POST" });\n',
    { relPath: "fixture.ts" }
  );

  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.calls, [
    { endpoint: "GET /auth/me", relPath: "fixture.ts" },
    { endpoint: "POST /places/{param}/report", relPath: "fixture.ts" }
  ]);
});

test("rejects apiRequest template paths without safe path segment helpers", () => {
  const parsed = extractApiRequestCalls(
    "apiRequest(`/places/${placeId}`, schema);\n" +
      "apiRequest(`/places/${encodeURIComponent(placeId)}/report`, schema, { method: \"POST\" });\n",
    { relPath: "fixture.ts" }
  );

  assert.deepEqual(parsed.calls, []);
  assert.deepEqual(parsed.errors, [
    "fixture.ts has an apiRequest call with an unsupported API path literal.",
    "fixture.ts has an apiRequest call with an unsupported API path literal."
  ]);
});

test("parses decorated backend routes", () => {
  assert.deepEqual(
    parseDecoratedRoutes('@router.get("")\n@router.post("/{place_id}/refresh")\n', {
      decoratorPattern: /@router\.(get|post|put|delete)\(\s*["']([^"']*)["']/g,
      prefix: "/places"
    }),
    ["GET /places", "POST /places/{place_id}/refresh"]
  );
});

function fixtureRoot({
  authRouter = authRouterText(),
  mobileApi = mobileApiText(),
  adminApi = adminApiText()
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "places-api-contract-"));
  mkdirSync(join(root, "backend", "app", "modules", "auth"), { recursive: true });
  mkdirSync(join(root, "backend", "app", "modules", "users"), { recursive: true });
  mkdirSync(join(root, "backend", "app", "modules", "preferences"), { recursive: true });
  mkdirSync(join(root, "backend", "app", "modules", "discovery"), { recursive: true });
  mkdirSync(join(root, "backend", "app", "modules", "places"), { recursive: true });
  mkdirSync(join(root, "backend", "app", "modules", "saved"), { recursive: true });
  mkdirSync(join(root, "backend", "app", "modules", "analytics"), { recursive: true });
  mkdirSync(join(root, "backend", "app", "modules", "admin"), { recursive: true });
  mkdirSync(join(root, "mobile", "src"), { recursive: true });
  mkdirSync(join(root, "admin", "src"), { recursive: true });

  writeFileSync(join(root, "backend", "app", "main.py"), mainText());
  writeFileSync(join(root, "backend", "app", "modules", "auth", "auth_router.py"), authRouter);
  writeFileSync(
    join(root, "backend", "app", "modules", "users", "users_router.py"),
    '@router.delete("/me", status_code=204)\n'
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "preferences", "preferences_router.py"),
    '@router.get("/me")\n@router.put("/me")\n'
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "discovery", "discovery_router.py"),
    '@router.post("/nearby")\n'
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "places", "places_router.py"),
    '@router.get("/{place_id}")\n' +
      '@router.post("/{place_id}/refresh")\n' +
      '@router.post("/{place_id}/report")\n' +
      '@router.get("/{place_id}/photo")\n'
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "saved", "saved_router.py"),
    '@router.get("")\n@router.post("")\n@router.delete("/{place_id}")\n'
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "analytics", "analytics_router.py"),
    '@router.post("/place")\n'
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "admin", "admin_router.py"),
    '@router.get("/places/pending")\n' +
      '@router.get("/places")\n' +
      '@router.put("/places/{place_id}/moderation")\n' +
      '@router.put("/places/{place_id}/enrichment")\n' +
      '@router.put("/places/{place_id}/metadata")\n' +
      '@router.get("/reports")\n' +
      '@router.put("/reports/{report_id}")\n' +
      '@router.get("/quality")\n' +
      '@router.get("/quality/trending")\n' +
      '@router.get("/quality/stale-provider")\n' +
      '@router.get("/audit-logs")\n'
  );
  writeFileSync(join(root, "mobile", "src", "api.ts"), mobileApi);
  writeFileSync(join(root, "admin", "src", "api.ts"), adminApi);
  return root;
}

function mainText() {
  return [
    "from app.modules.admin.admin_router import router as admin_router",
    "from app.modules.analytics.analytics_router import router as analytics_router",
    "from app.modules.auth.auth_router import router as auth_router",
    "from app.modules.discovery.discovery_router import router as discovery_router",
    "from app.modules.places.places_router import router as places_router",
    "from app.modules.preferences.preferences_router import router as preferences_router",
    "from app.modules.saved.saved_router import router as saved_router",
    "from app.modules.users.users_router import router as users_router",
    "",
    'app.include_router(auth_router, prefix="/auth")',
    'app.include_router(users_router, prefix="/users")',
    'app.include_router(preferences_router, prefix="/preferences")',
    'app.include_router(discovery_router, prefix="/discovery")',
    'app.include_router(places_router, prefix="/places")',
    'app.include_router(saved_router, prefix="/saved-places")',
    'app.include_router(analytics_router, prefix="/events")',
    'app.include_router(admin_router, prefix="/admin")',
    '@app.get("/health")',
    '@app.get("/ready")'
  ].join("\n");
}

function authRouterText() {
  return [
    '@router.post("/register", status_code=201)',
    '@router.post("/login")',
    '@router.post("/guest", status_code=201)',
    '@router.post("/refresh")',
    '@router.post("/logout", status_code=204)',
    '@router.get("/me")'
  ].join("\n") + "\n";
}

function mobileApiText() {
  return [
    'apiRequest("/auth/register", schema, { method: "POST" });',
    'apiRequest("/auth/login", schema, { method: "POST" });',
    'apiRequest("/auth/guest", schema, { method: "POST" });',
    'apiRequest("/auth/logout", schema, { method: "POST" });',
    'apiRequest("/auth/me", schema);',
    'apiRequest("/users/me", schema, { method: "DELETE" });',
    'apiRequest("/preferences/me", schema);',
    'apiRequest("/preferences/me", schema, { method: "PUT" });',
    'apiRequest("/discovery/nearby", schema, { method: "POST" });',
    'apiRequest(`/places/${uuidPathSegment(placeId)}`, schema);',
    'apiRequest(`/places/${uuidPathSegment(placeId)}/report`, schema, { method: "POST" });',
    'apiRequest("/saved-places", schema);',
    'apiRequest("/saved-places", schema, { method: "POST" });',
    'apiRequest(`/saved-places/${uuidPathSegment(placeId)}${query ? `?${query}` : ""}`, schema, { method: "DELETE" });',
    'apiRequest("/events/place", schema, { method: "POST" });'
  ].join("\n") + "\n";
}

function adminApiText() {
  return [
    'apiRequest("/auth/login", schema, { method: "POST" });',
    'apiRequest("/auth/logout", schema, { method: "POST" });',
    'apiRequest(`/admin/places${query ? `?${query}` : ""}`, schema);',
    'apiRequest("/admin/reports", schema);',
    'apiRequest("/admin/quality", schema);',
    'apiRequest("/admin/quality/trending", schema);',
    'apiRequest("/admin/quality/stale-provider", schema);',
    'apiRequest("/admin/audit-logs", schema);',
    'apiRequest(`/admin/places/${uuidPathSegment(placeId)}/moderation`, schema, { method: "PUT" });',
    'apiRequest(`/places/${uuidPathSegment(placeId)}/refresh`, schema, { method: "POST" });',
    'apiRequest(`/admin/places/${uuidPathSegment(placeId)}/enrichment`, schema, { method: "PUT" });',
    'apiRequest(`/admin/places/${uuidPathSegment(placeId)}/metadata`, schema, { method: "PUT" });',
    'apiRequest(`/admin/reports/${uuidPathSegment(reportId)}`, schema, { method: "PUT" });'
  ].join("\n") + "\n";
}
