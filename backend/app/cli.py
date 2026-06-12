import argparse
import asyncio
import os

from pydantic import ValidationError
from sqlalchemy import select

from app.core.config import (
    PLACEHOLDER_JWT_SECRET,
    Settings,
    get_settings,
    production_config_errors,
    secret_is_placeholder,
)
from app.core.database import SessionLocal
from app.core.errors import ApiError
from app.core.security import hash_password
from app.models import User, UserRole
from app.modules.ai_enrichment.ai_enrichment_schemas import PlaceEnrichmentInput
from app.modules.ai_enrichment.ai_enrichment_service import AiEnrichmentService
from app.modules.schema_validation import normalize_display_name, normalize_email_address

MIN_ADMIN_BOOTSTRAP_PASSWORD_LENGTH = 12
INVALID_ADMIN_EMAIL_MESSAGE = "--email or ADMIN_BOOTSTRAP_EMAIL must be a valid email address"
INVALID_ADMIN_DISPLAY_NAME_MESSAGE = (
    "--display-name or ADMIN_BOOTSTRAP_DISPLAY_NAME is invalid"
)


def main() -> None:
    parser = argparse.ArgumentParser(prog="places-admin")
    subcommands = parser.add_subparsers(dest="command", required=True)
    create_admin = subcommands.add_parser("create-admin")
    create_admin.add_argument("--email", default=os.getenv("ADMIN_BOOTSTRAP_EMAIL"))
    create_admin.add_argument("--password", default=os.getenv("ADMIN_BOOTSTRAP_PASSWORD"))
    create_admin.add_argument(
        "--display-name",
        default=os.getenv("ADMIN_BOOTSTRAP_DISPLAY_NAME"),
    )
    subcommands.add_parser("validate-config")
    smoke_ai = subcommands.add_parser("smoke-ai")
    smoke_ai.add_argument(
        "--confirm-paid-call",
        action="store_true",
        default=env_flag("AI_SMOKE_CONFIRM_PAID_CALL"),
        help="Required because this command makes a real OpenAI API request.",
    )
    smoke_ai.add_argument("--name", default=os.getenv("AI_SMOKE_PLACE_NAME"))
    smoke_ai.add_argument("--address", default=os.getenv("AI_SMOKE_PLACE_ADDRESS"))
    smoke_ai.add_argument("--rating", default=os.getenv("AI_SMOKE_RATING"))
    smoke_ai.add_argument("--review-count", default=os.getenv("AI_SMOKE_REVIEW_COUNT"))
    smoke_ai.add_argument(
        "--category",
        action="append",
        dest="categories",
        default=None,
        help="Repeatable provider category. Defaults to museum and tourist_attraction.",
    )
    smoke_ai.add_argument(
        "--provider-fact",
        action="append",
        default=None,
        help="Repeatable provider fact override in key=value form.",
    )
    args = parser.parse_args()

    if args.command == "create-admin":
        asyncio.run(
            create_admin_user(
                email=args.email,
                password=args.password,
                display_name=args.display_name,
            )
        )
    elif args.command == "validate-config":
        validate_config(get_settings())
    elif args.command == "smoke-ai":
        asyncio.run(
            smoke_ai_enrichment(
                confirm_paid_call=args.confirm_paid_call,
                name=args.name,
                categories=args.categories,
                address=args.address,
                rating=args.rating,
                review_count=args.review_count,
                provider_fact_overrides=args.provider_fact,
            )
        )


async def create_admin_user(
    *,
    email: str | None,
    password: str | None,
    display_name: str | None,
) -> None:
    if not email:
        raise SystemExit("--email or ADMIN_BOOTSTRAP_EMAIL is required")
    admin_password = validate_admin_bootstrap_password(password)
    normalized_email = normalize_admin_bootstrap_email(email)
    display_name_value = normalize_admin_bootstrap_display_name(display_name)
    async with SessionLocal() as session:
        result = await session.execute(select(User).where(User.email == normalized_email))
        user = result.scalar_one_or_none()
        if user is None:
            user = User(
                email=normalized_email,
                password_hash=hash_password(admin_password),
                display_name=display_name_value,
                auth_provider="email",
                role=UserRole.admin.value,
            )
            session.add(user)
        else:
            user.password_hash = hash_password(admin_password)
            user.display_name = display_name_value or user.display_name
            user.auth_provider = "email"
            user.role = UserRole.admin.value
            user.deleted_at = None
        await session.commit()
    print(f"admin_ready email={normalized_email}")


def normalize_admin_bootstrap_email(email: object) -> str:
    try:
        normalized = normalize_email_address(email)
    except ValueError as exc:
        raise SystemExit(INVALID_ADMIN_EMAIL_MESSAGE) from exc
    if not isinstance(normalized, str):
        raise SystemExit(INVALID_ADMIN_EMAIL_MESSAGE)
    return normalized


def normalize_admin_bootstrap_display_name(display_name: object) -> str | None:
    try:
        normalized = normalize_display_name(display_name)
    except ValueError as exc:
        raise SystemExit(INVALID_ADMIN_DISPLAY_NAME_MESSAGE) from exc
    if normalized is None:
        return None
    if not isinstance(normalized, str):
        raise SystemExit(INVALID_ADMIN_DISPLAY_NAME_MESSAGE)
    return normalized


def validate_admin_bootstrap_password(password: str | None) -> str:
    if not password:
        raise SystemExit("--password or ADMIN_BOOTSTRAP_PASSWORD is required")
    if len(password) < MIN_ADMIN_BOOTSTRAP_PASSWORD_LENGTH:
        raise SystemExit(
            "--password or ADMIN_BOOTSTRAP_PASSWORD must be at least "
            f"{MIN_ADMIN_BOOTSTRAP_PASSWORD_LENGTH} characters"
        )
    if password != password.strip() or any(character.isspace() for character in password):
        raise SystemExit(
            "--password or ADMIN_BOOTSTRAP_PASSWORD must not contain whitespace"
        )
    if secret_is_placeholder(password):
        raise SystemExit(
            "--password or ADMIN_BOOTSTRAP_PASSWORD must not be a placeholder value"
        )
    return password


def validate_config(settings: Settings) -> None:
    errors: list[str] = []
    if settings.jwt_secret_key.get_secret_value() == PLACEHOLDER_JWT_SECRET:
        errors.append("JWT_SECRET_KEY must be replaced.")
    errors.extend(production_config_errors(settings))
    if errors:
        for error in errors:
            print(f"config_error {error}")
        raise SystemExit(1)
    print(f"config_ok environment={settings.environment}")


async def smoke_ai_enrichment(
    *,
    confirm_paid_call: bool,
    name: str | None,
    categories: list[str] | None,
    address: str | None,
    rating: object | None,
    review_count: object | None,
    provider_fact_overrides: list[str] | None,
) -> None:
    if not confirm_paid_call:
        raise SystemExit(
            "smoke-ai makes a real OpenAI API request; pass --confirm-paid-call "
            "or set AI_SMOKE_CONFIRM_PAID_CALL=true"
        )
    place_name = name or "Tel Aviv Museum of Art"
    category_values = categories or ["museum", "tourist_attraction"]
    rating_value = optional_float(rating, "rating")
    review_count_value = optional_int(review_count, "review-count")
    provider_facts = {
        "displayName": {"text": place_name},
        **parse_provider_fact_overrides(provider_fact_overrides),
    }
    try:
        request = PlaceEnrichmentInput(
            name=place_name,
            categories=category_values,
            address=address or "27 Shaul Hamelech Blvd, Tel Aviv-Yafo",
            rating=rating_value if rating_value is not None else 4.6,
            review_count=review_count_value if review_count_value is not None else 1000,
            provider_facts=provider_facts,
        )
    except ValidationError as exc:
        raise SystemExit("ai_smoke_input_error invalid smoke input.") from exc
    try:
        enrichment = await AiEnrichmentService().enrich_place(request)
    except ApiError as exc:
        raise SystemExit(f"ai_smoke_error status={exc.status_code} code={exc.code}") from exc
    print(
        "ai_smoke_ok "
        f"confidence={enrichment.confidence} "
        f"source_fields={','.join(enrichment.source_fields_used)} "
        f"summary_chars={len(enrichment.summary)}"
    )


def parse_provider_fact_overrides(overrides: list[str] | None) -> dict[str, object]:
    facts: dict[str, object] = {}
    for override in overrides or []:
        key, separator, value = override.partition("=")
        if not separator or not key.strip():
            raise SystemExit("--provider-fact values must use key=value form")
        facts[key.strip()] = value.strip()
    return facts


def env_flag(name: str) -> bool:
    value = os.getenv(name, "").strip().lower()
    return value in {"1", "true", "yes", "on"}


def optional_float(value: object | None, label: str) -> float | None:
    if value is None:
        return None
    if isinstance(value, str) and value.strip() == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError) as exc:
        raise SystemExit(f"{label} must be a number") from exc


def optional_int(value: object | None, label: str) -> int | None:
    if value is None:
        return None
    if isinstance(value, str) and value.strip() == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError) as exc:
        raise SystemExit(f"{label} must be an integer") from exc


if __name__ == "__main__":
    main()
