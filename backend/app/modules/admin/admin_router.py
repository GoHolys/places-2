from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from app.core.config import get_settings
from app.core.rate_limits import first_forwarded_client, safe_client_identifier
from app.core.redis import get_redis
from app.modules.admin.admin_repository import AdminRepository
from app.modules.admin.admin_schemas import (
    AdminPlaceFilters,
    AdminPlaceListResponse,
    AuditLogsResponse,
    EnrichmentUpdateRequest,
    ModerationUpdateRequest,
    ModerationStatusValue,
    PlaceMetadataUpdateRequest,
    QualityMetricsResponse,
    ReportStatusUpdateRequest,
    ReportsResponse,
    StaleProviderPlacesResponse,
    TrendingPlacesResponse,
)
from app.modules.admin.admin_service import AdminService
from app.modules.common import SessionDep, admin_user
from app.modules.places.places_repository import PlacesRepository
from app.modules.write_limits import enforce_user_write_limit

router = APIRouter()


def admin_service(session: SessionDep) -> AdminService:
    return AdminService(
        admin_repository=AdminRepository(session),
        places_repository=PlacesRepository(session),
    )


@router.get("/places/pending", response_model=AdminPlaceListResponse)
async def pending_places(
    _admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
    limit: int = Query(default=50, ge=1, le=100),
):
    return await service.pending_places(limit)


@router.get("/places", response_model=AdminPlaceListResponse)
async def list_places(
    _admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
    status: ModerationStatusValue | None = Query(default=None),
    city: str | None = Query(default=None, max_length=120),
    category: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=100),
):
    filters = AdminPlaceFilters(status=status, city=city, category=category)
    return await service.list_places(filters=filters, limit=limit)


@router.put("/places/{place_id}/moderation", status_code=204)
async def update_moderation(
    place_id: UUID,
    request: ModerationUpdateRequest,
    http_request: Request,
    redis=Depends(get_redis),
    admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
):
    await enforce_user_write_limit(
        redis,
        user_id=admin.id,
        action="admin_moderation",
        limit=60,
        window_seconds=60 * 10,
    )
    await service.update_moderation(
        place_id=place_id,
        request=request,
        actor_user_id=admin.id,
        ip_address=client_ip(http_request),
        user_agent=http_request.headers.get("user-agent"),
    )


@router.put("/places/{place_id}/enrichment", status_code=204)
async def update_enrichment(
    place_id: UUID,
    request: EnrichmentUpdateRequest,
    http_request: Request,
    redis=Depends(get_redis),
    admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
):
    await enforce_user_write_limit(
        redis,
        user_id=admin.id,
        action="admin_enrichment",
        limit=60,
        window_seconds=60 * 10,
    )
    await service.update_enrichment(
        place_id=place_id,
        request=request,
        actor_user_id=admin.id,
        ip_address=client_ip(http_request),
        user_agent=http_request.headers.get("user-agent"),
    )


@router.put("/places/{place_id}/metadata", status_code=204)
async def update_place_metadata(
    place_id: UUID,
    request: PlaceMetadataUpdateRequest,
    http_request: Request,
    redis=Depends(get_redis),
    admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
):
    await enforce_user_write_limit(
        redis,
        user_id=admin.id,
        action="admin_metadata",
        limit=60,
        window_seconds=60 * 10,
    )
    await service.update_place_metadata(
        place_id=place_id,
        request=request,
        actor_user_id=admin.id,
        ip_address=client_ip(http_request),
        user_agent=http_request.headers.get("user-agent"),
    )


@router.get("/reports", response_model=ReportsResponse)
async def reports(
    _admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
    limit: int = Query(default=50, ge=1, le=100),
):
    return await service.reports(limit)


@router.get("/quality", response_model=QualityMetricsResponse)
async def quality_metrics(
    _admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
):
    settings = get_settings()
    return await service.quality_metrics(
        provider_stale_after_hours=settings.provider_stale_after_hours,
        google_places_daily_call_limit=settings.google_places_daily_call_limit,
    )


@router.get("/quality/trending", response_model=TrendingPlacesResponse)
async def trending_places(
    _admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
    limit: int = Query(default=20, ge=1, le=100),
):
    return await service.trending_places(limit)


@router.get("/quality/stale-provider", response_model=StaleProviderPlacesResponse)
async def stale_provider_places(
    _admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
    limit: int = Query(default=20, ge=1, le=100),
):
    settings = get_settings()
    return await service.stale_provider_places(
        provider_stale_after_hours=settings.provider_stale_after_hours,
        limit=limit,
    )


@router.get("/audit-logs", response_model=AuditLogsResponse)
async def audit_logs(
    _admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
    limit: int = Query(default=100, ge=1, le=250),
):
    return await service.audit_logs(limit)


@router.put("/reports/{report_id}", status_code=204)
async def update_report(
    report_id: UUID,
    request: ReportStatusUpdateRequest,
    http_request: Request,
    redis=Depends(get_redis),
    admin=Depends(admin_user),
    service: AdminService = Depends(admin_service),
):
    await enforce_user_write_limit(
        redis,
        user_id=admin.id,
        action="admin_report",
        limit=60,
        window_seconds=60 * 10,
    )
    await service.update_report_status(
        report_id=report_id,
        request=request,
        actor_user_id=admin.id,
        ip_address=client_ip(http_request),
        user_agent=http_request.headers.get("user-agent"),
    )


def client_ip(request: Request) -> str | None:
    forwarded_for = request.headers.get("x-forwarded-for")
    if get_settings().trust_forwarded_for and forwarded_for:
        forwarded_client = first_forwarded_client(forwarded_for)
        if forwarded_client:
            return forwarded_client
    if request.client is None:
        return None
    return safe_client_identifier(request.client.host)
