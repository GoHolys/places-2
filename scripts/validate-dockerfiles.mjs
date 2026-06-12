#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateDockerfiles({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`dockerfile_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("dockerfiles_ok");
}

export function validateDockerfiles({ root }) {
  const backendPath = resolve(root, "backend", "Dockerfile");
  const adminPath = resolve(root, "admin", "Dockerfile");
  const errors = [];
  if (!existsSync(backendPath)) {
    errors.push("backend/Dockerfile is required.");
  }
  if (!existsSync(adminPath)) {
    errors.push("admin/Dockerfile is required.");
  }
  if (errors.length > 0) {
    return errors;
  }

  errors.push(...validateBackendDockerfile(readFileSync(backendPath, "utf8")));
  errors.push(...validateAdminDockerfile(readFileSync(adminPath, "utf8")));
  return errors;
}

export function validateBackendDockerfile(text) {
  const runtime = finalStage(text);
  const errors = [];
  if (!/FROM\s+python:3\.12-slim\s+AS\s+builder/i.test(text)) {
    errors.push("backend/Dockerfile must use an explicit python:3.12-slim builder stage.");
  }
  if (!/FROM\s+python:3\.12-slim\s+AS\s+runtime/i.test(text)) {
    errors.push("backend/Dockerfile must use an explicit python:3.12-slim runtime stage.");
  }
  if (!/COPY\s+pyproject\.toml\s+alembic\.ini\s+requirements\.lock\s+\.\//i.test(text)) {
    errors.push("backend/Dockerfile builder stage must copy requirements.lock.");
  }
  if (!/\bpip\s+install\b[^\n]*--no-cache-dir[^\n]*-c\s+requirements\.lock[^\n]*\./i.test(text)) {
    errors.push("backend/Dockerfile builder stage must install with --no-cache-dir and requirements.lock constraints.");
  }
  if (!/COPY\s+--from=builder\s+\/opt\/venv\s+\/opt\/venv/i.test(runtime)) {
    errors.push("backend/Dockerfile runtime stage must copy the builder virtualenv.");
  }
  if (!/\bPYTHONDONTWRITEBYTECODE=1\b/.test(runtime)) {
    errors.push("backend/Dockerfile runtime stage must set PYTHONDONTWRITEBYTECODE=1.");
  }
  if (!/\bPYTHONUNBUFFERED=1\b/.test(runtime)) {
    errors.push("backend/Dockerfile runtime stage must set PYTHONUNBUFFERED=1.");
  }
  if (/\bapt-get\s+install\b[^\n]*(?:\bgcc\b|\blibpq-dev\b)/i.test(runtime)) {
    errors.push("backend/Dockerfile runtime stage must not install compiler or development packages.");
  }
  if (/^HEALTHCHECK\b[\s\S]*\bcurl\b/im.test(runtime)) {
    if (!/\bapt-get\s+install\b[^\n]*--no-install-recommends[^\n]*\bcurl\b/i.test(runtime)) {
      errors.push("backend/Dockerfile runtime stage must install curl with --no-install-recommends for the healthcheck.");
    }
    if (!/\brm\s+-rf\s+\/var\/lib\/apt\/lists\/\*/i.test(runtime)) {
      errors.push("backend/Dockerfile runtime stage must clean apt lists after installing healthcheck packages.");
    }
  }
  if (!/\buseradd\b[\s\S]*\bappuser\b/i.test(runtime)) {
    errors.push("backend/Dockerfile runtime stage must create appuser.");
  }
  if (!/^USER\s+appuser\s*$/im.test(runtime)) {
    errors.push("backend/Dockerfile runtime stage must run as appuser.");
  }
  if (!/^HEALTHCHECK\b/im.test(runtime)) {
    errors.push("backend/Dockerfile runtime stage must define a healthcheck.");
  }
  return errors;
}

export function validateAdminDockerfile(text) {
  const runtime = finalStage(text);
  const errors = [];
  if (!/FROM\s+node:22-alpine\s+AS\s+build/i.test(text)) {
    errors.push("admin/Dockerfile must use the pinned node:22-alpine build stage.");
  }
  if (!/FROM\s+nginx:1\.27-alpine\s+AS\s+runtime/i.test(text)) {
    errors.push("admin/Dockerfile must use the pinned nginx:1.27-alpine runtime stage.");
  }
  if (!/RUN\s+test\s+-f\s+package-lock\.json\s*$/im.test(text)) {
    errors.push("admin/Dockerfile build stage must fail when package-lock.json is missing.");
  }
  if (!/^RUN\s+npm\s+ci\s*$/im.test(text)) {
    errors.push("admin/Dockerfile build stage must install dependencies with npm ci.");
  }
  if (!/ARG\s+VITE_API_BASE_URL\b/.test(text)) {
    errors.push("admin/Dockerfile build stage must accept VITE_API_BASE_URL.");
  }
  if (!/ARG\s+VITE_ENVIRONMENT=production\b/.test(text)) {
    errors.push("admin/Dockerfile build stage must default VITE_ENVIRONMENT to production.");
  }
  if (!/RUN\s+test\s+-n\s+["']\$VITE_API_BASE_URL["']\s*$/im.test(text)) {
    errors.push("admin/Dockerfile build stage must fail when VITE_API_BASE_URL is empty.");
  }
  if (
    !/RUN\s+node\s+-e\s+["'][\s\S]*isIpv4[\s\S]*parsed\s+>=\s+0[\s\S]*parsed\s+<=\s+255[\s\S]*isPrivateIpv4[\s\S]*first\s+===\s+10[\s\S]*first\s+===\s+172[\s\S]*second\s+>=\s+16[\s\S]*first\s+===\s+192[\s\S]*second\s+===\s+168[\s\S]*isPrivateIpv6[\s\S]*::1[\s\S]*fd[\s\S]*fe8[\s\S]*isValidDnsHostname[\s\S]*hostname\.includes\(["']\.["']\)[\s\S]*isValidDnsLabel[\s\S]*isPublicHost[\s\S]*isValidDnsHostname\(normalized\)[\s\S]*new URL\(value\)[\s\S]*url\.pathname\s*!==\s*["']\/["'][\s\S]*url\.search[\s\S]*url\.hash[\s\S]*url\.protocol\s*!==\s*["']https:["'][\s\S]*!isPublicHost\(url\.hostname\)[\s\S]*origin-only HTTP\(S\) URL and public HTTPS outside local\/test/.test(
      text
    )
  ) {
    errors.push("admin/Dockerfile build stage must validate VITE_API_BASE_URL as an origin-only URL and public HTTPS outside local/test.");
  }
  if (!/\bchown\b[\s\S]*\bnginx:nginx\b[\s\S]*\/var\/cache\/nginx/i.test(runtime)) {
    errors.push("admin/Dockerfile runtime stage must chown Nginx writable directories.");
  }
  if (!/^USER\s+nginx\s*$/im.test(runtime)) {
    errors.push("admin/Dockerfile runtime stage must run as nginx.");
  }
  if (!/^EXPOSE\s+8080\s*$/im.test(runtime)) {
    errors.push("admin/Dockerfile runtime stage must expose unprivileged port 8080.");
  }
  if (/^EXPOSE\s+80\s*$/im.test(runtime)) {
    errors.push("admin/Dockerfile runtime stage must not expose privileged port 80.");
  }
  return errors;
}

function finalStage(text) {
  const stages = text.split(/^FROM\s+/im);
  const last = stages.at(-1) ?? "";
  return `FROM ${last}`;
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
