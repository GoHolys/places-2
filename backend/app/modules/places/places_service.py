from dataclasses import dataclass
from uuid import UUID
from urllib.parse import quote, urlsplit

import httpx
import structlog

from app.core.config import get_settings
from app.core.errors import ApiError
from app.jobs.dispatch import enqueue_google_place_refresh
from app.modules.admin.admin_repository import AdminRepository
from app.modules.places.google_places import GooglePlacesProvider
from app.modules.places.normalizer import http_url_text, safe_opening_hours
from app.modules.places.places_repository import PlaceRecord, PlacesRepository
from app.modules.places.places_schemas import (
    AdminPlaceDetailResponse,
    MAX_PROVIDER_PHOTOS,
    PlaceDetailResponse,
    PlacePhotoResponse,
    PlaceSummaryResponse,
    RefreshPlaceResponse,
    ReportPlaceRequest,
    safe_provider_photo_name,
)
from app.modules.places.provider_metrics import record_provider_call, reserve_provider_call_budget
from app.modules.schema_validation import safe_phone_number_text
from app.modules.user_locks import require_active_user_for_update

logger = structlog.get_logger(__name__)

ALLOWED_PHOTO_MEDIA_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
GOOGLE_PHOTO_REDIRECT_HOST_SUFFIXES = (
    "googleusercontent.com",
    "googleapis.com",
    "gstatic.com",
)
MAX_PROXY_PHOTO_BYTES = 8 * 1024 * 1024
MAX_PHOTO_REDIRECT_URL_CHARS = 2048


@dataclass(frozen=True)
class PreparedPlacePhotoProxy:
    media_url: str


@dataclass(frozen=True)
class ProxiedPlacePhoto:
    content: bytes
    media_type: str


def is_open_now(opening_hours: dict[str, object] | None) -> bool | None:
    safe_hours = safe_opening_hours(opening_hours)
    if safe_hours is None:
        return None
    value = safe_hours.get("openNow")
    if isinstance(value, bool):
        return value
    return None


def photo_url(place_id: UUID, photo: dict[str, object]) -> str | None:
    name = safe_provider_photo_name(photo.get("name"))
    if name is None:
        return None
    settings = get_settings()
    base_url = settings.api_base_url.rstrip("/")
    return f"{base_url}/places/{place_id}/photo?name={quote(name, safe='')}"


def photo_name_is_allowed(photos: list[dict[str, object]], requested_name: str) -> bool:
    safe_requested_name = safe_provider_photo_name(requested_name)
    if safe_requested_name is None:
        return False
    return any(
        safe_provider_photo_name(photo.get("name")) == safe_requested_name for photo in photos
    )


def google_photo_media_url(base_url: str, photo_name: str) -> str | None:
    safe_name = safe_provider_photo_name(photo_name)
    if safe_name is None:
        return None
    return f"{base_url.rstrip('/')}/{quote(safe_name, safe='/')}/media"


def safe_google_photo_redirect_url(location: str | None) -> str | None:
    if location is None:
        return None
    candidate = location.strip()
    if (
        not candidate
        or len(candidate) > MAX_PHOTO_REDIRECT_URL_CHARS
        or any(character.isspace() for character in candidate)
    ):
        return None
    try:
        parsed = urlsplit(candidate)
    except ValueError:
        return None
    hostname = (parsed.hostname or "").lower()
    if (
        parsed.scheme != "https"
        or not hostname
        or parsed.username is not None
        or parsed.password is not None
    ):
        return None
    if not any(
        hostname == allowed or hostname.endswith(f".{allowed}")
        for allowed in GOOGLE_PHOTO_REDIRECT_HOST_SUFFIXES
    ):
        return None
    return candidate


def photo_response_is_redirect(status_code: int) -> bool:
    return status_code in {301, 302, 303, 307, 308}


def safe_photo_media_type(content_type: str | None) -> str | None:
    media_type = (content_type or "").split(";", 1)[0].strip().lower()
    if media_type in ALLOWED_PHOTO_MEDIA_TYPES:
        return media_type
    return None


def photo_content_too_large(
    content_length: str | None,
    *,
    actual_bytes: int | None = None,
    max_bytes: int = MAX_PROXY_PHOTO_BYTES,
) -> bool:
    if actual_bytes is not None and actual_bytes > max_bytes:
        return True
    if content_length is None:
        return False
    try:
        declared_length = int(content_length.strip())
    except ValueError:
        return False
    return declared_length > max_bytes


def public_place_is_available(record: PlaceRecord | None) -> bool:
    return (
        record is not None
        and record.moderation_status == "approved"
        and record.business_status != "CLOSED_PERMANENTLY"
    )


def summary_response(record: PlaceRecord) -> PlaceSummaryResponse:
    first_photo = record.photos[0] if record.photos else None
    first_photo_url = photo_url(record.place_id, first_photo) if first_photo else None
    attribution = first_photo.get("attribution") if first_photo else None
    attribution_uri = http_url_text(first_photo.get("attribution_uri")) if first_photo else None
    return PlaceSummaryResponse(
        place_id=record.place_id,
        name=record.name,
        category_labels=record.category_labels,
        latitude=record.latitude,
        longitude=record.longitude,
        distance_meters=record.distance_meters,
        rating=record.rating,
        review_count=record.review_count,
        price_level=record.price_level,
        is_open_now=is_open_now(record.opening_hours),
        summary=record.summary,
        estimated_visit_minutes=record.estimated_visit_minutes,
        practical_note=record.practical_notes[0] if record.practical_notes else None,
        photo_url=first_photo_url,
        photo_attribution=attribution if isinstance(attribution, str) else None,
        photo_attribution_uri=attribution_uri,
    )


def detail_response(
    record: PlaceRecord,
    nearby_related_places: list[PlaceSummaryResponse] | None = None,
) -> PlaceDetailResponse:
    photos: list[PlacePhotoResponse] = []
    for photo in record.photos[:MAX_PROVIDER_PHOTOS]:
        url = photo_url(record.place_id, photo)
        name = safe_provider_photo_name(photo.get("name"))
        if url and name is not None:
            photos.append(
                PlacePhotoResponse(
                    name=name,
                    url=url,
                    width_px=photo.get("width_px")
                    if isinstance(photo.get("width_px"), int)
                    else None,
                    height_px=photo.get("height_px")
                    if isinstance(photo.get("height_px"), int)
                    else None,
                    attribution=photo.get("attribution")
                    if isinstance(photo.get("attribution"), str)
                    else None,
                    attribution_uri=http_url_text(photo.get("attribution_uri")),
                )
            )
    return PlaceDetailResponse(
        place_id=record.place_id,
        name=record.name,
        category_labels=record.category_labels,
        address=record.address,
        latitude=record.latitude,
        longitude=record.longitude,
        distance_meters=record.distance_meters,
        rating=record.rating,
        review_count=record.review_count,
        price_level=record.price_level,
        opening_hours=safe_opening_hours(record.opening_hours),
        is_open_now=is_open_now(record.opening_hours),
        summary=record.summary,
        tourist_appeal=record.tourist_appeal,
        best_for=record.best_for,
        best_time_to_visit=record.best_time_to_visit,
        estimated_visit_minutes=record.estimated_visit_minutes,
        practical_notes=record.practical_notes,
        family_friendly=record.family_friendly,
        rainy_day_friendly=record.rainy_day_friendly,
        accessibility_notes=record.accessibility_notes,
        website_uri=http_url_text(record.website_uri),
        phone_number=safe_phone_number_text(record.phone_number),
        photos=photos,
        nearby_related_places=nearby_related_places or [],
        data_freshness_at=record.data_freshness_at,
    )


def admin_detail_response(
    record: PlaceRecord,
    nearby_related_places: list[PlaceSummaryResponse] | None = None,
) -> AdminPlaceDetailResponse:
    public_detail = detail_response(record, nearby_related_places=nearby_related_places)
    return AdminPlaceDetailResponse(
        **public_detail.model_dump(),
        hidden_gem_score=record.hidden_gem_score,
        photo_spot_score=record.photo_spot_score,
        moderation_status=record.moderation_status,
        editorial_tags=record.editorial_tags,
        tourist_quality_score=record.tourist_quality_score,
        safety_score=record.safety_score,
    )


class PlacesService:
    def __init__(self, repository: PlacesRepository) -> None:
        self.repository = repository

    async def detail(self, place_id: UUID) -> PlaceDetailResponse:
        record = await self.repository.get_place_by_id(place_id)
        if not public_place_is_available(record):
            raise ApiError(404, "place_not_found", "Place was not found.")
        related_records = await self.repository.search_nearby(
            latitude=record.latitude,
            longitude=record.longitude,
            radius_meters=1200,
            limit=8,
            categories=record.category_labels[:2],
        )
        related_places = [
            summary_response(related_record)
            for related_record in related_records
            if related_record.place_id != record.place_id
        ][:5]
        return detail_response(record, nearby_related_places=related_places)

    async def report(
        self,
        *,
        place_id: UUID,
        user_id: UUID | None,
        request: ReportPlaceRequest,
    ) -> None:
        if user_id is not None:
            await require_active_user_for_update(self.repository.session, user_id)
        place = await self.repository.get_place_by_id(place_id)
        if not public_place_is_available(place):
            raise ApiError(404, "place_not_found", "Place was not found.")
        _, review_threshold_reached = await self.repository.create_report(
            place_id=place_id,
            user_id=user_id,
            request=request,
        )
        await self.repository.session.commit()
        if review_threshold_reached and place.provider_primary == "google_places":
            enqueue_google_place_refresh(str(place.place_id))

    async def refresh(self, place_id: UUID, language_code: str) -> RefreshPlaceResponse:
        external = await self._fetch_refresh_external_place(place_id, language_code)
        return await self._persist_refreshed_place(external)

    async def _fetch_refresh_external_place(
        self,
        place_id: UUID,
        language_code: str,
    ) -> ExternalPlaceResult:
        identity = await self.repository.get_provider_identity(place_id)
        if identity is None:
            raise ApiError(404, "place_not_found", "Place was not found.")
        provider, provider_place_id = identity
        if provider != "google_places":
            raise ApiError(409, "provider_not_refreshable", "This provider cannot be refreshed.")
        provider_client = GooglePlacesProvider()
        try:
            external = await provider_client.get_details(provider_place_id, language_code)
        finally:
            await close_google_places_provider(provider_client)
        return external

    async def _persist_refreshed_place(
        self,
        external: ExternalPlaceResult,
    ) -> RefreshPlaceResponse:
        refreshed_id = await self.repository.upsert_external_place(external)
        record = await self.repository.get_place_by_id(refreshed_id)
        if record is None:
            raise ApiError(500, "refresh_failed", "Place refresh did not persist.")
        return RefreshPlaceResponse(
            place_id=record.place_id,
            data_freshness_at=record.data_freshness_at,
        )

    async def refresh_for_admin(
        self,
        place_id: UUID,
        language_code: str,
        *,
        actor_user_id: UUID,
        ip_address: str | None,
        user_agent: str | None,
    ) -> RefreshPlaceResponse:
        external = await self._fetch_refresh_external_place(place_id, language_code)
        await require_active_user_for_update(self.repository.session, actor_user_id)
        response = await self._persist_refreshed_place(external)
        audit_repository = AdminRepository(self.repository.session)
        await audit_repository.audit(
            actor_user_id=actor_user_id,
            action="place.provider.refresh",
            entity_type="place",
            entity_id=place_id,
            metadata={
                "language_code": language_code,
                "data_freshness_at": response.data_freshness_at.isoformat(),
            },
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self.repository.session.commit()
        return response

    async def prepare_photo_proxy(
        self,
        place_id: UUID,
        photo_name: str,
    ) -> PreparedPlacePhotoProxy:
        settings = get_settings()
        if settings.google_places_api_key is None:
            raise ApiError(
                503,
                "provider_not_configured",
                "Google Places API key is not configured.",
            )
        record = await self.repository.get_place_by_id(place_id)
        if not public_place_is_available(record):
            raise ApiError(404, "place_not_found", "Place was not found.")
        media_url = google_photo_media_url("https://places.googleapis.com/v1", photo_name)
        if media_url is None or not photo_name_is_allowed(record.photos, photo_name):
            raise ApiError(404, "photo_not_found", "Photo was not found for this place.")
        return PreparedPlacePhotoProxy(media_url=media_url)

    async def fetch_prepared_photo(
        self,
        prepared: PreparedPlacePhotoProxy,
        *,
        max_width_px: int,
    ) -> ProxiedPlacePhoto:
        settings = get_settings()
        if settings.google_places_api_key is None:
            raise ApiError(
                503,
                "provider_not_configured",
                "Google Places API key is not configured.",
            )
        await reserve_provider_call_budget("google_places", settings.google_places_daily_call_limit)
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                async with client.stream(
                    "GET",
                    prepared.media_url,
                    params={
                        "maxWidthPx": max_width_px,
                        "key": settings.google_places_api_key.get_secret_value(),
                    },
                    follow_redirects=False,
                ) as response:
                    await record_provider_call("google_places", "photo", response.status_code)
                    if photo_response_is_redirect(response.status_code):
                        redirect_url = safe_google_photo_redirect_url(
                            response.headers.get("location")
                        )
                        if redirect_url is None:
                            raise ApiError(
                                502,
                                "provider_invalid_response",
                                "Place photo redirect was unsafe.",
                            )
                        async with client.stream(
                            "GET",
                            redirect_url,
                            follow_redirects=False,
                        ) as redirected_response:
                            await record_provider_call(
                                "google_places",
                                "photo_media",
                                redirected_response.status_code,
                            )
                            media_type, content = await read_validated_photo_response(
                                redirected_response
                            )
                    else:
                        media_type, content = await read_validated_photo_response(response)
        except httpx.TimeoutException as exc:
            await record_provider_call("google_places", "photo", 504)
            raise ApiError(504, "provider_timeout", "Place photo request timed out.") from exc
        except httpx.HTTPError as exc:
            await record_provider_call("google_places", "photo", 502)
            raise ApiError(502, "provider_unavailable", "Place photo request failed.") from exc
        return ProxiedPlacePhoto(content=content, media_type=media_type)


async def close_google_places_provider(provider_client: GooglePlacesProvider) -> None:
    try:
        await provider_client.aclose()
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "google_places_provider_close_failed",
            error_type=type(exc).__name__,
        )


async def read_validated_photo_response(response: httpx.Response) -> tuple[str, bytes]:
    if response.status_code >= 400:
        raise ApiError(
            response.status_code,
            "provider_error",
            "Place photo request failed.",
        )
    if response.status_code >= 300:
        raise ApiError(
            502,
            "provider_invalid_response",
            "Place photo response redirected unexpectedly.",
        )
    media_type = safe_photo_media_type(response.headers.get("content-type"))
    if media_type is None:
        raise ApiError(
            502,
            "provider_invalid_response",
            "Place photo response was not an image.",
        )
    if photo_content_too_large(response.headers.get("content-length")):
        raise ApiError(
            502,
            "provider_invalid_response",
            "Place photo response was too large.",
        )
    return media_type, await read_limited_photo_content(response)


async def read_limited_photo_content(response: httpx.Response) -> bytes:
    content = bytearray()
    async for chunk in response.aiter_bytes():
        content.extend(chunk)
        if photo_content_too_large(None, actual_bytes=len(content)):
            raise ApiError(502, "provider_invalid_response", "Place photo response was too large.")
    if len(content) > MAX_PROXY_PHOTO_BYTES:
        raise ApiError(502, "provider_invalid_response", "Place photo response was too large.")
    return bytes(content)
