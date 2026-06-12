import re

import sentry_sdk
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import Field
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.modules.schema_validation import StrictModel

MAX_ERROR_CODE_LENGTH = 80
MAX_ERROR_MESSAGE_LENGTH = 300
DEFAULT_ERROR_STATUS_CODE = 500
ERROR_CODE_PATTERN = re.compile(r"^[a-z][a-z0-9_]*$")
ERROR_MESSAGE_CONTROL_PATTERN = re.compile(r"[\x00-\x1f\x7f]+")
ERROR_MESSAGE_WHITESPACE_PATTERN = re.compile(r"\s+")
DEFAULT_ERROR_CODE = "api_error"
DEFAULT_ERROR_MESSAGE = "Request failed."
INTERNAL_ERROR_CODE = "internal_server_error"
INTERNAL_ERROR_MESSAGE = "Internal server error."
DEFAULT_HTTP_ERROR_CODE = "http_error"
DEFAULT_HTTP_ERROR_MESSAGE = "Request failed."
HTTP_ERROR_MESSAGES = {
    404: ("not_found", "Resource was not found."),
    405: ("method_not_allowed", "Method is not allowed."),
}


class ApiError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        safe_message = public_error_message(message)
        super().__init__(safe_message)
        self.status_code = public_error_status_code(status_code)
        self.code = public_error_code(code)
        self.message = safe_message


class ErrorResponse(StrictModel):
    code: str = Field(
        min_length=1,
        max_length=MAX_ERROR_CODE_LENGTH,
        pattern=r"^[a-z][a-z0-9_]*$",
    )
    message: str = Field(min_length=1, max_length=MAX_ERROR_MESSAGE_LENGTH)


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def handle_api_error(_: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=ErrorResponse(code=exc.code, message=exc.message).model_dump(),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_request_validation_error(
        _: Request,
        __: RequestValidationError,
    ) -> JSONResponse:
        return validation_error_response()

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(
        _: Request,
        exc: StarletteHTTPException,
    ) -> JSONResponse:
        return http_error_response(exc.status_code)

    @app.exception_handler(Exception)
    async def handle_unhandled_exception(_: Request, exc: Exception) -> JSONResponse:
        sentry_sdk.capture_exception(exc)
        return internal_error_response()


def validation_error_response() -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content=ErrorResponse(
            code="validation_error",
            message="Request validation failed.",
        ).model_dump(),
    )


def internal_error_response() -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content=ErrorResponse(
            code=INTERNAL_ERROR_CODE,
            message=INTERNAL_ERROR_MESSAGE,
        ).model_dump(),
    )


def http_error_response(status_code: int) -> JSONResponse:
    code, message = HTTP_ERROR_MESSAGES.get(
        status_code,
        (DEFAULT_HTTP_ERROR_CODE, DEFAULT_HTTP_ERROR_MESSAGE),
    )
    return JSONResponse(
        status_code=status_code,
        content=ErrorResponse(code=code, message=message).model_dump(),
    )


def public_error_code(value: object) -> str:
    if not isinstance(value, str):
        return DEFAULT_ERROR_CODE
    normalized = value.strip()
    if (
        not normalized
        or len(normalized) > MAX_ERROR_CODE_LENGTH
        or ERROR_CODE_PATTERN.fullmatch(normalized) is None
    ):
        return DEFAULT_ERROR_CODE
    return normalized


def public_error_status_code(value: object) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        return DEFAULT_ERROR_STATUS_CODE
    if value < 400 or value > 599:
        return DEFAULT_ERROR_STATUS_CODE
    return value


def public_error_message(value: object) -> str:
    if not isinstance(value, str):
        return DEFAULT_ERROR_MESSAGE
    normalized = ERROR_MESSAGE_CONTROL_PATTERN.sub(" ", value)
    normalized = ERROR_MESSAGE_WHITESPACE_PATTERN.sub(" ", normalized).strip()
    if not normalized:
        return DEFAULT_ERROR_MESSAGE
    return normalized[:MAX_ERROR_MESSAGE_LENGTH]
