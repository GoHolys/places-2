from collections.abc import Awaitable, Callable

from fastapi import Request, Response
from fastapi.responses import JSONResponse

from app.core.errors import ErrorResponse


MAX_API_REQUEST_BODY_BYTES = 1_000_000
BODY_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


async def request_body_limit_middleware(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    if request.method.upper() not in BODY_METHODS:
        return await call_next(request)
    if request_body_too_large(request.headers.get("content-length")):
        return request_body_too_large_response()
    body = await read_limited_request_body(request)
    if body is None:
        return request_body_too_large_response()
    return await call_next(replay_request_body(request, body))


def request_body_too_large(
    content_length: str | None,
    *,
    max_bytes: int = MAX_API_REQUEST_BODY_BYTES,
) -> bool:
    if content_length is None:
        return False
    try:
        declared_length = int(content_length.strip())
    except ValueError:
        return False
    return declared_length > max_bytes


async def read_limited_request_body(
    request: Request,
    *,
    max_bytes: int = MAX_API_REQUEST_BODY_BYTES,
) -> bytes | None:
    body = bytearray()
    while True:
        message = await request.receive()
        if message["type"] == "http.disconnect":
            return None
        if message["type"] != "http.request":
            continue
        chunk = message.get("body", b"")
        if chunk:
            body.extend(chunk)
            if len(body) > max_bytes:
                return None
        if not message.get("more_body", False):
            break
    return bytes(body)


def replay_request_body(request: Request, body: bytes) -> Request:
    sent = False

    async def receive() -> dict[str, object]:
        nonlocal sent
        if sent:
            return {"type": "http.request", "body": b"", "more_body": False}
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    return Request(request.scope, receive)


def request_body_too_large_response() -> JSONResponse:
    return JSONResponse(
        status_code=413,
        content=ErrorResponse(
            code="request_body_too_large",
            message="Request body is too large.",
        ).model_dump(),
    )
