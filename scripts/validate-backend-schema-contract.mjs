#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const STRICT_MODEL_PATH = "backend/app/modules/schema_validation.py";
const BACKEND_APP_DIR = "backend/app";
const IGNORED_DIRS = new Set(["__pycache__", ".mypy_cache", ".pytest_cache", ".ruff_cache"]);

if (isMainModule(import.meta.url)) {
  const errors = validateBackendSchemaContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`backend_schema_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_schema_contract_ok");
}

export function validateBackendSchemaContract({ root }) {
  const errors = [];
  const strictModelPath = resolve(root, STRICT_MODEL_PATH);
  if (!existsSync(strictModelPath)) {
    return [`${STRICT_MODEL_PATH} is required.`];
  }

  errors.push(...validateStrictModelText(readFileSync(strictModelPath, "utf8")));

  const appDirectory = resolve(root, BACKEND_APP_DIR);
  if (!existsSync(appDirectory)) {
    errors.push(`${BACKEND_APP_DIR}/ is required.`);
    return errors;
  }

  for (const filePath of listPythonFiles(appDirectory)) {
    const relPath = normalizePath(relative(root, filePath));
    if (relPath === STRICT_MODEL_PATH) {
      continue;
    }
    errors.push(...validateNoDirectBaseModelText({
      relPath,
      text: readFileSync(filePath, "utf8")
    }));
  }

  return errors;
}

export function validateStrictModelText(text) {
  const errors = [];
  if (!/STRICT_MODEL_CONFIG\s*=\s*ConfigDict\(\s*extra\s*=\s*["']forbid["']\s*\)/m.test(text)) {
    errors.push("StrictModel must use ConfigDict(extra=\"forbid\").");
  }
  if (!/class\s+StrictModel\s*\(\s*BaseModel\s*\)\s*:/m.test(text)) {
    errors.push("StrictModel must inherit from pydantic BaseModel.");
  }
  if (!/model_config\s*=\s*STRICT_MODEL_CONFIG/m.test(text)) {
    errors.push("StrictModel must assign model_config = STRICT_MODEL_CONFIG.");
  }
  return errors;
}

export function validateNoDirectBaseModelText({ relPath, text }) {
  const errors = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (/\bfrom\s+pydantic\s+import\s+.*\bBaseModel\b/.test(line)) {
      errors.push(`${relPath}:${index + 1} must import StrictModel instead of BaseModel.`);
    }
    if (/^class\s+[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*\bBaseModel\b[^)]*\)\s*:/.test(line)) {
      errors.push(`${relPath}:${index + 1} must inherit from StrictModel instead of BaseModel.`);
    }
  });
  return errors;
}

function listPythonFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory)) {
    if (IGNORED_DIRS.has(entry)) {
      continue;
    }
    const path = join(directory, entry);
    const stats = statSync(path);
    if (stats.isDirectory()) {
      files.push(...listPythonFiles(path));
      continue;
    }
    if (stats.isFile() && extname(path) === ".py") {
      files.push(path);
    }
  }
  return files;
}

function normalizePath(path) {
  return path.replace(/\\/g, "/");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
