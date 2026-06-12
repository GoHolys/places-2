from functools import lru_cache
from ipaddress import ip_address
import re
from typing import Literal
from urllib.parse import SplitResult, parse_qs, urlsplit

from pydantic import AnyHttpUrl, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


Environment = Literal["local", "test", "staging", "production"]
PLACEHOLDER_JWT_SECRET = "replace-with-a-long-random-secret"  # noqa: S105
MIN_PRODUCTION_JWT_SECRET_LENGTH = 32
MIN_PRODUCTION_API_KEY_LENGTH = 20
MAX_DNS_HOSTNAME_LENGTH = 253
MAX_DNS_LABEL_LENGTH = 63
DNS_LABEL_PATTERN = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
PLACEHOLDER_SECRET_VALUES = frozenset(
    {
        "api-key",
        "change-me",
        "changeme",
        "dummy",
        "example",
        "google-key",
        "openai-key",
        "placeholder",
        "replace-me",
        "test-google-key",
        "test-openai-key",
    }
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Environment = "local"
    api_base_url: str = "http://localhost:8000"
    database_url: str
    redis_url: str
    jwt_secret_key: SecretStr = Field(min_length=24)
    jwt_issuer: str = Field(
        default="smart-tourist-discovery",
        min_length=1,
        max_length=120,
        pattern=r"^[A-Za-z0-9._:-]+$",
    )
    access_token_expire_minutes: int = Field(default=20, ge=5, le=120)
    refresh_token_expire_days: int = Field(default=30, ge=1, le=90)
    google_places_api_key: SecretStr | None = None
    google_places_daily_call_limit: int | None = Field(default=None, ge=1, le=1_000_000)
    openai_api_key: SecretStr | None = None
    openai_model: str = Field(
        default="gpt-5-mini",
        min_length=1,
        max_length=120,
        pattern=r"^[A-Za-z0-9._:-]+$",
    )
    sentry_dsn: AnyHttpUrl | None = None
    otel_exporter_otlp_endpoint: str | None = None
    allowed_origins: list[str] = ["http://localhost:5173", "http://localhost:8081"]
    trust_forwarded_for: bool = False
    rate_limit_redis_prefix: str = Field(
        default="places-api",
        min_length=1,
        max_length=80,
        pattern=r"^[A-Za-z0-9._-]+$",
    )
    discovery_cache_ttl_seconds: int = Field(default=300, ge=30, le=3600)
    provider_stale_after_hours: int = Field(default=72, ge=1, le=720)
    analytics_event_retention_days: int = Field(default=180, ge=30, le=730)
    trending_refresh_interval_minutes: int = Field(default=30, ge=5, le=1440)
    provider_refresh_interval_minutes: int = Field(default=360, ge=15, le=1440)
    analytics_cleanup_interval_minutes: int = Field(default=1440, ge=60, le=10080)

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def parse_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator(
        "google_places_api_key",
        "google_places_daily_call_limit",
        "openai_api_key",
        "sentry_dsn",
        "otel_exporter_otlp_endpoint",
        mode="before",
    )
    @classmethod
    def empty_optional_values_are_none(cls, value: object) -> object | None:
        if isinstance(value, str) and not value.strip():
            return None
        return value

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
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def is_release_environment(self) -> bool:
        return self.environment in {"staging", "production"}


def production_config_errors(settings: Settings) -> list[str]:
    if not settings.is_release_environment:
        return []
    environment = settings.environment
    errors: list[str] = []
    jwt_secret = settings.jwt_secret_key.get_secret_value()
    if jwt_secret == PLACEHOLDER_JWT_SECRET:
        errors.append(f"JWT_SECRET_KEY must be replaced in {environment}.")
    if len(jwt_secret) < MIN_PRODUCTION_JWT_SECRET_LENGTH:
        errors.append(f"JWT_SECRET_KEY must be at least 32 characters in {environment}.")
    if jwt_secret != jwt_secret.strip() or any(character.isspace() for character in jwt_secret):
        errors.append(f"JWT_SECRET_KEY must not contain whitespace in {environment}.")
    errors.extend(
        production_secret_errors(
            "GOOGLE_PLACES_API_KEY",
            settings.google_places_api_key,
            required=True,
            environment=environment,
        )
    )
    errors.extend(
        production_secret_errors(
            "OPENAI_API_KEY",
            settings.openai_api_key,
            required=False,
            environment=environment,
        )
    )
    if settings.sentry_dsn is None:
        errors.append(f"SENTRY_DSN is required in {environment}.")
    elif not is_valid_sentry_dsn(str(settings.sentry_dsn)):
        errors.append(f"SENTRY_DSN must be a valid HTTPS Sentry DSN in {environment}.")
    elif not str(settings.sentry_dsn).startswith("https://"):
        errors.append(f"SENTRY_DSN must use HTTPS in {environment}.")
    if settings.otel_exporter_otlp_endpoint is None:
        errors.append(f"OTEL_EXPORTER_OTLP_ENDPOINT is required in {environment}.")
    elif not is_valid_absolute_http_url(settings.otel_exporter_otlp_endpoint):
        errors.append(
            "OTEL_EXPORTER_OTLP_ENDPOINT must be a valid absolute HTTP(S) URL in "
            f"{environment}."
        )
    elif not settings.otel_exporter_otlp_endpoint.startswith("https://"):
        errors.append(f"OTEL_EXPORTER_OTLP_ENDPOINT must use HTTPS in {environment}.")
    if not is_valid_absolute_http_url(settings.api_base_url):
        errors.append(f"API_BASE_URL must be a valid absolute HTTP(S) URL in {environment}.")
    elif not is_valid_http_origin(settings.api_base_url):
        errors.append(f"API_BASE_URL must be an origin-only URL in {environment}.")
    if not has_public_host(settings.api_base_url):
        errors.append(f"API_BASE_URL must use a valid public host in {environment}.")
    if not settings.api_base_url.startswith("https://"):
        errors.append(f"API_BASE_URL must use HTTPS in {environment}.")
    if has_local_host(settings.database_url):
        errors.append(f"DATABASE_URL must not point to a local database in {environment}.")
    if not is_valid_postgres_url(settings.database_url):
        errors.append(f"DATABASE_URL must be a valid PostgreSQL URL in {environment}.")
    elif not database_url_uses_tls(settings.database_url):
        errors.append(f"DATABASE_URL must require TLS in {environment}.")
    if has_local_host(settings.redis_url):
        errors.append(f"REDIS_URL must not point to a local Redis instance in {environment}.")
    if not settings.redis_url.startswith("rediss://"):
        errors.append(f"REDIS_URL must use TLS in {environment}.")
    if not settings.allowed_origins:
        errors.append(f"ALLOWED_ORIGINS must include at least one frontend origin in {environment}.")
    if "*" in settings.allowed_origins:
        errors.append(f"ALLOWED_ORIGINS must not include wildcard origins in {environment}.")
    invalid_origins = [
        origin for origin in settings.allowed_origins if not is_valid_cors_origin(origin)
    ]
    if invalid_origins:
        errors.append(f"ALLOWED_ORIGINS must contain valid origins in {environment}.")
    private_origins = [
        origin
        for origin in settings.allowed_origins
        if is_valid_cors_origin(origin) and not has_public_host(origin)
    ]
    if private_origins:
        errors.append(f"ALLOWED_ORIGINS must use valid public hosts in {environment}.")
    insecure_origins = [
        origin
        for origin in settings.allowed_origins
        if is_valid_cors_origin(origin) and not origin.startswith("https://")
    ]
    if insecure_origins:
        errors.append(f"ALLOWED_ORIGINS must use HTTPS in {environment}.")
    return errors


def production_secret_errors(
    name: str,
    value: SecretStr | None,
    *,
    required: bool,
    environment: str,
    min_length: int = MIN_PRODUCTION_API_KEY_LENGTH,
) -> list[str]:
    if value is None:
        if required:
            return [f"{name} is required in {environment}."]
        return []
    secret = value.get_secret_value()
    errors: list[str] = []
    if len(secret) < min_length:
        errors.append(f"{name} must be at least {min_length} characters in {environment}.")
    if secret != secret.strip() or any(character.isspace() for character in secret):
        errors.append(f"{name} must not contain whitespace in {environment}.")
    if secret_is_placeholder(secret):
        errors.append(f"{name} must not use a placeholder value in {environment}.")
    return errors


def secret_is_placeholder(value: str) -> bool:
    normalized = value.strip().casefold()
    if normalized in PLACEHOLDER_SECRET_VALUES:
        return True
    if normalized.startswith("${") and normalized.endswith("}"):
        return True
    return normalized.startswith(("replace-", "placeholder-", "example-", "test-"))


def split_valid_http_url(value: str) -> SplitResult | None:
    if any(character.isspace() for character in value) or "@" in value:
        return None
    try:
        parsed = urlsplit(value)
    except ValueError:
        return None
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


def is_valid_absolute_http_url(value: str) -> bool:
    return split_valid_http_url(value) is not None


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
    if parsed is None:
        return False
    return parsed.path in {"", "/"}


def has_local_host(value: str) -> bool:
    hostname = url_hostname(value)
    if hostname is None:
        return False
    normalized = hostname.rstrip(".").lower()
    if normalized == "localhost" or normalized.endswith(".localhost"):
        return True
    try:
        address = ip_address(normalized)
    except ValueError:
        return False
    return address.is_loopback or address.is_unspecified


def has_private_or_local_host(value: str) -> bool:
    return not has_public_host(value)


def has_public_host(value: str) -> bool:
    hostname = url_hostname(value)
    if hostname is None:
        return False
    normalized = hostname.rstrip(".").lower()
    if normalized == "localhost" or normalized.endswith(".localhost"):
        return False
    try:
        address = ip_address(normalized)
    except ValueError:
        return is_valid_dns_hostname(normalized)
    return address.is_global


def is_valid_dns_hostname(hostname: str) -> bool:
    if (
        not hostname
        or len(hostname) > MAX_DNS_HOSTNAME_LENGTH
        or "." not in hostname
        or any(character.isspace() for character in hostname)
    ):
        return False
    labels = hostname.split(".")
    return all(is_valid_dns_label(label) for label in labels) and any(
        character.isalpha() for character in labels[-1]
    )


def is_valid_dns_label(label: str) -> bool:
    return (
        0 < len(label) <= MAX_DNS_LABEL_LENGTH
        and DNS_LABEL_PATTERN.fullmatch(label) is not None
    )


def url_hostname(value: str) -> str | None:
    if any(character.isspace() for character in value):
        return None
    try:
        hostname = urlsplit(value).hostname
    except ValueError:
        return None
    return hostname


def is_valid_postgres_url(value: str) -> bool:
    if any(character.isspace() for character in value):
        return False
    try:
        parsed = urlsplit(value)
    except ValueError:
        return False
    return (
        parsed.scheme.startswith("postgresql")
        and parsed.netloc != ""
        and parsed.hostname is not None
        and parsed.path not in {"", "/"}
    )


def database_url_uses_tls(value: str) -> bool:
    if not is_valid_postgres_url(value):
        return False
    parsed = urlsplit(value)
    query = {key.lower(): values for key, values in parse_qs(parsed.query).items()}
    sslmode = query_value(query, "sslmode").lower()
    if sslmode in {"require", "verify-ca", "verify-full"}:
        return True
    ssl = query_value(query, "ssl").lower()
    return ssl in {"require", "true", "1"}


def query_value(query: dict[str, list[str]], key: str) -> str:
    values = query.get(key)
    if not values:
        return ""
    return values[-1]


@lru_cache
def get_settings() -> Settings:
    return Settings()
