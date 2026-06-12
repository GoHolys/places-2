#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_HEADERS = {
  "Permissions-Policy": "camera=(), geolocation=(), microphone=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY"
};
const PRODUCTION_REQUIRED_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains"
};

const REQUIRED_CSP_DIRECTIVES = {
  "default-src": new Set(["'self'"]),
  "base-uri": new Set(["'self'"]),
  "object-src": new Set(["'none'"]),
  "frame-ancestors": new Set(["'none'"]),
  "img-src": new Set(["'self'", "data:", "https:"]),
  "script-src": new Set(["'self'"]),
  "style-src": new Set(["'self'"]),
  "connect-src": new Set(["'self'", "https:"])
};

const FORBIDDEN_PRODUCTION_TOKENS = [
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "http:",
  "'unsafe-inline'",
  "'unsafe-eval'"
];
const LOCAL_CONNECT_SRC = "http://localhost:8000";
const ADMIN_NGINX_LISTEN_PORT = "8080";

if (isMainModule(import.meta.url)) {
  const errors = validateAdminNginxConfig({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`admin_nginx_config_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("admin_nginx_config_ok");
}

export function validateAdminNginxConfig({ root }) {
  const productionPath = resolve(root, "admin", "nginx.conf");
  const localPath = resolve(root, "admin", "nginx.local.conf");
  const errors = [];

  if (!existsSync(productionPath)) {
    errors.push("admin/nginx.conf is required.");
  }
  if (!existsSync(localPath)) {
    errors.push("admin/nginx.local.conf is required.");
  }
  if (errors.length > 0) {
    return errors;
  }

  const productionHeaders = parseNginxHeaders(readFileSync(productionPath, "utf8"));
  const localHeaders = parseNginxHeaders(readFileSync(localPath, "utf8"));
  const productionListenPorts = parseListenPorts(readFileSync(productionPath, "utf8"));
  const localListenPorts = parseListenPorts(readFileSync(localPath, "utf8"));
  errors.push(...validateHeaderSet(productionHeaders, "admin/nginx.conf"));
  errors.push(...validateHeaderSet(localHeaders, "admin/nginx.local.conf"));
  errors.push(...validateListenPorts(productionListenPorts, "admin/nginx.conf"));
  errors.push(...validateListenPorts(localListenPorts, "admin/nginx.local.conf"));
  errors.push(...validateProductionHeaderSet(productionHeaders));
  errors.push(...validateLocalHeaderSet(localHeaders));
  errors.push(...validateProductionCsp(productionHeaders));
  errors.push(...validateLocalCsp(localHeaders));
  return errors;
}

export function parseNginxHeaders(text) {
  const headers = new Map();
  for (const match of text.matchAll(/add_header\s+([A-Za-z0-9-]+)\s+"([^"]+)"\s+always;/g)) {
    headers.set(match[1], match[2]);
  }
  return headers;
}

export function parseCsp(csp) {
  const directives = new Map();
  for (const rawDirective of csp.split(";")) {
    const parts = rawDirective.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      continue;
    }
    directives.set(parts[0], new Set(parts.slice(1)));
  }
  return directives;
}

export function parseListenPorts(text) {
  return [...text.matchAll(/^\s*listen\s+([0-9]+)\s*;/gm)].map((match) => match[1]);
}

function validateHeaderSet(headers, fileName) {
  const errors = [];
  const csp = headers.get("Content-Security-Policy");
  if (!csp) {
    errors.push(`${fileName} must set Content-Security-Policy with always.`);
  }
  for (const [headerName, expectedValue] of Object.entries(REQUIRED_HEADERS)) {
    if (headers.get(headerName) !== expectedValue) {
      errors.push(`${fileName} must set ${headerName} to ${expectedValue} with always.`);
    }
  }
  if (csp) {
    errors.push(...validateRequiredCspDirectives(parseCsp(csp), fileName));
  }
  return errors;
}

function validateRequiredCspDirectives(directives, fileName) {
  const errors = [];
  for (const [directive, expectedValues] of Object.entries(REQUIRED_CSP_DIRECTIVES)) {
    const actual = directives.get(directive);
    if (!actual) {
      errors.push(`${fileName} CSP must include ${directive}.`);
      continue;
    }
    for (const expectedValue of expectedValues) {
      if (!actual.has(expectedValue)) {
        errors.push(`${fileName} CSP ${directive} must include ${expectedValue}.`);
      }
    }
  }
  return errors;
}

function validateListenPorts(ports, fileName) {
  if (ports.length === 0) {
    return [`${fileName} must declare a listen port.`];
  }
  if (ports.some((port) => port !== ADMIN_NGINX_LISTEN_PORT)) {
    return [`${fileName} must listen on unprivileged port ${ADMIN_NGINX_LISTEN_PORT}.`];
  }
  return [];
}

function validateProductionHeaderSet(headers) {
  const errors = [];
  for (const [headerName, expectedValue] of Object.entries(PRODUCTION_REQUIRED_HEADERS)) {
    if (headers.get(headerName) !== expectedValue) {
      errors.push(`admin/nginx.conf must set ${headerName} to ${expectedValue} with always.`);
    }
  }
  return errors;
}

function validateLocalHeaderSet(headers) {
  if (headers.has("Strict-Transport-Security")) {
    return ["admin/nginx.local.conf must not set Strict-Transport-Security."];
  }
  return [];
}

function validateProductionCsp(headers) {
  const csp = headers.get("Content-Security-Policy") ?? "";
  const errors = [];
  for (const token of FORBIDDEN_PRODUCTION_TOKENS) {
    if (csp.includes(token)) {
      errors.push(`admin/nginx.conf production CSP must not include ${token}.`);
    }
  }
  return errors;
}

function validateLocalCsp(headers) {
  const csp = headers.get("Content-Security-Policy") ?? "";
  const directives = parseCsp(csp);
  const connectSrc = directives.get("connect-src");
  if (!connectSrc?.has(LOCAL_CONNECT_SRC)) {
    return [`admin/nginx.local.conf CSP connect-src must include ${LOCAL_CONNECT_SRC}.`];
  }
  return [];
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
