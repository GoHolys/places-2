#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const APP_DECORATOR_PATTERN = /^\s*@app\.(get|post|put|delete|patch)\s*\(/;
const ROUTER_DECORATOR_PATTERN = /^\s*@router\.(get|post|put|delete|patch)\s*\(/;
const INCLUDE_ROUTER_PATTERN =
  /app\.include_router\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*,\s*prefix\s*=\s*["']([^"']+)["']/g;
const ROUTER_IMPORT_PATTERN =
  /from\s+(app\.modules\.[A-Za-z0-9_.]+)\s+import\s+router\s+as\s+([A-Za-z_][A-Za-z0-9_]*)/g;

const AUTHZ_POLICY_BY_ENDPOINT = new Map([
  ["GET /health", "public"],
  ["GET /ready", "public"],
  ["POST /auth/register", "optional"],
  ["POST /auth/login", "public"],
  ["POST /auth/guest", "public"],
  ["POST /auth/logout", "public"],
  ["POST /auth/refresh", "public"],
  ["GET /auth/me", "authenticated"],
  ["DELETE /users/me", "authenticated"],
  ["GET /preferences/me", "authenticated"],
  ["PUT /preferences/me", "authenticated"],
  ["POST /discovery/nearby", "optional"],
  ["GET /places/{place_id}", "public"],
  ["POST /places/{place_id}/refresh", "admin"],
  ["POST /places/{place_id}/report", "optional"],
  ["GET /places/{place_id}/photo", "public"],
  ["GET /saved-places", "authenticated"],
  ["POST /saved-places", "authenticated"],
  ["DELETE /saved-places/{place_id}", "authenticated"],
  ["POST /events/place", "optional"],
  ["GET /admin/places/pending", "admin"],
  ["GET /admin/places", "admin"],
  ["PUT /admin/places/{place_id}/moderation", "admin"],
  ["PUT /admin/places/{place_id}/enrichment", "admin"],
  ["PUT /admin/places/{place_id}/metadata", "admin"],
  ["GET /admin/reports", "admin"],
  ["PUT /admin/reports/{report_id}", "admin"],
  ["GET /admin/quality", "admin"],
  ["GET /admin/quality/trending", "admin"],
  ["GET /admin/quality/stale-provider", "admin"],
  ["GET /admin/audit-logs", "admin"]
]);

if (isMainModule(import.meta.url)) {
  const errors = validateBackendAuthzContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`backend_authz_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_authz_contract_ok");
}

export function validateBackendAuthzContract({ root }) {
  const mainPath = resolve(root, "backend", "app", "main.py");
  if (!existsSync(mainPath)) {
    return ["backend/app/main.py is required."];
  }
  const routes = collectBackendRouteBlocks({
    root,
    mainText: readFileSync(mainPath, "utf8")
  });
  const errors = [...routes.errors];
  const seenEndpoints = new Set();

  for (const route of routes.routes) {
    const expectedPolicy = AUTHZ_POLICY_BY_ENDPOINT.get(route.endpoint);
    seenEndpoints.add(route.endpoint);
    if (!expectedPolicy) {
      errors.push(`${route.relPath}:${route.lineNumber} has no authz policy for ${route.endpoint}.`);
      continue;
    }
    const actualPolicy = routeAuthzPolicy(route.block);
    if (actualPolicy !== expectedPolicy) {
      errors.push(
        `${route.relPath}:${route.lineNumber} ${route.endpoint} must use ${expectedPolicy} authz, found ${actualPolicy}.`
      );
    }
  }

  for (const endpoint of AUTHZ_POLICY_BY_ENDPOINT.keys()) {
    if (!seenEndpoints.has(endpoint)) {
      errors.push(`authz policy references missing backend endpoint ${endpoint}.`);
    }
  }

  return errors;
}

export function collectBackendRouteBlocks({ root, mainText }) {
  const routes = [];
  const errors = [];
  const imports = parseRouterImports(mainText);

  for (const route of extractRouteBlocks(mainText, {
    decoratorPattern: APP_DECORATOR_PATTERN,
    prefix: "",
    relPath: "backend/app/main.py"
  })) {
    routes.push(route);
  }

  for (const include of parseIncludedRouters(mainText)) {
    const moduleName = imports.get(include.alias);
    if (!moduleName) {
      errors.push(`backend/app/main.py includes ${include.alias}, but does not import it.`);
      continue;
    }
    const routerPath = resolve(root, "backend", `${moduleName.replace(/^app\./, "app.").replace(/\./g, "/")}.py`);
    if (!existsSync(routerPath)) {
      errors.push(`backend/app/main.py imports ${moduleName}, but ${displayPath(root, routerPath)} is missing.`);
      continue;
    }
    routes.push(
      ...extractRouteBlocks(readFileSync(routerPath, "utf8"), {
        decoratorPattern: ROUTER_DECORATOR_PATTERN,
        prefix: include.prefix,
        relPath: displayPath(root, routerPath)
      })
    );
  }

  return { routes, errors };
}

export function routeAuthzPolicy(block) {
  const hasAdmin = /\bDepends\(\s*admin_user\s*\)/.test(block);
  const hasCurrentUser = /\bDepends\(\s*current_user_id\s*\)/.test(block);
  const hasOptionalUser = /\bDepends\(\s*optional_user\s*\)/.test(block);
  if (hasAdmin) {
    return "admin";
  }
  if (hasCurrentUser) {
    return "authenticated";
  }
  if (hasOptionalUser) {
    return "optional";
  }
  return "public";
}

export function extractRouteBlocks(text, { decoratorPattern, prefix, relPath }) {
  const lines = text.split(/\r?\n/);
  const routes = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!decoratorPattern.test(line)) {
      continue;
    }
    const startLine = index + 1;
    const decoratorLines = [line];
    let balance = parenBalance(line);
    while (balance > 0 && index + 1 < lines.length) {
      index += 1;
      decoratorLines.push(lines[index]);
      balance += parenBalance(lines[index]);
    }
    const decorator = decoratorLines.join("\n");
    const route = parseRouteDecorator(decorator, prefix);
    const blockStart = index + 1;
    let blockEnd = lines.length;
    for (let next = blockStart; next < lines.length; next += 1) {
      if (decoratorPattern.test(lines[next])) {
        blockEnd = next;
        break;
      }
    }
    if (route) {
      routes.push({
        endpoint: route,
        lineNumber: startLine,
        relPath,
        block: lines.slice(blockStart, blockEnd).join("\n")
      });
    }
  }
  return routes;
}

export function parseRouteDecorator(decorator, prefix) {
  const match = decorator.match(/@(?:router|app)\.(get|post|put|delete|patch)\s*\(\s*["']([^"']*)["']/);
  if (!match) {
    return null;
  }
  return `${match[1].toUpperCase()} ${normalizeRoutePath(prefix, match[2])}`;
}

function parseRouterImports(text) {
  const imports = new Map();
  for (const match of text.matchAll(ROUTER_IMPORT_PATTERN)) {
    imports.set(match[2], match[1]);
  }
  return imports;
}

function parseIncludedRouters(text) {
  return [...text.matchAll(INCLUDE_ROUTER_PATTERN)].map((match) => ({
    alias: match[1],
    prefix: match[2]
  }));
}

function normalizeRoutePath(prefix, path) {
  const combined = `${prefix}${path}`;
  const normalized = combined.replace(/\/+/g, "/").replace(/\/$/, "");
  return normalized || "/";
}

function parenBalance(line) {
  let balance = 0;
  let quote = null;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quote !== null) {
      if (character === "\\") {
        index += 1;
        continue;
      }
      if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character === "(") {
      balance += 1;
    } else if (character === ")") {
      balance -= 1;
    }
  }
  return balance;
}

function displayPath(root, path) {
  return relative(root, path).replace(/\\/g, "/");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
