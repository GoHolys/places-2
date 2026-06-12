#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_HEADINGS = [
  "# Production Readiness Audit",
  "## Objective",
  "## Evidence Checklist",
  "## Plan-To-Artifact Completion Checklist",
  "## Local Verification Performed",
  "## Remaining Release Gates",
  "## Completion Decision"
];

const REQUIRED_COMMANDS = [
  "node scripts/validate-production-readiness-audit.mjs",
  "node scripts/validate-backend-lockfiles.mjs",
  "node scripts/validate-frontend-lockfiles.mjs",
  "node scripts/validate-source-artifacts.mjs",
  "node scripts/validate-ignore-policy.mjs",
  "node scripts/validate-architecture-docs.mjs",
  "node scripts/validate-privacy-security-docs.mjs",
  "node scripts/validate-readme.mjs",
  "node scripts/validate-deployment-docs.mjs",
  "node scripts/validate-verification-docs.mjs",
  "node scripts/validate-ci-workflow.mjs",
  "node scripts/validate-release-runbook.mjs",
  "node scripts/validate-release-gate-coverage.mjs",
  "node scripts/validate-mobile-release-config.mjs",
  "node scripts/validate-static-architecture.mjs",
  "node --test scripts/run-release-gates.test.mjs",
  "node scripts/run-release-gates.mjs",
  "node scripts/run-release-gates.mjs --skip-lockfiles",
  "node scripts/smoke-production-release.mjs",
  "places-admin smoke-ai --confirm-paid-call"
];

const REQUIRED_EVIDENCE_ROWS = [
  "FastAPI backend with feature modules",
  "PostgreSQL/PostGIS persistence",
  "Real provider integration, no production fake provider",
  "Deterministic explainable ranking",
  "Auth, guest mode, refresh rotation",
  "Saved places and collections",
  "Preferences/personalization signals",
  "Analytics and trending",
  "Report inaccurate info flow",
  "Admin moderation dashboard",
  "AI enrichment without invented facts",
  "Mobile discovery UX",
  "Observability hooks",
  "Dockerized local services",
  "CI/CD gates",
  "Production config validation"
];

const REQUIRED_PLAN_CHECKLIST_ROWS = [
  "2. Non-negotiable requirements",
  "4. First market wedge",
  "6. Core user experience",
  "7. Main app sections",
  "8. Production V1 must-haves",
  "9. Real data sources",
  "10. AI usage policy",
  "11. Recommendation system",
  "12-13. Personalization and trending",
  "14-16. Technical architecture",
  "17. Database plan",
  "18. API design",
  "19-20. Discovery and caching flow",
  "21-22. Privacy and security",
  "23-24. Admin and quality control",
  "25-26. UX and poor-network behavior",
  "27. Observability and analytics",
  "28-29. Testing and CI/CD",
  "30. Deployment environments",
  "34. AI agent build instructions",
  "35. Definition of Done"
];

const REQUIRED_PHRASES = [
  "`node --test scripts/*.test.mjs` passing 537 tests",
  "real accounts",
  "real provider-backed places",
  "PostgreSQL/PostGIS",
  "deterministic ranking",
  "AI enrichment bounded by retrieved facts",
  "CI/CD gates",
  "init: true",
  "pids_limit: 256",
  "deployment documentation",
  "origin-only frontend API base URL examples/defaults",
  "backend staging/production `API_BASE_URL` must be origin-only",
  "origin-only API base URL enforcement",
  "admin Docker build-time API URL validation",
  "release_gates_ok count=47",
  "strict validator",
  "correctly fails",
  "CI workflow validation rejects",
  "CI workflow validation enforces backend/frontend quality and build gates",
  "CI workflow validation enforces pull_request and pushes to main",
  "local-only bypass",
  "backend/requirements.lock",
  "backend/requirements-dev.lock",
  "mobile/package-lock.json",
  "admin/package-lock.json",
  "real `GOOGLE_PLACES_API_KEY` smoke test",
  "real `OPENAI_API_KEY` paid-call smoke",
  "real EAS project",
  "managed PostGIS",
  "Redis TLS",
  "Sentry",
  "OpenTelemetry",
  "Not complete from this workspace"
];

if (isMainModule(import.meta.url)) {
  const errors = validateProductionReadinessAudit({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`production_readiness_audit_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("production_readiness_audit_ok");
}

export function validateProductionReadinessAudit({ root }) {
  const auditPath = resolve(root, "docs", "production-readiness-audit.md");
  if (!existsSync(auditPath)) {
    return ["docs/production-readiness-audit.md is required."];
  }

  return validateProductionReadinessAuditText(readFileSync(auditPath, "utf8"));
}

export function validateProductionReadinessAuditText(text) {
  const errors = [];

  for (const heading of REQUIRED_HEADINGS) {
    if (!text.includes(heading)) {
      errors.push(`production readiness audit must include ${heading}.`);
    }
  }

  for (const command of REQUIRED_COMMANDS) {
    if (!hasCommand(text, command)) {
      errors.push(`production readiness audit must include \`${command}\`.`);
    }
  }

  for (const row of REQUIRED_EVIDENCE_ROWS) {
    if (!text.includes(`| ${row} |`)) {
      errors.push(`production readiness audit must include evidence row "${row}".`);
    }
  }

  for (const row of REQUIRED_PLAN_CHECKLIST_ROWS) {
    if (!text.includes(`| ${row} |`)) {
      errors.push(`production readiness audit must include plan checklist row "${row}".`);
    }
  }

  for (const phrase of REQUIRED_PHRASES) {
    if (!text.includes(phrase)) {
      errors.push(`production readiness audit must mention "${phrase}".`);
    }
  }

  if (!/\b35\. Definition of Done\b[\s\S]*\bNot complete from this workspace\b/.test(text)) {
    errors.push("production readiness audit must state Definition of Done is not complete from this workspace.");
  }
  if (!/\bRemaining Release Gates\b[\s\S]*\blockfiles\b[\s\S]*\bdependencies\b[\s\S]*\bEAS\b[\s\S]*\binfrastructure\b/i.test(text)) {
    errors.push("production readiness audit must keep lockfiles, dependencies, EAS, and infrastructure in remaining release gates.");
  }
  if (!/\bCompletion Decision\b[\s\S]*\brequires? external services\b[\s\S]*\breal secrets\b[\s\S]*\bstaging\/production infrastructure\b/i.test(text)) {
    errors.push("production readiness audit must keep external services, real secrets, and infrastructure in the completion decision.");
  }

  return errors;
}

function hasCommand(text, command) {
  const escaped = escapeRegExp(command);
  const standaloneLine = new RegExp(`(^|\\r?\\n)\\s*${escaped}\\s*(\\r?\\n|$)`);
  const inlineCode = new RegExp(`\`${escaped}\``);
  return standaloneLine.test(text) || inlineCode.test(text);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
