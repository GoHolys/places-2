#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]*$/;
const FRONTEND_TEXT_EXTENSIONS = new Set([
  ".cjs",
  ".html",
  ".js",
  ".json",
  ".jsx",
  ".mjs",
  ".ts",
  ".tsx"
]);
const FRONTEND_TEXT_FILENAMES = new Set(["Dockerfile"]);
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
const FRONTEND_API_BASE_URL_KEYS = ["EXPO_PUBLIC_API_BASE_URL", "VITE_API_BASE_URL"];

if (isMainModule(import.meta.url)) {
  const errors = validateEnvContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`env_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("env_contract_ok");
}

export function validateEnvContract({ root }) {
  const envPath = resolve(root, ".env.example");
  const backendEnvPath = resolve(root, "backend", ".env.example");
  const adminEnvPath = resolve(root, "admin", ".env.example");
  const composePath = resolve(root, "docker-compose.yml");
  const backendConfigPath = resolve(root, "backend", "app", "core", "config.py");
  const errors = [];

  for (const { label, path } of [
    { label: ".env.example", path: envPath },
    { label: "backend/.env.example", path: backendEnvPath },
    { label: "admin/.env.example", path: adminEnvPath },
    { label: "docker-compose.yml", path: composePath },
    { label: "backend/app/core/config.py", path: backendConfigPath }
  ]) {
    if (!existsSync(path)) {
      errors.push(`${label} is required.`);
    }
  }
  if (errors.length > 0) {
    return errors;
  }

  const env = parseEnvExample(readFileSync(envPath, "utf8"));
  const backendEnv = parseEnvExample(readFileSync(backendEnvPath, "utf8"), {
    relPath: "backend/.env.example"
  });
  const adminEnv = parseEnvExample(readFileSync(adminEnvPath, "utf8"), {
    relPath: "admin/.env.example"
  });
  errors.push(...env.errors);
  errors.push(...backendEnv.errors);
  errors.push(...adminEnv.errors);
  errors.push(
    ...validateFrontendApiBaseUrlValues({
      relPath: ".env.example",
      values: env.values,
      keys: FRONTEND_API_BASE_URL_KEYS
    })
  );
  errors.push(
    ...validateFrontendApiBaseUrlValues({
      relPath: "admin/.env.example",
      values: adminEnv.values,
      keys: ["VITE_API_BASE_URL"]
    })
  );

  const composeText = readFileSync(composePath, "utf8");
  const compose = parseComposeEnvReferences(composeText);
  const composeEnv = parseComposeEnvironmentKeys(composeText);
  const backendComposeEnv = parseComposeBackendEnvironmentKeys(composeText);
  const frontendApiDefaults = parseComposeEnvDefaults(composeText, {
    keys: ["VITE_API_BASE_URL"],
    relPath: "docker-compose.yml"
  });
  errors.push(...compose.errors);
  errors.push(...composeEnv.errors);
  errors.push(...backendComposeEnv.errors);
  errors.push(...frontendApiDefaults.errors);
  errors.push(
    ...validateFrontendApiBaseUrlValues({
      relPath: "docker-compose.yml defaults",
      values: frontendApiDefaults.values,
      keys: ["VITE_API_BASE_URL"]
    })
  );
  for (const key of [...compose.keys].sort()) {
    if (!env.keys.has(key)) {
      errors.push(`docker-compose.yml references ${key}, but .env.example does not define it.`);
    }
  }

  const backendSettings = parseBackendSettingsEnvKeys(readFileSync(backendConfigPath, "utf8"));
  errors.push(...backendSettings.errors);
  for (const key of [...backendSettings.keys].sort()) {
    if (!env.keys.has(key)) {
      errors.push(`backend Settings defines ${key}, but .env.example does not define it.`);
    }
    if (!backendEnv.keys.has(key)) {
      errors.push(`backend Settings defines ${key}, but backend/.env.example does not define it.`);
    }
    if (!backendComposeEnv.keys.has(key)) {
      errors.push(`backend Settings defines ${key}, but docker-compose.yml does not pass it.`);
    }
  }

  const mobileEnv = collectFrontendPublicEnvKeys({
    root,
    relDir: "mobile",
    prefixes: ["EXPO_PUBLIC_"]
  });
  errors.push(...mobileEnv.errors);
  for (const key of [...mobileEnv.keys].sort()) {
    if (!env.keys.has(key)) {
      errors.push(`mobile public env uses ${key}, but .env.example does not define it.`);
    }
  }

  const adminPublicEnv = collectFrontendPublicEnvKeys({
    root,
    relDir: "admin",
    prefixes: ["VITE_"]
  });
  errors.push(...adminPublicEnv.errors);
  for (const key of [...adminPublicEnv.keys].sort()) {
    if (!env.keys.has(key)) {
      errors.push(`admin public env uses ${key}, but .env.example does not define it.`);
    }
    if (!adminEnv.keys.has(key)) {
      errors.push(`admin public env uses ${key}, but admin/.env.example does not define it.`);
    }
    if (!composeEnv.keys.has(key)) {
      errors.push(`admin public env uses ${key}, but docker-compose.yml does not pass it.`);
    }
  }

  return errors;
}

export function parseEnvExample(text, { relPath = ".env.example" } = {}) {
  const keys = new Set();
  const values = new Map();
  const errors = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      return;
    }
    const separatorIndex = rawLine.indexOf("=");
    const key = separatorIndex >= 0 ? rawLine.slice(0, separatorIndex) : rawLine;
    if (!ENV_KEY_PATTERN.test(key)) {
      errors.push(`${relPath}:${index + 1} must use uppercase KEY=value syntax.`);
      return;
    }
    if (keys.has(key)) {
      errors.push(`${relPath} defines ${key} more than once.`);
      return;
    }
    keys.add(key);
    const value = separatorIndex >= 0 ? rawLine.slice(separatorIndex + 1) : "";
    values.set(key, stripOptionalEnvQuotes(value.trim()));
  });
  return { keys, values, errors };
}

export function parseComposeEnvReferences(text) {
  const keys = new Set();
  const errors = [];
  for (const match of text.matchAll(/\$\{([^}:}]+)(?::-[^}]*)?\}/g)) {
    const key = match[1];
    if (!ENV_KEY_PATTERN.test(key)) {
      errors.push(`docker-compose.yml references unsupported environment key ${key}.`);
      continue;
    }
    keys.add(key);
  }
  return { keys, errors };
}

export function parseComposeEnvDefaults(text, { keys, relPath = "docker-compose.yml" }) {
  const keySet = new Set(keys);
  const values = new Map();
  const errors = [];
  for (const match of text.matchAll(/\$\{([^}:}]+):-([^}]*)\}/g)) {
    const key = match[1];
    if (!keySet.has(key)) {
      continue;
    }
    if (!ENV_KEY_PATTERN.test(key)) {
      errors.push(`${relPath} references unsupported environment key ${key}.`);
      continue;
    }
    values.set(key, match[2].trim());
  }
  return { values, errors };
}

export function parseComposeEnvironmentKeys(text) {
  const keys = new Set();
  const errors = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    const match = line.match(/^\s+([A-Z][A-Z0-9_]*):(?:\s|$)/);
    if (!match) {
      return;
    }
    const key = match[1];
    if (!ENV_KEY_PATTERN.test(key)) {
      errors.push(`docker-compose.yml:${index + 1} defines unsupported environment key ${key}.`);
      return;
    }
    keys.add(key);
  });
  return { keys, errors };
}

export function parseComposeBackendEnvironmentKeys(text) {
  return parseTopLevelComposeMapKeys(text, {
    blockLabel: "x-backend-environment",
    startPattern: /^x-backend-environment:\s*(?:&[A-Za-z0-9_-]+)?\s*$/
  });
}

export function parseBackendSettingsEnvKeys(text) {
  const keys = new Set();
  const errors = [];
  let inSettingsClass = false;

  for (const rawLine of text.split(/\r?\n/)) {
    if (/^class\s+Settings\s*\(\s*BaseSettings\s*\)\s*:/.test(rawLine)) {
      inSettingsClass = true;
      continue;
    }
    if (inSettingsClass && rawLine.trim() && !rawLine.startsWith(" ")) {
      break;
    }
    if (!inSettingsClass) {
      continue;
    }
    const match = rawLine.match(/^    ([a-z][a-z0-9_]*)\s*:/);
    if (match) {
      keys.add(match[1].toUpperCase());
    }
  }

  if (!inSettingsClass) {
    errors.push("backend/app/core/config.py must define class Settings(BaseSettings).");
  } else if (keys.size === 0) {
    errors.push("backend/app/core/config.py Settings must define environment-backed fields.");
  }

  return { keys, errors };
}

export function validateFrontendApiBaseUrlValues({ relPath, values, keys }) {
  const errors = [];
  for (const key of keys) {
    if (!values.has(key)) {
      continue;
    }
    const value = stripOptionalEnvQuotes(values.get(key));
    if (value === "") {
      continue;
    }
    if (!isFrontendApiBaseUrlOrigin(value)) {
      errors.push(
        `${relPath} ${key} must be an origin-only HTTP(S) URL without credentials, path, query, fragment, whitespace, or @ characters.`
      );
    }
  }
  return errors;
}

export function isFrontendApiBaseUrlOrigin(value) {
  if (typeof value !== "string" || value !== value.trim() || /\s|@/.test(value)) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      parsed.hostname.length > 0 &&
      !parsed.username &&
      !parsed.password &&
      parsed.pathname === "/" &&
      !parsed.search &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

export function collectFrontendPublicEnvKeys({ root, relDir, prefixes }) {
  const directory = resolve(root, relDir);
  const keys = new Set();
  const errors = [];

  if (!existsSync(directory)) {
    return { keys, errors: [`${relDir}/ is required.`] };
  }

  for (const filePath of listFrontendTextFiles(directory)) {
    const relPath = normalizePath(relative(root, filePath));
    const parsed = parsePublicEnvReferences(readFileSync(filePath, "utf8"), {
      prefixes,
      relPath
    });
    for (const key of parsed.keys) {
      keys.add(key);
    }
    errors.push(...parsed.errors);
  }

  return { keys, errors };
}

export function parsePublicEnvReferences(text, { prefixes, relPath = "source" }) {
  const keyPattern = `(?:${prefixes.map(escapeRegExp).join("|")})(?:[A-Z0-9]+[A-Z0-9_]*)`;
  const patterns = [
    new RegExp(`\\bprocess\\.env\\.(${keyPattern})\\b`, "g"),
    new RegExp(`\\bimport\\.meta\\.env\\.(${keyPattern})\\b`, "g"),
    new RegExp(`\\$\\{(${keyPattern})\\}`, "g"),
    new RegExp(`^\\s*(?:ARG|ENV)\\s+(${keyPattern})\\b`, "gm")
  ];
  const keys = new Set();
  const errors = [];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const key = match[1];
      if (!ENV_KEY_PATTERN.test(key)) {
        errors.push(`${relPath} references unsupported environment key ${key}.`);
        continue;
      }
      keys.add(key);
    }
  }

  return { keys, errors };
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}

function parseTopLevelComposeMapKeys(text, { blockLabel, startPattern }) {
  const keys = new Set();
  const errors = [];
  let inBlock = false;
  let foundBlock = false;
  const lines = text.split(/\r?\n/);

  lines.forEach((line, index) => {
    if (!inBlock) {
      if (startPattern.test(line)) {
        inBlock = true;
        foundBlock = true;
      }
      return;
    }
    if (!line.trim()) {
      return;
    }
    if (!line.startsWith(" ")) {
      inBlock = false;
      return;
    }
    const match = line.match(/^  ([A-Z][A-Z0-9_]*):(?:\s|$)/);
    if (!match) {
      return;
    }
    const key = match[1];
    if (!ENV_KEY_PATTERN.test(key)) {
      errors.push(`docker-compose.yml:${index + 1} defines unsupported ${blockLabel} key ${key}.`);
      return;
    }
    keys.add(key);
  });

  if (!foundBlock) {
    errors.push(`docker-compose.yml must define ${blockLabel}.`);
  }

  return { keys, errors };
}

function listFrontendTextFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory)) {
    if (IGNORED_FRONTEND_DIRS.has(entry)) {
      continue;
    }
    const path = join(directory, entry);
    const stats = statSync(path);
    if (stats.isDirectory()) {
      files.push(...listFrontendTextFiles(path));
      continue;
    }
    if (stats.isFile() && isFrontendTextFile(path)) {
      files.push(path);
    }
  }
  return files;
}

function isFrontendTextFile(path) {
  return FRONTEND_TEXT_EXTENSIONS.has(extname(path)) || FRONTEND_TEXT_FILENAMES.has(basename(path));
}

function normalizePath(path) {
  return path.replace(/\\/g, "/");
}

function stripOptionalEnvQuotes(value) {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
