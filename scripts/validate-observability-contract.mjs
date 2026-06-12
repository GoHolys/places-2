#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateObservabilityContract({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`observability_contract_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("observability_contract_ok");
}

export function validateObservabilityContract({ root }) {
  const files = {
    backendMain: resolve(root, "backend", "app", "main.py"),
    backendLogging: resolve(root, "backend", "app", "core", "logging.py"),
    backendTelemetry: resolve(root, "backend", "app", "core", "telemetry.py"),
    mobileEntry: resolve(root, "mobile", "src", "app", "_layout.tsx"),
    mobileHelper: resolve(root, "mobile", "src", "shared", "config", "observability.ts"),
    adminEntry: resolve(root, "admin", "src", "main.tsx"),
    adminHelper: resolve(root, "admin", "src", "config", "observability.ts")
  };
  const labels = {
    backendMain: "backend/app/main.py",
    backendLogging: "backend/app/core/logging.py",
    backendTelemetry: "backend/app/core/telemetry.py",
    mobileEntry: "mobile/src/app/_layout.tsx",
    mobileHelper: "mobile/src/shared/config/observability.ts",
    adminEntry: "admin/src/main.tsx",
    adminHelper: "admin/src/config/observability.ts"
  };
  const errors = [];

  for (const [key, path] of Object.entries(files)) {
    if (!existsSync(path)) {
      errors.push(`${labels[key]} is required.`);
    }
  }
  if (errors.length > 0) {
    return errors;
  }

  return [
    ...validateBackendMainObservability(readFileSync(files.backendMain, "utf8")),
    ...validateBackendLogging(readFileSync(files.backendLogging, "utf8")),
    ...validateBackendTelemetry(readFileSync(files.backendTelemetry, "utf8")),
    ...validateFrontendSentryEntry(readFileSync(files.mobileEntry, "utf8"), {
      relPath: labels.mobileEntry,
      sentryPackage: "@sentry/react-native",
      envKey: "EXPO_PUBLIC_SENTRY_DSN",
      requireExpoExtraFallback: true,
      requireEnableNative: true
    }),
    ...validateSentryDsnHelper(readFileSync(files.mobileHelper, "utf8"), {
      relPath: labels.mobileHelper,
      envKey: "EXPO_PUBLIC_SENTRY_DSN",
      requireMultiValueResolver: true
    }),
    ...validateFrontendSentryEntry(readFileSync(files.adminEntry, "utf8"), {
      relPath: labels.adminEntry,
      sentryPackage: "@sentry/react",
      envKey: "VITE_SENTRY_DSN",
      requireExpoExtraFallback: false,
      requireEnableNative: false
    }),
    ...validateSentryDsnHelper(readFileSync(files.adminHelper, "utf8"), {
      relPath: labels.adminHelper,
      envKey: "VITE_SENTRY_DSN",
      requireMultiValueResolver: false
    })
  ];
}

export function validateBackendMainObservability(text) {
  const errors = [];
  if (!/\bimport\s+sentry_sdk\b/.test(text)) {
    errors.push("backend/app/main.py must import sentry_sdk.");
  }
  if (!/from\s+app\.core\.telemetry\s+import\s+configure_telemetry\b/.test(text)) {
    errors.push("backend/app/main.py must import configure_telemetry.");
  }
  if (
    !/if\s+settings\.sentry_dsn:\s*\r?\n\s+sentry_sdk\.init\(\s*dsn\s*=\s*str\(settings\.sentry_dsn\)\s*,\s*environment\s*=\s*settings\.environment\s*\)/.test(
      text
    )
  ) {
    errors.push("backend app must initialize Sentry with configured DSN and environment.");
  }
  if (!/configure_telemetry\(\s*app\s*\)/.test(text)) {
    errors.push("backend app must configure OpenTelemetry instrumentation.");
  }
  return errors;
}

export function validateBackendLogging(text) {
  const errors = [];
  const requiredPatterns = [
    [/import\s+re\b/, "backend logging must import re for redaction patterns."],
    [/MAX_LOG_ERROR_CHARS\s*=\s*240\b/, "backend logging must cap public log error text."],
    [/URL_CREDENTIAL_PATTERN\s*=\s*re\.compile\([\s\S]*:\/\/[\s\S]*re\.I/, "backend logging must redact URL credentials."],
    [/SECRET_ASSIGNMENT_PATTERN\s*=\s*re\.compile\([\s\S]*password[\s\S]*api\[_ -\]\?key[\s\S]*authorization[\s\S]*\[:=\][\s\S]*bearer[\s\S]*basic[\s\S]*re\.I/, "backend logging must redact secret assignment and header fields."],
    [/BEARER_TOKEN_PATTERN\s*=\s*re\.compile\([\s\S]*bearer[\s\S]*re\.I/, "backend logging must redact bearer tokens."],
    [/COMMON_SECRET_PATTERN\s*=\s*re\.compile\([\s\S]*sk-[\s\S]*AIza[\s\S]*ghp[\s\S]*xox/, "backend logging must redact common provider and platform token shapes."],
    [/def\s+safe_log_error\(exc:\s*BaseException\)\s*->\s*str:[\s\S]*safe_log_text\(str\(exc\)\)[\s\S]*type\(exc\)\.__name__/, "backend logging must expose a safe exception log helper."],
    [/def\s+safe_log_text\(value:\s*object\)\s*->\s*str:[\s\S]*LOG_CONTROL_PATTERN\.sub\([\s\S]*LOG_WHITESPACE_PATTERN\.sub[\s\S]*URL_CREDENTIAL_PATTERN\.sub[\s\S]*SECRET_ASSIGNMENT_PATTERN\.sub[\s\S]*BEARER_TOKEN_PATTERN\.sub[\s\S]*COMMON_SECRET_PATTERN\.sub[\s\S]*MAX_LOG_ERROR_CHARS/, "backend logging must sanitize and bound structured log text."]
  ];
  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(message);
    }
  }
  return errors;
}

export function validateBackendTelemetry(text) {
  const errors = [];
  const requiredPatterns = [
    [/from\s+opentelemetry\s+import\s+trace\b/, "backend telemetry must import OpenTelemetry trace API."],
    [/OTLPSpanExporter\b/, "backend telemetry must configure an OTLP span exporter."],
    [/FastAPIInstrumentor\b/, "backend telemetry must instrument FastAPI."],
    [/TracerProvider\b/, "backend telemetry must configure a tracer provider."],
    [/BatchSpanProcessor\b/, "backend telemetry must use batched span export."],
    [/settings\s*=\s*get_settings\(\)/, "backend telemetry must use runtime settings."],
    [/if\s+settings\.otel_exporter_otlp_endpoint:/, "backend telemetry must only export when an OTLP endpoint is configured."],
    [/Resource\.create\([\s\S]*["']service\.name["']\s*:\s*["']smart-tourist-discovery-api["'][\s\S]*["']deployment\.environment["']\s*:\s*settings\.environment[\s\S]*\)/, "backend telemetry resource must include service name and deployment environment."],
    [/OTLPSpanExporter\(\s*endpoint\s*=\s*settings\.otel_exporter_otlp_endpoint\s*\)/, "backend telemetry must send spans to the configured OTLP endpoint."],
    [/trace\.set_tracer_provider\(\s*tracer_provider\s*\)/, "backend telemetry must register the tracer provider."],
    [/FastAPIInstrumentor\.instrument_app\(\s*app\s*\)/, "backend telemetry must instrument the FastAPI app."]
  ];
  for (const [pattern, message] of requiredPatterns) {
    if (!pattern.test(text)) {
      errors.push(message);
    }
  }
  return errors;
}

export function validateFrontendSentryEntry(
  text,
  { relPath, sentryPackage, envKey, requireExpoExtraFallback, requireEnableNative }
) {
  const errors = [];
  if (!new RegExp(`import\\s+\\*\\s+as\\s+Sentry\\s+from\\s+["']${escapeRegExp(sentryPackage)}["']`).test(text)) {
    errors.push(`${relPath} must import Sentry from ${sentryPackage}.`);
  }
  if (!/resolveSentryDsnFromEnvironment\b/.test(text)) {
    errors.push(`${relPath} must resolve Sentry DSN through the shared observability helper.`);
  }
  if (!text.includes(envKey)) {
    errors.push(`${relPath} must read ${envKey}.`);
  }
  if (requireExpoExtraFallback && !/Constants\.expoConfig\?\.extra\?\.sentryDsn/.test(text)) {
    errors.push(`${relPath} must support Expo extra sentryDsn fallback.`);
  }
  if (!/if\s*\(\s*sentryDsn\s*\)\s*\{[\s\S]*Sentry\.init\(\s*\{[\s\S]*dsn\s*:\s*sentryDsn[\s\S]*tracesSampleRate\s*:\s*0\.2/.test(text)) {
    errors.push(`${relPath} must initialize Sentry with DSN and tracesSampleRate 0.2.`);
  }
  if (requireEnableNative && !/enableNative\s*:\s*true/.test(text)) {
    errors.push(`${relPath} must enable native Sentry capture.`);
  }
  return errors;
}

export function validateSentryDsnHelper(text, { relPath, envKey, requireMultiValueResolver }) {
  const errors = [];
  if (!/export\s+function\s+resolveSentryDsnFromEnvironment\b/.test(text)) {
    errors.push(`${relPath} must export resolveSentryDsnFromEnvironment.`);
  }
  if (requireMultiValueResolver && !/function\s+firstConfiguredValue\b[\s\S]*for\s*\(\s*const\s+value\s+of\s+values\s*\)/.test(text)) {
    errors.push(`${relPath} must choose the first configured mobile DSN value.`);
  }
  if (!/\.trim\(\)/.test(text)) {
    errors.push(`${relPath} must trim configured Sentry DSNs.`);
  }
  if (!/\.startsWith\(\s*["']\$\{["']\s*\)/.test(text)) {
    errors.push(`${relPath} must ignore unresolved ${envKey} placeholders.`);
  }
  if (!/new\s+URL\(\s*value\s*\)/.test(text)) {
    errors.push(`${relPath} must parse Sentry DSNs with URL.`);
  }
  if (!/url\.protocol\s*===\s*["']https:["']/.test(text)) {
    errors.push(`${relPath} must require HTTPS Sentry DSNs.`);
  }
  if (!/Boolean\(\s*url\.hostname\s*\)/.test(text)) {
    errors.push(`${relPath} must require a Sentry DSN hostname.`);
  }
  if (!/!url\.password/.test(text)) {
    errors.push(`${relPath} must reject password-bearing Sentry DSNs.`);
  }
  if (!/\/\\s\/\.test\(\s*value\s*\)/.test(text)) {
    errors.push(`${relPath} must reject whitespace-contaminated Sentry DSNs.`);
  }
  if (!new RegExp(`${escapeRegExp(envKey)}\\s+must\\s+be\\s+a\\s+valid\\s+HTTPS\\s+Sentry\\s+DSN`).test(text)) {
    errors.push(`${relPath} must raise an environment-specific HTTPS Sentry DSN error.`);
  }
  return errors;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
