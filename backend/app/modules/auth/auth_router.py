from hashlib import sha256

from fastapi import APIRouter, Depends, Request as HttpRequest

from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.rate_limits import check_rate_limit, client_ip
from app.core.redis import get_redis
from app.modules.auth.auth_schemas import (
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.modules.auth.auth_service import AuthService, user_response
from app.modules.auth.repository import AuthRepository
from app.modules.common import SessionDep, current_user_id, optional_user

router = APIRouter()


def auth_service(session: SessionDep) -> AuthService:
    return AuthService(AuthRepository(session))


@router.post("/register", response_model=TokenResponse, status_code=201)
async def register(
    request: RegisterRequest,
    http_request: HttpRequest,
    redis=Depends(get_redis),
    service: AuthService = Depends(auth_service),
    user=Depends(optional_user),
):
    await enforce_auth_rate_limit(
        redis,
        http_request,
        action="register",
        subject=request.email,
        limit=8,
        window_seconds=60 * 15,
    )
    return await service.register(request, current_user=user)


@router.post("/login", response_model=TokenResponse)
async def login(
    request: LoginRequest,
    http_request: HttpRequest,
    redis=Depends(get_redis),
    service: AuthService = Depends(auth_service),
):
    await enforce_auth_rate_limit(
        redis,
        http_request,
        action="login",
        subject=request.email,
        limit=10,
        window_seconds=60 * 10,
    )
    return await service.login(request)


@router.post("/guest", response_model=TokenResponse, status_code=201)
async def guest(
    http_request: HttpRequest,
    redis=Depends(get_redis),
    service: AuthService = Depends(auth_service),
):
    await enforce_auth_rate_limit(
        redis,
        http_request,
        action="guest",
        subject=None,
        limit=30,
        window_seconds=60 * 60,
    )
    return await service.create_guest()


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    request: RefreshRequest,
    http_request: HttpRequest,
    redis=Depends(get_redis),
    service: AuthService = Depends(auth_service),
):
    await enforce_auth_rate_limit(
        redis,
        http_request,
        action="refresh",
        subject=request.refresh_token,
        limit=60,
        window_seconds=60 * 10,
        case_sensitive_subject=True,
    )
    return await service.refresh_or_commit_reuse_revocation(request.refresh_token)


@router.post("/logout", status_code=204)
async def logout(
    request: LogoutRequest,
    http_request: HttpRequest,
    redis=Depends(get_redis),
    service: AuthService = Depends(auth_service),
):
    await enforce_auth_rate_limit(
        redis,
        http_request,
        action="logout",
        subject=request.refresh_token,
        limit=30,
        window_seconds=60 * 10,
        case_sensitive_subject=True,
    )
    await service.logout(request.refresh_token)


@router.get("/me", response_model=UserResponse)
async def me(user=Depends(current_user_id)):
    return user_response(user)


async def enforce_auth_rate_limit(
    redis,
    http_request: HttpRequest,
    *,
    action: str,
    subject: str | None,
    limit: int,
    window_seconds: int,
    case_sensitive_subject: bool = False,
) -> None:
    settings = get_settings()
    ip_address = client_ip(http_request, trust_forwarded_for=settings.trust_forwarded_for)
    allowed = await check_rate_limit(
        redis,
        key=auth_rate_limit_key(
            action=action,
            ip_address=ip_address,
            subject=subject,
            case_sensitive_subject=case_sensitive_subject,
        ),
        limit=limit,
        window_seconds=window_seconds,
        fail_open=False,
    )
    if not allowed:
        raise ApiError(
            429,
            "auth_rate_limit_exceeded",
            "Too many authentication attempts. Try again shortly.",
        )


def auth_rate_limit_key(
    *,
    action: str,
    ip_address: str,
    subject: str | None,
    case_sensitive_subject: bool = False,
) -> str:
    ip_part = sha256(ip_address.encode("utf-8")).hexdigest()[:16]
    subject_part = "none"
    if subject:
        normalized_subject = subject.strip()
        if not case_sensitive_subject:
            normalized_subject = normalized_subject.casefold()
        subject_part = sha256(normalized_subject.encode("utf-8")).hexdigest()[:16]
    return f"auth:{action}:{ip_part}:{subject_part}"
