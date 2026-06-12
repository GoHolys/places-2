import re
from collections.abc import Awaitable, Callable

from fastapi import Request, Response

from app.core.config import get_settings


PHOTO_PROXY_PATH_PATTERN = re.compile(
    r"^/places/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-"
    r"[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}/photo$"
)


async def security_headers_middleware(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    response = await call_next(request)
    apply_security_headers(
        response,
        production=get_settings().is_production,
        prevent_http_cache=should_prevent_http_cache(request.url.path),
    )
    return response


def apply_security_headers(
    response: Response,
    *,
    production: bool,
    prevent_http_cache: bool,
) -> None:
    set_header_if_missing(response, "X-Content-Type-Options", "nosniff")
    set_header_if_missing(response, "X-Frame-Options", "DENY")
    set_header_if_missing(response, "Referrer-Policy", "no-referrer")
    set_header_if_missing(
        response,
        "Permissions-Policy",
        "camera=(), geolocation=(), microphone=()",
    )
    if prevent_http_cache:
        response.headers["Cache-Control"] = "no-store"
    if production:
        set_header_if_missing(
            response,
            "Strict-Transport-Security",
            "max-age=31536000; includeSubDomains",
        )
        set_header_if_missing(response, "Content-Security-Policy", "default-src 'none'")


def set_header_if_missing(response: Response, name: str, value: str) -> None:
    if name not in response.headers:
        response.headers[name] = value


def should_prevent_http_cache(path: str) -> bool:
    return PHOTO_PROXY_PATH_PATTERN.fullmatch(path) is None
