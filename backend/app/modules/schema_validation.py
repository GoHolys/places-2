import json
import re
from ipaddress import ip_address
from math import isfinite
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, EmailStr, TypeAdapter, ValidationError


MAX_ANONYMOUS_SESSION_ID_LENGTH = 120
ANONYMOUS_SESSION_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]+$")
MAX_DISPLAY_NAME_LENGTH = 120
MAX_EMAIL_LENGTH = 320
MAX_HTTP_URL_LENGTH = 2048
MAX_DNS_HOSTNAME_LENGTH = 253
MAX_DNS_LABEL_LENGTH = 63
DNS_LABEL_PATTERN = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
MAX_LANGUAGE_CODE_LENGTH = 8
LANGUAGE_CODE_PATTERN = re.compile(r"^[a-z]{2,3}(-[a-z0-9]{2,4})?$")
COUNTRY_CODE_PATTERN = re.compile(r"^[A-Z]{2}$")
MAX_PHONE_NUMBER_LENGTH = 40
MAX_PHONE_NUMBER_DIGITS = 20
PHONE_NUMBER_PATTERN = re.compile(r"^\+?[0-9][0-9 .()\-]*$")
MAX_ANALYTICS_METADATA_KEYS = 20
MAX_ANALYTICS_METADATA_TOTAL_KEYS = 100
MAX_ANALYTICS_METADATA_KEY_LENGTH = 80
MAX_ANALYTICS_METADATA_STRING_LENGTH = 500
MAX_ANALYTICS_METADATA_ARRAY_LENGTH = 25
MAX_ANALYTICS_METADATA_DEPTH = 4
MAX_ANALYTICS_METADATA_JSON_CHARS = 12_000

_EMAIL_ADAPTER = TypeAdapter(EmailStr)
STRICT_MODEL_CONFIG = ConfigDict(extra="forbid")


class StrictModel(BaseModel):
    model_config = STRICT_MODEL_CONFIG


def strip_optional_string(value: object) -> object | None:
    if value is None:
        return None
    if isinstance(value, str):
        stripped = value.strip()
        return stripped or None
    return value


def strip_required_string(value: object, *, field_name: str) -> object:
    if not isinstance(value, str):
        return value
    stripped = value.strip()
    if not stripped:
        raise ValueError(f"{field_name} must not be blank")
    return stripped


def normalize_display_name(value: object) -> object | None:
    normalized = strip_optional_string(value)
    if normalized is None or not isinstance(normalized, str):
        return normalized
    if len(normalized) > MAX_DISPLAY_NAME_LENGTH:
        raise ValueError(
            f"display_name can include at most {MAX_DISPLAY_NAME_LENGTH} characters"
        )
    return normalized


def normalize_email_address(value: object, *, field_name: str = "email") -> object:
    if not isinstance(value, str):
        return value
    normalized = value.strip().lower()
    if not normalized:
        raise ValueError(f"{field_name} must not be blank")
    if len(normalized) > MAX_EMAIL_LENGTH:
        raise ValueError(
            f"{field_name} can include at most {MAX_EMAIL_LENGTH} characters"
        )
    try:
        return str(_EMAIL_ADAPTER.validate_python(normalized))
    except ValidationError as exc:
        raise ValueError(f"{field_name} must be a valid email address") from exc


def normalize_http_url(value: object, *, field_name: str) -> object | None:
    normalized = strip_optional_string(value)
    if normalized is None or not isinstance(normalized, str):
        return normalized
    if len(normalized) > MAX_HTTP_URL_LENGTH:
        raise ValueError(
            f"{field_name} can include at most {MAX_HTTP_URL_LENGTH} characters"
        )
    if any(character.isspace() for character in normalized):
        raise ValueError(f"{field_name} must not include whitespace")
    parsed = urlparse(normalized)
    try:
        parsed.port
    except ValueError as exc:
        raise ValueError(f"{field_name} must be an HTTP(S) URL") from exc
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.netloc
        or parsed.username is not None
        or parsed.password is not None
        or "@" in normalized
    ):
        raise ValueError(f"{field_name} must be an HTTP(S) URL")
    return normalized


def normalize_public_http_url(value: object, *, field_name: str) -> object | None:
    normalized = normalize_http_url(value, field_name=field_name)
    if normalized is None or not isinstance(normalized, str):
        return normalized
    parsed = urlparse(normalized)
    if not has_public_http_host(parsed.hostname):
        raise ValueError(f"{field_name} must use a public HTTP(S) host")
    return normalized


def safe_public_http_url(value: object) -> str | None:
    try:
        normalized = normalize_public_http_url(value, field_name="url")
    except ValueError:
        return None
    return normalized if isinstance(normalized, str) else None


def has_public_http_host(hostname: str | None) -> bool:
    if hostname is None:
        return False
    normalized = hostname.strip().lower().removeprefix("[").removesuffix("]").rstrip(".")
    if (
        not normalized
        or normalized == "localhost"
        or normalized.endswith(".localhost")
    ):
        return False
    try:
        return ip_address(normalized).is_global
    except ValueError:
        return is_valid_dns_hostname(normalized)


def is_valid_dns_hostname(hostname: str) -> bool:
    if len(hostname) > MAX_DNS_HOSTNAME_LENGTH or "." not in hostname:
        return False
    labels = hostname.split(".")
    if not all(is_valid_dns_label(label) for label in labels):
        return False
    return any(character.isalpha() for character in labels[-1])


def is_valid_dns_label(label: str) -> bool:
    return (
        0 < len(label) <= MAX_DNS_LABEL_LENGTH
        and DNS_LABEL_PATTERN.fullmatch(label) is not None
    )


def normalize_anonymous_session_id(value: object) -> object | None:
    normalized = strip_optional_string(value)
    if normalized is None or not isinstance(normalized, str):
        return normalized
    if len(normalized) > MAX_ANONYMOUS_SESSION_ID_LENGTH:
        raise ValueError(
            f"anonymous_session_id can include at most "
            f"{MAX_ANONYMOUS_SESSION_ID_LENGTH} characters"
        )
    if ANONYMOUS_SESSION_ID_PATTERN.fullmatch(normalized) is None:
        raise ValueError(
            "anonymous_session_id can include only letters, numbers, dots, "
            "underscores, or hyphens"
        )
    return normalized


def normalize_language_code(value: object) -> object:
    if not isinstance(value, str):
        return value
    normalized = value.strip().lower().replace("_", "-")
    if not normalized:
        raise ValueError("language_code must not be blank")
    if len(normalized) > MAX_LANGUAGE_CODE_LENGTH:
        raise ValueError(
            f"language_code can include at most {MAX_LANGUAGE_CODE_LENGTH} characters"
        )
    if LANGUAGE_CODE_PATTERN.fullmatch(normalized) is None:
        raise ValueError(
            "language_code must be a language tag such as 'en', 'he', or 'pt-br'"
        )
    return normalized


def normalize_country_code(value: object) -> object | None:
    normalized = strip_optional_string(value)
    if normalized is None or not isinstance(normalized, str):
        return normalized
    normalized = normalized.upper()
    if COUNTRY_CODE_PATTERN.fullmatch(normalized) is None:
        raise ValueError("country_code must be a two-letter ISO country code")
    return normalized


def normalize_phone_number(value: object) -> object | None:
    normalized = strip_optional_string(value)
    if normalized is None or not isinstance(normalized, str):
        return normalized
    normalized = re.sub(r"\s+", " ", normalized)
    if len(normalized) > MAX_PHONE_NUMBER_LENGTH:
        raise ValueError(
            f"phone_number can include at most {MAX_PHONE_NUMBER_LENGTH} characters"
        )
    digit_count = sum(character.isdigit() for character in normalized)
    if digit_count < 3 or digit_count > MAX_PHONE_NUMBER_DIGITS:
        raise ValueError(
            f"phone_number must include between 3 and {MAX_PHONE_NUMBER_DIGITS} digits"
        )
    if PHONE_NUMBER_PATTERN.fullmatch(normalized) is None:
        raise ValueError(
            "phone_number can include only digits, a leading plus, spaces, "
            "parentheses, dots, or hyphens"
        )
    return normalized


def safe_phone_number_text(value: object) -> str | None:
    try:
        normalized = normalize_phone_number(value)
    except ValueError:
        return None
    return normalized if isinstance(normalized, str) else None


def normalize_string_list(
    values: list[str],
    *,
    field_name: str,
    max_item_length: int,
    unique: bool = False,
) -> list[str]:
    normalized: list[str] = []
    seen: set[str] = set()
    for value in values:
        stripped = value.strip()
        if not stripped:
            continue
        if len(stripped) > max_item_length:
            raise ValueError(
                f"{field_name} items can include at most {max_item_length} characters"
            )
        dedupe_key = stripped.casefold()
        if unique and dedupe_key in seen:
            continue
        seen.add(dedupe_key)
        normalized.append(stripped)
    return normalized


def validate_analytics_metadata(metadata: dict[str, object]) -> dict[str, object]:
    if len(metadata) > MAX_ANALYTICS_METADATA_KEYS:
        raise ValueError(f"metadata can include at most {MAX_ANALYTICS_METADATA_KEYS} keys")
    total_keys = [0]
    normalized = _validate_metadata_object(metadata, depth=0, total_keys=total_keys)
    if json_char_length(normalized) > MAX_ANALYTICS_METADATA_JSON_CHARS:
        raise ValueError(
            f"metadata can include at most {MAX_ANALYTICS_METADATA_JSON_CHARS} JSON characters"
        )
    return normalized


def _validate_metadata_object(
    metadata: dict[object, object],
    *,
    depth: int,
    total_keys: list[int],
) -> dict[str, object]:
    total_keys[0] += len(metadata)
    if total_keys[0] > MAX_ANALYTICS_METADATA_TOTAL_KEYS:
        raise ValueError(
            f"metadata can include at most {MAX_ANALYTICS_METADATA_TOTAL_KEYS} total keys"
        )

    normalized: dict[str, object] = {}
    for raw_key, raw_value in metadata.items():
        if not isinstance(raw_key, str):
            raise ValueError("metadata keys must be strings")
        key = raw_key.strip()
        if not key:
            raise ValueError("metadata keys must not be blank")
        if len(key) > MAX_ANALYTICS_METADATA_KEY_LENGTH:
            raise ValueError(
                f"metadata keys can include at most {MAX_ANALYTICS_METADATA_KEY_LENGTH} characters"
            )
        if key in normalized:
            raise ValueError("metadata keys must be unique after trimming")
        normalized[key] = _validate_metadata_value(
            raw_value,
            depth=depth + 1,
            total_keys=total_keys,
        )
    return normalized


def _validate_metadata_value(value: object, *, depth: int, total_keys: list[int]) -> object:
    if depth > MAX_ANALYTICS_METADATA_DEPTH:
        raise ValueError(f"metadata nesting can be at most {MAX_ANALYTICS_METADATA_DEPTH} levels")
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, str):
        if len(value) > MAX_ANALYTICS_METADATA_STRING_LENGTH:
            raise ValueError(
                "metadata string values can include at most "
                f"{MAX_ANALYTICS_METADATA_STRING_LENGTH} characters"
            )
        return value
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if not isfinite(value):
            raise ValueError("metadata numbers must be finite")
        return value
    if isinstance(value, list):
        if len(value) > MAX_ANALYTICS_METADATA_ARRAY_LENGTH:
            raise ValueError(
                f"metadata arrays can include at most {MAX_ANALYTICS_METADATA_ARRAY_LENGTH} items"
            )
        return [
            _validate_metadata_value(item, depth=depth + 1, total_keys=total_keys)
            for item in value
        ]
    if isinstance(value, dict):
        return _validate_metadata_object(value, depth=depth, total_keys=total_keys)
    raise ValueError("metadata values must be JSON-compatible primitives, arrays, or objects")


def json_char_length(value: object) -> int:
    try:
        return len(json.dumps(value, separators=(",", ":"), sort_keys=True))
    except TypeError:
        return MAX_ANALYTICS_METADATA_JSON_CHARS + 1
