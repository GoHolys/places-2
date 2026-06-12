#!/usr/bin/env node

import { existsSync, readdirSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DISALLOWED_DIRECTORIES = new Set([
  "__pycache__",
  ".cache",
  ".expo",
  ".expo-shared",
  ".pytest_cache",
  ".ruff_cache",
  ".mypy_cache",
  ".nox",
  ".nyc_output",
  ".tox",
  ".turbo",
  ".venv",
  ".vite",
  "build",
  "coverage",
  "dist",
  "htmlcov",
  "node_modules",
  "pip-wheel-metadata",
  "venv"
]);

const DISALLOWED_FILE_NAMES = new Set([".coverage", ".DS_Store", "Thumbs.db"]);
const DISALLOWED_FILE_EXTENSIONS = new Set([".pyc", ".pyo"]);
const SKIPPED_DIRECTORIES = new Set([".git", ".hg", ".svn"]);

if (isMainModule(import.meta.url)) {
  const errors = validateSourceArtifacts({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`source_artifact_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("source_artifacts_ok");
}

export function validateSourceArtifacts({ root }) {
  const errors = [];
  const absoluteRoot = resolve(root);
  if (!existsSync(absoluteRoot)) {
    return [`${displayPath(process.cwd(), absoluteRoot)} is required for source artifact checks.`];
  }

  walk(absoluteRoot, absoluteRoot, errors);
  return errors.sort();
}

function walk(root, directory, errors) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = resolve(directory, entry.name);
    const relPath = displayPath(root, entryPath);

    if (entry.isDirectory()) {
      if (SKIPPED_DIRECTORIES.has(entry.name)) {
        continue;
      }
      if (DISALLOWED_DIRECTORIES.has(entry.name)) {
        errors.push(`${relPath}/ is a generated artifact directory and must not be kept in source.`);
        continue;
      }
      walk(root, entryPath, errors);
      continue;
    }

    if (entry.isFile()) {
      if (DISALLOWED_FILE_NAMES.has(entry.name) || hasDisallowedExtension(entry.name)) {
        errors.push(`${relPath} is a generated artifact and must not be kept in source.`);
      }
    }
  }
}

function hasDisallowedExtension(fileName) {
  const lowerName = fileName.toLowerCase();
  for (const extension of DISALLOWED_FILE_EXTENSIONS) {
    if (lowerName.endsWith(extension)) {
      return true;
    }
  }
  return false;
}

function displayPath(root, filePath) {
  const relPath = relative(root, filePath).split(sep).join("/");
  return relPath || ".";
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
