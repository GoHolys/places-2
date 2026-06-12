#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=()"
};

const REQUIRED_PRODUCTION_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy": "default-src 'none'"
};

if (isMainModule(import.meta.url)) {
  const errors = validateBackendSecurityHeaders({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`backend_security_headers_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_security_headers_ok");
}

export function validateBackendSecurityHeaders({ root }) {
  const mainPath = resolve(root, "backend", "app", "main.py");
  const headersPath = resolve(root, "backend", "app", "core", "security_headers.py");
  const errors = [];

  if (!existsSync(mainPath)) {
    errors.push("backend/app/main.py is required.");
  }
  if (!existsSync(headersPath)) {
    errors.push("backend/app/core/security_headers.py is required.");
  }
  if (errors.length > 0) {
    return errors;
  }

  return [
    ...validateMainMiddleware(readFileSync(mainPath, "utf8")),
    ...validateSecurityHeadersText(readFileSync(headersPath, "utf8"))
  ];
}

export function validateMainMiddleware(text) {
  const errors = [];
  if (
    !/from\s+app\.core\.security_headers\s+import\s+security_headers_middleware\b/.test(text)
  ) {
    errors.push("backend/app/main.py must import security_headers_middleware.");
  }
  if (!/app\.middleware\(["']http["']\)\(security_headers_middleware\)/.test(text)) {
    errors.push("backend app must install security_headers_middleware.");
  }
  return errors;
}

export function validateSecurityHeadersText(text) {
  const errors = [];
  const headerCalls = parseSetHeaderCalls(text);

  if (!/def\s+apply_security_headers\s*\(/.test(text)) {
    errors.push("backend/app/core/security_headers.py must define apply_security_headers.");
  }

  for (const [headerName, expectedValue] of Object.entries(REQUIRED_BASE_HEADERS)) {
    if (headerCalls.get(headerName) !== expectedValue) {
      errors.push(`backend API responses must set ${headerName} to ${expectedValue}.`);
    }
  }

  const productionBlock = text.slice(text.indexOf("if production:"));
  for (const [headerName, expectedValue] of Object.entries(REQUIRED_PRODUCTION_HEADERS)) {
    if (!productionBlock.includes(headerName) || !productionBlock.includes(expectedValue)) {
      errors.push(`production backend API responses must set ${headerName} to ${expectedValue}.`);
    }
  }

  if (
    !/if\s+prevent_http_cache:\s*\r?\n\s+response\.headers\[\s*["']Cache-Control["']\s*\]\s*=\s*["']no-store["']/.test(
      text
    )
  ) {
    errors.push("backend API responses must set Cache-Control: no-store when cache prevention is enabled.");
  }

  if (
    !/PHOTO_PROXY_PATH_PATTERN\s*=\s*re\.compile\([\s\S]*\^\/places\/\[0-9a-fA-F\]\{8\}-\[0-9a-fA-F\]\{4\}-\[1-5\]\[0-9a-fA-F\]\{3\}-[\s\S]*\[89abAB\]\[0-9a-fA-F\]\{3\}-\[0-9a-fA-F\]\{12\}\/photo\$/.test(
      text
    )
  ) {
    errors.push("backend photo proxy cache exception must be limited to /places/{uuid}/photo paths.");
  }
  if (
    !/def\s+should_prevent_http_cache\s*\(\s*path:\s*str\s*\)[\s\S]*return\s+PHOTO_PROXY_PATH_PATTERN\.fullmatch\(path\)\s+is\s+None/.test(
      text
    )
  ) {
    errors.push("backend cache policy must keep only photo proxy responses cacheable by infrastructure.");
  }

  if (
    !/def\s+set_header_if_missing\s*\(\s*response:\s*Response,\s*name:\s*str,\s*value:\s*str\s*\)[\s\S]*if\s+name\s+not\s+in\s+response\.headers:\s*\r?\n\s+response\.headers\[name\]\s*=\s*value/.test(
      text
    )
  ) {
    errors.push("backend security headers must preserve explicit per-response header overrides.");
  }

  if (
    !/apply_security_headers\([\s\S]*production\s*=\s*get_settings\(\)\.is_production[\s\S]*prevent_http_cache\s*=\s*should_prevent_http_cache\(\s*request\.url\.path\s*\)/.test(
      text
    )
  ) {
    errors.push("backend security header middleware must use production settings and per-path cache policy.");
  }

  return errors;
}

export function parseSetHeaderCalls(text) {
  const headers = new Map();
  const pattern =
    /set_header_if_missing\(\s*response\s*,\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']\s*,?\s*\)/g;
  for (const match of text.matchAll(pattern)) {
    headers.set(match[1], match[2]);
  }
  return headers;
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
