import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateBackendCliText,
  validateBackendReleaseConfig,
  validateBackendReleaseConfigText
} from "./validate-backend-release-config.mjs";

test("accepts backend release configuration policy", () => {
  assert.deepEqual(validateBackendReleaseConfigText(validConfigText()), []);
});

test("validates backend release configuration from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-backend-release-config-"));
  mkdirSync(join(root, "backend", "app", "core"), { recursive: true });
  mkdirSync(join(root, "backend", "app"), { recursive: true });
  writeFileSync(join(root, "backend", "app", "core", "config.py"), validConfigText());
  writeFileSync(join(root, "backend", "app", "cli.py"), validCliText());

  assert.deepEqual(validateBackendReleaseConfig({ root }), []);
});

test("rejects missing release validation hook and release environments", () => {
  const text = validConfigText()
    .replace("@model_validator(mode=\"after\")", "# removed")
    .replace("return self.environment in {\"staging\", \"production\"}", "return False");

  assert.deepEqual(validateBackendReleaseConfigText(text), [
    "backend release config must enforce that settings must validate release environments with model_validator.",
    "backend release config must enforce that release environment must include staging and production."
  ]);
});

test("rejects weakened auth token lifetime and issuer settings", () => {
  const text = validConfigText()
    .replace(
      "    jwt_issuer: str = Field(default=\"smart-tourist-discovery\", min_length=1, max_length=120, pattern=r\"^[A-Za-z0-9._:-]+$\")\n",
      "    jwt_issuer: str = \"smart tourist discovery\"\n"
    )
    .replace(
      "    access_token_expire_minutes: int = Field(default=20, ge=5, le=120)\n",
      "    access_token_expire_minutes: int = 1440\n"
    )
    .replace(
      "    refresh_token_expire_days: int = Field(default=30, ge=1, le=90)\n",
      "    refresh_token_expire_days: int = 365\n"
    )
    .replace(
      "@field_validator(\"jwt_issuer\", \"openai_model\", mode=\"before\")",
      "# jwt issuer normalization removed"
    );

  assert.deepEqual(validateBackendReleaseConfigText(text), [
    "backend release config must enforce that JWT issuer must be bounded and token-safe.",
    "backend release config must enforce that access token expiry must be bounded.",
    "backend release config must enforce that refresh token expiry must be bounded.",
    "backend release config must enforce that JWT issuer must be trimmed before validation."
  ]);
});

test("rejects missing provider, observability, and API URL release checks", () => {
  const text = validConfigText()
    .replace(
      'production_secret_errors("GOOGLE_PLACES_API_KEY", settings.google_places_api_key, required=True)',
      "[]"
    )
    .replace('if settings.sentry_dsn is None:', "if False:")
    .replace("elif not is_valid_sentry_dsn(str(settings.sentry_dsn)):", "elif False:")
    .replace("elif not str(settings.sentry_dsn).startswith(\"https://\"):", "elif False:")
    .replace("if settings.otel_exporter_otlp_endpoint is None:", "if False:")
    .replace("elif not is_valid_absolute_http_url(settings.otel_exporter_otlp_endpoint):", "elif False:")
    .replace("elif not settings.otel_exporter_otlp_endpoint.startswith(\"https://\"):", "elif False:")
    .replace("if not is_valid_absolute_http_url(settings.api_base_url):", "if False:")
    .replace("elif not is_valid_http_origin(settings.api_base_url):", "elif False:")
    .replace("if not has_public_host(settings.api_base_url):", "if False:")
    .replace("if not settings.api_base_url.startswith(\"https://\"):", "if False:");

  assert.deepEqual(validateBackendReleaseConfigText(text), [
    "backend release config must enforce that Google Places key must be required in release environments.",
    "backend release config must enforce that Sentry DSN must be required, valid, and HTTPS in release environments.",
    "backend release config must enforce that OTLP endpoint must be required, absolute HTTP(S), and HTTPS in release environments.",
    "backend release config must enforce that API base URL must be absolute HTTP(S), public, and HTTPS in release environments.",
    "backend release config must enforce that API base URL must be origin-only in release environments."
  ]);
});

test("rejects weakened Sentry DSN validation boundaries", () => {
  const text = validConfigText()
    .replace("elif not is_valid_sentry_dsn(str(settings.sentry_dsn)):", "elif False:")
    .replace(
      "        or parsed.password is not None\n        or parsed.query\n        or parsed.fragment\n    )\n\n\ndef is_valid_cors_origin",
      "        or parsed.query\n        or parsed.fragment\n    )\n\n\ndef is_valid_cors_origin"
    );

  assert.deepEqual(validateBackendReleaseConfigText(text), [
    "backend release config must enforce that Sentry DSN must be required, valid, and HTTPS in release environments.",
    "backend release config must enforce that Sentry DSN validation must reject whitespace, missing hosts, passwords, query strings, and fragments."
  ]);
});

test("rejects missing datastore TLS and CORS release checks", () => {
  const text = validConfigText()
    .replace("if has_local_host(settings.database_url):", "if False:")
    .replace("if not is_valid_postgres_url(settings.database_url):", "if False:")
    .replace("elif not database_url_uses_tls(settings.database_url):", "elif False:")
    .replace("if has_local_host(settings.redis_url):", "if False:")
    .replace("if not settings.redis_url.startswith(\"rediss://\"):", "if False:")
    .replace("if not settings.allowed_origins:", "if False:")
    .replace("if \"*\" in settings.allowed_origins:", "if False:")
    .replace("if is_valid_cors_origin(origin) and not has_public_host(origin)", "if False")
    .replace("if is_valid_cors_origin(origin) and not origin.startswith(\"https://\")", "if False");

  assert.deepEqual(validateBackendReleaseConfigText(text), [
    "backend release config must enforce that database URL must be PostgreSQL, non-local, and TLS-enabled in release environments.",
    "backend release config must enforce that Redis URL must be non-local and use rediss in release environments.",
    "backend release config must enforce that release CORS origins must include at least one frontend origin.",
    "backend release config must enforce that release CORS origins must reject wildcard origins.",
    "backend release config must enforce that release CORS origins must be valid origins, public, and HTTPS."
  ]);
});

test("rejects weakened secret and URL helper boundaries", () => {
  const text = validConfigText()
    .replace("if secret_is_placeholder(secret):", "if False:")
    .replace("if normalized.startswith(\"${\") and normalized.endswith(\"}\"):", "if False:")
    .replace("\"test-\"", "\"dev-\"")
    .replace("or \"@\" in value", "")
    .replace("or parsed.query", "")
    .replace("or parsed.fragment", "")
    .replace("return parsed.path in {\"\", \"/\"}", "return True")
    .replace("return address.is_loopback or address.is_unspecified", "return False")
    .replace("return address.is_global", "return True")
    .replace("return DNS_LABEL_PATTERN.fullmatch(label) is not None", "return True")
    .replace("sslmode in {\"require\", \"verify-ca\", \"verify-full\"}", "sslmode in {\"prefer\"}");

  assert.deepEqual(validateBackendReleaseConfigText(text), [
    "backend release config must enforce that release secrets must reject missing required values, short values, whitespace, and placeholders.",
    "backend release config must enforce that placeholder secret detection must reject env substitutions and test/example/placeholder prefixes.",
    "backend release config must enforce that HTTP URL validation must reject whitespace, embedded credentials, query strings, and fragments.",
    "backend release config must enforce that HTTP origin validation must reject paths beyond the origin.",
    "backend release config must enforce that local host detection must reject loopback hostnames and addresses.",
    "backend release config must enforce that public host detection must reject invalid DNS names, localhost, and non-global IP addresses.",
    "backend release config must enforce that database TLS validation must accept strict sslmode and provider ssl flags."
  ]);
});

test("rejects weakened backend CLI bootstrap password validation", () => {
  const text = validCliText()
    .replace("    secret_is_placeholder,\n", "")
    .replace("MIN_ADMIN_BOOTSTRAP_PASSWORD_LENGTH = 12", "MIN_ADMIN_BOOTSTRAP_PASSWORD_LENGTH = 1")
    .replace("if password != password.strip() or any(character.isspace() for character in password):", "if False:")
    .replace("if secret_is_placeholder(password):", "if False:")
    .replace("admin_password = validate_admin_bootstrap_password(password)", "admin_password = password")
    .replace("hash_password(admin_password)", "hash_password(password)")
    .replace("errors.extend(production_config_errors(settings))", "");

  assert.deepEqual(validateBackendCliText(text), [
    "backend CLI must import secret_is_placeholder for admin bootstrap passwords.",
    "backend CLI must define a minimum admin bootstrap password length.",
    "backend CLI admin bootstrap passwords must reject missing, short, whitespace, and placeholder values.",
    "backend CLI create-admin must validate the bootstrap password before hashing it.",
    "backend CLI validate-config must fail closed on production config errors."
  ]);
});

test("rejects backend CLI raw exception output", () => {
  const text = `${validCliText()}

def unsafe_cli_output() -> None:
    try:
        run()
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc

def unsafe_ai_output() -> None:
    try:
        run()
    except ValidationError as exc:
        raise SystemExit(f"ai_smoke_input_error {exc}") from exc
`;

  assert.deepEqual(validateBackendCliText(text), [
    "backend CLI must not expose raw exception text in operator output."
  ]);
});

function validConfigText() {
  return `
from ipaddress import ip_address
import re
from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings

PLACEHOLDER_JWT_SECRET = "replace-with-a-long-random-secret"
MIN_PRODUCTION_JWT_SECRET_LENGTH = 32
MIN_PRODUCTION_API_KEY_LENGTH = 20
MAX_DNS_HOSTNAME_LENGTH = 253
MAX_DNS_LABEL_LENGTH = 63
DNS_LABEL_PATTERN = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
PLACEHOLDER_SECRET_VALUES = frozenset({"placeholder", "test-google-key"})


class Settings(BaseSettings):
    environment: str = "local"
    api_base_url: str = "http://localhost:8000"
    database_url: str
    redis_url: str
    jwt_secret_key: SecretStr = Field(min_length=24)
    jwt_issuer: str = Field(default="smart-tourist-discovery", min_length=1, max_length=120, pattern=r"^[A-Za-z0-9._:-]+$")
    access_token_expire_minutes: int = Field(default=20, ge=5, le=120)
    refresh_token_expire_days: int = Field(default=30, ge=1, le=90)
    google_places_api_key: SecretStr | None = None
    openai_model: str = Field(default="gpt-5-mini", min_length=1, max_length=120, pattern=r"^[A-Za-z0-9._:-]+$")
    openai_api_key: SecretStr | None = None
    sentry_dsn: str | None = None
    otel_exporter_otlp_endpoint: str | None = None
    allowed_origins: list[str] = []

    @field_validator("jwt_issuer", "openai_model", mode="before")
    @classmethod
    def normalize_required_identifier(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value

    @model_validator(mode="after")
    def validate_production_settings(self) -> "Settings":
        errors = production_config_errors(self)
        if errors:
            raise ValueError("; ".join(errors))
        return self

    @property
    def is_release_environment(self) -> bool:
        return self.environment in {"staging", "production"}


def production_config_errors(settings: Settings) -> list[str]:
    if not settings.is_release_environment:
        return []
    errors: list[str] = []
    jwt_secret = settings.jwt_secret_key.get_secret_value()
    if jwt_secret == PLACEHOLDER_JWT_SECRET:
        errors.append("bad")
    if len(jwt_secret) < MIN_PRODUCTION_JWT_SECRET_LENGTH:
        errors.append("bad")
    if any(character.isspace() for character in jwt_secret):
        errors.append("bad")
    errors.extend(production_secret_errors("GOOGLE_PLACES_API_KEY", settings.google_places_api_key, required=True))
    errors.extend(production_secret_errors("OPENAI_API_KEY", settings.openai_api_key, required=False))
    if settings.sentry_dsn is None:
        errors.append("bad")
    elif not is_valid_sentry_dsn(str(settings.sentry_dsn)):
        errors.append("bad")
    elif not str(settings.sentry_dsn).startswith("https://"):
        errors.append("bad")
    if settings.otel_exporter_otlp_endpoint is None:
        errors.append("bad")
    elif not is_valid_absolute_http_url(settings.otel_exporter_otlp_endpoint):
        errors.append("bad")
    elif not settings.otel_exporter_otlp_endpoint.startswith("https://"):
        errors.append("bad")
    if not is_valid_absolute_http_url(settings.api_base_url):
        errors.append("bad")
    elif not is_valid_http_origin(settings.api_base_url):
        errors.append("API_BASE_URL must be an origin-only URL")
    if not has_public_host(settings.api_base_url):
        errors.append("bad")
    if not settings.api_base_url.startswith("https://"):
        errors.append("bad")
    if has_local_host(settings.database_url):
        errors.append("bad")
    if not is_valid_postgres_url(settings.database_url):
        errors.append("bad")
    elif not database_url_uses_tls(settings.database_url):
        errors.append("bad")
    if has_local_host(settings.redis_url):
        errors.append("bad")
    if not settings.redis_url.startswith("rediss://"):
        errors.append("bad")
    if not settings.allowed_origins:
        errors.append("ALLOWED_ORIGINS must include at least one frontend origin")
    if "*" in settings.allowed_origins:
        errors.append("bad")
    invalid_origins = [origin for origin in settings.allowed_origins if not is_valid_cors_origin(origin)]
    private_origins = [
        origin for origin in settings.allowed_origins
        if is_valid_cors_origin(origin) and not has_public_host(origin)
    ]
    insecure_origins = [
        origin for origin in settings.allowed_origins
        if is_valid_cors_origin(origin) and not origin.startswith("https://")
    ]
    return errors


def production_secret_errors(name: str, value: SecretStr | None, *, required: bool, min_length: int = MIN_PRODUCTION_API_KEY_LENGTH) -> list[str]:
    if value is None:
        if required:
            return ["bad"]
        return []
    secret = value.get_secret_value()
    errors: list[str] = []
    if len(secret) < min_length:
        errors.append("bad")
    if any(character.isspace() for character in secret):
        errors.append("bad")
    if secret_is_placeholder(secret):
        errors.append("bad")
    return errors


def secret_is_placeholder(value: str) -> bool:
    normalized = value.strip().casefold()
    if normalized in PLACEHOLDER_SECRET_VALUES:
        return True
    if normalized.startswith("\${") and normalized.endswith("}"):
        return True
    return normalized.startswith(("replace-", "placeholder-", "example-", "test-"))


def split_valid_http_url(value: str):
    if any(character.isspace() for character in value) or "@" in value:
        return None
    parsed = urlsplit(value)
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.netloc
        or parsed.hostname is None
        or parsed.username is not None
        or parsed.password is not None
        or parsed.query
        or parsed.fragment
    ):
        return None
    return parsed


def is_valid_sentry_dsn(value: str) -> bool:
    if any(character.isspace() for character in value):
        return False
    try:
        parsed = urlsplit(value)
    except ValueError:
        return False
    return not (
        parsed.scheme not in {"http", "https"}
        or not parsed.netloc
        or parsed.hostname is None
        or parsed.password is not None
        or parsed.query
        or parsed.fragment
    )


def is_valid_cors_origin(value: str) -> bool:
    return is_valid_http_origin(value)


def is_valid_http_origin(value: str) -> bool:
    parsed = split_valid_http_url(value)
    return parsed.path in {"", "/"}


def has_local_host(value: str) -> bool:
    hostname = urlsplit(value).hostname
    normalized = hostname.rstrip(".").lower()
    if normalized == "localhost" or normalized.endswith(".localhost"):
        return True
    address = ip_address(normalized)
    return address.is_loopback or address.is_unspecified


def has_private_or_local_host(value: str) -> bool:
    return not has_public_host(value)


def has_public_host(value: str) -> bool:
    hostname = urlsplit(value).hostname
    normalized = hostname.rstrip(".").lower()
    if normalized == "localhost" or normalized.endswith(".localhost"):
        return False
    try:
        address = ip_address(normalized)
    except ValueError:
        return is_valid_dns_hostname(normalized)
    return address.is_global


def is_valid_dns_hostname(hostname: str) -> bool:
    if not hostname or len(hostname) > MAX_DNS_HOSTNAME_LENGTH or "." not in hostname:
        return False
    labels = hostname.split(".")
    return all(is_valid_dns_label(label) for label in labels) and any(
        character.isalpha() for character in labels[-1]
    )


def is_valid_dns_label(label: str) -> bool:
    return 0 < len(label) <= MAX_DNS_LABEL_LENGTH and DNS_LABEL_PATTERN.fullmatch(label) is not None


def is_valid_postgres_url(value: str) -> bool:
    parsed = urlsplit(value)
    return parsed.scheme.startswith("postgresql") and parsed.path not in {"", "/"}


def database_url_uses_tls(value: str) -> bool:
    sslmode = "require"
    if sslmode in {"require", "verify-ca", "verify-full"}:
        return True
    ssl = "require"
    return ssl in {"require", "true", "1"}
`;
}

function validCliText() {
  return `
from app.core.config import (
    PLACEHOLDER_JWT_SECRET,
    Settings,
    get_settings,
    production_config_errors,
    secret_is_placeholder,
)
from app.core.security import hash_password

MIN_ADMIN_BOOTSTRAP_PASSWORD_LENGTH = 12


async def create_admin_user(*, email: str | None, password: str | None, display_name: str | None) -> None:
    if not email:
        raise SystemExit("--email or ADMIN_BOOTSTRAP_EMAIL is required")
    admin_password = validate_admin_bootstrap_password(password)
    user.password_hash = hash_password(admin_password)


def validate_admin_bootstrap_password(password: str | None) -> str:
    if not password:
        raise SystemExit("--password or ADMIN_BOOTSTRAP_PASSWORD is required")
    if len(password) < MIN_ADMIN_BOOTSTRAP_PASSWORD_LENGTH:
        raise SystemExit("--password or ADMIN_BOOTSTRAP_PASSWORD must be at least 12 characters")
    if password != password.strip() or any(character.isspace() for character in password):
        raise SystemExit("--password or ADMIN_BOOTSTRAP_PASSWORD must not contain whitespace")
    if secret_is_placeholder(password):
        raise SystemExit("--password or ADMIN_BOOTSTRAP_PASSWORD must not be a placeholder value")
    return password


def validate_config(settings: Settings) -> None:
    errors: list[str] = []
    if settings.jwt_secret_key.get_secret_value() == PLACEHOLDER_JWT_SECRET:
        errors.append("JWT_SECRET_KEY must be replaced.")
    errors.extend(production_config_errors(settings))
    if errors:
        raise SystemExit(1)
`;
}
