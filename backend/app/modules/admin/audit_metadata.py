import json
import re

MAX_AUDIT_METADATA_JSON_CHARS = 12_000
TRUNCATED_AUDIT_METADATA = {"truncated": True}
AUDIT_TEXT_CONTROL_PATTERN = re.compile(r"[\x00-\x1f\x7f]+")
AUDIT_TEXT_WHITESPACE_PATTERN = re.compile(r"\s+")


def normalize_audit_metadata(value: object) -> dict[str, object]:
    if not isinstance(value, dict):
        return {}
    if audit_metadata_json_length(value) <= MAX_AUDIT_METADATA_JSON_CHARS:
        return value
    return TRUNCATED_AUDIT_METADATA.copy()


def audit_metadata_json_length(value: object) -> int:
    try:
        return len(json.dumps(value, separators=(",", ":"), sort_keys=True))
    except (TypeError, ValueError):
        return MAX_AUDIT_METADATA_JSON_CHARS + 1


def normalize_audit_text(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    normalized = AUDIT_TEXT_CONTROL_PATTERN.sub(" ", value)
    normalized = AUDIT_TEXT_WHITESPACE_PATTERN.sub(" ", normalized).strip()
    return normalized or None
