#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_SETTINGS_FIELDS = [
  "environment",
  "api_base_url",
  "database_url",
  "redis_url",
  "jwt_secret_key",
  "jwt_issuer",
  "access_token_expire_minutes",
  "refresh_token_expire_days",
  "google_places_api_key",
  "openai_api_key",
  "sentry_dsn",
  "otel_exporter_otlp_endpoint",
  "allowed_origins"
];

const REQUIRED_POLICY_CHECKS = [
  {
    label: "settings must validate release environments with model_validator",
    pattern: /@model_validator\(\s*mode\s*=\s*["']after["']\s*\)[\s\S]*production_config_errors\(self\)[\s\S]*raise\s+ValueError/
  },
  {
    label: "release environment must include staging and production",
    pattern: /return\s+self\.environment\s+in\s+\{["']staging["'],\s*["']production["']\}/
  },
  {
    label: "release validation must be skipped only outside release environments",
    pattern: /if\s+not\s+settings\.is_release_environment:\s*\r?\n\s+return\s+\[\]/
  },
  {
    label: "production JWT secret must reject the approved placeholder",
    pattern: /jwt_secret\s*==\s*PLACEHOLDER_JWT_SECRET/
  },
  {
    label: "production JWT secret must enforce at least 32 characters",
    pattern: /MIN_PRODUCTION_JWT_SECRET_LENGTH\s*=\s*32[\s\S]*len\(jwt_secret\)\s*<\s*MIN_PRODUCTION_JWT_SECRET_LENGTH/
  },
  {
    label: "production JWT secret must reject whitespace",
    pattern: /any\(character\.isspace\(\)\s+for\s+character\s+in\s+jwt_secret\)/
  },
  {
    label: "JWT issuer must be bounded and token-safe",
    pattern: /jwt_issuer:\s*str\s*=\s*Field\([\s\S]*default\s*=\s*["']smart-tourist-discovery["'][\s\S]*min_length\s*=\s*1[\s\S]*max_length\s*=\s*120[\s\S]*pattern\s*=\s*r["']\^\[A-Za-z0-9\._:-\]\+\$["']/
  },
  {
    label: "access token expiry must be bounded",
    pattern: /access_token_expire_minutes:\s*int\s*=\s*Field\(\s*default\s*=\s*20\s*,\s*ge\s*=\s*5\s*,\s*le\s*=\s*120\s*\)/
  },
  {
    label: "refresh token expiry must be bounded",
    pattern: /refresh_token_expire_days:\s*int\s*=\s*Field\(\s*default\s*=\s*30\s*,\s*ge\s*=\s*1\s*,\s*le\s*=\s*90\s*\)/
  },
  {
    label: "JWT issuer must be trimmed before validation",
    pattern: /@field_validator\(["']jwt_issuer["'],\s*["']openai_model["'],\s*mode\s*=\s*["']before["']\)[\s\S]*return\s+value\.strip\(\)/
  },
  {
    label: "Google Places key must be required in release environments",
    pattern: /production_secret_errors\(\s*["']GOOGLE_PLACES_API_KEY["'][\s\S]*required\s*=\s*True/
  },
  {
    label: "OpenAI key must remain optional but validated when configured",
    pattern: /production_secret_errors\(\s*["']OPENAI_API_KEY["'][\s\S]*required\s*=\s*False/
  },
  {
    label: "Sentry DSN must be required, valid, and HTTPS in release environments",
    pattern: /settings\.sentry_dsn\s+is\s+None[\s\S]*is_valid_sentry_dsn\(str\(settings\.sentry_dsn\)\)[\s\S]*str\(settings\.sentry_dsn\)\.startswith\(["']https:\/\/["']\)/
  },
  {
    label: "OTLP endpoint must be required, absolute HTTP(S), and HTTPS in release environments",
    pattern: /settings\.otel_exporter_otlp_endpoint\s+is\s+None[\s\S]*is_valid_absolute_http_url\(settings\.otel_exporter_otlp_endpoint\)[\s\S]*settings\.otel_exporter_otlp_endpoint\.startswith\(["']https:\/\/["']\)/
  },
  {
    label: "API base URL must be absolute HTTP(S), public, and HTTPS in release environments",
    pattern: /is_valid_absolute_http_url\(settings\.api_base_url\)[\s\S]*has_public_host\(settings\.api_base_url\)[\s\S]*settings\.api_base_url\.startswith\(["']https:\/\/["']\)/
  },
  {
    label: "API base URL must be origin-only in release environments",
    pattern: /is_valid_http_origin\(settings\.api_base_url\)[\s\S]*API_BASE_URL must be an origin-only URL/
  },
  {
    label: "database URL must be PostgreSQL, non-local, and TLS-enabled in release environments",
    pattern: /has_local_host\(settings\.database_url\)[\s\S]*is_valid_postgres_url\(settings\.database_url\)[\s\S]*database_url_uses_tls\(settings\.database_url\)/
  },
  {
    label: "Redis URL must be non-local and use rediss in release environments",
    pattern: /has_local_host\(settings\.redis_url\)[\s\S]*settings\.redis_url\.startswith\(["']rediss:\/\/["']\)/
  },
  {
    label: "release CORS origins must include at least one frontend origin",
    pattern: /if\s+not\s+settings\.allowed_origins:[\s\S]*ALLOWED_ORIGINS must include at least one frontend origin/
  },
  {
    label: "release CORS origins must reject wildcard origins",
    pattern: /["']\*["']\s+in\s+settings\.allowed_origins/
  },
  {
    label: "release CORS origins must be valid origins, public, and HTTPS",
    pattern: /is_valid_cors_origin\(origin\)[\s\S]*has_public_host\(origin\)[\s\S]*origin\.startswith\(["']https:\/\/["']\)/
  },
  {
    label: "release secrets must reject missing required values, short values, whitespace, and placeholders",
    pattern: /def\s+production_secret_errors[\s\S]*if\s+value\s+is\s+None[\s\S]*if\s+required[\s\S]*len\(secret\)\s*<\s*min_length[\s\S]*any\(character\.isspace\(\)\s+for\s+character\s+in\s+secret\)[\s\S]*secret_is_placeholder\(secret\)/
  },
  {
    label: "placeholder secret detection must reject env substitutions and test/example/placeholder prefixes",
    pattern: /def\s+secret_is_placeholder[\s\S]*\$\{[\s\S]*replace-[\s\S]*placeholder-[\s\S]*example-[\s\S]*test-/
  },
  {
    label: "HTTP URL validation must reject whitespace, embedded credentials, query strings, and fragments",
    pattern: /def\s+split_valid_http_url[\s\S]*character\.isspace\(\)\s+for\s+character\s+in\s+value[\s\S]*["']@["']\s+in\s+value[\s\S]*parsed\.username\s+is\s+not\s+None[\s\S]*parsed\.password\s+is\s+not\s+None[\s\S]*parsed\.query[\s\S]*parsed\.fragment/
  },
  {
    label: "Sentry DSN validation must reject whitespace, missing hosts, passwords, query strings, and fragments",
    pattern: /def\s+is_valid_sentry_dsn[\s\S]*character\.isspace\(\)\s+for\s+character\s+in\s+value[\s\S]*parsed\.scheme\s+not\s+in\s+\{["']http["'],\s*["']https["']\}[\s\S]*parsed\.hostname\s+is\s+None[\s\S]*parsed\.password\s+is\s+not\s+None[\s\S]*parsed\.query[\s\S]*parsed\.fragment/
  },
  {
    label: "HTTP origin validation must reject paths beyond the origin",
    pattern: /def\s+is_valid_http_origin[\s\S]*parsed\.path\s+in\s+\{["']["'],\s*["']\/["']\}/
  },
  {
    label: "local host detection must reject loopback hostnames and addresses",
    pattern: /def\s+has_local_host[\s\S]*normalized\s*==\s*["']localhost["'][\s\S]*normalized\.endswith\(["']\.localhost["']\)[\s\S]*ip_address\(normalized\)[\s\S]*address\.is_loopback[\s\S]*address\.is_unspecified/
  },
  {
    label: "public host detection must reject invalid DNS names, localhost, and non-global IP addresses",
    pattern: /from\s+ipaddress\s+import\s+ip_address[\s\S]*import\s+re[\s\S]*MAX_DNS_HOSTNAME_LENGTH\s*=\s*253[\s\S]*MAX_DNS_LABEL_LENGTH\s*=\s*63[\s\S]*DNS_LABEL_PATTERN\s*=\s*re\.compile\([\s\S]*def\s+has_public_host[\s\S]*normalized\s*==\s*["']localhost["'][\s\S]*normalized\.endswith\(["']\.localhost["']\)[\s\S]*ip_address\(normalized\)[\s\S]*is_valid_dns_hostname\(normalized\)[\s\S]*address\.is_global[\s\S]*def\s+is_valid_dns_hostname[\s\S]*len\(hostname\)\s*>\s*MAX_DNS_HOSTNAME_LENGTH[\s\S]*["']\.["']\s+not\s+in\s+hostname[\s\S]*hostname\.split\(["']\.["']\)[\s\S]*is_valid_dns_label[\s\S]*def\s+is_valid_dns_label[\s\S]*len\(label\)\s*<=\s*MAX_DNS_LABEL_LENGTH[\s\S]*DNS_LABEL_PATTERN\.fullmatch\(label\)/
  },
  {
    label: "PostgreSQL URL validation must require a database path",
    pattern: /def\s+is_valid_postgres_url[\s\S]*parsed\.scheme\.startswith\(["']postgresql["']\)[\s\S]*parsed\.path\s+not\s+in\s+\{["']["'],\s*["']\/["']\}/
  },
  {
    label: "database TLS validation must accept strict sslmode and provider ssl flags",
    pattern: /sslmode\s+in\s+\{["']require["'],\s*["']verify-ca["'],\s*["']verify-full["']\}[\s\S]*ssl\s+in\s+\{["']require["'],\s*["']true["'],\s*["']1["']\}/
  }
];

if (isMainModule(import.meta.url)) {
  const errors = validateBackendReleaseConfig({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`backend_release_config_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_release_config_ok");
}

export function validateBackendReleaseConfig({ root }) {
  const configPath = resolve(root, "backend", "app", "core", "config.py");
  const cliPath = resolve(root, "backend", "app", "cli.py");
  const errors = [];
  if (!existsSync(configPath)) {
    errors.push("backend/app/core/config.py is required.");
  }
  if (!existsSync(cliPath)) {
    errors.push("backend/app/cli.py is required.");
  }
  if (errors.length > 0) {
    return errors;
  }
  return [
    ...validateBackendReleaseConfigText(readFileSync(configPath, "utf8")),
    ...validateBackendCliText(readFileSync(cliPath, "utf8"))
  ];
}

export function validateBackendReleaseConfigText(text) {
  const errors = [];

  if (!/class\s+Settings\s*\(\s*BaseSettings\s*\)\s*:/.test(text)) {
    errors.push("backend/app/core/config.py must define class Settings(BaseSettings).");
  }

  for (const field of REQUIRED_SETTINGS_FIELDS) {
    if (!new RegExp(`^\\s{4}${field}\\s*:`, "m").test(text)) {
      errors.push(`backend Settings must define ${field}.`);
    }
  }

  for (const check of REQUIRED_POLICY_CHECKS) {
    if (!check.pattern.test(text)) {
      errors.push(`backend release config must enforce that ${check.label}.`);
    }
  }

  return errors;
}

export function validateBackendCliText(text) {
  const errors = [];

  if (!/from\s+app\.core\.config\s+import\s+\([\s\S]*secret_is_placeholder[\s\S]*\)/.test(text)) {
    errors.push("backend CLI must import secret_is_placeholder for admin bootstrap passwords.");
  }
  if (!/MIN_ADMIN_BOOTSTRAP_PASSWORD_LENGTH\s*=\s*12\b/.test(text)) {
    errors.push("backend CLI must define a minimum admin bootstrap password length.");
  }
  if (
    !/def\s+validate_admin_bootstrap_password\(\s*password:\s*str\s*\|\s*None\s*\)\s*->\s*str:[\s\S]*if\s+not\s+password:[\s\S]*len\(password\)\s*<\s*MIN_ADMIN_BOOTSTRAP_PASSWORD_LENGTH[\s\S]*password\s*!=\s*password\.strip\(\)[\s\S]*any\(character\.isspace\(\)\s+for\s+character\s+in\s+password\)[\s\S]*secret_is_placeholder\(password\)[\s\S]*return\s+password/.test(
      text
    )
  ) {
    errors.push("backend CLI admin bootstrap passwords must reject missing, short, whitespace, and placeholder values.");
  }
  if (
    !/admin_password\s*=\s*validate_admin_bootstrap_password\(password\)[\s\S]*hash_password\(admin_password\)/.test(
      text
    )
  ) {
    errors.push("backend CLI create-admin must validate the bootstrap password before hashing it.");
  }
  if (
    !/def\s+validate_config\(\s*settings:\s*Settings\s*\)\s*->\s*None:[\s\S]*production_config_errors\(settings\)[\s\S]*raise\s+SystemExit\(1\)/.test(
      text
    )
  ) {
    errors.push("backend CLI validate-config must fail closed on production config errors.");
  }
  if (
    /SystemExit\(\s*str\(\s*exc\s*\)\s*\)/.test(text)
    || /SystemExit\(\s*f["'][\s\S]*\{\s*exc\s*\}/.test(text)
  ) {
    errors.push("backend CLI must not expose raw exception text in operator output.");
  }

  return errors;
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
