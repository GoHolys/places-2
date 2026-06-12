import logging
import re

import structlog

MAX_LOG_ERROR_CHARS = 240
LOG_CONTROL_PATTERN = re.compile(r"[\x00-\x1f\x7f]+")
LOG_WHITESPACE_PATTERN = re.compile(r"\s+")
URL_CREDENTIAL_PATTERN = re.compile(r"([a-z][a-z0-9+.-]*://)[^\s/@]+(?::[^\s/@]*)?@", re.I)
SECRET_ASSIGNMENT_PATTERN = re.compile(
    r"\b(password|passwd|secret|token|api[_ -]?key|authorization|credential)"
    r"\s*[:=]\s*(?:(?:bearer|basic)\s+)?([^\s&;,]+)",
    re.I,
)
BEARER_TOKEN_PATTERN = re.compile(r"\bbearer\s+[a-z0-9._~+/\-]+=*", re.I)
COMMON_SECRET_PATTERN = re.compile(
    r"\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{20,}|"
    r"(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}|"
    r"xox(?:b|p|o|a|r)-[A-Za-z0-9-]{20,})\b"
)


def configure_logging() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(logging.INFO),
        cache_logger_on_first_use=True,
    )


def safe_log_error(exc: BaseException) -> str:
    sanitized = safe_log_text(str(exc))
    return sanitized or type(exc).__name__


def safe_log_text(value: object) -> str:
    if not isinstance(value, str):
        return ""
    normalized = LOG_CONTROL_PATTERN.sub(" ", value)
    normalized = LOG_WHITESPACE_PATTERN.sub(" ", normalized).strip()
    if not normalized:
        return ""
    normalized = URL_CREDENTIAL_PATTERN.sub(r"\1[redacted]@", normalized)
    normalized = SECRET_ASSIGNMENT_PATTERN.sub(
        lambda match: f"{match.group(1)}=[redacted]",
        normalized,
    )
    normalized = BEARER_TOKEN_PATTERN.sub("Bearer [redacted]", normalized)
    normalized = COMMON_SECRET_PATTERN.sub("[redacted]", normalized)
    return normalized[:MAX_LOG_ERROR_CHARS]
