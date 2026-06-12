#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const IGNORED_DIRECTORIES = new Set([
  ".git",
  ".expo",
  ".venv",
  "__pycache__",
  "build",
  "dist",
  "htmlcov",
  "node_modules"
]);

const TEXT_FILE_PATTERNS = [
  /\.dockerignore$/,
  /\.env\.example$/,
  /\.json$/,
  /\.md$/,
  /\.mjs$/,
  /\.py$/,
  /\.tsx?$/,
  /\.ya?ml$/,
  /^Dockerfile$/
];

const HIGH_CONFIDENCE_SECRET_PATTERNS = [
  { label: "private key block", regex: /-----BEGIN (?:RSA |OPENSSH |EC |DSA |)PRIVATE KEY-----/ },
  { label: "AWS access key", regex: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/ },
  { label: "Google API key", regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { label: "OpenAI API key", regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/ },
  { label: "GitHub token", regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{36,}\b/ },
  { label: "Slack token", regex: /\bxox(?:b|p|o|a|r)-[A-Za-z0-9-]{20,}\b/ }
];

const EMPTY_ENV_EXAMPLE_KEYS = new Set([
  "ADMIN_BOOTSTRAP_PASSWORD",
  "EXPO_PUBLIC_SENTRY_DSN",
  "GOOGLE_PLACES_API_KEY",
  "OPENAI_API_KEY",
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "SENTRY_DSN",
  "VITE_SENTRY_DSN"
]);

const PLACEHOLDER_ENV_VALUES = new Map([["JWT_SECRET_KEY", new Set(["", "replace-with-a-long-random-secret"])]]);

if (isMainModule(import.meta.url)) {
  const errors = validateSecretHygiene({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`secret_hygiene_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("secret_hygiene_ok");
}

export function validateSecretHygiene({ root }) {
  const errors = [];
  for (const filePath of walkTextFiles(root)) {
    const relPath = displayPath(root, filePath);
    const text = readFileSync(filePath, "utf8");
    errors.push(...validateNoHighConfidenceSecrets({ relPath, text }));
  }

  for (const envExamplePath of expectedEnvExamplePaths(root)) {
    if (!existsSync(envExamplePath)) {
      continue;
    }
    const relPath = displayPath(root, envExamplePath);
    errors.push(...validateEnvExampleSecrets({ relPath, text: readFileSync(envExamplePath, "utf8") }));
  }

  return errors;
}

export function validateNoHighConfidenceSecrets({ relPath, text }) {
  const errors = [];
  for (const { label, regex } of HIGH_CONFIDENCE_SECRET_PATTERNS) {
    if (regex.test(text)) {
      errors.push(`${relPath} appears to contain a ${label}.`);
    }
  }
  return errors;
}

export function validateEnvExampleSecrets({ relPath, text }) {
  const errors = [];
  const env = parseEnvExample(text);

  for (const key of EMPTY_ENV_EXAMPLE_KEYS) {
    const value = env.get(key);
    if (value !== undefined && value !== "") {
      errors.push(`${relPath} must leave ${key} empty.`);
    }
  }

  for (const [key, allowedValues] of PLACEHOLDER_ENV_VALUES.entries()) {
    const value = env.get(key);
    if (value !== undefined && !allowedValues.has(value)) {
      errors.push(`${relPath} must use an approved placeholder for ${key}.`);
    }
  }

  return errors;
}

export function parseEnvExample(text) {
  const values = new Map();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const separatorIndex = rawLine.indexOf("=");
    if (separatorIndex < 0) {
      continue;
    }
    const key = rawLine.slice(0, separatorIndex).trim();
    const value = rawLine.slice(separatorIndex + 1).trim();
    values.set(key, stripOptionalQuotes(value));
  }
  return values;
}

function walkTextFiles(root) {
  const rootPath = resolve(root);
  const files = [];
  walk(rootPath, files);
  return files;
}

function walk(directory, files) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const childPath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_DIRECTORIES.has(entry.name)) {
        walk(childPath, files);
      }
      continue;
    }
    if (entry.isFile() && isTextFile(childPath)) {
      files.push(childPath);
    }
  }
}

function expectedEnvExamplePaths(root) {
  return [resolve(root, ".env.example"), resolve(root, "backend", ".env.example"), resolve(root, "admin", ".env.example")];
}

function isTextFile(filePath) {
  const name = basename(filePath);
  return TEXT_FILE_PATTERNS.some((pattern) => pattern.test(name));
}

function stripOptionalQuotes(value) {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

function displayPath(root, filePath) {
  return relative(root, filePath).split(sep).join("/");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
