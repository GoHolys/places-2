#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const EXPECTED_BODY_METHODS = ["DELETE", "PATCH", "POST", "PUT"];

if (isMainModule(import.meta.url)) {
  const errors = validateBackendRequestLimits({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`backend_request_limit_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_request_limits_ok");
}

export function validateBackendRequestLimits({ root }) {
  const mainPath = resolve(root, "backend", "app", "main.py");
  const requestLimitsPath = resolve(root, "backend", "app", "core", "request_limits.py");
  const errors = [];

  if (!existsSync(mainPath)) {
    errors.push("backend/app/main.py is required.");
  }
  if (!existsSync(requestLimitsPath)) {
    errors.push("backend/app/core/request_limits.py is required.");
  }
  if (errors.length > 0) {
    return errors;
  }

  return [
    ...validateMainRequestLimitMiddleware(readFileSync(mainPath, "utf8")),
    ...validateRequestLimitsText(readFileSync(requestLimitsPath, "utf8"))
  ];
}

export function validateMainRequestLimitMiddleware(text) {
  const errors = [];
  if (
    !/from\s+app\.core\.request_limits\s+import\s+request_body_limit_middleware\b/.test(text)
  ) {
    errors.push("backend/app/main.py must import request_body_limit_middleware.");
  }
  if (!/app\.middleware\(["']http["']\)\(request_body_limit_middleware\)/.test(text)) {
    errors.push("backend app must install request_body_limit_middleware.");
  }
  return errors;
}

export function validateRequestLimitsText(text) {
  const errors = [];

  if (!/\bMAX_API_REQUEST_BODY_BYTES\s*=\s*1_000_000\b/.test(text)) {
    errors.push("backend/app/core/request_limits.py must cap API request bodies at 1_000_000 bytes.");
  }

  if (!hasExpectedBodyMethods(text)) {
    errors.push("backend request body limit middleware must inspect POST, PUT, PATCH, and DELETE requests.");
  }

  const middleware = extractTopLevelFunction(text, "request_body_limit_middleware");
  if (!middleware) {
    errors.push("backend/app/core/request_limits.py must define request_body_limit_middleware.");
  } else {
    if (
      !/request\.method\.upper\(\)\s+not\s+in\s+BODY_METHODS[\s\S]*return\s+await\s+call_next\(request\)/.test(
        middleware
      )
    ) {
      errors.push("backend request body limit middleware must bypass safe methods without consuming the body.");
    }

    const declaredLengthIndex = middleware.search(
      /request_body_too_large\(\s*request\.headers\.get\(\s*["']content-length["']\s*\)\s*\)/
    );
    const readBodyIndex = middleware.search(/body\s*=\s*await\s+read_limited_request_body\(request\)/);
    if (declaredLengthIndex < 0 || readBodyIndex < 0 || declaredLengthIndex > readBodyIndex) {
      errors.push("backend request body limit middleware must check declared Content-Length before reading the body.");
    }

    if (
      !/if\s+body\s+is\s+None:\s*\r?\n\s+return\s+request_body_too_large_response\(\)/.test(
        middleware
      )
    ) {
      errors.push("backend request body limit middleware must reject oversized streamed bodies before route parsing.");
    }

    if (!/return\s+await\s+call_next\(replay_request_body\(request,\s*body\)\)/.test(middleware)) {
      errors.push("backend request body limit middleware must replay the bounded body for route parsing.");
    }
  }

  const declaredLengthHelper = extractTopLevelFunction(text, "request_body_too_large");
  if (
    !declaredLengthHelper ||
    !/if\s+content_length\s+is\s+None:\s*\r?\n\s+return\s+False/.test(declaredLengthHelper) ||
    !/declared_length\s*=\s*int\(content_length\.strip\(\)\)/.test(declaredLengthHelper) ||
    !/except\s+ValueError:\s*\r?\n\s+return\s+False/.test(declaredLengthHelper) ||
    !/return\s+declared_length\s*>\s*max_bytes/.test(declaredLengthHelper)
  ) {
    errors.push("backend request_body_too_large must ignore missing or malformed Content-Length values and reject declared bodies over the cap.");
  }

  if (!hasStreamedBodyLimit(text)) {
    errors.push("backend read_limited_request_body must enforce the byte cap while streaming request chunks.");
  }
  if (!hasDisconnectRejection(text)) {
    errors.push("backend read_limited_request_body must reject disconnected partial request bodies before route parsing.");
  }

  const replayHelper = extractTopLevelFunction(text, "replay_request_body");
  if (
    !replayHelper ||
    !/return\s+\{\s*["']type["']:\s*["']http\.request["'],\s*["']body["']:\s*body,\s*["']more_body["']:\s*False\s*\}/.test(
      replayHelper
    ) ||
    !/return\s+Request\(request\.scope,\s*receive\)/.test(replayHelper)
  ) {
    errors.push("backend replay_request_body must restore the bounded body before route parsing.");
  }

  if (
    !/from\s+app\.core\.errors\s+import\s+ErrorResponse\b/.test(text) ||
    !/def\s+request_body_too_large_response\(\)\s*->\s*JSONResponse:[\s\S]*status_code\s*=\s*413[\s\S]*ErrorResponse\([\s\S]*code\s*=\s*["']request_body_too_large["'][\s\S]*message\s*=\s*["']Request body is too large\.["'][\s\S]*\)\.model_dump\(\)/.test(
      text
    )
  ) {
    errors.push("backend request_body_too_large_response must return a stable 413 request_body_too_large error envelope.");
  }

  return errors;
}

export function extractBodyMethods(text) {
  const match = text.match(/BODY_METHODS\s*=\s*frozenset\(\s*\{([\s\S]*?)\}\s*\)/);
  if (!match) {
    return [];
  }
  return [...match[1].matchAll(/["']([A-Z]+)["']/g)].map((item) => item[1]).sort();
}

function hasExpectedBodyMethods(text) {
  const methods = extractBodyMethods(text);
  return methods.length === EXPECTED_BODY_METHODS.length
    && EXPECTED_BODY_METHODS.every((method, index) => methods[index] === method);
}

function hasStreamedBodyLimit(text) {
  const helper = extractTopLevelFunction(text, "read_limited_request_body");
  if (!helper) {
    return false;
  }

  const receiveIndex = helper.search(/message\s*=\s*await\s+request\.receive\(\)/);
  const extendIndex = helper.search(/body\.extend\(chunk\)/);
  const limitRejectIndex = helper.search(
    /if\s+len\(body\)\s*>\s*max_bytes:\s*\r?\n\s+return\s+None/
  );
  const replayableBytesIndex = helper.search(/return\s+bytes\(body\)/);

  return /while\s+True:/.test(helper)
    && receiveIndex >= 0
    && extendIndex > receiveIndex
    && limitRejectIndex > extendIndex
    && replayableBytesIndex > limitRejectIndex;
}

function hasDisconnectRejection(text) {
  const helper = extractTopLevelFunction(text, "read_limited_request_body");
  return Boolean(
    helper &&
      /if\s+message\[\s*["']type["']\s*\]\s*==\s*["']http\.disconnect["']:\s*\r?\n\s+return\s+None/.test(helper)
  );
}

function extractTopLevelFunction(text, name) {
  const pattern = new RegExp(`^(?:async\\s+)?def\\s+${escapeRegExp(name)}\\s*\\(`, "m");
  const match = pattern.exec(text);
  if (!match) {
    return "";
  }
  const start = match.index;
  const rest = text.slice(start + 1);
  const next = /\n(?:async\s+)?def\s+[A-Za-z_][A-Za-z0-9_]*\s*\(/.exec(rest);
  return next ? text.slice(start, start + 1 + next.index) : text.slice(start);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
