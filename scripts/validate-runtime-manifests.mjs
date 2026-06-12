#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FRONTEND_APPS = ["mobile", "admin"];
const REQUIRED_NODE_ENGINE = ">=22 <23";
const REQUIRED_NPM_ENGINE = ">=10";
const COMMON_FRONTEND_SCRIPTS = {
  "format:check": "prettier --check .",
  lint: "eslint .",
  typecheck: "tsc --noEmit"
};
const APP_FRONTEND_SCRIPTS = {
  mobile: {
    build: "expo export --platform web",
    test: "jest --runInBand"
  },
  admin: {
    build: "tsc --noEmit && vite build",
    test: "vitest run"
  }
};
const BACKEND_DEV_TOOLS = ["mypy", "pytest", "ruff"];

if (isMainModule(import.meta.url)) {
  const errors = validateRuntimeManifests({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`runtime_manifest_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("runtime_manifests_ok");
}

export function validateRuntimeManifests({ root }) {
  const errors = [];
  const pyprojectPath = resolve(root, "backend", "pyproject.toml");
  if (!existsSync(pyprojectPath)) {
    errors.push("backend/pyproject.toml is required.");
  } else {
    errors.push(...validateBackendPyproject(readFileSync(pyprojectPath, "utf8")));
  }

  for (const appName of FRONTEND_APPS) {
    const packagePath = resolve(root, appName, "package.json");
    if (!existsSync(packagePath)) {
      errors.push(`${appName}/package.json is required.`);
      continue;
    }
    errors.push(...validateFrontendPackageJson({ appName, text: readFileSync(packagePath, "utf8") }));
  }

  return errors;
}

export function validateBackendPyproject(text) {
  const errors = [];
  if (!/requires-python\s*=\s*["']>=3\.12["']/.test(text)) {
    errors.push('backend/pyproject.toml must set requires-python = ">=3.12".');
  }
  if (!/target-version\s*=\s*["']py312["']/.test(text)) {
    errors.push('backend/pyproject.toml must set Ruff target-version = "py312".');
  }
  if (!/python_version\s*=\s*["']3\.12["']/.test(text)) {
    errors.push('backend/pyproject.toml must set mypy python_version = "3.12".');
  }
  const devDependencyNames = dependencyNamesFromPyprojectArray(text, "dev");
  for (const toolName of BACKEND_DEV_TOOLS) {
    if (!devDependencyNames.includes(toolName)) {
      errors.push(`backend/pyproject.toml dev dependencies must include ${toolName}.`);
    }
  }
  return errors;
}

export function validateFrontendPackageJson({ appName, text }) {
  const errors = [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return [`${appName}/package.json must be valid JSON.`];
  }

  if (parsed.engines?.node !== REQUIRED_NODE_ENGINE) {
    errors.push(`${appName}/package.json must set engines.node to "${REQUIRED_NODE_ENGINE}".`);
  }
  if (parsed.engines?.npm !== REQUIRED_NPM_ENGINE) {
    errors.push(`${appName}/package.json must set engines.npm to "${REQUIRED_NPM_ENGINE}".`);
  }
  if (parsed.private !== true) {
    errors.push(`${appName}/package.json must keep private: true.`);
  }
  const requiredScripts = {
    ...COMMON_FRONTEND_SCRIPTS,
    ...(APP_FRONTEND_SCRIPTS[appName] ?? {})
  };
  for (const [scriptName, command] of Object.entries(requiredScripts)) {
    if (parsed.scripts?.[scriptName] !== command) {
      errors.push(`${appName}/package.json scripts.${scriptName} must be "${command}".`);
    }
  }

  return errors;
}

function dependencyNamesFromPyprojectArray(text, key) {
  const section = extractPyprojectArray(text, key);
  if (!section) {
    return [];
  }
  return [...section.matchAll(/["']([^"'<>=!~\[\],\s;]+)(?:\[[^\]"']+\])?[^"']*["']/g)]
    .map((match) => match[1].toLowerCase().replaceAll("_", "-"))
    .sort();
}

function extractPyprojectArray(text, key) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escapedKey}\\s*=\\s*\\[([\\s\\S]*?)^\\]`, "m");
  return text.match(pattern)?.[1] ?? null;
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
