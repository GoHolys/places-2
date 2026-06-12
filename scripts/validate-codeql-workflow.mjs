#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateCodeqlWorkflow({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`codeql_workflow_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("codeql_workflow_ok");
}

export function validateCodeqlWorkflow({ root }) {
  const workflowPath = resolve(root, ".github", "workflows", "codeql.yml");
  if (!existsSync(workflowPath)) {
    return [".github/workflows/codeql.yml is required."];
  }

  return validateCodeqlWorkflowText(readFileSync(workflowPath, "utf8"));
}

export function validateCodeqlWorkflowText(text) {
  const errors = [];
  const permissions = extractTopLevelBlock(text, "permissions");
  const analyze = extractWorkflowJob(text, "analyze");

  if (!/^name:\s*codeql\s*$/m.test(text)) {
    errors.push("codeql workflow must be named codeql.");
  }
  if (!/^\s*pull_request:\s*$/m.test(text)) {
    errors.push("codeql workflow must run on pull_request.");
  }
  if (!/^\s*push:\s*$/m.test(text) || !/^\s*branches:\s*\[main\]\s*$/m.test(text)) {
    errors.push("codeql workflow must run on pushes to main.");
  }
  if (!/^\s*schedule:\s*$/m.test(text) || !/^\s*-\s*cron:\s*["']\d+ \d+ \* \* [0-6]["']\s*$/m.test(text)) {
    errors.push("codeql workflow must run on a weekly schedule.");
  }

  if (!permissions || !hasConfigValue(permissions, "contents", "read")) {
    errors.push("codeql workflow must grant contents: read.");
  }
  if (!permissions || !hasConfigValue(permissions, "security-events", "write")) {
    errors.push("codeql workflow must grant security-events: write.");
  }
  if (/^permissions:\s*(?:write-all|read-all)\s*$/m.test(text)) {
    errors.push("codeql workflow must not use broad workflow permissions.");
  }

  if (!analyze) {
    errors.push("codeql workflow must define the analyze job.");
    return errors;
  }

  if (!hasConfigValue(analyze, "timeout-minutes", "30")) {
    errors.push("codeql analyze job must set timeout-minutes: 30.");
  }
  if (!hasConfigValue(analyze, "fail-fast", "false")) {
    errors.push("codeql analyze matrix must set fail-fast: false.");
  }
  if (!hasLanguageBlock(analyze, "python")) {
    errors.push("codeql analyze matrix must include Python with build-mode: none.");
  }
  if (!hasLanguageBlock(analyze, "javascript-typescript")) {
    errors.push("codeql analyze matrix must include JavaScript/TypeScript with build-mode: none.");
  }
  if (!hasActionWithVersion(analyze, "actions/checkout", "v4")) {
    errors.push("codeql analyze job must use actions/checkout@v4.");
  }
  if (!hasActionWithVersion(analyze, "github/codeql-action/init", "v3")) {
    errors.push("codeql analyze job must use github/codeql-action/init@v3.");
  }
  if (!hasActionWithVersion(analyze, "github/codeql-action/analyze", "v3")) {
    errors.push("codeql analyze job must use github/codeql-action/analyze@v3.");
  }
  if (!/^\s*languages:\s*\$\{\{\s*matrix\.language\s*\}\}\s*$/m.test(analyze)) {
    errors.push("codeql init step must use matrix.language.");
  }
  if (!/^\s*build-mode:\s*\$\{\{\s*matrix\.build-mode\s*\}\}\s*$/m.test(analyze)) {
    errors.push("codeql init step must use matrix.build-mode.");
  }

  return errors;
}

function hasLanguageBlock(text, language) {
  return new RegExp(
    `-\\s+language:\\s*["']?${escapeRegExp(language)}["']?\\s*\\n\\s*build-mode:\\s*["']?none["']?\\s*$`,
    "m"
  ).test(text);
}

function extractWorkflowJob(text, jobName) {
  const jobs = extractIndentedBlocks(text, "jobs", 2);
  return jobs.get(jobName) ?? null;
}

function extractTopLevelBlock(text, key) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.match(new RegExp(`^${escapeRegExp(key)}:\\s*(?:#.*)?$`)));
  if (start < 0) {
    return null;
  }

  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^\S/.test(lines[index]) && lines[index].trim() !== "") {
      end = index;
      break;
    }
  }

  return lines.slice(start, end).join("\n");
}

function extractIndentedBlocks(text, parentKey, indent) {
  const lines = text.split(/\r?\n/);
  const parentIndex = lines.findIndex((line) => line.match(new RegExp(`^${escapeRegExp(parentKey)}:\\s*$`)));
  const blocks = new Map();
  if (parentIndex < 0) {
    return blocks;
  }

  let currentKey = null;
  let currentStart = -1;
  const blockPattern = new RegExp(`^ {${indent}}([A-Za-z0-9_-]+):\\s*$`);
  for (let index = parentIndex + 1; index <= lines.length; index += 1) {
    const line = lines[index] ?? "";
    const match = line.match(blockPattern);
    const reachedEnd = index === lines.length || (/^\S/.test(line) && line.trim() !== "");

    if ((match || reachedEnd) && currentKey !== null) {
      blocks.set(currentKey, lines.slice(currentStart, index).join("\n"));
      currentKey = null;
      currentStart = -1;
    }

    if (match) {
      currentKey = match[1];
      currentStart = index;
    }

    if (reachedEnd) {
      break;
    }
  }

  return blocks;
}

function hasActionWithVersion(block, action, version) {
  return new RegExp(`uses:\\s*${escapeRegExp(action)}@${escapeRegExp(version)}\\s*$`, "m").test(
    block ?? ""
  );
}

function hasConfigValue(block, key, expectedValue) {
  const pattern = new RegExp(
    `^\\s*${escapeRegExp(key)}:\\s*["']?${escapeRegExp(expectedValue)}["']?\\s*$`,
    "m"
  );
  return pattern.test(block ?? "");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
