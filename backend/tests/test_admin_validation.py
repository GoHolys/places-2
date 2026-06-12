from datetime import UTC, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.modules.admin.audit_metadata import normalize_audit_metadata
from app.modules.admin.admin_repository import (
    _float as admin_float,
    escape_like_filter,
    like_contains_pattern,
    normalize_audit_ip_address,
    normalize_audit_user_agent,
    pending_place_records_query,
    place_records_query,
)
from app.modules.admin.admin_schemas import (
    AdminPlaceListResponse,
    AdminPlaceFilters,
    AuditLogsResponse,
    AuditLogResponse,
    EnrichmentUpdateRequest,
    ModerationUpdateRequest,
    ReportsResponse,
    PlaceMetadataUpdateRequest,
    QualityMetricsResponse,
    ReportResponse,
    ReportStatusUpdateRequest,
    StaleProviderPlacesResponse,
    StaleProviderPlaceResponse,
    TrendingPlacesResponse,
    TrendingPlaceResponse,
)


def test_enrichment_update_normalizes_admin_text() -> None:
    request = EnrichmentUpdateRequest(
        place_id=uuid4(),
        summary="   ",
        tourist_appeal="  Strong permanent collection.  ",
        best_for=[" culture ", "Culture", "  "],
        practical_notes=["  Buy tickets ahead.  ", ""],
        best_time_to_visit="  Morning  ",
        accessibility_notes="  Step-free entry.  ",
    )

    assert request.summary is None
    assert request.tourist_appeal == "Strong permanent collection."
    assert request.best_for == ["culture"]
    assert request.practical_notes == ["Buy tickets ahead."]
    assert request.best_time_to_visit == "Morning"
    assert request.accessibility_notes == "Step-free entry."


def test_place_metadata_update_normalizes_editorial_tags() -> None:
    request = PlaceMetadataUpdateRequest(
        editorial_tags=[" Culture ", "culture", "photo spot", ""],
        tourist_quality_score=0.8,
        safety_score=0.9,
    )

    assert request.editorial_tags == ["Culture", "photo spot"]


def test_place_metadata_update_rejects_overlong_editorial_tag() -> None:
    with pytest.raises(ValidationError):
        PlaceMetadataUpdateRequest(editorial_tags=["x" * 81])


def test_admin_score_schemas_reject_non_finite_values() -> None:
    with pytest.raises(ValidationError):
        EnrichmentUpdateRequest(place_id=uuid4(), hidden_gem_score=float("nan"))
    with pytest.raises(ValidationError):
        PlaceMetadataUpdateRequest(safety_score=float("inf"))


def test_admin_mutation_schemas_reject_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        ModerationUpdateRequest(moderation_status="approved", reviewed_by="admin")

    with pytest.raises(ValidationError):
        EnrichmentUpdateRequest(place_id=uuid4(), summary=None, moderation_status="approved")

    with pytest.raises(ValidationError):
        PlaceMetadataUpdateRequest(editorial_tags=[], hidden_gem_score=1)

    with pytest.raises(ValidationError):
        ReportStatusUpdateRequest(status="resolved", resolution_note="fixed")


def test_admin_repository_float_conversion_defaults_non_finite_numbers() -> None:
    assert admin_float(Decimal("NaN")) == 0.0
    assert admin_float(float("inf")) == 0.0
    assert admin_float(Decimal("3.5")) == 3.5


def test_admin_place_filters_reject_unknown_moderation_status() -> None:
    with pytest.raises(ValidationError):
        AdminPlaceFilters(status="archived")


def test_admin_place_filters_normalize_city_and_category() -> None:
    filters = AdminPlaceFilters(city="  Tel Aviv  ", category=" Art Museum! ")

    assert filters.city == "Tel Aviv"
    assert filters.category == "art_museum"
    assert AdminPlaceFilters(city="   ", category="!!!").city is None
    assert AdminPlaceFilters(city="   ", category="!!!").category is None


def test_admin_place_filters_reject_overlong_values() -> None:
    with pytest.raises(ValidationError):
        AdminPlaceFilters(city="x" * 121)
    with pytest.raises(ValidationError):
        AdminPlaceFilters(category="x" * 81)


def test_admin_list_response_schemas_bound_result_counts() -> None:
    assert response_results_max_items(AdminPlaceListResponse) == 100
    assert response_results_max_items(ReportsResponse) == 100
    assert response_results_max_items(TrendingPlacesResponse) == 100
    assert response_results_max_items(StaleProviderPlacesResponse) == 100
    assert response_results_max_items(AuditLogsResponse) == 250


def test_admin_city_filter_escapes_like_wildcards() -> None:
    assert escape_like_filter(r"100%_Tel\Aviv") == r"100\%\_Tel\\Aviv"
    assert like_contains_pattern("Tel Aviv") == "%Tel Aviv%"


def test_admin_pending_place_records_query_loads_joined_place_records() -> None:
    statement = pending_place_records_query(25)
    sql = str(statement).casefold()
    params = statement.compile().params

    assert "from places p" in sql
    assert "left join place_enrichments e on e.place_id = p.id" in sql
    assert "left join place_trending_scores t on t.place_id = p.id" in sql
    assert "place_reports" in sql
    assert "p.moderation_status in ('pending', 'needs_review')" in sql
    assert "order by p.updated_at desc" in sql
    assert "limit :limit" in sql
    assert params["limit"] == 25


def test_admin_place_records_query_uses_bound_filters_before_limit() -> None:
    statement = place_records_query(
        limit=50,
        status="approved",
        city=r"100%_Tel\Aviv",
        category="art_museum",
    )
    sql = str(statement).casefold()
    params = statement.compile().params

    assert "from places p" in sql
    assert "left join place_enrichments e on e.place_id = p.id" in sql
    assert "left join place_trending_scores t on t.place_id = p.id" in sql
    assert "p.moderation_status = :status" in sql
    assert "p.city ilike :city_pattern escape" in sql
    assert "p.categories @> cast(:category_filter as jsonb)" in sql
    assert sql.index("where") < sql.index("order by p.updated_at desc")
    assert sql.index("order by p.updated_at desc") < sql.index("limit :limit")
    assert params["limit"] == 50
    assert params["status"] == "approved"
    assert params["city_pattern"] == r"%100\%\_Tel\\Aviv%"
    assert params["category_filter"] == '["art_museum"]'


def test_audit_context_is_normalized_before_persistence() -> None:
    assert normalize_audit_ip_address("  203.0.113.10  ") == "203.0.113.10"
    assert normalize_audit_ip_address("2001:0db8:0000:0000:0000:0000:0000:0001") == (
        "2001:db8::1"
    )
    assert normalize_audit_ip_address("203.0.113.10 bad") is None
    assert normalize_audit_ip_address("api.example.com") is None
    assert normalize_audit_ip_address("fe80::1%eth0") is None
    assert normalize_audit_ip_address("a" * 46) is None
    assert normalize_audit_user_agent("  PlacesAdmin/1.0  ") == "PlacesAdmin/1.0"
    assert normalize_audit_user_agent(" PlacesAdmin\n1.0\t\x00Mobile ") == (
        "PlacesAdmin 1.0 Mobile"
    )
    assert normalize_audit_user_agent("a" * 600) == "a" * 512
    assert normalize_audit_user_agent("   ") is None


def test_audit_metadata_is_bounded_before_persistence() -> None:
    metadata = {"editorial_tags": [f"tag_{index}" for index in range(40)]}

    assert normalize_audit_metadata(metadata) == metadata
    assert normalize_audit_metadata({"blob": "x" * 13_000}) == {"truncated": True}
    assert normalize_audit_metadata(["not", "an", "object"]) == {}


def test_audit_log_response_bounds_request_context() -> None:
    base = {
        "id": uuid4(),
        "actor_user_id": uuid4(),
        "action": "place.moderation.update",
        "entity_type": "place",
        "entity_id": uuid4(),
        "metadata": {},
        "ip_address": "203.0.113.10",
        "user_agent": "PlacesAdmin/1.0",
        "created_at": datetime.now(UTC),
    }

    assert AuditLogResponse.model_validate(
        {**base, "action": " place.moderation.update ", "entity_type": " place "}
    ).action == "place.moderation.update"
    response = AuditLogResponse.model_validate(
        {**base, "metadata": {"blob": "x" * 13_000}}
    )
    assert response.metadata == {"truncated": True}
    context_response = AuditLogResponse.model_validate(
        {**base, "user_agent": " PlacesAdmin\n1.0\t\x00Mobile "}
    )
    assert context_response.user_agent == "PlacesAdmin 1.0 Mobile"
    ipv6_response = AuditLogResponse.model_validate(
        {**base, "ip_address": "2001:0db8:0000:0000:0000:0000:0000:0001"}
    )
    assert ipv6_response.ip_address == "2001:db8::1"
    with pytest.raises(ValidationError):
        AuditLogResponse.model_validate({**base, "action": "Place Moderation"})
    with pytest.raises(ValidationError):
        AuditLogResponse.model_validate({**base, "entity_type": "place-report"})
    with pytest.raises(ValidationError):
        AuditLogResponse.model_validate({**base, "ip_address": "api.example.com"})
    with pytest.raises(ValidationError):
        AuditLogResponse.model_validate({**base, "ip_address": "fe80::1%eth0"})
    with pytest.raises(ValidationError):
        AuditLogResponse.model_validate({**base, "ip_address": "a" * 46})
    with pytest.raises(ValidationError):
        AuditLogResponse.model_validate({**base, "ip_address": "203.0.113.10 bad"})
    with pytest.raises(ValidationError):
        AuditLogResponse.model_validate({**base, "user_agent": "a" * 513})


def test_report_status_update_rejects_unknown_status() -> None:
    with pytest.raises(ValidationError):
        ReportStatusUpdateRequest(status="closed")


def test_report_response_normalizes_and_bounds_text() -> None:
    base = {
        "id": uuid4(),
        "place_id": uuid4(),
        "place_name": "  Museum  ",
        "place_moderation_status": "needs_review",
        "reason": "wrong_details",
        "description": "  Needs correction.  ",
        "status": "open",
    }

    response = ReportResponse.model_validate(base)

    assert response.place_name == "Museum"
    assert response.description == "Needs correction."
    assert ReportResponse.model_validate({**base, "description": "   "}).description is None
    with pytest.raises(ValidationError):
        ReportResponse.model_validate({**base, "place_name": "x" * 301})
    with pytest.raises(ValidationError):
        ReportResponse.model_validate({**base, "description": "x" * 1001})


def test_quality_metrics_response_rejects_negative_counts() -> None:
    with pytest.raises(ValidationError):
        QualityMetricsResponse(
            open_reports=-1,
            needs_review_places=0,
            hidden_places=0,
            stale_provider_places=0,
            trending_places=0,
            google_places_calls_today=0,
        )
    with pytest.raises(ValidationError):
        QualityMetricsResponse(
            open_reports=0,
            needs_review_places=0,
            hidden_places=0,
            stale_provider_places=0,
            trending_places=0,
            google_places_calls_today=0,
            google_places_daily_call_limit=0,
        )
    with pytest.raises(ValidationError):
        QualityMetricsResponse(
            open_reports=0,
            needs_review_places=0,
            hidden_places=0,
            stale_provider_places=0,
            trending_places=0,
            google_places_calls_today=0,
            google_places_daily_call_limit=10,
            google_places_calls_remaining_today=-1,
        )


def test_quality_metrics_response_rejects_inconsistent_provider_budget() -> None:
    base = {
        "open_reports": 0,
        "needs_review_places": 0,
        "hidden_places": 0,
        "stale_provider_places": 0,
        "trending_places": 0,
        "google_places_calls_today": 0,
    }

    assert QualityMetricsResponse(
        **base,
        google_places_daily_call_limit=10,
        google_places_calls_remaining_today=None,
    ).google_places_calls_remaining_today is None

    with pytest.raises(ValidationError):
        QualityMetricsResponse(
            **base,
            google_places_daily_call_limit=None,
            google_places_calls_remaining_today=1,
        )
    with pytest.raises(ValidationError):
        QualityMetricsResponse(
            **base,
            google_places_daily_call_limit=10,
            google_places_calls_remaining_today=11,
        )


def test_trending_place_response_rejects_negative_scores() -> None:
    with pytest.raises(ValidationError):
        TrendingPlaceResponse(
            place_id=uuid4(),
            name="Museum",
            city=None,
            categories=["museum"],
            moderation_status="approved",
            score_24h=-0.1,
            score_7d=0,
            score_30d=0,
            computed_at="2026-06-09T00:00:00Z",
            data_freshness_at="2026-06-09T00:00:00Z",
        )

    with pytest.raises(ValidationError):
        TrendingPlaceResponse(
            place_id=uuid4(),
            name="Museum",
            city=None,
            categories=["museum"],
            moderation_status="approved",
            score_24h=0,
            score_7d=float("inf"),
            score_30d=0,
            computed_at="2026-06-09T00:00:00Z",
            data_freshness_at="2026-06-09T00:00:00Z",
        )


def test_trending_place_response_normalizes_place_text_and_categories() -> None:
    response = TrendingPlaceResponse(
        place_id=uuid4(),
        name="  Museum  ",
        city="  Tel Aviv  ",
        categories=[" Museum ", "museum", "Photo Spots!"],
        moderation_status="approved",
        score_24h=0,
        score_7d=1,
        score_30d=2,
        computed_at="2026-06-09T00:00:00Z",
        data_freshness_at="2026-06-09T00:00:00Z",
    )

    assert response.name == "Museum"
    assert response.city == "Tel Aviv"
    assert response.categories == ["museum", "photo_spots"]

    with pytest.raises(ValidationError):
        TrendingPlaceResponse(
            place_id=uuid4(),
            name="x" * 301,
            city=None,
            categories=[],
            moderation_status="approved",
            score_24h=0,
            score_7d=0,
            score_30d=0,
            computed_at="2026-06-09T00:00:00Z",
            data_freshness_at="2026-06-09T00:00:00Z",
        )


def test_stale_provider_place_response_normalizes_and_bounds_provider_identity() -> None:
    response = StaleProviderPlaceResponse(
        place_id=uuid4(),
        name="  Museum  ",
        city="  Tel Aviv  ",
        provider_primary="google_places",
        provider_place_id="  places/example  ",
        data_freshness_at="2026-06-09T00:00:00Z",
    )

    assert response.name == "Museum"
    assert response.city == "Tel Aviv"
    assert response.provider_place_id == "places/example"

    with pytest.raises(ValidationError):
        StaleProviderPlaceResponse(
            place_id=uuid4(),
            name="Museum",
            city=None,
            provider_primary="fake_provider",
            provider_place_id="places/example",
            data_freshness_at="2026-06-09T00:00:00Z",
        )
    with pytest.raises(ValidationError):
        StaleProviderPlaceResponse(
            place_id=uuid4(),
            name="Museum",
            city=None,
            provider_primary="google_places",
            provider_place_id="x" * 501,
            data_freshness_at="2026-06-09T00:00:00Z",
        )


def response_results_max_items(model: type) -> int:
    max_items = model.model_json_schema()["properties"]["results"].get("maxItems")
    if not isinstance(max_items, int):
        raise AssertionError("Expected results schema to include maxItems.")
    return max_items
