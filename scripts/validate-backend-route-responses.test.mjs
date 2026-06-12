import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  extractRouteBlocks,
  hasRawApiErrorExceptionMessage,
  routeHasExplicitRawResponse,
  routeHasNoContentStatus,
  routeHasResponseModel,
  validateBackendErrorHandlersText,
  validateBackendRouteResponses,
  validateBackendRouteResponsesText
} from "./validate-backend-route-responses.mjs";

test("accepts validated JSON, no-content, and raw response routes", () => {
  const root = fixtureRoot(`
@router.get("/items", response_model=ItemsResponse)
async def items():
    return ItemsResponse(results=[])

@router.post("/items", status_code=204)
async def create_item():
    return None

@router.get("/photo")
async def photo():
    return Response(content=b"", media_type="image/jpeg")
`);

  assert.deepEqual(validateBackendRouteResponses({ root }), []);
});

test("rejects JSON routes without response validation", () => {
  const errors = validateBackendRouteResponsesText({
    relPath: "backend/app/modules/example/example_router.py",
    text: `
@router.get("/items")
async def items():
    return {"results": []}
`
  });

  assert.deepEqual(errors, [
    "backend/app/modules/example/example_router.py:2 backend routes must define response_model, status_code=204, or return an explicit Response."
  ]);
});

test("rejects public ApiError messages built from raw exception text", () => {
  const text = `
def normalize_query(value: str) -> str:
    try:
        return normalize(value)
    except ValueError as exc:
        raise ApiError(422, "invalid_value", str(exc)) from exc
`;

  assert.equal(hasRawApiErrorExceptionMessage(text), true);
  assert.deepEqual(
    validateBackendRouteResponsesText({
      relPath: "backend/app/modules/example/example_router.py",
      text
    }),
    [
      "backend/app/modules/example/example_router.py exposes raw exception text through ApiError; use a stable public message."
    ]
  );
});

test("allows ApiError messages with stable public text while preserving exception chaining", () => {
  const text = `
def normalize_query(value: str) -> str:
    try:
        return normalize(value)
    except ValueError as exc:
        raise ApiError(422, "invalid_value", "Value is invalid.") from exc
`;

  assert.equal(hasRawApiErrorExceptionMessage(text), false);
  assert.deepEqual(
    validateBackendRouteResponsesText({
      relPath: "backend/app/modules/example/example_router.py",
      text
    }),
    []
  );
});

test("parses multiline decorators", () => {
  const routes = extractRouteBlocks(`
@router.get(
    "/items",
    response_model=ItemsResponse,
)
async def items():
    return ItemsResponse(results=[])
`);

  assert.equal(routes.length, 1);
  assert.equal(routeHasResponseModel(routes[0].decorator), true);
});

test("detects no-content and raw response exceptions", () => {
  assert.equal(routeHasNoContentStatus('@router.delete("/items", status_code=204)'), true);
  assert.equal(
    routeHasNoContentStatus('@router.delete("/items", status_code=status.HTTP_204_NO_CONTENT)'),
    true
  );
  assert.equal(routeHasExplicitRawResponse('@router.get("/photo")', "return Response()"), true);
  assert.equal(
    routeHasExplicitRawResponse('@router.get("/photo", response_class=Response)', "return data"),
    true
  );
});

test("rejects weakened public error handlers", () => {
  const errors = validateBackendErrorHandlersText(
    errorsText()
      .replace("import sentry_sdk\n", "")
      .replace("from starlette.exceptions import HTTPException as StarletteHTTPException\n", "")
      .replace("    @app.exception_handler(StarletteHTTPException)\n", "    # removed http handler\n")
      .replace('    404: ("not_found", "Resource was not found."),\n', "")
      .replace("    sentry_sdk.capture_exception(exc)\n", "")
      .replace('INTERNAL_ERROR_CODE = "internal_server_error"', 'INTERNAL_ERROR_CODE = "error"')
      .replace("self.status_code = public_error_status_code(status_code)", "self.status_code = status_code")
      .replace("def public_error_status_code(value: object) -> int:", "def removed_status(value: object) -> int:")
      .replace("status_code=500", "status_code=599")
      .replace("def http_error_response(status_code: int) -> JSONResponse:", "def removed(status_code: int) -> JSONResponse:")
  );

  assert.deepEqual(errors, [
    "backend error handlers must import sentry_sdk for unhandled exception capture.",
    "backend error handlers must import StarletteHTTPException for framework HTTP errors.",
    "backend error handlers must convert framework HTTP errors to stable public envelopes.",
    "backend HTTP error envelope mapping must include stable 404 and 405 responses.",
    "backend error handlers must convert unhandled exceptions to a stable public 500 envelope and capture them to Sentry.",
    "backend internal error envelope constants must use stable public code and message values.",
    "backend ApiError status codes must be bounded to HTTP error statuses.",
    "backend internal_error_response must return status 500 with the stable ErrorResponse schema.",
    "backend http_error_response must return status-specific stable ErrorResponse envelopes."
  ]);
});

test("rejects backend public error messages without control normalization", () => {
  const errors = validateBackendErrorHandlersText(
    errorsText()
      .replace('ERROR_MESSAGE_CONTROL_PATTERN = re.compile(r"[\\x00-\\x1f\\x7f]+")\n', "")
      .replace(
        '    normalized = ERROR_MESSAGE_CONTROL_PATTERN.sub(" ", value)\n    normalized = ERROR_MESSAGE_WHITESPACE_PATTERN.sub(" ", normalized).strip()',
        "    normalized = value.strip()"
      )
  );

  assert.deepEqual(errors, [
    "backend public error messages must define control-character and whitespace normalization patterns.",
    "backend public error messages must collapse control characters and whitespace before bounding."
  ]);
});

function fixtureRoot(routerText) {
  const root = mkdtempSync(join(tmpdir(), "places-route-responses-"));
  mkdirSync(join(root, "backend", "app", "modules", "example"), { recursive: true });
  mkdirSync(join(root, "backend", "app", "core"), { recursive: true });
  writeFileSync(join(root, "backend", "app", "modules", "example", "example_router.py"), routerText);
  writeFileSync(join(root, "backend", "app", "core", "errors.py"), errorsText());
  return root;
}

function errorsText() {
  return `
import sentry_sdk
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

DEFAULT_HTTP_ERROR_CODE = "http_error"
DEFAULT_HTTP_ERROR_MESSAGE = "Request failed."
DEFAULT_ERROR_STATUS_CODE = 500
INTERNAL_ERROR_CODE = "internal_server_error"
INTERNAL_ERROR_MESSAGE = "Internal server error."
ERROR_MESSAGE_CONTROL_PATTERN = re.compile(r"[\\x00-\\x1f\\x7f]+")
ERROR_MESSAGE_WHITESPACE_PATTERN = re.compile(r"\\s+")
HTTP_ERROR_MESSAGES = {
    404: ("not_found", "Resource was not found."),
    405: ("method_not_allowed", "Method is not allowed."),
}


class ErrorResponse:
    pass


class ApiError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        self.status_code = public_error_status_code(status_code)
        self.code = code
        self.message = message


def public_error_status_code(value: object) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        return DEFAULT_ERROR_STATUS_CODE
    if value < 400 or value > 599:
        return DEFAULT_ERROR_STATUS_CODE
    return value


def public_error_message(value: object) -> str:
    if not isinstance(value, str):
        return DEFAULT_ERROR_MESSAGE
    normalized = ERROR_MESSAGE_CONTROL_PATTERN.sub(" ", value)
    normalized = ERROR_MESSAGE_WHITESPACE_PATTERN.sub(" ", normalized).strip()
    if not normalized:
        return DEFAULT_ERROR_MESSAGE
    return normalized[:MAX_ERROR_MESSAGE_LENGTH]


def install_error_handlers(app):
    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        return http_error_response(exc.status_code)

    @app.exception_handler(Exception)
    async def handle_unhandled_exception(_: Request, exc: Exception) -> JSONResponse:
        sentry_sdk.capture_exception(exc)
        return internal_error_response()


def internal_error_response() -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content=ErrorResponse(
            code=INTERNAL_ERROR_CODE,
            message=INTERNAL_ERROR_MESSAGE,
        ).model_dump(),
    )


def http_error_response(status_code: int) -> JSONResponse:
    code, message = HTTP_ERROR_MESSAGES.get(
        status_code,
        (DEFAULT_HTTP_ERROR_CODE, DEFAULT_HTTP_ERROR_MESSAGE),
    )
    return JSONResponse(
        status_code=status_code,
        content=ErrorResponse(code=code, message=message).model_dump(),
    )
`;
}
