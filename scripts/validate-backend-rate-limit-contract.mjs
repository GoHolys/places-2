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

const RATE_LIMIT_POLICY_BY_ENDPOINT = new Map([
  ["GET /health", "none"],
  ["GET /ready", "none"],
  ["POST /auth/register", "auth"],
  ["POST /auth/login", "auth"],
  ["POST /auth/guest", "auth"],
  ["POST /auth/logout", "auth"],
  ["POST /auth/refresh", "auth"],
  ["GET /auth/me", "global"],
  ["DELETE /users/me", "write"],
  ["GET /preferences/me", "global"],
  ["PUT /preferences/me", "write"],
  ["POST /discovery/nearby", "endpoint"],
  ["GET /places/{place_id}", "global"],
  ["POST /places/{place_id}/refresh", "write"],
  ["POST /places/{place_id}/report", "endpoint"],
  ["GET /places/{place_id}/photo", "endpoint"],
  ["GET /saved-places", "global"],
  ["POST /saved-places", "write"],
  ["DELETE /saved-places/{place_id}", "write"],
  ["POST /events/place", "endpoint"],
  ["GET /admin/places/pending", "global"],
  ["GET /admin/places", "global"],
  ["PUT /admin/places/{place_id}/moderation", "write"],
  ["PUT /admin/places/{place_id}/enrichment", "write"],
  ["PUT /admin/places/{place_id}/metadata", "write"],
  ["GET /admin/reports", "global"],
  ["PUT /admin/reports/{report_id}", "write"],
  ["GET /admin/quality", "global"],
  ["GET /admin/quality/trending", "global"],
  ["GET /admin/quality/stale-provider", "global"],
  ["GET /admin/audit-logs", "global"]
]);

if (isMainModule(import.meta.url)) {
  const errors = validateBackendRateLimitContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`backend_rate_limit_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_rate_limit_contract_ok");
}

export function validateBackendRateLimitContract({ root }) {
  const mainPath = resolve(root, "backend", "app", "main.py");
  if (!existsSync(mainPath)) {
    return ["backend/app/main.py is required."];
  }
  const rateLimitsPath = resolve(root, "backend", "app", "core", "rate_limits.py");
  if (!existsSync(rateLimitsPath)) {
    return ["backend/app/core/rate_limits.py is required."];
  }

  const mainText = readFileSync(mainPath, "utf8");
  const rateLimitsText = readFileSync(rateLimitsPath, "utf8");
  const routes = collectBackendRouteBlocks({ root, mainText });
  const errors = [
    ...routes.errors,
    ...validateGlobalRateLimitMiddleware(mainText, rateLimitsText)
  ];
  const seenEndpoints = new Set();

  for (const route of routes.routes) {
    const expectedPolicy = RATE_LIMIT_POLICY_BY_ENDPOINT.get(route.endpoint);
    seenEndpoints.add(route.endpoint);
    if (!expectedPolicy) {
      errors.push(`${route.relPath}:${route.lineNumber} has no rate-limit policy for ${route.endpoint}.`);
      continue;
    }
    if (!routeMatchesRateLimitPolicy(route.block, expectedPolicy)) {
      errors.push(
        `${route.relPath}:${route.lineNumber} ${route.endpoint} must use ${expectedPolicy} rate-limit policy.`
      );
    }
  }

  for (const endpoint of RATE_LIMIT_POLICY_BY_ENDPOINT.keys()) {
    if (!seenEndpoints.has(endpoint)) {
      errors.push(`rate-limit policy references missing backend endpoint ${endpoint}.`);
    }
  }

  return errors;
}

export function validateGlobalRateLimitMiddleware(mainText, rateLimitsText = "") {
  const errors = [];
  if (!/app\.middleware\(["']http["']\)\(rate_limit_middleware\)/.test(mainText)) {
    errors.push("backend app must install rate_limit_middleware.");
  }
  if (rateLimitsText) {
    const requiredPatterns = [
      [
        /allowed\s*=\s*await\s+check_rate_limit\([\s\S]*global_rate_limit_key\(client\)[\s\S]*limit\s*=\s*300[\s\S]*window_seconds\s*=\s*60[\s\S]*\)/,
        "global rate-limit middleware must use a hashed client key."
      ],
      [
        /from\s+hashlib\s+import\s+sha256[\s\S]*def\s+global_rate_limit_key\(client_identifier:\s*str\)\s*->\s*str:[\s\S]*sha256\(client_identifier\.encode\(["']utf-8["']\)\)\.hexdigest\(\)\[:20\][\s\S]*return\s+f["']global:\{client_hash\}["']/,
        "global rate-limit key helper must hash client identifiers."
      ]
    ];
    for (const [pattern, message] of requiredPatterns) {
      if (!pattern.test(rateLimitsText)) {
        errors.push(message);
      }
    }
  }
  return errors;
}

export function routeMatchesRateLimitPolicy(block, policy) {
  if (policy === "none" || policy === "global") {
    return true;
  }
  if (policy === "auth") {
    return /\benforce_auth_rate_limit\s*\(/.test(block);
  }
  if (policy === "write") {
    return /\benforce_user_write_limit\s*\(/.test(block);
  }
  if (policy === "endpoint") {
    return (
      /\bcheck_rate_limit\s*\(/.test(block) ||
      /\benforce_[A-Za-z0-9_]*rate_limit\s*\(/.test(block)
    );
  }
  return false;
}

export function collectBackendRouteBlocks({ root, mainText }) {
  const routes = [];
  const errors = [];
  const imports = parseRouterImports(mainText);

  routes.push(
    ...extractRouteBlocks(mainText, {
      decoratorPattern: APP_DECORATOR_PATTERN,
      prefix: "",
      relPath: "backend/app/main.py"
    })
  );

  for (const include of parseIncludedRouters(mainText)) {
    const moduleName = imports.get(include.alias);
    if (!moduleName) {
      errors.push(`backend/app/main.py includes ${include.alias}, but does not import it.`);
      continue;
    }
    const routerPath = resolve(
      root,
      "backend",
      `${moduleName.replace(/^app\./, "app.").replace(/\./g, "/")}.py`
    );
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
    const route = parseRouteDecorator(decoratorLines.join("\n"), prefix);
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
