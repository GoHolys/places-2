import asyncio

import pytest
from pydantic import ValidationError

from app.cli import (
    normalize_admin_bootstrap_display_name,
    normalize_admin_bootstrap_email,
    parse_provider_fact_overrides,
    smoke_ai_enrichment,
    validate_config,
)
from app.core.config import Settings


def test_production_settings_reject_local_datastores() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(
            database_url="postgresql+asyncpg://places:places@localhost:5432/places",
            redis_url="redis://127.0.0.1:6379/0",
        )

    output = str(exc_info.value)
    assert "DATABASE_URL must not point to a local database in production." in output
    assert "REDIS_URL must not point to a local Redis instance in production." in output


def test_production_settings_rejects_database_without_tls() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(
            database_url="postgresql+asyncpg://places:places@db.example.com:5432/places"
        )

    assert "DATABASE_URL must require TLS in production." in str(exc_info.value)


def test_production_settings_rejects_malformed_database_url() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(database_url="postgresql+asyncpg://bad host/places")

    assert "DATABASE_URL must be a valid PostgreSQL URL in production." in str(
        exc_info.value
    )


def test_production_settings_rejects_plaintext_redis() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(redis_url="redis://redis.example.com:6379/0")

    assert "REDIS_URL must use TLS in production." in str(exc_info.value)


def test_production_settings_rejects_non_public_api_and_origins() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(
            api_base_url="https://127.0.0.1",
            allowed_origins=["https://192.168.1.10"],
        )

    output = str(exc_info.value)
    assert "API_BASE_URL must use a valid public host in production." in output
    assert "ALLOWED_ORIGINS must use valid public hosts in production." in output


def test_production_settings_rejects_invalid_public_hostnames() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(
            api_base_url="https://bad_host",
            allowed_origins=["https://-admin.example.com"],
        )

    output = str(exc_info.value)
    assert "API_BASE_URL must use a valid public host in production." in output
    assert "ALLOWED_ORIGINS must use valid public hosts in production." in output


def test_production_settings_rejects_malformed_api_url_and_origins() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(
            api_base_url="https://bad host",
            allowed_origins=["https://admin.example.com/app"],
        )

    output = str(exc_info.value)
    assert "API_BASE_URL must be a valid absolute HTTP(S) URL in production." in output
    assert "ALLOWED_ORIGINS must contain valid origins in production." in output


def test_production_settings_rejects_path_prefixed_api_base_url() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(api_base_url="https://api.example.com/v1")

    assert "API_BASE_URL must be an origin-only URL in production." in str(exc_info.value)


def test_production_settings_rejects_credentialed_operational_urls() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(
            api_base_url="https://user:password@api.example.com",
            sentry_dsn="https://public:secret@example.com/1",
            otel_exporter_otlp_endpoint="https://otel.example.com/@collector",
            allowed_origins=["https://admin@example.com"],
        )

    output = str(exc_info.value)
    assert "API_BASE_URL must be a valid absolute HTTP(S) URL in production." in output
    assert "SENTRY_DSN must be a valid HTTPS Sentry DSN in production." in output
    assert (
        "OTEL_EXPORTER_OTLP_ENDPOINT must be a valid absolute HTTP(S) URL in production."
        in output
    )
    assert "ALLOWED_ORIGINS must contain valid origins in production." in output


def test_production_settings_rejects_insecure_origins() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(allowed_origins=["*", "http://admin.example.com"])

    output = str(exc_info.value)
    assert "ALLOWED_ORIGINS must not include wildcard origins in production." in output
    assert "ALLOWED_ORIGINS must use HTTPS in production." in output


def test_production_settings_rejects_empty_origins() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(allowed_origins=[])

    assert "ALLOWED_ORIGINS must include at least one frontend origin in production." in str(
        exc_info.value
    )


def test_production_settings_rejects_missing_observability_and_required_provider_keys() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(
            google_places_api_key=None,
            openai_api_key=None,
            sentry_dsn=None,
            otel_exporter_otlp_endpoint=None,
        )

    output = str(exc_info.value)
    assert "GOOGLE_PLACES_API_KEY is required in production." in output
    assert "SENTRY_DSN is required in production." in output
    assert "OTEL_EXPORTER_OTLP_ENDPOINT is required in production." in output


def test_production_settings_rejects_placeholder_or_malformed_provider_keys() -> None:
    with pytest.raises(ValidationError) as google_exc_info:
        production_settings(google_places_api_key="google-key")

    google_output = str(google_exc_info.value)
    assert "GOOGLE_PLACES_API_KEY must be at least 20 characters in production." in google_output
    assert "GOOGLE_PLACES_API_KEY must not use a placeholder value in production." in google_output

    with pytest.raises(ValidationError) as openai_exc_info:
        production_settings(openai_api_key=" ${OPENAI_API_KEY} ")

    openai_output = str(openai_exc_info.value)
    assert "OPENAI_API_KEY must not contain whitespace in production." in openai_output
    assert "OPENAI_API_KEY must not use a placeholder value in production." in openai_output


def test_production_settings_rejects_insecure_observability_urls() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(
            sentry_dsn="http://public@example.com/1",
            otel_exporter_otlp_endpoint="http://otel.example.com/v1/traces",
        )

    output = str(exc_info.value)
    assert "SENTRY_DSN must use HTTPS in production." in output
    assert "OTEL_EXPORTER_OTLP_ENDPOINT must use HTTPS in production." in output


def test_production_settings_rejects_malformed_otel_endpoint() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(otel_exporter_otlp_endpoint="https://bad host")

    assert (
        "OTEL_EXPORTER_OTLP_ENDPOINT must be a valid absolute HTTP(S) URL in production."
        in str(exc_info.value)
    )


def test_production_settings_allow_missing_openai_key_for_core_product() -> None:
    settings = production_settings(openai_api_key=None)

    assert settings.openai_api_key is None


def test_production_settings_rejects_placeholder_secret() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(jwt_secret_key="replace-with-a-long-random-secret")

    assert "JWT_SECRET_KEY must be replaced in production." in str(exc_info.value)


def test_production_settings_rejects_weak_or_malformed_secret() -> None:
    with pytest.raises(ValidationError) as short_exc_info:
        production_settings(jwt_secret_key="x" * 31)

    assert "JWT_SECRET_KEY must be at least 32 characters in production." in str(
        short_exc_info.value
    )

    with pytest.raises(ValidationError) as whitespace_exc_info:
        production_settings(jwt_secret_key="production secret with whitespace value")

    assert "JWT_SECRET_KEY must not contain whitespace in production." in str(
        whitespace_exc_info.value
    )


def test_validate_config_rejects_placeholder_secret(
    capsys: pytest.CaptureFixture[str],
) -> None:
    settings = Settings(
        environment="local",
        database_url="postgresql+asyncpg://places:places@localhost:5432/places",
        redis_url="redis://localhost:6379/0",
        jwt_secret_key="replace-with-a-long-random-secret",
    )

    with pytest.raises(SystemExit):
        validate_config(settings)

    assert "JWT_SECRET_KEY must be replaced." in capsys.readouterr().out


def test_admin_bootstrap_email_errors_are_stable() -> None:
    raw_email = "not-an-email@example"

    with pytest.raises(SystemExit) as exc_info:
        normalize_admin_bootstrap_email(raw_email)

    assert str(exc_info.value) == "--email or ADMIN_BOOTSTRAP_EMAIL must be a valid email address"
    assert raw_email not in str(exc_info.value)


def test_admin_bootstrap_display_name_errors_are_stable() -> None:
    raw_display_name = "x" * 121

    with pytest.raises(SystemExit) as exc_info:
        normalize_admin_bootstrap_display_name(raw_display_name)

    assert str(exc_info.value) == "--display-name or ADMIN_BOOTSTRAP_DISPLAY_NAME is invalid"
    assert raw_display_name not in str(exc_info.value)


def test_settings_rejects_unsafe_rate_limit_prefix() -> None:
    with pytest.raises(ValidationError):
        Settings(
            environment="local",
            database_url="postgresql+asyncpg://places:places@localhost:5432/places",
            redis_url="redis://localhost:6379/0",
            jwt_secret_key="test-secret-with-enough-length",
            rate_limit_redis_prefix="places api",
        )

    with pytest.raises(ValidationError):
        Settings(
            environment="local",
            database_url="postgresql+asyncpg://places:places@localhost:5432/places",
            redis_url="redis://localhost:6379/0",
            jwt_secret_key="test-secret-with-enough-length",
            rate_limit_redis_prefix="x" * 81,
        )


def test_settings_normalizes_and_bounds_runtime_identifiers() -> None:
    settings = Settings(
        environment="local",
        database_url="postgresql+asyncpg://places:places@localhost:5432/places",
        redis_url="redis://localhost:6379/0",
        jwt_secret_key="test-secret-with-enough-length",
        jwt_issuer="  smart-tourist-discovery  ",
        openai_model="  gpt-5-mini  ",
    )

    assert settings.jwt_issuer == "smart-tourist-discovery"
    assert settings.openai_model == "gpt-5-mini"

    with pytest.raises(ValidationError):
        Settings(
            environment="local",
            database_url="postgresql+asyncpg://places:places@localhost:5432/places",
            redis_url="redis://localhost:6379/0",
            jwt_secret_key="test-secret-with-enough-length",
            jwt_issuer="bad issuer",
        )
    with pytest.raises(ValidationError):
        Settings(
            environment="local",
            database_url="postgresql+asyncpg://places:places@localhost:5432/places",
            redis_url="redis://localhost:6379/0",
            jwt_secret_key="test-secret-with-enough-length",
            openai_model="",
        )


def test_settings_bounds_optional_google_places_daily_call_limit() -> None:
    base = {
        "environment": "local",
        "database_url": "postgresql+asyncpg://places:places@localhost:5432/places",
        "redis_url": "redis://localhost:6379/0",
        "jwt_secret_key": "test-secret-with-enough-length",
    }

    empty_limit_settings = Settings(**base, google_places_daily_call_limit="")
    configured_limit_settings = Settings(**base, google_places_daily_call_limit=500)

    assert empty_limit_settings.google_places_daily_call_limit is None
    assert configured_limit_settings.google_places_daily_call_limit == 500
    with pytest.raises(ValidationError):
        Settings(**base, google_places_daily_call_limit=0)


def test_settings_bounds_discovery_cache_and_stale_provider_windows() -> None:
    base = {
        "environment": "local",
        "database_url": "postgresql+asyncpg://places:places@localhost:5432/places",
        "redis_url": "redis://localhost:6379/0",
        "jwt_secret_key": "test-secret-with-enough-length",
    }

    settings = Settings(
        **base,
        discovery_cache_ttl_seconds=300,
        provider_stale_after_hours=72,
    )

    assert settings.discovery_cache_ttl_seconds == 300
    assert settings.provider_stale_after_hours == 72
    with pytest.raises(ValidationError):
        Settings(**base, discovery_cache_ttl_seconds=29)
    with pytest.raises(ValidationError):
        Settings(**base, discovery_cache_ttl_seconds=3601)
    with pytest.raises(ValidationError):
        Settings(**base, provider_stale_after_hours=0)
    with pytest.raises(ValidationError):
        Settings(**base, provider_stale_after_hours=721)


def test_settings_bounds_auth_token_lifetimes() -> None:
    base = {
        "environment": "local",
        "database_url": "postgresql+asyncpg://places:places@localhost:5432/places",
        "redis_url": "redis://localhost:6379/0",
        "jwt_secret_key": "test-secret-with-enough-length",
    }

    settings = Settings(
        **base,
        access_token_expire_minutes=20,
        refresh_token_expire_days=30,
    )

    assert settings.access_token_expire_minutes == 20
    assert settings.refresh_token_expire_days == 30
    with pytest.raises(ValidationError):
        Settings(**base, access_token_expire_minutes=4)
    with pytest.raises(ValidationError):
        Settings(**base, access_token_expire_minutes=121)
    with pytest.raises(ValidationError):
        Settings(**base, refresh_token_expire_days=0)
    with pytest.raises(ValidationError):
        Settings(**base, refresh_token_expire_days=91)


def test_validate_config_accepts_valid_production_settings(
    capsys: pytest.CaptureFixture[str],
) -> None:
    validate_config(production_settings())

    assert "config_ok environment=production" in capsys.readouterr().out


def test_staging_settings_require_release_grade_configuration() -> None:
    with pytest.raises(ValidationError) as exc_info:
        production_settings(
            environment="staging",
            api_base_url="http://localhost:8000",
            database_url="postgresql+asyncpg://places:places@localhost:5432/places",
            redis_url="redis://localhost:6379/0",
            google_places_api_key=None,
            sentry_dsn=None,
            otel_exporter_otlp_endpoint=None,
            allowed_origins=["http://localhost:5173"],
        )

    output = str(exc_info.value)
    assert "GOOGLE_PLACES_API_KEY is required in staging." in output
    assert "API_BASE_URL must use a valid public host in staging." in output
    assert "API_BASE_URL must use HTTPS in staging." in output
    assert "DATABASE_URL must not point to a local database in staging." in output
    assert "DATABASE_URL must require TLS in staging." in output
    assert "REDIS_URL must not point to a local Redis instance in staging." in output
    assert "REDIS_URL must use TLS in staging." in output
    assert "SENTRY_DSN is required in staging." in output
    assert "OTEL_EXPORTER_OTLP_ENDPOINT is required in staging." in output
    assert "ALLOWED_ORIGINS must use valid public hosts in staging." in output
    assert "ALLOWED_ORIGINS must use HTTPS in staging." in output


def test_validate_config_accepts_valid_staging_settings(
    capsys: pytest.CaptureFixture[str],
) -> None:
    validate_config(production_settings(environment="staging"))

    assert "config_ok environment=staging" in capsys.readouterr().out


def test_parse_provider_fact_overrides_accepts_key_value_pairs() -> None:
    assert parse_provider_fact_overrides(["primaryType=museum", "id=places/example"]) == {
        "primaryType": "museum",
        "id": "places/example",
    }


def test_parse_provider_fact_overrides_rejects_invalid_shape() -> None:
    with pytest.raises(SystemExit):
        parse_provider_fact_overrides(["primaryType"])


def test_smoke_ai_input_validation_uses_stable_cli_error() -> None:
    with pytest.raises(SystemExit) as exc_info:
        asyncio.run(
            smoke_ai_enrichment(
                confirm_paid_call=True,
                name="Tel Aviv Museum of Art",
                categories=["museum"],
                address=None,
                rating=None,
                review_count=None,
                provider_fact_overrides=["bad/key=value"],
            )
        )

    assert str(exc_info.value) == "ai_smoke_input_error invalid smoke input."
    assert "bad/key" not in str(exc_info.value)


def production_settings(**overrides: object) -> Settings:
    values = {
        "environment": "production",
        "api_base_url": "https://api.example.com",
        "database_url": (
            "postgresql+asyncpg://places:places@db.example.com:5432/places"
            "?sslmode=require"
        ),
        "redis_url": "rediss://redis.example.com:6379/0",
        "jwt_secret_key": "test-secret-with-enough-length-32",
        "google_places_api_key": "AI" + "zaSyProductionKeyValue1234567890",
        "openai_api_key": "sk-" + "proj-production-key-value-1234567890",
        "sentry_dsn": "https://public@example.com/1",
        "otel_exporter_otlp_endpoint": "https://otel.example.com",
        "allowed_origins": ["https://admin.example.com"],
    }
    values.update(overrides)
    return Settings(**values)
