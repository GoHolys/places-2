import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  routeMatchesRateLimitPolicy,
  validateBackendRateLimitContract,
  validateGlobalRateLimitMiddleware
} from "./validate-backend-rate-limit-contract.mjs";

test("accepts backend routes with expected rate-limit policies", () => {
  assert.deepEqual(validateBackendRateLimitContract({ root: fixtureRoot() }), []);
});

test("rejects missing global middleware", () => {
  const root = fixtureRoot({
    main: mainText().replace('app.middleware("http")(rate_limit_middleware)\n', "")
  });

  assert.deepEqual(validateBackendRateLimitContract({ root }), [
    "backend app must install rate_limit_middleware."
  ]);
});

test("rejects global rate limiting with raw client identifiers", () => {
  const root = fixtureRoot({
    rateLimits: rateLimitsText()
      .replace("global_rate_limit_key(client)", "client")
      .replace(
        '    client_hash = sha256(client_identifier.encode("utf-8")).hexdigest()[:20]\n' +
          '    return f"global:{client_hash}"\n',
        "    return client_identifier\n"
      )
  });

  assert.deepEqual(validateBackendRateLimitContract({ root }), [
    "global rate-limit middleware must use a hashed client key.",
    "global rate-limit key helper must hash client identifiers."
  ]);
});

test("rejects protected writes that lose write limiting", () => {
  const root = fixtureRoot({
    savedRouter: savedRouterText().replace("    await enforce_user_write_limit(redis)\n", "")
  });

  assert.deepEqual(validateBackendRateLimitContract({ root }), [
    "backend/app/modules/saved/saved_router.py:2 POST /saved-places must use write rate-limit policy."
  ]);
});

test("rejects endpoint-specific routes that lose limiting", () => {
  const root = fixtureRoot({
    discoveryRouter: discoveryRouterText().replace("    await enforce_discovery_rate_limit(redis)\n", "")
  });

  assert.deepEqual(validateBackendRateLimitContract({ root }), [
    "backend/app/modules/discovery/discovery_router.py:2 POST /discovery/nearby must use endpoint rate-limit policy."
  ]);
});

test("rejects newly added routes without an explicit rate policy", () => {
  const root = fixtureRoot({
    usersRouter:
      usersRouterText() +
      '\n@router.post("/profile")\nasync def profile():\n    await enforce_user_write_limit(redis)\n'
  });

  assert.deepEqual(validateBackendRateLimitContract({ root }), [
    "backend/app/modules/users/users_router.py:6 has no rate-limit policy for POST /users/profile."
  ]);
});

test("detects route policy markers", () => {
  assert.equal(routeMatchesRateLimitPolicy("await enforce_auth_rate_limit(redis)", "auth"), true);
  assert.equal(routeMatchesRateLimitPolicy("await enforce_user_write_limit(redis)", "write"), true);
  assert.equal(routeMatchesRateLimitPolicy("await check_rate_limit(redis)", "endpoint"), true);
  assert.equal(
    routeMatchesRateLimitPolicy("await enforce_photo_proxy_rate_limit(redis)", "endpoint"),
    true
  );
  assert.equal(routeMatchesRateLimitPolicy("return {}", "global"), true);
  assert.equal(routeMatchesRateLimitPolicy("return {}", "auth"), false);
});

test("detects global middleware installation", () => {
  assert.deepEqual(validateGlobalRateLimitMiddleware('app.middleware("http")(rate_limit_middleware)'), []);
  assert.deepEqual(validateGlobalRateLimitMiddleware("create_app()"), [
    "backend app must install rate_limit_middleware."
  ]);
});

function fixtureRoot(overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "places-rate-contract-"));
  mkdirSync(join(root, "backend", "app", "core"), { recursive: true });
  const modules = [
    "admin",
    "analytics",
    "auth",
    "discovery",
    "places",
    "preferences",
    "saved",
    "users"
  ];
  for (const module of modules) {
    mkdirSync(join(root, "backend", "app", "modules", module), { recursive: true });
  }
  writeFileSync(join(root, "backend", "app", "main.py"), overrides.main ?? mainText());
  writeFileSync(
    join(root, "backend", "app", "core", "rate_limits.py"),
    overrides.rateLimits ?? rateLimitsText()
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "auth", "auth_router.py"),
    authRouterText()
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "users", "users_router.py"),
    overrides.usersRouter ?? usersRouterText()
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "preferences", "preferences_router.py"),
    preferencesRouterText()
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "discovery", "discovery_router.py"),
    overrides.discoveryRouter ?? discoveryRouterText()
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "places", "places_router.py"),
    placesRouterText()
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "saved", "saved_router.py"),
    overrides.savedRouter ?? savedRouterText()
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "analytics", "analytics_router.py"),
    analyticsRouterText()
  );
  writeFileSync(
    join(root, "backend", "app", "modules", "admin", "admin_router.py"),
    adminRouterText()
  );
  return root;
}

function mainText() {
  return `
from app.modules.admin.admin_router import router as admin_router
from app.modules.analytics.analytics_router import router as analytics_router
from app.modules.auth.auth_router import router as auth_router
from app.modules.discovery.discovery_router import router as discovery_router
from app.modules.places.places_router import router as places_router
from app.modules.preferences.preferences_router import router as preferences_router
from app.modules.saved.saved_router import router as saved_router
from app.modules.users.users_router import router as users_router

app.middleware("http")(rate_limit_middleware)

@app.get("/health")
async def health():
    return {}

@app.get("/ready")
async def ready():
    return {}

app.include_router(auth_router, prefix="/auth")
app.include_router(users_router, prefix="/users")
app.include_router(preferences_router, prefix="/preferences")
app.include_router(discovery_router, prefix="/discovery")
app.include_router(places_router, prefix="/places")
app.include_router(saved_router, prefix="/saved-places")
app.include_router(analytics_router, prefix="/events")
app.include_router(admin_router, prefix="/admin")
`;
}

function rateLimitsText() {
  return `
from hashlib import sha256

async def rate_limit_middleware(request, call_next):
    client = client_ip(request, trust_forwarded_for=True)
    allowed = await check_rate_limit(
        redis,
        global_rate_limit_key(client),
        limit=300,
        window_seconds=60,
    )
    return await call_next(request)

def global_rate_limit_key(client_identifier: str) -> str:
    client_hash = sha256(client_identifier.encode("utf-8")).hexdigest()[:20]
    return f"global:{client_hash}"
`;
}

function authRouterText() {
  return `
@router.post("/register")
async def register():
    await enforce_auth_rate_limit(redis)
@router.post("/login")
async def login():
    await enforce_auth_rate_limit(redis)
@router.post("/guest")
async def guest():
    await enforce_auth_rate_limit(redis)
@router.post("/refresh")
async def refresh():
    await enforce_auth_rate_limit(redis)
@router.post("/logout")
async def logout():
    await enforce_auth_rate_limit(redis)
@router.get("/me")
async def me():
    return {}
`;
}

function usersRouterText() {
  return `
@router.delete("/me")
async def delete_me():
    await enforce_user_write_limit(redis)
`;
}

function preferencesRouterText() {
  return `
@router.get("/me")
async def get_preferences():
    return {}
@router.put("/me")
async def update_preferences():
    await enforce_user_write_limit(redis)
`;
}

function discoveryRouterText() {
  return `
@router.post("/nearby")
async def nearby():
    await enforce_discovery_rate_limit(redis)
`;
}

function placesRouterText() {
  return `
@router.get("/{place_id}")
async def get_place():
    return {}
@router.post("/{place_id}/refresh")
async def refresh_place():
    await enforce_user_write_limit(redis)
@router.post("/{place_id}/report")
async def report_place():
    await check_rate_limit(redis)
@router.get("/{place_id}/photo")
async def photo():
    await enforce_photo_proxy_rate_limit(redis)
`;
}

function savedRouterText() {
  return `
@router.post("")
async def save_place():
    await enforce_user_write_limit(redis)
@router.get("")
async def list_saved():
    return {}
@router.delete("/{place_id}")
async def unsave_place():
    await enforce_user_write_limit(redis)
`;
}

function analyticsRouterText() {
  return `
@router.post("/place")
async def record_place_event():
    await check_rate_limit(redis)
`;
}

function adminRouterText() {
  return `
@router.get("/places/pending")
async def pending_places():
    return {}
@router.get("/places")
async def places():
    return {}
@router.put("/places/{place_id}/moderation")
async def moderation():
    await enforce_user_write_limit(redis)
@router.put("/places/{place_id}/enrichment")
async def enrichment():
    await enforce_user_write_limit(redis)
@router.put("/places/{place_id}/metadata")
async def metadata():
    await enforce_user_write_limit(redis)
@router.get("/reports")
async def reports():
    return {}
@router.put("/reports/{report_id}")
async def report():
    await enforce_user_write_limit(redis)
@router.get("/quality")
async def quality():
    return {}
@router.get("/quality/trending")
async def trending():
    return {}
@router.get("/quality/stale-provider")
async def stale():
    return {}
@router.get("/audit-logs")
async def audit():
    return {}
`;
}
