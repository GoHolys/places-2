#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROUTER_DECORATOR_PATTERN = /@router\.(get|post|put|delete)\(\s*["']([^"']*)["']/g;
const APP_DECORATOR_PATTERN = /@app\.(get|post|put|delete)\(\s*["']([^"']*)["']/g;
const INCLUDE_ROUTER_PATTERN =
  /app\.include_router\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*,\s*prefix\s*=\s*["']([^"']+)["']/g;
const ROUTER_IMPORT_PATTERN =
  /from\s+(app\.modules\.[A-Za-z0-9_.]+)\s+import\s+router\s+as\s+([A-Za-z_][A-Za-z0-9_]*)/g;
const FRONTEND_TEXT_EXTENSIONS = new Set([".ts", ".tsx"]);
const IGNORED_FRONTEND_DIRS = new Set([
  ".expo",
  ".git",
  ".turbo",
  ".vite",
  "build",
  "coverage",
  "dist",
  "node_modules"
]);

const REQUIRED_BACKEND_ENDPOINTS = [
  "GET /health",
  "GET /ready",
  "POST /auth/register",
  "POST /auth/login",
  "POST /auth/guest",
  "POST /auth/logout",
  "POST /auth/refresh",
  "GET /auth/me",
  "DELETE /users/me",
  "GET /preferences/me",
  "PUT /preferences/me",
  "POST /discovery/nearby",
  "GET /places/{place_id}",
  "POST /places/{place_id}/refresh",
  "POST /places/{place_id}/report",
  "GET /places/{place_id}/photo",
  "GET /saved-places",
  "POST /saved-places",
  "DELETE /saved-places/{place_id}",
  "POST /events/place",
  "GET /admin/places/pending",
  "GET /admin/places",
  "PUT /admin/places/{place_id}/moderation",
  "PUT /admin/places/{place_id}/enrichment",
  "PUT /admin/places/{place_id}/metadata",
  "GET /admin/reports",
  "PUT /admin/reports/{report_id}",
  "GET /admin/quality",
  "GET /admin/quality/trending",
  "GET /admin/quality/stale-provider",
  "GET /admin/audit-logs"
];

if (isMainModule(import.meta.url)) {
  const errors = validateApiContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`api_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("api_contract_ok");
}

export function validateApiContract({ root }) {
  const backendMainPath = resolve(root, "backend", "app", "main.py");
  const errors = [];
  if (!existsSync(backendMainPath)) {
    return ["backend/app/main.py is required."];
  }

  const backendEndpoints = collectBackendEndpoints({
    root,
    mainText: readFileSync(backendMainPath, "utf8")
  });
  errors.push(...backendEndpoints.errors);
  for (const endpoint of REQUIRED_BACKEND_ENDPOINTS) {
    if (!backendEndpoints.endpoints.has(endpoint)) {
      errors.push(`backend API is missing required endpoint ${endpoint}.`);
    }
  }

  for (const relDir of ["mobile/src", "admin/src"]) {
    const frontend = collectFrontendApiCalls({ root, relDir });
    errors.push(...frontend.errors);
    for (const call of frontend.calls) {
      if (!backendEndpoints.endpoints.has(call.endpoint)) {
        errors.push(
          `${call.relPath} calls ${call.endpoint}, but no matching backend route is registered.`
        );
      }
    }
  }

  return errors;
}

export function collectBackendEndpoints({ root, mainText }) {
  const endpoints = new Set();
  const errors = [];
  const imports = parseRouterImports(mainText);
  const includedRouters = parseIncludedRouters(mainText);

  for (const endpoint of parseDecoratedRoutes(mainText, {
    decoratorPattern: APP_DECORATOR_PATTERN,
    prefix: ""
  })) {
    endpoints.add(endpoint);
  }

  for (const include of includedRouters) {
    const moduleName = imports.get(include.alias);
    if (!moduleName) {
      errors.push(`backend/app/main.py includes ${include.alias}, but does not import it.`);
      continue;
    }
    const routerPath = resolve(root, "backend", moduleName.replace(/^app\./, "app.").replace(/\./g, `${separator()}`) + ".py");
    if (!existsSync(routerPath)) {
      errors.push(`backend/app/main.py imports ${moduleName}, but ${displayPath(root, routerPath)} is missing.`);
      continue;
    }
    const routerText = readFileSync(routerPath, "utf8");
    for (const endpoint of parseDecoratedRoutes(routerText, {
      decoratorPattern: ROUTER_DECORATOR_PATTERN,
      prefix: include.prefix
    })) {
      endpoints.add(endpoint);
      endpoints.add(canonicalEndpoint(endpoint));
    }
  }

  return { endpoints, errors };
}

export function parseRouterImports(text) {
  const imports = new Map();
  for (const match of text.matchAll(ROUTER_IMPORT_PATTERN)) {
    imports.set(match[2], match[1]);
  }
  return imports;
}

export function parseIncludedRouters(text) {
  return [...text.matchAll(INCLUDE_ROUTER_PATTERN)].map((match) => ({
    alias: match[1],
    prefix: match[2]
  }));
}

export function parseDecoratedRoutes(text, { decoratorPattern, prefix }) {
  const endpoints = [];
  for (const match of text.matchAll(decoratorPattern)) {
    const method = match[1].toUpperCase();
    const routePath = normalizeRoutePath(prefix, match[2]);
    endpoints.push(`${method} ${routePath}`);
  }
  return endpoints;
}

export function collectFrontendApiCalls({ root, relDir }) {
  const directory = resolve(root, relDir);
  const calls = [];
  const errors = [];
  if (!existsSync(directory)) {
    return { calls, errors: [`${relDir}/ is required.`] };
  }

  for (const filePath of listFrontendSourceFiles(directory)) {
    const relPath = normalizePath(relative(root, filePath));
    const text = readFileSync(filePath, "utf8");
    const extracted = extractApiRequestCalls(text, { relPath });
    calls.push(...extracted.calls);
    errors.push(...extracted.errors);
  }

  return { calls, errors };
}

export function extractApiRequestCalls(text, { relPath = "source" } = {}) {
  const calls = [];
  const errors = [];
  let cursor = 0;

  while (cursor < text.length) {
    const index = text.indexOf("apiRequest(", cursor);
    if (index < 0) {
      break;
    }
    const literalStart = skipWhitespace(text, index + "apiRequest(".length);
    const literal = readStringOrTemplateLiteral(text, literalStart);
    if (!literal) {
      errors.push(`${relPath} has an apiRequest call without a literal API path.`);
      cursor = index + "apiRequest(".length;
      continue;
    }
    const endpointPath = normalizeFrontendPathLiteral(literal.value);
    if (!endpointPath) {
      errors.push(`${relPath} has an apiRequest call with an unsupported API path literal.`);
      cursor = literal.endIndex;
      continue;
    }
    const callText = text.slice(index, findCallEnd(text, literal.endIndex));
    calls.push({
      endpoint: `${extractApiRequestMethod(callText)} ${endpointPath}`,
      relPath
    });
    cursor = literal.endIndex;
  }

  return { calls, errors };
}

export function normalizeFrontendPathLiteral(value) {
  let normalized = value;
  normalized = replaceTemplateExpressions(normalized, (expression) => {
    if (isSafeUuidPathSegmentExpression(expression)) {
      return "{param}";
    }
    if (isSafeQuerySuffixExpression(expression)) {
      return "?query";
    }
    return "${unsafe}";
  });
  if (normalized.includes("${unsafe}")) {
    return null;
  }
  if (normalized.includes("?query") && !normalized.endsWith("?query")) {
    return null;
  }
  normalized = normalized.replace(/\?.*$/, "");
  normalized = normalized.replace(/\/+$/, "") || "/";
  return normalized.startsWith("/") && !normalized.includes("${") ? normalized : null;
}

function isSafeUuidPathSegmentExpression(expression) {
  return /^uuidPathSegment\(\s*[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)?\s*\)$/.test(
    expression.trim()
  );
}

function isSafeQuerySuffixExpression(expression) {
  const trimmed = expression.trim();
  const match = /^([A-Za-z_$][A-Za-z0-9_$]*)\s*\?\s*`\?\$\{\1\}`\s*:\s*(["'])\2$/.exec(
    trimmed
  );
  return Boolean(match);
}

export function normalizeRoutePath(prefix, path) {
  const combined = `${prefix}${path}`;
  const normalized = combined.replace(/\/+/g, "/").replace(/\/$/, "");
  return normalized || "/";
}

function extractApiRequestMethod(callText) {
  const match = callText.match(/\bmethod\s*:\s*["'](GET|POST|PUT|DELETE)["']/);
  return match ? match[1] : "GET";
}

function canonicalEndpoint(endpoint) {
  const [method, path] = endpoint.split(" ");
  return `${method} ${path.replace(/\{[A-Za-z_][A-Za-z0-9_]*\}/g, "{param}")}`;
}

function replaceTemplateExpressions(value, replacementForExpression) {
  let output = "";
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] !== "$" || value[index + 1] !== "{") {
      output += value[index];
      continue;
    }
    const expression = readBalancedTemplateExpression(value, index);
    if (!expression) {
      output += value.slice(index);
      break;
    }
    output += replacementForExpression(expression.value);
    index = expression.endIndex - 1;
  }
  return output;
}

function readBalancedTemplateExpression(value, startIndex) {
  let depth = 1;
  let expression = "";
  for (let index = startIndex + 2; index < value.length; index += 1) {
    const character = value[index];
    const next = value[index + 1];
    if (character === "$" && next === "{") {
      depth += 1;
      expression += "${";
      index += 1;
      continue;
    }
    if (character === "{") {
      depth += 1;
      expression += character;
      continue;
    }
    if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        return { value: expression, endIndex: index + 1 };
      }
      expression += character;
      continue;
    }
    expression += character;
  }
  return null;
}

function readStringOrTemplateLiteral(text, startIndex) {
  const quote = text[startIndex];
  if (!["'", '"', "`"].includes(quote)) {
    return null;
  }
  if (quote !== "`") {
    return readQuotedLiteral(text, startIndex, quote);
  }
  return readTemplateLiteral(text, startIndex);
}

function readQuotedLiteral(text, startIndex, quote) {
  let value = "";
  for (let index = startIndex + 1; index < text.length; index += 1) {
    const character = text[index];
    if (character === "\\") {
      value += text.slice(index, index + 2);
      index += 1;
      continue;
    }
    if (character === quote) {
      return { value, endIndex: index + 1 };
    }
    value += character;
  }
  return null;
}

function readTemplateLiteral(text, startIndex) {
  let value = "";
  let expressionDepth = 0;
  for (let index = startIndex + 1; index < text.length; index += 1) {
    const character = text[index];
    const next = text[index + 1];
    if (character === "\\") {
      value += text.slice(index, index + 2);
      index += 1;
      continue;
    }
    if (expressionDepth === 0 && character === "`") {
      return { value, endIndex: index + 1 };
    }
    if (character === "$" && next === "{") {
      expressionDepth += 1;
      value += "${";
      index += 1;
      continue;
    }
    if (expressionDepth > 0 && character === "{") {
      expressionDepth += 1;
      value += character;
      continue;
    }
    if (expressionDepth > 0 && character === "}") {
      expressionDepth -= 1;
      value += character;
      continue;
    }
    value += character;
  }
  return null;
}

function findCallEnd(text, startIndex) {
  const index = text.indexOf(");", startIndex);
  return index < 0 ? Math.min(text.length, startIndex + 800) : index + 2;
}

function skipWhitespace(text, index) {
  while (index < text.length && /\s/.test(text[index])) {
    index += 1;
  }
  return index;
}

function listFrontendSourceFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory)) {
    if (IGNORED_FRONTEND_DIRS.has(entry)) {
      continue;
    }
    const path = join(directory, entry);
    const stats = statSync(path);
    if (stats.isDirectory()) {
      files.push(...listFrontendSourceFiles(path));
      continue;
    }
    if (stats.isFile() && FRONTEND_TEXT_EXTENSIONS.has(extname(path))) {
      files.push(path);
    }
  }
  return files;
}

function displayPath(root, path) {
  return normalizePath(relative(root, path));
}

function normalizePath(path) {
  return path.replace(/\\/g, "/");
}

function separator() {
  return "/";
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
