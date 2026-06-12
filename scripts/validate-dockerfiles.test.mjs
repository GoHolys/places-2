import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateAdminDockerfile,
  validateBackendDockerfile,
  validateDockerfiles
} from "./validate-dockerfiles.mjs";

test("accepts hardened backend and admin Dockerfiles", () => {
  assert.deepEqual(
    validateDockerfiles({
      root: fixtureRoot({
        backend: validBackendDockerfile(),
        admin: validAdminDockerfile()
      })
    }),
    []
  );
});

test("rejects backend runtime without appuser", () => {
  assert.deepEqual(validateBackendDockerfile(validBackendDockerfile().replace("USER appuser", "")), [
    "backend/Dockerfile runtime stage must run as appuser."
  ]);
});

test("rejects backend builds without locked no-cache installs", () => {
  const dockerfile = validBackendDockerfile()
    .replace("COPY pyproject.toml alembic.ini requirements.lock ./\n", "")
    .replace("RUN pip install --no-cache-dir -c requirements.lock .\n", "RUN pip install .\n");

  assert.deepEqual(validateBackendDockerfile(dockerfile), [
    "backend/Dockerfile builder stage must copy requirements.lock.",
    "backend/Dockerfile builder stage must install with --no-cache-dir and requirements.lock constraints."
  ]);
});

test("rejects backend runtime bytecode drift or development packages", () => {
  const dockerfile = validBackendDockerfile()
    .replace("ENV PYTHONDONTWRITEBYTECODE=1 \\\n    PYTHONUNBUFFERED=1\n", "")
    .replace(
      "RUN useradd --create-home --shell /usr/sbin/nologin appuser\n",
      "RUN apt-get install -y gcc libpq-dev\nRUN useradd --create-home --shell /usr/sbin/nologin appuser\n"
    );

  assert.deepEqual(validateBackendDockerfile(dockerfile), [
    "backend/Dockerfile runtime stage must set PYTHONDONTWRITEBYTECODE=1.",
    "backend/Dockerfile runtime stage must set PYTHONUNBUFFERED=1.",
    "backend/Dockerfile runtime stage must not install compiler or development packages."
  ]);
});

test("rejects backend curl healthcheck without the runtime curl package", () => {
  const dockerfile = validBackendDockerfile().replace(
    "RUN apt-get update \\\n    && apt-get install -y --no-install-recommends curl \\\n    && rm -rf /var/lib/apt/lists/*\n",
    ""
  );

  assert.deepEqual(validateBackendDockerfile(dockerfile), [
    "backend/Dockerfile runtime stage must install curl with --no-install-recommends for the healthcheck.",
    "backend/Dockerfile runtime stage must clean apt lists after installing healthcheck packages."
  ]);
});

test("rejects admin runtime on privileged port or root user", () => {
  const dockerfile = validAdminDockerfile()
    .replace("USER nginx", "")
    .replace("EXPOSE 8080", "EXPOSE 80");

  assert.deepEqual(validateAdminDockerfile(dockerfile), [
    "admin/Dockerfile runtime stage must run as nginx.",
    "admin/Dockerfile runtime stage must expose unprivileged port 8080.",
    "admin/Dockerfile runtime stage must not expose privileged port 80."
  ]);
});

test("rejects admin builds without package-lock enforcement", () => {
  const dockerfile = validAdminDockerfile()
    .replace("RUN test -f package-lock.json\n", "")
    .replace("RUN npm ci\n", "RUN npm install\n");

  assert.deepEqual(validateAdminDockerfile(dockerfile), [
    "admin/Dockerfile build stage must fail when package-lock.json is missing.",
    "admin/Dockerfile build stage must install dependencies with npm ci."
  ]);
});

test("rejects admin builds without API base URL validation", () => {
  const dockerfile = validAdminDockerfile()
    .replace("ARG VITE_API_BASE_URL\n", "")
    .replace("ARG VITE_ENVIRONMENT=production\n", "")
    .replace("RUN test -n \"$VITE_API_BASE_URL\"\n", "")
    .replace(/RUN node -e "[^\n]+"\n/, "");

  assert.deepEqual(validateAdminDockerfile(dockerfile), [
    "admin/Dockerfile build stage must accept VITE_API_BASE_URL.",
    "admin/Dockerfile build stage must default VITE_ENVIRONMENT to production.",
    "admin/Dockerfile build stage must fail when VITE_API_BASE_URL is empty.",
    "admin/Dockerfile build stage must validate VITE_API_BASE_URL as an origin-only URL and public HTTPS outside local/test."
  ]);
});

function fixtureRoot({ backend, admin }) {
  const root = mkdtempSync(join(tmpdir(), "places-dockerfiles-"));
  mkdirSync(join(root, "backend"));
  mkdirSync(join(root, "admin"));
  writeFileSync(join(root, "backend", "Dockerfile"), backend);
  writeFileSync(join(root, "admin", "Dockerfile"), admin);
  return root;
}

function validBackendDockerfile() {
  return `FROM python:3.12-slim AS builder
RUN python -m venv /opt/venv
COPY pyproject.toml alembic.ini requirements.lock ./
RUN pip install --no-cache-dir -c requirements.lock .
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \\
    PYTHONUNBUFFERED=1
COPY --from=builder /opt/venv /opt/venv
RUN apt-get update \\
    && apt-get install -y --no-install-recommends curl \\
    && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home --shell /usr/sbin/nologin appuser
USER appuser
HEALTHCHECK CMD curl -f http://localhost:8000/ready || exit 1
`;
}

function validAdminDockerfile() {
  return `FROM node:22-alpine AS build
RUN test -f package-lock.json
RUN npm ci
ARG VITE_API_BASE_URL
ARG VITE_ENVIRONMENT=production
RUN test -n "$VITE_API_BASE_URL"
RUN node -e "const value = process.env.VITE_API_BASE_URL || ''; const environment = (process.env.VITE_ENVIRONMENT || 'local').trim().toLowerCase(); const normalizeHost = (hostname) => hostname.toLowerCase().replace(/^\\[|\\]$/g, '').replace(/\\.$/, ''); const isIpv4 = (hostname) => { const octets = hostname.split('.'); if (octets.length !== 4 || octets.some((octet) => !/^[0-9]{1,3}$/.test(octet))) return false; return octets.every((octet) => { const parsed = Number(octet); return parsed >= 0 && parsed <= 255; }); }; const isPrivateIpv4 = (hostname) => { if (!isIpv4(hostname)) return false; const parsed = hostname.split('.').map((octet) => Number(octet)); const first = parsed[0] ?? -1; const second = parsed[1] ?? -1; const third = parsed[2] ?? -1; return first === 0 || first === 10 || first === 127 || (first === 100 && second >= 64 && second <= 127) || (first === 169 && second === 254) || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168) || (first === 192 && second === 0 && (third === 0 || third === 2)) || (first === 198 && (second === 18 || second === 19)) || (first === 198 && second === 51 && third === 100) || (first === 203 && second === 0 && third === 113) || first >= 224; }; const isPrivateIpv6 = (hostname) => hostname.includes(':') && (hostname === '::' || hostname === '::1' || hostname.startsWith('::ffff:') || hostname.startsWith('fc') || hostname.startsWith('fd') || hostname.startsWith('fe8') || hostname.startsWith('fe9') || hostname.startsWith('fea') || hostname.startsWith('feb') || hostname.startsWith('ff') || hostname.startsWith('2001:db8:') || hostname.startsWith('2001:0db8:')); const isValidDnsLabel = (label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label); const isValidDnsHostname = (hostname) => hostname.length > 0 && hostname.length <= 253 && hostname.includes('.') && hostname.split('.').every(isValidDnsLabel) && /[a-z]/.test(hostname.split('.').at(-1) || ''); const isPublicHost = (hostname) => { const normalized = normalizeHost(hostname); return normalized !== 'localhost' && !normalized.endsWith('.localhost') && !isPrivateIpv4(normalized) && !isPrivateIpv6(normalized) && (isIpv4(normalized) || normalized.includes(':') || isValidDnsHostname(normalized)); }; try { if (value !== value.trim() || /\\s|@/.test(value)) throw new Error('invalid'); const url = new URL(value); const localEnvironment = environment === 'local' || environment === 'test'; if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('invalid'); if (!localEnvironment && (url.protocol !== 'https:' || !isPublicHost(url.hostname))) throw new Error('invalid'); } catch { console.error('VITE_API_BASE_URL must be an origin-only HTTP(S) URL and public HTTPS outside local/test.'); process.exit(1); }"
FROM nginx:1.27-alpine AS runtime
RUN chown -R nginx:nginx /var/cache/nginx /var/run /var/log/nginx /usr/share/nginx/html
USER nginx
EXPOSE 8080
`;
}
