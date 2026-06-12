import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  parseCsp,
  parseListenPorts,
  parseNginxHeaders,
  validateAdminNginxConfig
} from "./validate-admin-nginx-config.mjs";

const productionCsp =
  "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; " +
  "img-src 'self' data: https:; script-src 'self'; style-src 'self'; connect-src 'self' https:";
const localCsp = `${productionCsp} http://localhost:8000`;

test("accepts hardened production and local admin nginx configs", () => {
  assert.deepEqual(validateAdminNginxConfig({ root: fixtureRoot() }), []);
});

test("rejects production localhost or unsafe CSP allowances", () => {
  const root = fixtureRoot({
    productionCsp: `${productionCsp} http://localhost:8000 'unsafe-inline'`
  });

  assert.deepEqual(validateAdminNginxConfig({ root }), [
    "admin/nginx.conf production CSP must not include localhost.",
    "admin/nginx.conf production CSP must not include http:.",
    "admin/nginx.conf production CSP must not include 'unsafe-inline'."
  ]);
});

test("rejects missing required security headers", () => {
  const root = fixtureRoot({
    productionHeaders: new Map([
      ["Strict-Transport-Security", "max-age=31536000; includeSubDomains"],
      ["X-Frame-Options", "SAMEORIGIN"]
    ])
  });

  assert.ok(
    validateAdminNginxConfig({ root }).includes(
      "admin/nginx.conf must set X-Frame-Options to DENY with always."
    )
  );
});

test("requires production HSTS and rejects local HSTS", () => {
  const missingProductionHsts = fixtureRoot({ productionHeaders: requiredSharedHeaders() });
  const localHsts = fixtureRoot({
    localHeaders: withHeader(
      requiredSharedHeaders(),
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    )
  });

  assert.ok(
    validateAdminNginxConfig({ root: missingProductionHsts }).includes(
      "admin/nginx.conf must set Strict-Transport-Security to " +
        "max-age=31536000; includeSubDomains with always."
    )
  );
  assert.deepEqual(validateAdminNginxConfig({ root: localHsts }), [
    "admin/nginx.local.conf must not set Strict-Transport-Security."
  ]);
});

test("requires unprivileged admin nginx listen ports", () => {
  const root = fixtureRoot({ productionListenPort: 80 });

  assert.deepEqual(validateAdminNginxConfig({ root }), [
    "admin/nginx.conf must listen on unprivileged port 8080."
  ]);
});

test("parses nginx add_header and CSP directives", () => {
  const headers = parseNginxHeaders(`add_header X-Frame-Options "DENY" always;`);
  const directives = parseCsp("default-src 'self'; connect-src 'self' https:");

  assert.equal(headers.get("X-Frame-Options"), "DENY");
  assert.ok(directives.get("connect-src")?.has("https:"));
  assert.deepEqual(parseListenPorts("server {\n  listen 8080;\n}"), ["8080"]);
});

function fixtureRoot({
  productionCsp: configuredProductionCsp = productionCsp,
  localCsp: configuredLocalCsp = localCsp,
  productionHeaders = requiredProductionHeaders(),
  localHeaders = requiredSharedHeaders(),
  productionListenPort = 8080,
  localListenPort = 8080
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "places-admin-nginx-"));
  writeConfig(
    root,
    "admin/nginx.conf",
    withHeader(productionHeaders, "Content-Security-Policy", configuredProductionCsp),
    productionListenPort
  );
  writeConfig(
    root,
    "admin/nginx.local.conf",
    withHeader(localHeaders, "Content-Security-Policy", configuredLocalCsp),
    localListenPort
  );
  return root;
}

function requiredProductionHeaders() {
  return withHeader(
    requiredSharedHeaders(),
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains"
  );
}

function requiredSharedHeaders() {
  return new Map([
    ["Permissions-Policy", "camera=(), geolocation=(), microphone=()"],
    ["Referrer-Policy", "strict-origin-when-cross-origin"],
    ["X-Content-Type-Options", "nosniff"],
    ["X-Frame-Options", "DENY"]
  ]);
}

function withHeader(headers, name, value) {
  const copy = new Map(headers);
  copy.set(name, value);
  return copy;
}

function writeConfig(root, relativePath, headers, listenPort) {
  const path = join(root, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  const headerLines = [...headers.entries()]
    .map(([name, value]) => `  add_header ${name} "${value}" always;`)
    .join("\n");
  writeFileSync(path, `server {\n  listen ${listenPort};\n${headerLines}\n}\n`);
}
