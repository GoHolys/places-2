#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BACKEND_APP_DIR = "backend/app";
const BACKEND_ERRORS_PATH = "backend/app/core/errors.py";
const ROUTE_DECORATOR_START = /^\s*@(?:router|app)\.(?:get|post|put|delete|patch)\s*\(/;
const IGNORED_DIRS = new Set(["__pycache__", ".mypy_cache", ".pytest_cache", ".ruff_cache"]);

if (isMainModule(import.meta.url)) {
  const errors = validateBackendRouteResponses({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`backend_route_response_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_route_responses_ok");
}

export function validateBackendRouteResponses({ root }) {
  const appDirectory = resolve(root, BACKEND_APP_DIR);
  if (!existsSync(appDirectory)) {
    return [`${BACKEND_APP_DIR}/ is required.`];
  }

  const errors = [];
  const errorsPath = resolve(root, BACKEND_ERRORS_PATH);
  if (!existsSync(errorsPath)) {
    errors.push(`${BACKEND_ERRORS_PATH} is required.`);
  } else {
    errors.push(...validateBackendErrorHandlersText(readFileSync(errorsPath, "utf8")));
  }
  for (const filePath of listPythonFiles(appDirectory)) {
    const relPath = normalizePath(relative(root, filePath));
    errors.push(...validateBackendRouteResponsesText({
      relPath,
      text: readFileSync(filePath, "utf8")
    }));
  }
  return errors;
}

export function validateBackendErrorHandlersText(text) {
  const errors = [];
  if (!/\bimport\s+sentry_sdk\b/.test(text)) {
    errors.push("backend error handlers must import sentry_sdk for unhandled exception capture.");
  }
  if (!/from\s+starlette\.exceptions\s+import\s+HTTPException\s+as\s+StarletteHTTPException/.test(text)) {
    errors.push("backend error handlers must import StarletteHTTPException for framework HTTP errors.");
  }
  if (
    !/@app\.exception_handler\(\s*StarletteHTTPException\s*\)[\s\S]*async\s+def\s+handle_http_exception\([\s\S]*exc:\s*StarletteHTTPException[\s\S]*return\s+http_error_response\(exc\.status_code\)/.test(
      text
    )
  ) {
    errors.push("backend error handlers must convert framework HTTP errors to stable public envelopes.");
  }
  if (
    !/HTTP_ERROR_MESSAGES\s*=\s*\{[\s\S]*404\s*:\s*\(["']not_found["']\s*,\s*["']Resource was not found\.["']\)[\s\S]*405\s*:\s*\(["']method_not_allowed["']\s*,\s*["']Method is not allowed\.["']\)/.test(
      text
    )
  ) {
    errors.push("backend HTTP error envelope mapping must include stable 404 and 405 responses.");
  }
  if (
    !/@app\.exception_handler\(\s*Exception\s*\)[\s\S]*async\s+def\s+handle_unhandled_exception\([\s\S]*exc:\s*Exception[\s\S]*sentry_sdk\.capture_exception\(exc\)[\s\S]*return\s+internal_error_response\(\)/.test(
      text
    )
  ) {
    errors.push("backend error handlers must convert unhandled exceptions to a stable public 500 envelope and capture them to Sentry.");
  }
  if (
    !/INTERNAL_ERROR_CODE\s*=\s*["']internal_server_error["'][\s\S]*INTERNAL_ERROR_MESSAGE\s*=\s*["']Internal server error\.["']/.test(
      text
    )
  ) {
    errors.push("backend internal error envelope constants must use stable public code and message values.");
  }
  if (
    !/DEFAULT_ERROR_STATUS_CODE\s*=\s*500[\s\S]*class\s+ApiError\(Exception\):[\s\S]*self\.status_code\s*=\s*public_error_status_code\(status_code\)[\s\S]*def\s+public_error_status_code\(value:\s*object\)\s*->\s*int:[\s\S]*not\s+isinstance\(value,\s*int\)\s+or\s+isinstance\(value,\s*bool\)[\s\S]*return\s+DEFAULT_ERROR_STATUS_CODE[\s\S]*value\s*<\s*400\s+or\s+value\s*>\s*599[\s\S]*return\s+DEFAULT_ERROR_STATUS_CODE[\s\S]*return\s+value/.test(
      text
    )
  ) {
    errors.push("backend ApiError status codes must be bounded to HTTP error statuses.");
  }
  if (
    !/ERROR_MESSAGE_CONTROL_PATTERN\s*=\s*re\.compile\(r["']\[\\x00-\\x1f\\x7f\]\+["']\)[\s\S]*ERROR_MESSAGE_WHITESPACE_PATTERN\s*=\s*re\.compile\(r["']\\s\+["']\)/.test(
      text
    )
  ) {
    errors.push("backend public error messages must define control-character and whitespace normalization patterns.");
  }
  if (
    !/def\s+public_error_message\(value:\s*object\)\s*->\s*str:[\s\S]*if\s+not\s+isinstance\(value,\s*str\):[\s\S]*return\s+DEFAULT_ERROR_MESSAGE[\s\S]*ERROR_MESSAGE_CONTROL_PATTERN\.sub\(\s*["']\s["']\s*,\s*value\s*\)[\s\S]*ERROR_MESSAGE_WHITESPACE_PATTERN\.sub\(\s*["']\s["']\s*,\s*normalized\s*\)\.strip\(\)[\s\S]*if\s+not\s+normalized:[\s\S]*return\s+DEFAULT_ERROR_MESSAGE[\s\S]*return\s+normalized\[:MAX_ERROR_MESSAGE_LENGTH\]/.test(
      text
    )
  ) {
    errors.push("backend public error messages must collapse control characters and whitespace before bounding.");
  }
  if (
    !/def\s+internal_error_response\(\)\s*->\s*JSONResponse:[\s\S]*status_code\s*=\s*500[\s\S]*ErrorResponse\([\s\S]*code\s*=\s*INTERNAL_ERROR_CODE[\s\S]*message\s*=\s*INTERNAL_ERROR_MESSAGE/.test(
      text
    )
  ) {
    errors.push("backend internal_error_response must return status 500 with the stable ErrorResponse schema.");
  }
  if (
    !/def\s+http_error_response\(\s*status_code:\s*int\s*\)\s*->\s*JSONResponse:[\s\S]*HTTP_ERROR_MESSAGES\.get\([\s\S]*DEFAULT_HTTP_ERROR_CODE[\s\S]*DEFAULT_HTTP_ERROR_MESSAGE[\s\S]*status_code\s*=\s*status_code[\s\S]*ErrorResponse\(\s*code\s*=\s*code\s*,\s*message\s*=\s*message\s*\)/.test(
      text
    )
  ) {
    errors.push("backend http_error_response must return status-specific stable ErrorResponse envelopes.");
  }
  return errors;
}

export function validateBackendRouteResponsesText({ relPath, text }) {
  const routes = extractRouteBlocks(text);
  const errors = [];
  if (hasRawApiErrorExceptionMessage(text)) {
    errors.push(
      `${relPath} exposes raw exception text through ApiError; use a stable public message.`
    );
  }
  for (const route of routes) {
    if (routeHasResponseModel(route.decorator)) {
      continue;
    }
    if (routeHasNoContentStatus(route.decorator)) {
      continue;
    }
    if (routeHasExplicitRawResponse(route.decorator, route.block)) {
      continue;
    }
    errors.push(
      `${relPath}:${route.lineNumber} backend routes must define response_model, status_code=204, or return an explicit Response.`
    );
  }
  return errors;
}

export function hasRawApiErrorExceptionMessage(text) {
  const callPattern = /\bApiError\s*\(/g;
  let match;
  while ((match = callPattern.exec(text)) !== null) {
    const callText = readCallExpression(text, match.index);
    if (callText !== null && /\bstr\s*\(\s*exc\s*\)/.test(callText)) {
      return true;
    }
  }
  return false;
}

function readCallExpression(text, startIndex) {
  const openIndex = text.indexOf("(", startIndex);
  if (openIndex === -1) {
    return null;
  }
  let balance = 0;
  let quote = null;
  for (let index = openIndex; index < text.length; index += 1) {
    const character = text[index];
    if (quote !== null) {
      if (character === "\\") {
        index += 1;
        continue;
      }
      if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character === "(") {
      balance += 1;
    } else if (character === ")") {
      balance -= 1;
      if (balance === 0) {
        return text.slice(startIndex, index + 1);
      }
    }
  }
  return null;
}

export function extractRouteBlocks(text) {
  const lines = text.split(/\r?\n/);
  const routes = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!ROUTE_DECORATOR_START.test(line)) {
      continue;
    }
    const startLine = index + 1;
    const decoratorLines = [line];
    let balance = parenBalance(line);
    while (balance > 0 && index + 1 < lines.length) {
      index += 1;
      decoratorLines.push(lines[index]);
      balance += parenBalance(lines[index]);
    }
    const blockStart = index + 1;
    let blockEnd = lines.length;
    for (let next = blockStart; next < lines.length; next += 1) {
      if (ROUTE_DECORATOR_START.test(lines[next])) {
        blockEnd = next;
        break;
      }
    }
    routes.push({
      lineNumber: startLine,
      decorator: decoratorLines.join("\n"),
      block: lines.slice(blockStart, blockEnd).join("\n")
    });
  }
  return routes;
}

export function routeHasResponseModel(decorator) {
  return /\bresponse_model\s*=\s*(?!None\b)[A-Za-z_][A-Za-z0-9_.\[\]]*/.test(decorator);
}

export function routeHasNoContentStatus(decorator) {
  return /\bstatus_code\s*=\s*(?:status\.)?HTTP_204_NO_CONTENT\b/.test(decorator)
    || /\bstatus_code\s*=\s*204\b/.test(decorator);
}

export function routeHasExplicitRawResponse(decorator, block) {
  return /\bresponse_class\s*=\s*[A-Za-z_][A-Za-z0-9_.]*/.test(decorator)
    || /\breturn\s+(?:Response|StreamingResponse|FileResponse)\s*\(/.test(block);
}

function parenBalance(line) {
  let balance = 0;
  let quote = null;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quote !== null) {
      if (character === "\\") {
        index += 1;
        continue;
      }
      if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character === "(") {
      balance += 1;
    } else if (character === ")") {
      balance -= 1;
    }
  }
  return balance;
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
