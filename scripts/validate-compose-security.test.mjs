import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  hasBoundedPositiveIntegerScalar,
  hasListPath,
  hasListItem,
  hasScalarValue,
  validateComposeSecurity,
  validateComposeSecurityText
} from "./validate-compose-security.mjs";

test("accepts app services using the shared security anchor", () => {
  assert.deepEqual(validateComposeSecurityText(validCompose()), []);
});

test("accepts app services with direct hardening settings", () => {
  const compose = validCompose()
    .replace("    <<: *app-security\n    build:\n      context: ./backend", directSettings())
    .replace("    <<: *app-security\n    build:\n      context: ./backend", directSettings())
    .replace("    <<: *app-security\n    build:\n      context: ./backend", directSettings())
    .replace("    <<: *app-security\n    build:\n      context: ./backend", directSettings())
    .replace("    <<: *app-security\n    build:\n      context: ./admin", directSettings("./admin"));

  assert.deepEqual(validateComposeSecurityText(compose), []);
});

test("rejects an invalid shared security anchor", () => {
  const compose = validCompose()
    .replace("  read_only: true\n", "")
    .replace("  cap_drop:\n    - ALL\n", "");

  assert.deepEqual(validateComposeSecurityText(compose), [
    "docker-compose.yml x-app-security must set read_only: true.",
    "docker-compose.yml x-app-security must drop Linux capabilities with cap_drop ALL.",
    "docker-compose.yml services.migrate must set read_only: true.",
    "docker-compose.yml services.migrate must drop Linux capabilities with cap_drop ALL.",
    "docker-compose.yml services.backend must set read_only: true.",
    "docker-compose.yml services.backend must drop Linux capabilities with cap_drop ALL.",
    "docker-compose.yml services.worker must set read_only: true.",
    "docker-compose.yml services.worker must drop Linux capabilities with cap_drop ALL.",
    "docker-compose.yml services.scheduler must set read_only: true.",
    "docker-compose.yml services.scheduler must drop Linux capabilities with cap_drop ALL.",
    "docker-compose.yml services.admin must set read_only: true.",
    "docker-compose.yml services.admin must drop Linux capabilities with cap_drop ALL."
  ]);
});

test("rejects app services missing the shared anchor or direct settings", () => {
  const compose = validCompose().replace("  backend:\n    <<: *app-security\n", "  backend:\n");

  assert.deepEqual(validateComposeSecurityText(compose), [
    "docker-compose.yml services.backend must set init: true.",
    "docker-compose.yml services.backend must set pids_limit to a positive integer at or below 256.",
    "docker-compose.yml services.backend must set read_only: true.",
    "docker-compose.yml services.backend must set security_opt no-new-privileges:true.",
    "docker-compose.yml services.backend must drop Linux capabilities with cap_drop ALL."
  ]);
});

test("rejects app services without init or bounded pids limit", () => {
  const compose = validCompose()
    .replace("  init: true\n", "")
    .replace("  pids_limit: 256\n", "");

  assert.deepEqual(validateComposeSecurityText(compose), [
    "docker-compose.yml x-app-security must set init: true.",
    "docker-compose.yml x-app-security must set pids_limit to a positive integer at or below 256.",
    "docker-compose.yml services.migrate must set init: true.",
    "docker-compose.yml services.migrate must set pids_limit to a positive integer at or below 256.",
    "docker-compose.yml services.backend must set init: true.",
    "docker-compose.yml services.backend must set pids_limit to a positive integer at or below 256.",
    "docker-compose.yml services.worker must set init: true.",
    "docker-compose.yml services.worker must set pids_limit to a positive integer at or below 256.",
    "docker-compose.yml services.scheduler must set init: true.",
    "docker-compose.yml services.scheduler must set pids_limit to a positive integer at or below 256.",
    "docker-compose.yml services.admin must set init: true.",
    "docker-compose.yml services.admin must set pids_limit to a positive integer at or below 256."
  ]);
});

test("rejects app services without required tmpfs writable paths", () => {
  const compose = validCompose()
    .replace("    tmpfs:\n      - /tmp:mode=1777\n", "")
    .replace("      - /var/run:uid=101,gid=101,mode=755\n", "");

  assert.deepEqual(validateComposeSecurityText(compose), [
    "docker-compose.yml services.migrate must mount /tmp as tmpfs.",
    "docker-compose.yml services.admin must mount /var/run as tmpfs."
  ]);
});

test("validates docker-compose.yml from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-compose-security-"));
  writeFileSync(join(root, "docker-compose.yml"), validCompose());

  assert.deepEqual(validateComposeSecurity({ root }), []);
});

test("detects required scalar and list values with quoted scalars", () => {
  assert.equal(hasScalarValue("read_only: \"true\"\n", "read_only", "true"), true);
  assert.equal(hasBoundedPositiveIntegerScalar("pids_limit: \"256\"\n", "pids_limit", 256), true);
  assert.equal(hasBoundedPositiveIntegerScalar("pids_limit: 0\n", "pids_limit", 256), false);
  assert.equal(hasBoundedPositiveIntegerScalar("pids_limit: 257\n", "pids_limit", 256), false);
  assert.equal(hasBoundedPositiveIntegerScalar("pids_limit: unlimited\n", "pids_limit", 256), false);
  assert.equal(
    hasListItem("security_opt:\n  - \"no-new-privileges:true\"\ncap_drop:\n  - 'ALL'\n", "security_opt", "no-new-privileges:true"),
    true
  );
  assert.equal(
    hasListItem("security_opt:\n  - \"no-new-privileges:true\"\ncap_drop:\n  - 'ALL'\n", "cap_drop", "ALL"),
    true
  );
  assert.equal(hasListPath("tmpfs:\n  - \"/var/run:uid=101,gid=101,mode=755\"\n", "tmpfs", "/var/run"), true);
});

function validCompose() {
  return `x-app-security: &app-security
  init: true
  pids_limit: 256
  read_only: true
  security_opt:
    - no-new-privileges:true
  cap_drop:
    - ALL

services:
  postgres:
    image: postgis/postgis:16-3.5

  redis:
    image: redis:7.4-alpine

  migrate:
    <<: *app-security
    tmpfs:
      - /tmp:mode=1777
    build:
      context: ./backend

  backend:
    <<: *app-security
    tmpfs:
      - /tmp:mode=1777
    build:
      context: ./backend

  worker:
    <<: *app-security
    tmpfs:
      - /tmp:mode=1777
    build:
      context: ./backend

  scheduler:
    <<: *app-security
    tmpfs:
      - /tmp:mode=1777
    build:
      context: ./backend

  admin:
    <<: *app-security
    tmpfs:
      - /tmp:uid=101,gid=101,mode=1777
      - /var/cache/nginx:uid=101,gid=101,mode=755
      - /var/run:uid=101,gid=101,mode=755
      - /var/log/nginx:uid=101,gid=101,mode=755
    build:
      context: ./admin
`;
}

function directSettings(context = "./backend") {
  const tmpfs =
    context === "./admin"
      ? "      - /tmp:uid=101,gid=101,mode=1777\n      - /var/cache/nginx:uid=101,gid=101,mode=755\n      - /var/run:uid=101,gid=101,mode=755\n      - /var/log/nginx:uid=101,gid=101,mode=755"
      : "      - /tmp:mode=1777";
  return `    read_only: true
    init: true
    pids_limit: 256
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    tmpfs:
${tmpfs}
    build:
      context: ${context}`;
}
