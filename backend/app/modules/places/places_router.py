from hashlib import sha256
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response

from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.rate_limits import check_rate_limit, client_ip
from app.core.redis import get_redis
from app.modules.common import SessionDep, admin_user, optional_user
from app.modules.places.places_repository import PlacesRepository
from app.modules.places.places_schemas import (
    PlaceDetailResponse,
    RefreshPlaceResponse,
    ReportPlaceRequest,
)
from app.modules.places.places_service import PlacesService
from app.modules.schema_validation import MAX_LANGUAGE_CODE_LENGTH, normalize_language_code
from app.modules.write_limits import enforce_user_write_limit

router = APIRouter()
PHOTO_PROXY_RATE_LIMIT = 120
PHOTO_PROXY_RATE_WINDOW_SECONDS = 60 * 60
INVALID_LANGUAGE_CODE_MESSAGE = "Language code is invalid."


def places_service(session: SessionDep) -> PlacesService:
    return PlacesService(PlacesRepository(session))


@router.get("/{place_id}", response_model=PlaceDetailResponse)
async def get_place(place_id: UUID, service: PlacesService = Depends(places_service)):
    return await service.detail(place_id)


@router.post("/{place_id}/report", status_code=204)
async def report_place(
    place_id: UUID,
    request: ReportPlaceRequest,
    http_request: Request,
    redis=Depends(get_redis),
    user=Depends(optional_user),
    service: PlacesService = Depends(places_service),
):
    settings = get_settings()
    actor = (
        str(user.id)
        if user
        else client_ip(http_request, trust_forwarded_for=settings.trust_forwarded_for)
    )
    allowed = await check_rate_limit(
        redis,
        key=place_report_rate_limit_key(actor=actor, place_id=place_id),
        limit=5,
        window_seconds=60 * 60,
        fail_open=False,
    )
    if not allowed:
        raise ApiError(429, "report_rate_limit_exceeded", "Too many reports submitted.")
    await service.report(place_id=place_id, user_id=user.id if user else None, request=request)


@router.post("/{place_id}/refresh", response_model=RefreshPlaceResponse)
async def refresh_place(
    place_id: UUID,
    http_request: Request,
    language_code: str = Query(
        default="en",
        min_length=1,
        max_length=MAX_LANGUAGE_CODE_LENGTH + 8,
    ),
    redis=Depends(get_redis),
    admin=Depends(admin_user),
    service: PlacesService = Depends(places_service),
):
    await enforce_user_write_limit(
        redis,
        user_id=admin.id,
        action="provider_refresh",
        limit=30,
        window_seconds=60 * 10,
    )
    normalized_language_code = normalize_language_code_for_refresh(language_code)
    return await service.refresh_for_admin(
        place_id,
        normalized_language_code,
        actor_user_id=admin.id,
        ip_address=client_ip(
            http_request,
            trust_forwarded_for=get_settings().trust_forwarded_for,
        ),
        user_agent=http_request.headers.get("user-agent"),
    )


def normalize_language_code_for_refresh(language_code: str) -> str:
    try:
        normalized = normalize_language_code(language_code)
    except ValueError as exc:
        raise ApiError(422, "invalid_language_code", INVALID_LANGUAGE_CODE_MESSAGE) from exc
    if not isinstance(normalized, str):
        raise ApiError(422, "invalid_language_code", "Language code must be a string.")
    return normalized


@router.get("/{place_id}/photo")
async def proxy_place_photo(
    place_id: UUID,
    http_request: Request,
    name: str = Query(min_length=1, max_length=512),
    max_width_px: int = Query(default=900, ge=64, le=1600),
    redis=Depends(get_redis),
    service: PlacesService = Depends(places_service),
):
    await enforce_photo_proxy_rate_limit(
        redis,
        http_request,
        place_id=place_id,
        photo_name=name,
    )
    prepared = await service.prepare_photo_proxy(place_id, name)
    photo = await service.fetch_prepared_photo(prepared, max_width_px=max_width_px)
    return Response(content=photo.content, media_type=photo.media_type)


async def enforce_photo_proxy_rate_limit(
    redis,
    request: Request,
    *,
    place_id: UUID,
    photo_name: str,
) -> None:
    settings = get_settings()
    actor = client_ip(request, trust_forwarded_for=settings.trust_forwarded_for)
    allowed = await check_rate_limit(
        redis,
        key=photo_proxy_rate_limit_key(
            actor=actor,
            place_id=place_id,
            photo_name=photo_name,
        ),
        limit=PHOTO_PROXY_RATE_LIMIT,
        window_seconds=PHOTO_PROXY_RATE_WINDOW_SECONDS,
        fail_open=False,
    )
    if not allowed:
        raise ApiError(429, "photo_rate_limit_exceeded", "Too many photo requests.")


def photo_proxy_rate_limit_key(
    *,
    actor: str,
    place_id: UUID,
    photo_name: str,
) -> str:
    actor_part = sha256(actor.encode("utf-8")).hexdigest()[:16]
    place_part = sha256(str(place_id).encode("utf-8")).hexdigest()[:16]
    photo_part = sha256(photo_name.encode("utf-8")).hexdigest()[:16]
    return f"photo:{actor_part}:{place_part}:{photo_part}"


def place_report_rate_limit_key(*, actor: str, place_id: UUID) -> str:
    actor_part = sha256(actor.encode("utf-8")).hexdigest()[:16]
    place_part = sha256(str(place_id).encode("utf-8")).hexdigest()[:16]
    return f"report:{actor_part}:{place_part}"
