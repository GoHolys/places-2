import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  parseSetHeaderCalls,
  validateBackendSecurityHeaders,
  validateMainMiddleware,
  validateSecurityHeadersText
} from "./validate-backend-security-headers.mjs";

test("accepts hardened backend API security headers", () => {
  assert.deepEqual(validateBackendSecurityHeaders({ root: fixtureRoot() }), []);
});

test("rejects missing backend security header middleware", () => {
  const root = fixtureRoot({
    main: mainText().replace('    app.middleware("http")(security_headers_middleware)\n', "")
  });

  assert.deepEqual(validateBackendSecurityHeaders({ root }), [
    "backend app must install security_headers_middleware."
  ]);
});

test("rejects missing or weakened baseline headers", () => {
  const errors = validateSecurityHeadersText(
    securityHeadersText()
      .replace('"nosniff"', '"sniff"')
      .replace(
        '"camera=(), geolocation=(), microphone=()"',
        '"camera=*, geolocation=*, microphone=*"'
      )
  );

  assert.ok(errors.includes("backend API responses must set X-Content-Type-Options to nosniff."));
  assert.ok(
    errors.includes(
      "backend API responses must set Permissions-Policy to camera=(), geolocation=(), microphone=()."
    )
  );
});

test("rejects missing production-only headers", () => {
  const errors = validateSecurityHeadersText(
    securityHeadersText().replace(
      `        set_header_if_missing(response, "Content-Security-Policy", "default-src 'none'")\n`,
      ""
    )
  );

  assert.deepEqual(errors, [
    "production backend API responses must set Content-Security-Policy to default-src 'none'."
  ]);
});

test("rejects weakened cache policy and photo exception", () => {
  const errors = validateSecurityHeadersText(
    securityHeadersText()
      .replace(
        `PHOTO_PROXY_PATH_PATTERN = re.compile(
    r"^/places/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-"
    r"[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}/photo$"
)
`,
        'PHOTO_PATH_SUFFIX = "/photo"\n'
      )
      .replace('    return PHOTO_PROXY_PATH_PATTERN.fullmatch(path) is None', "    return not path.endswith(PHOTO_PATH_SUFFIX)")
      .replace('        response.headers["Cache-Control"] = "no-store"', "        pass")
  );

  assert.deepEqual(errors, [
    "backend API responses must set Cache-Control: no-store when cache prevention is enabled.",
    "backend photo proxy cache exception must be limited to /places/{uuid}/photo paths.",
    "backend cache policy must keep only photo proxy responses cacheable by infrastructure."
  ]);
});

test("rejects header helpers that overwrite explicit response headers", () => {
  const errors = validateSecurityHeadersText(
    securityHeadersText().replace(
      "    if name not in response.headers:\n        response.headers[name] = value",
      "    response.headers[name] = value"
    )
  );

  assert.deepEqual(errors, [
    "backend security headers must preserve explicit per-response header overrides."
  ]);
});

test("parses middleware wiring and header helper calls", () => {
  assert.deepEqual(validateMainMiddleware(mainText()), []);
  const headers = parseSetHeaderCalls(securityHeadersText());

  assert.equal(headers.get("X-Frame-Options"), "DENY");
  assert.equal(headers.get("Strict-Transport-Security"), "max-age=31536000; includeSubDomains");
});

function fixtureRoot(overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "places-backend-security-headers-"));
  mkdirSync(join(root, "backend", "app", "core"), { recursive: true });
  writeFileSync(join(root, "backend", "app", "main.py"), overrides.main ?? mainText());
  writeFileSync(
    join(root, "backend", "app", "core", "security_headers.py"),
    overrides.securityHeaders ?? securityHeadersText()
  );
  return root;
}

function mainText() {
  return `
from app.core.security_headers import security_headers_middleware

def create_app():
    app = FastAPI()
    app.middleware("http")(security_headers_middleware)
    return app
`;
}

function securityHeadersText() {
  return `
import re

from fastapi import Request, Response

from app.core.config import get_settings


PHOTO_PROXY_PATH_PATTERN = re.compile(
    r"^/places/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-"
    r"[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}/photo$"
)


async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    apply_security_headers(
        response,
        production=get_settings().is_production,
        prevent_http_cache=should_prevent_http_cache(request.url.path),
    )
    return response


def apply_security_headers(
    response: Response,
    *,
    production: bool,
    prevent_http_cache: bool,
) -> None:
    set_header_if_missing(response, "X-Content-Type-Options", "nosniff")
    set_header_if_missing(response, "X-Frame-Options", "DENY")
    set_header_if_missing(response, "Referrer-Policy", "no-referrer")
    set_header_if_missing(response, "Permissions-Policy", "camera=(), geolocation=(), microphone=()")
    if prevent_http_cache:
        response.headers["Cache-Control"] = "no-store"
    if production:
        set_header_if_missing(
            response,
            "Strict-Transport-Security",
            "max-age=31536000; includeSubDomains",
        )
        set_header_if_missing(response, "Content-Security-Policy", "default-src 'none'")


def set_header_if_missing(response: Response, name: str, value: str) -> None:
    if name not in response.headers:
        response.headers[name] = value


def should_prevent_http_cache(path: str) -> bool:
    return PHOTO_PROXY_PATH_PATTERN.fullmatch(path) is None
`;
}
