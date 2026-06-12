import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  extractBodyMethods,
  validateBackendRequestLimits,
  validateMainRequestLimitMiddleware,
  validateRequestLimitsText
} from "./validate-backend-request-limits.mjs";

test("accepts hardened backend request body limits", () => {
  assert.deepEqual(validateBackendRequestLimits({ root: fixtureRoot() }), []);
});

test("rejects missing request body limit middleware wiring", () => {
  assert.deepEqual(
    validateMainRequestLimitMiddleware(`
def create_app():
    app = FastAPI()
    return app
`),
    [
      "backend/app/main.py must import request_body_limit_middleware.",
      "backend app must install request_body_limit_middleware."
    ]
  );
});

test("rejects weakened request body limit controls", () => {
  const errors = validateRequestLimitsText(
    requestLimitsText()
      .replace("MAX_API_REQUEST_BODY_BYTES = 1_000_000", "MAX_API_REQUEST_BODY_BYTES = 10_000_000")
      .replace('"DELETE"', '"GET"')
      .replace("if request.method.upper() not in BODY_METHODS:", "if False:")
      .replace('    if request_body_too_large(request.headers.get("content-length")):\n        return request_body_too_large_response()\n', "")
      .replace("    if body is None:\n        return request_body_too_large_response()\n", "")
      .replace("    return await call_next(replay_request_body(request, body))", "    return await call_next(request)")
      .replace("        declared_length = int(content_length.strip())", "        declared_length = int(content_length)")
      .replace('        if message["type"] == "http.disconnect":\n            return None\n', '        if message["type"] == "http.disconnect":\n            break\n')
      .replace("            if len(body) > max_bytes:\n                return None\n", "")
      .replace('"body": body, "more_body": False', '"body": b"", "more_body": False')
      .replace('status_code=413', 'status_code=400')
  );

  assert.deepEqual(errors, [
    "backend/app/core/request_limits.py must cap API request bodies at 1_000_000 bytes.",
    "backend request body limit middleware must inspect POST, PUT, PATCH, and DELETE requests.",
    "backend request body limit middleware must bypass safe methods without consuming the body.",
    "backend request body limit middleware must check declared Content-Length before reading the body.",
    "backend request body limit middleware must reject oversized streamed bodies before route parsing.",
    "backend request body limit middleware must replay the bounded body for route parsing.",
    "backend request_body_too_large must ignore missing or malformed Content-Length values and reject declared bodies over the cap.",
    "backend read_limited_request_body must enforce the byte cap while streaming request chunks.",
    "backend read_limited_request_body must reject disconnected partial request bodies before route parsing.",
    "backend replay_request_body must restore the bounded body before route parsing.",
    "backend request_body_too_large_response must return a stable 413 request_body_too_large error envelope."
  ]);
});

test("parses exact request body methods", () => {
  assert.deepEqual(extractBodyMethods(requestLimitsText()), ["DELETE", "PATCH", "POST", "PUT"]);
});

test("validates request limits from a root directory", () => {
  const root = fixtureRoot();

  assert.deepEqual(validateBackendRequestLimits({ root }), []);
});

function fixtureRoot(overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "places-backend-request-limits-"));
  mkdirSync(join(root, "backend", "app", "core"), { recursive: true });
  writeFileSync(join(root, "backend", "app", "main.py"), overrides.main ?? mainText());
  writeFileSync(
    join(root, "backend", "app", "core", "request_limits.py"),
    overrides.requestLimits ?? requestLimitsText()
  );
  return root;
}

function mainText() {
  return `
from app.core.request_limits import request_body_limit_middleware

def create_app():
    app = FastAPI()
    app.middleware("http")(request_body_limit_middleware)
    return app
`;
}

function requestLimitsText() {
  return `
from fastapi import Request, Response
from fastapi.responses import JSONResponse

from app.core.errors import ErrorResponse


MAX_API_REQUEST_BODY_BYTES = 1_000_000
BODY_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


async def request_body_limit_middleware(request: Request, call_next) -> Response:
    if request.method.upper() not in BODY_METHODS:
        return await call_next(request)
    if request_body_too_large(request.headers.get("content-length")):
        return request_body_too_large_response()
    body = await read_limited_request_body(request)
    if body is None:
        return request_body_too_large_response()
    return await call_next(replay_request_body(request, body))


def request_body_too_large(content_length: str | None, *, max_bytes: int = MAX_API_REQUEST_BODY_BYTES) -> bool:
    if content_length is None:
        return False
    try:
        declared_length = int(content_length.strip())
    except ValueError:
        return False
    return declared_length > max_bytes


async def read_limited_request_body(request: Request, *, max_bytes: int = MAX_API_REQUEST_BODY_BYTES) -> bytes | None:
    body = bytearray()
    while True:
        message = await request.receive()
        if message["type"] == "http.disconnect":
            return None
        if message["type"] != "http.request":
            continue
        chunk = message.get("body", b"")
        if chunk:
            body.extend(chunk)
            if len(body) > max_bytes:
                return None
        if not message.get("more_body", False):
            break
    return bytes(body)


def replay_request_body(request: Request, body: bytes) -> Request:
    sent = False

    async def receive() -> dict[str, object]:
        nonlocal sent
        if sent:
            return {"type": "http.request", "body": b"", "more_body": False}
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    return Request(request.scope, receive)


def request_body_too_large_response() -> JSONResponse:
    return JSONResponse(
        status_code=413,
        content=ErrorResponse(
            code="request_body_too_large",
            message="Request body is too large.",
        ).model_dump(),
    )
`;
}
