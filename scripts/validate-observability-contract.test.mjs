import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateBackendLogging,
  validateBackendMainObservability,
  validateBackendTelemetry,
  validateFrontendSentryEntry,
  validateObservabilityContract,
  validateSentryDsnHelper
} from "./validate-observability-contract.mjs";

test("accepts full-stack observability wiring", () => {
  assert.deepEqual(validateObservabilityContract({ root: fixtureRoot() }), []);
});

test("rejects backend Sentry and telemetry wiring drift", () => {
  assert.deepEqual(
    validateBackendMainObservability(
      backendMainText()
        .replace("import sentry_sdk\n", "")
        .replace("        sentry_sdk.init(dsn=str(settings.sentry_dsn), environment=settings.environment)\n", "")
        .replace("    configure_telemetry(app)\n", "")
    ),
    [
      "backend/app/main.py must import sentry_sdk.",
      "backend app must initialize Sentry with configured DSN and environment.",
      "backend app must configure OpenTelemetry instrumentation."
    ]
  );

  assert.deepEqual(
    validateBackendLogging(
      backendLoggingText()
        .replace("MAX_LOG_ERROR_CHARS = 240", "MAX_LOG_ERROR_CHARS = 2000")
        .replace("URL_CREDENTIAL_PATTERN.sub", "URL_CREDENTIAL_PATTERN.search")
        .replace("|basic", "")
        .replace("COMMON_SECRET_PATTERN.sub", "COMMON_SECRET_PATTERN.search")
    ),
    [
      "backend logging must cap public log error text.",
      "backend logging must redact secret assignment and header fields.",
      "backend logging must sanitize and bound structured log text."
    ]
  );
});

test("rejects weakened backend OpenTelemetry exporter setup", () => {
  const errors = validateBackendTelemetry(
    backendTelemetryText()
      .replace('"deployment.environment": settings.environment,', "")
      .replace("OTLPSpanExporter(endpoint=settings.otel_exporter_otlp_endpoint)", "OTLPSpanExporter()")
      .replace("        FastAPIInstrumentor.instrument_app(app)\n", "")
  );

  assert.deepEqual(errors, [
    "backend telemetry resource must include service name and deployment environment.",
    "backend telemetry must send spans to the configured OTLP endpoint.",
    "backend telemetry must instrument the FastAPI app."
  ]);
});

test("rejects frontend Sentry entry drift", () => {
  const mobileErrors = validateFrontendSentryEntry(
    mobileEntryText()
      .replace('import * as Sentry from "@sentry/react-native";\n', "")
      .replace("  Constants.expoConfig?.extra?.sentryDsn\n", "")
      .replace("    enableNative: true,\n", ""),
    {
      relPath: "mobile/src/app/_layout.tsx",
      sentryPackage: "@sentry/react-native",
      envKey: "EXPO_PUBLIC_SENTRY_DSN",
      requireExpoExtraFallback: true,
      requireEnableNative: true
    }
  );
  const adminErrors = validateFrontendSentryEntry(
    adminEntryText().replace("    tracesSampleRate: 0.2\n", ""),
    {
      relPath: "admin/src/main.tsx",
      sentryPackage: "@sentry/react",
      envKey: "VITE_SENTRY_DSN",
      requireExpoExtraFallback: false,
      requireEnableNative: false
    }
  );

  assert.deepEqual(mobileErrors, [
    "mobile/src/app/_layout.tsx must import Sentry from @sentry/react-native.",
    "mobile/src/app/_layout.tsx must support Expo extra sentryDsn fallback.",
    "mobile/src/app/_layout.tsx must enable native Sentry capture."
  ]);
  assert.deepEqual(adminErrors, [
    "admin/src/main.tsx must initialize Sentry with DSN and tracesSampleRate 0.2."
  ]);
});

test("rejects weakened frontend DSN helpers", () => {
  const errors = validateSentryDsnHelper(
    mobileHelperText()
      .replace("const trimmed = value.trim();", "const trimmed = value;")
      .replace("!trimmed.startsWith(\"${\")", "true")
      .replace("&& !url.password", ""),
    {
      relPath: "mobile/src/shared/config/observability.ts",
      envKey: "EXPO_PUBLIC_SENTRY_DSN",
      requireMultiValueResolver: true
    }
  );

  assert.deepEqual(errors, [
    "mobile/src/shared/config/observability.ts must trim configured Sentry DSNs.",
    "mobile/src/shared/config/observability.ts must ignore unresolved EXPO_PUBLIC_SENTRY_DSN placeholders.",
    "mobile/src/shared/config/observability.ts must reject password-bearing Sentry DSNs."
  ]);
});

test("validates observability contract from a root directory", () => {
  assert.deepEqual(validateObservabilityContract({ root: fixtureRoot() }), []);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-observability-contract-"));
  writeFixture(root, "backend/app/main.py", backendMainText());
  writeFixture(root, "backend/app/core/logging.py", backendLoggingText());
  writeFixture(root, "backend/app/core/telemetry.py", backendTelemetryText());
  writeFixture(root, "mobile/src/app/_layout.tsx", mobileEntryText());
  writeFixture(root, "mobile/src/shared/config/observability.ts", mobileHelperText());
  writeFixture(root, "admin/src/main.tsx", adminEntryText());
  writeFixture(root, "admin/src/config/observability.ts", adminHelperText());
  return root;
}

function writeFixture(root, relativePath, text) {
  const path = join(root, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function backendLoggingText() {
  return `
import re

MAX_LOG_ERROR_CHARS = 240
LOG_CONTROL_PATTERN = re.compile(r"[\\x00-\\x1f\\x7f]+")
LOG_WHITESPACE_PATTERN = re.compile(r"\\s+")
URL_CREDENTIAL_PATTERN = re.compile(r"([a-z][a-z0-9+.-]*://)[^\\s/@]+(?::[^\\s/@]*)?@", re.I)
SECRET_ASSIGNMENT_PATTERN = re.compile(
    r"\\b(password|passwd|secret|token|api[_ -]?key|authorization|credential)"
    r"\\s*[:=]\\s*(?:(?:bearer|basic)\\s+)?([^\\s&;,]+)",
    re.I,
)
BEARER_TOKEN_PATTERN = re.compile(r"\\bbearer\\s+[a-z0-9._~+/\\-]+=*", re.I)
COMMON_SECRET_PATTERN = re.compile(
    r"\\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{20,}|"
    r"(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}|"
    r"xox(?:b|p|o|a|r)-[A-Za-z0-9-]{20,})\\b"
)

def safe_log_error(exc: BaseException) -> str:
    sanitized = safe_log_text(str(exc))
    return sanitized or type(exc).__name__

def safe_log_text(value: object) -> str:
    normalized = LOG_CONTROL_PATTERN.sub(" ", value)
    normalized = LOG_WHITESPACE_PATTERN.sub(" ", normalized).strip()
    normalized = URL_CREDENTIAL_PATTERN.sub(r"\\1[redacted]@", normalized)
    normalized = SECRET_ASSIGNMENT_PATTERN.sub(lambda match: f"{match.group(1)}=[redacted]", normalized)
    normalized = BEARER_TOKEN_PATTERN.sub("Bearer [redacted]", normalized)
    normalized = COMMON_SECRET_PATTERN.sub("[redacted]", normalized)
    return normalized[:MAX_LOG_ERROR_CHARS]
`;
}

function backendMainText() {
  return `
import sentry_sdk
from app.core.telemetry import configure_telemetry

def create_app():
    settings = get_settings()
    if settings.sentry_dsn:
        sentry_sdk.init(dsn=str(settings.sentry_dsn), environment=settings.environment)
    app = FastAPI()
    configure_telemetry(app)
    return app
`;
}

function backendTelemetryText() {
  return `
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from app.core.config import get_settings

def configure_telemetry(app: FastAPI) -> None:
    settings = get_settings()
    if settings.otel_exporter_otlp_endpoint:
        tracer_provider = TracerProvider(
            resource=Resource.create(
                {
                    "service.name": "smart-tourist-discovery-api",
                    "deployment.environment": settings.environment,
                }
            )
        )
        tracer_provider.add_span_processor(
            BatchSpanProcessor(
                OTLPSpanExporter(endpoint=settings.otel_exporter_otlp_endpoint)
            )
        )
        trace.set_tracer_provider(tracer_provider)
        FastAPIInstrumentor.instrument_app(app)
`;
}

function mobileEntryText() {
  return `
import Constants from "expo-constants";
import * as Sentry from "@sentry/react-native";
import { resolveSentryDsnFromEnvironment } from "@/shared/config/observability";

const sentryDsn = resolveSentryDsnFromEnvironment([
  process.env.EXPO_PUBLIC_SENTRY_DSN,
  Constants.expoConfig?.extra?.sentryDsn
]);
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    enableNative: true,
    tracesSampleRate: 0.2
  });
}
`;
}

function adminEntryText() {
  return `
import * as Sentry from "@sentry/react";
import { resolveSentryDsnFromEnvironment } from "./config/observability";

const sentryDsn = resolveSentryDsnFromEnvironment(import.meta.env.VITE_SENTRY_DSN);
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    tracesSampleRate: 0.2
  });
}
`;
}

function mobileHelperText() {
  return `
export function resolveSentryDsnFromEnvironment(configuredValues: unknown[]) {
  const configuredDsn = firstConfiguredValue(...configuredValues);
  if (!configuredDsn) {
    return null;
  }
  if (!isValidHttpsDsn(configuredDsn)) {
    throw new Error("EXPO_PUBLIC_SENTRY_DSN must be a valid HTTPS Sentry DSN.");
  }
  return configuredDsn;
}

function firstConfiguredValue(...values: unknown[]) {
  for (const value of values) {
    if (typeof value !== "string") {
      continue;
    }
    const trimmed = value.trim();
    if (trimmed && !trimmed.startsWith("\${")) {
      return trimmed;
    }
  }
  return null;
}

function isValidHttpsDsn(value: string) {
  if (/\\s/.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.password;
  } catch {
    return false;
  }
}
`;
}

function adminHelperText() {
  return `
export function resolveSentryDsnFromEnvironment(configuredDsn: string | undefined) {
  const sentryDsn = configuredDsn?.trim();
  if (!sentryDsn || sentryDsn.startsWith("\${")) {
    return null;
  }
  if (!isValidHttpsDsn(sentryDsn)) {
    throw new Error("VITE_SENTRY_DSN must be a valid HTTPS Sentry DSN.");
  }
  return sentryDsn;
}

function isValidHttpsDsn(value: string) {
  if (/\\s/.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.password;
  } catch {
    return false;
  }
}
`;
}
