import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  extractRouteBlocks,
  parseRouteDecorator,
  routeAuthzPolicy,
  validateBackendAuthzContract
} from "./validate-backend-authz-contract.mjs";

test("accepts backend routes with the expected authz policy", () => {
  assert.deepEqual(validateBackendAuthzContract({ root: fixtureRoot() }), []);
});

test("rejects protected routes that lose their dependency", () => {
  const root = fixtureRoot({
    savedRouter: savedRouterText().replace("    user=Depends(current_user_id),\n", "")
  });

  assert.deepEqual(validateBackendAuthzContract({ root }), [
    "backend/app/modules/saved/saved_router.py:2 GET /saved-places must use authenticated authz, found public."
  ]);
});

test("rejects newly added routes without an explicit authz policy", () => {
  const root = fixtureRoot({
    usersRouter:
      usersRouterText() +
      '\n@router.get("/profile")\nasync def profile(user=Depends(current_user_id)):\n    return {}\n'
  });

  assert.deepEqual(validateBackendAuthzContract({ root }), [
    "backend/app/modules/users/users_router.py:6 has no authz policy for GET /users/profile."
  ]);
});

test("detects admin, authenticated, optional, and public policies", () => {
  assert.equal(routeAuthzPolicy("admin=Depends(admin_user)"), "admin");
  assert.equal(routeAuthzPolicy("user=Depends(current_user_id)"), "authenticated");
  assert.equal(routeAuthzPolicy("user=Depends(optional_user)"), "optional");
  assert.equal(routeAuthzPolicy("return {}"), "public");
});

test("parses multiline route decorators", () => {
  const routes = extractRouteBlocks(
    `
@router.post(
    "/nearby",
    response_model=DiscoveryNearbyResponse,
)
async def nearby(user=Depends(optional_user)):
    return {}
`,
    {
      decoratorPattern: /^\s*@router\.(get|post|put|delete|patch)\s*\(/,
      prefix: "/discovery",
      relPath: "backend/app/modules/discovery/discovery_router.py"
    }
  );

  assert.equal(routes.length, 1);
  assert.equal(routes[0].endpoint, "POST /discovery/nearby");
  assert.equal(parseRouteDecorator('@router.get("/health")', ""), "GET /health");
});

function fixtureRoot(overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "places-authz-contract-"));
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
  writeFileSync(join(root, "backend", "app", "main.py"), mainText());
  writeFileSync(
    join(root, "backend", "app", "modules", "auth", "auth_router.py"),
    overrides.authRouter ?? authRouterText()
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
    discoveryRouterText()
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

function authRouterText() {
  return `
@router.post("/register")
async def register(user=Depends(optional_user)):
    return {}
@router.post("/login")
async def login():
    return {}
@router.post("/guest")
async def guest():
    return {}
@router.post("/refresh")
async def refresh():
    return {}
@router.post("/logout")
async def logout():
    return {}
@router.get("/me")
async def me(user=Depends(current_user_id)):
    return {}
`;
}

function usersRouterText() {
  return `
@router.delete("/me")
async def delete_me(user=Depends(current_user_id)):
    return None
`;
}

function preferencesRouterText() {
  return `
@router.get("/me")
async def get_preferences(user=Depends(current_user_id)):
    return {}
@router.put("/me")
async def update_preferences(user=Depends(current_user_id)):
    return {}
`;
}

function discoveryRouterText() {
  return `
@router.post("/nearby")
async def nearby(user=Depends(optional_user)):
    return {}
`;
}

function placesRouterText() {
  return `
@router.get("/{place_id}")
async def get_place():
    return {}
@router.post("/{place_id}/refresh")
async def refresh_place(admin=Depends(admin_user)):
    return {}
@router.post("/{place_id}/report")
async def report_place(user=Depends(optional_user)):
    return None
@router.get("/{place_id}/photo")
async def photo():
    return Response()
`;
}

function savedRouterText() {
  return `
@router.get("")
async def list_saved(
    user=Depends(current_user_id),
):
    return {}
@router.post("")
async def save_place(user=Depends(current_user_id)):
    return None
@router.delete("/{place_id}")
async def unsave_place(user=Depends(current_user_id)):
    return None
`;
}

function analyticsRouterText() {
  return `
@router.post("/place")
async def record_place_event(user=Depends(optional_user)):
    return None
`;
}

function adminRouterText() {
  return `
@router.get("/places/pending")
async def pending_places(_admin=Depends(admin_user)):
    return {}
@router.get("/places")
async def places(_admin=Depends(admin_user)):
    return {}
@router.put("/places/{place_id}/moderation")
async def moderation(admin=Depends(admin_user)):
    return None
@router.put("/places/{place_id}/enrichment")
async def enrichment(admin=Depends(admin_user)):
    return None
@router.put("/places/{place_id}/metadata")
async def metadata(admin=Depends(admin_user)):
    return None
@router.get("/reports")
async def reports(_admin=Depends(admin_user)):
    return {}
@router.put("/reports/{report_id}")
async def report(admin=Depends(admin_user)):
    return None
@router.get("/quality")
async def quality(_admin=Depends(admin_user)):
    return {}
@router.get("/quality/trending")
async def trending(_admin=Depends(admin_user)):
    return {}
@router.get("/quality/stale-provider")
async def stale(_admin=Depends(admin_user)):
    return {}
@router.get("/audit-logs")
async def audit(_admin=Depends(admin_user)):
    return {}
`;
}
