from uuid import UUID

from app.core.errors import ApiError
from app.modules.admin.admin_repository import AdminRepository
from app.modules.admin.admin_schemas import (
    AdminPlaceFilters,
    AdminPlaceListResponse,
    AuditLogResponse,
    AuditLogsResponse,
    EnrichmentUpdateRequest,
    ModerationUpdateRequest,
    PlaceMetadataUpdateRequest,
    QualityMetricsResponse,
    ReportResponse,
    ReportsResponse,
    ReportStatusUpdateRequest,
    StaleProviderPlaceResponse,
    StaleProviderPlacesResponse,
    TrendingPlaceResponse,
    TrendingPlacesResponse,
)
from app.modules.places.places_repository import PlacesRepository
from app.modules.places.places_service import admin_detail_response
from app.modules.places.provider_metrics import (
    provider_budget_count_today,
    provider_call_count_today,
)
from app.modules.user_locks import require_active_user_for_update


class AdminService:
    def __init__(
        self,
        *,
        admin_repository: AdminRepository,
        places_repository: PlacesRepository,
    ) -> None:
        self.admin_repository = admin_repository
        self.places_repository = places_repository

    async def pending_places(self, limit: int) -> AdminPlaceListResponse:
        return AdminPlaceListResponse(
            results=[
                admin_detail_response(record)
                for record in await self.admin_repository.pending_place_records(limit)
            ]
        )

    async def list_places(
        self,
        *,
        filters: AdminPlaceFilters,
        limit: int,
    ) -> AdminPlaceListResponse:
        return AdminPlaceListResponse(
            results=[
                admin_detail_response(record)
                for record in await self.admin_repository.place_records(
                    limit=limit,
                    status=filters.status,
                    city=filters.city,
                    category=filters.category,
                )
            ]
        )

    async def update_moderation(
        self,
        *,
        place_id: UUID,
        request: ModerationUpdateRequest,
        actor_user_id: UUID,
        ip_address: str | None,
        user_agent: str | None,
    ) -> None:
        await require_active_user_for_update(
            self.admin_repository.session,
            actor_user_id,
        )
        updated = await self.admin_repository.update_moderation(
            place_id=place_id,
            status=request.moderation_status,
        )
        if not updated:
            raise ApiError(404, "place_not_found", "Place was not found.")
        await self.admin_repository.audit(
            actor_user_id=actor_user_id,
            action="place.moderation.update",
            entity_type="place",
            entity_id=place_id,
            metadata={"moderation_status": request.moderation_status},
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self.admin_repository.session.commit()

    async def update_enrichment(
        self,
        *,
        place_id: UUID,
        request: EnrichmentUpdateRequest,
        actor_user_id: UUID,
        ip_address: str | None,
        user_agent: str | None,
    ) -> None:
        await require_active_user_for_update(
            self.admin_repository.session,
            actor_user_id,
        )
        if request.place_id != place_id:
            raise ApiError(
                400,
                "place_id_mismatch",
                "Path place id and request place id must match.",
            )
        if await self.places_repository.get_provider_identity(place_id) is None:
            raise ApiError(404, "place_not_found", "Place was not found.")
        await self.places_repository.upsert_enrichment(
            place_id=place_id,
            summary=request.summary,
            tourist_appeal=request.tourist_appeal,
            best_for=request.best_for,
            practical_notes=request.practical_notes,
            estimated_visit_minutes=request.estimated_visit_minutes,
            best_time_to_visit=request.best_time_to_visit,
            hidden_gem_score=request.hidden_gem_score,
            photo_spot_score=request.photo_spot_score,
            family_friendly=request.family_friendly,
            rainy_day_friendly=request.rainy_day_friendly,
            accessibility_notes=request.accessibility_notes,
            ai_model=None,
            ai_confidence=None,
            source_fields_used=["admin_review"],
            reviewed_by_admin=True,
        )
        await self.admin_repository.audit(
            actor_user_id=actor_user_id,
            action="place.enrichment.update",
            entity_type="place",
            entity_id=place_id,
            metadata={"reviewed_by_admin": True},
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self.admin_repository.session.commit()

    async def update_place_metadata(
        self,
        *,
        place_id: UUID,
        request: PlaceMetadataUpdateRequest,
        actor_user_id: UUID,
        ip_address: str | None,
        user_agent: str | None,
    ) -> None:
        await require_active_user_for_update(
            self.admin_repository.session,
            actor_user_id,
        )
        updated = await self.admin_repository.update_place_metadata(
            place_id=place_id,
            editorial_tags=request.editorial_tags,
            tourist_quality_score=request.tourist_quality_score,
            safety_score=request.safety_score,
        )
        if not updated:
            raise ApiError(404, "place_not_found", "Place was not found.")
        await self.admin_repository.audit(
            actor_user_id=actor_user_id,
            action="place.metadata.update",
            entity_type="place",
            entity_id=place_id,
            metadata={
                "editorial_tags": request.editorial_tags,
                "tourist_quality_score": request.tourist_quality_score,
                "safety_score": request.safety_score,
            },
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self.admin_repository.session.commit()

    async def reports(self, limit: int) -> ReportsResponse:
        return ReportsResponse(
            results=[
                ReportResponse(
                    id=report.id,
                    place_id=report.place_id,
                    place_name=place_name,
                    place_moderation_status=place_moderation_status,
                    reason=report.reason,
                    description=report.description,
                    status=report.status,
                )
                for report, place_name, place_moderation_status in (
                    await self.admin_repository.open_reports(limit)
                )
            ]
        )

    async def quality_metrics(
        self,
        *,
        provider_stale_after_hours: int,
        google_places_daily_call_limit: int | None,
    ) -> QualityMetricsResponse:
        metrics = await self.admin_repository.quality_metrics(provider_stale_after_hours)
        google_places_calls_today = await provider_call_count_today("google_places")
        metrics["google_places_calls_today"] = google_places_calls_today
        metrics["google_places_daily_call_limit"] = google_places_daily_call_limit
        metrics["google_places_calls_remaining_today"] = None
        if google_places_daily_call_limit is not None:
            reserved_calls = await provider_budget_count_today("google_places")
            if reserved_calls is not None:
                metrics["google_places_calls_remaining_today"] = max(
                    google_places_daily_call_limit - reserved_calls,
                    0,
                )
        return QualityMetricsResponse.model_validate(metrics)

    async def trending_places(self, limit: int) -> TrendingPlacesResponse:
        rows = await self.admin_repository.trending_places(limit)
        return TrendingPlacesResponse(
            results=[TrendingPlaceResponse.model_validate(row) for row in rows]
        )

    async def stale_provider_places(
        self,
        *,
        provider_stale_after_hours: int,
        limit: int,
    ) -> StaleProviderPlacesResponse:
        rows = await self.admin_repository.stale_provider_places(
            stale_after_hours=provider_stale_after_hours,
            limit=limit,
        )
        return StaleProviderPlacesResponse(
            results=[
                StaleProviderPlaceResponse(
                    place_id=place.id,
                    name=place.name,
                    city=place.city,
                    provider_primary=place.provider_primary,
                    provider_place_id=place.provider_place_id,
                    data_freshness_at=place.data_freshness_at,
                )
                for place in rows
            ]
        )

    async def audit_logs(self, limit: int) -> AuditLogsResponse:
        logs = await self.admin_repository.audit_logs(limit)
        return AuditLogsResponse(
            results=[
                AuditLogResponse(
                    id=log.id,
                    actor_user_id=log.actor_user_id,
                    action=log.action,
                    entity_type=log.entity_type,
                    entity_id=log.entity_id,
                    metadata=log.metadata_json,
                    ip_address=log.ip_address,
                    user_agent=log.user_agent,
                    created_at=log.created_at,
                )
                for log in logs
            ]
        )

    async def update_report_status(
        self,
        *,
        report_id: UUID,
        request: ReportStatusUpdateRequest,
        actor_user_id: UUID,
        ip_address: str | None,
        user_agent: str | None,
    ) -> None:
        await require_active_user_for_update(
            self.admin_repository.session,
            actor_user_id,
        )
        updated = await self.admin_repository.update_report_status(
            report_id=report_id,
            status=request.status,
        )
        if not updated:
            raise ApiError(404, "report_not_found", "Report was not found.")
        await self.admin_repository.audit(
            actor_user_id=actor_user_id,
            action="report.status.update",
            entity_type="place_report",
            entity_id=report_id,
            metadata={"status": request.status},
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self.admin_repository.session.commit()
