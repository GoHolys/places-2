from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID

import pytest
from sqlalchemy.exc import IntegrityError

from app.core.errors import ApiError
from app.core.security import TokenType
from app.models import UserRole
from app.modules.admin.admin_schemas import (
    AdminPlaceFilters,
    EnrichmentUpdateRequest,
    ModerationUpdateRequest,
    PlaceMetadataUpdateRequest,
    ReportStatusUpdateRequest,
)
from app.modules.admin.admin_service import AdminService
from app.modules.analytics.analytics_schemas import PlaceEventRequest
from app.modules.analytics.analytics_service import AnalyticsService
from app.modules.auth.auth_schemas import LoginRequest, RegisterRequest, TokenResponse
from app.modules.auth.auth_service import AuthService, user_response
from app.modules.discovery.discovery_schemas import DiscoveryNearbyRequest
from app.modules.discovery.discovery_service import DiscoveryService
from app.modules.places.places_repository import PlaceRecord
from app.modules.places.places_schemas import (
    ExternalPlaceResult,
    RefreshPlaceResponse,
    ReportPlaceRequest,
)
from app.modules.places.places_service import PlacesService
from app.modules.preferences.preferences_schemas import PreferencesUpdate
from app.modules.preferences.preferences_service import PreferencesService
from app.modules.saved.saved_service import SavedService

USER_ID = UUID("8b09097e-857d-4f41-9a0c-53da4ba7fb2c")
PLACE_ID = UUID("6f356772-d559-4e67-ad97-b9444b66293f")


async def test_preferences_update_commits_inside_service(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []

    async def fake_require_active_user_for_update(_session, user_id: UUID) -> None:
        calls.append(("lock_user", user_id))

    monkeypatch.setattr(
        "app.modules.preferences.preferences_service.require_active_user_for_update",
        fake_require_active_user_for_update,
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def upsert(self, user_id: UUID, request: PreferencesUpdate):
            calls.append(("upsert", user_id, request.language_code))
            return None

    await PreferencesService(FakeRepository()).update(
        USER_ID,
        PreferencesUpdate(language_code="en"),
    )

    assert calls == [("lock_user", USER_ID), ("upsert", USER_ID, "en"), ("commit",)]


async def test_saved_save_commits_inside_service_after_public_place_check(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []

    async def fake_require_active_user_for_update(_session, user_id: UUID) -> None:
        calls.append(("lock_user", user_id))

    monkeypatch.setattr(
        "app.modules.saved.saved_service.require_active_user_for_update",
        fake_require_active_user_for_update,
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakePlaces:
        async def get_place_by_id(self, place_id: UUID):
            calls.append(("get_place", place_id))
            return SimpleNamespace(
                moderation_status="approved",
                business_status="OPERATIONAL",
            )

    class FakeRepository:
        session = FakeSession()
        places = FakePlaces()

        async def save(
            self,
            *,
            user_id: UUID,
            place_id: UUID,
            collection_name: str,
        ) -> None:
            calls.append(("save", user_id, place_id, collection_name))

    await SavedService(FakeRepository()).save(
        user_id=USER_ID,
        place_id=PLACE_ID,
        collection_name="favorites",
    )

    assert calls == [
        ("lock_user", USER_ID),
        ("get_place", PLACE_ID),
        ("save", USER_ID, PLACE_ID, "favorites"),
        ("commit",),
    ]


async def test_saved_list_uses_joined_repository_records() -> None:
    calls: list[tuple[object, ...]] = []
    place_record = discovery_place_record()

    class FakeRepository:
        async def list_saved_place_records(
            self,
            user_id: UUID,
            *,
            limit: int,
        ) -> list[tuple[PlaceRecord, str]]:
            calls.append(("list_saved_place_records", user_id, limit))
            return [(place_record, "favorites")]

    response = await SavedService(FakeRepository()).list_saved(USER_ID, limit=25)

    assert calls == [("list_saved_place_records", USER_ID, 25)]
    assert len(response.results) == 1
    assert response.results[0].place_id == place_record.place_id
    assert response.results[0].collection_name == "favorites"


async def test_saved_unsave_commits_inside_service(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []

    async def fake_require_active_user_for_update(_session, user_id: UUID) -> None:
        calls.append(("lock_user", user_id))

    monkeypatch.setattr(
        "app.modules.saved.saved_service.require_active_user_for_update",
        fake_require_active_user_for_update,
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def unsave(
            self,
            *,
            user_id: UUID,
            place_id: UUID,
            collection_name: str | None = None,
        ) -> None:
            calls.append(("unsave", user_id, place_id, collection_name))

    await SavedService(FakeRepository()).unsave(
        user_id=USER_ID,
        place_id=PLACE_ID,
        collection_name="favorites",
    )

    assert calls == [
        ("lock_user", USER_ID),
        ("unsave", USER_ID, PLACE_ID, "favorites"),
        ("commit",),
    ]


async def test_analytics_record_place_event_commits_inside_service_for_public_place() -> None:
    calls: list[tuple[object, ...]] = []
    request = PlaceEventRequest(
        place_id=PLACE_ID,
        event_type="open_details",
        anonymous_session_id="session-123",
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def accepts_place_events(self, place_id: UUID) -> bool:
            calls.append(("accepts_place_events", place_id))
            return True

        async def has_recent_duplicate_place_event(
            self,
            *,
            user_id: UUID | None,
            request: PlaceEventRequest,
        ) -> bool:
            calls.append(
                (
                    "has_recent_duplicate_place_event",
                    user_id,
                    request.place_id,
                    request.event_type,
                )
            )
            return False

        async def record_place_event(
            self,
            *,
            user_id: UUID | None,
            request: PlaceEventRequest,
        ) -> None:
            calls.append(("record_place_event", user_id, request.place_id, request.event_type))

    await AnalyticsService(FakeRepository()).record_place_event(
        user_id=None,
        user_role=None,
        request=request,
    )

    assert calls == [
        ("accepts_place_events", PLACE_ID),
        ("has_recent_duplicate_place_event", None, PLACE_ID, "open_details"),
        ("record_place_event", None, PLACE_ID, "open_details"),
        ("commit",),
    ]


async def test_analytics_record_place_event_rejects_non_public_place_before_commit() -> None:
    calls: list[tuple[object, ...]] = []
    request = PlaceEventRequest(
        place_id=PLACE_ID,
        event_type="open_details",
        anonymous_session_id="session-123",
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def accepts_place_events(self, place_id: UUID) -> bool:
            calls.append(("accepts_place_events", place_id))
            return False

        async def record_place_event(
            self,
            *,
            user_id: UUID | None,
            request: PlaceEventRequest,
        ) -> None:
            calls.append(("record_place_event", user_id, request.place_id, request.event_type))

    with pytest.raises(ApiError):
        await AnalyticsService(FakeRepository()).record_place_event(
            user_id=None,
            user_role=None,
            request=request,
        )

    assert calls == [("accepts_place_events", PLACE_ID)]


async def test_analytics_record_place_event_drops_recent_duplicate_before_commit() -> None:
    calls: list[tuple[object, ...]] = []
    request = PlaceEventRequest(
        place_id=PLACE_ID,
        event_type="open_details",
        anonymous_session_id="session-123",
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def accepts_place_events(self, place_id: UUID) -> bool:
            calls.append(("accepts_place_events", place_id))
            return True

        async def has_recent_duplicate_place_event(
            self,
            *,
            user_id: UUID | None,
            request: PlaceEventRequest,
        ) -> bool:
            calls.append(
                (
                    "has_recent_duplicate_place_event",
                    user_id,
                    request.place_id,
                    request.event_type,
                )
            )
            return True

        async def record_place_event(
            self,
            *,
            user_id: UUID | None,
            request: PlaceEventRequest,
        ) -> None:
            calls.append(("record_place_event", user_id, request.place_id, request.event_type))

    await AnalyticsService(FakeRepository()).record_place_event(
        user_id=None,
        user_role=None,
        request=request,
    )

    assert calls == [
        ("accepts_place_events", PLACE_ID),
        ("has_recent_duplicate_place_event", None, PLACE_ID, "open_details"),
    ]


async def test_analytics_record_place_event_ignores_admin_traffic_before_commit() -> None:
    calls: list[tuple[object, ...]] = []
    request = PlaceEventRequest(
        place_id=PLACE_ID,
        event_type="directions_tap",
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def accepts_place_events(self, place_id: UUID) -> bool:
            calls.append(("accepts_place_events", place_id))
            return True

        async def has_recent_duplicate_place_event(
            self,
            *,
            user_id: UUID | None,
            request: PlaceEventRequest,
        ) -> bool:
            calls.append(
                (
                    "has_recent_duplicate_place_event",
                    user_id,
                    request.place_id,
                    request.event_type,
                )
            )
            return False

        async def record_place_event(
            self,
            *,
            user_id: UUID | None,
            request: PlaceEventRequest,
        ) -> None:
            calls.append(("record_place_event", user_id, request.place_id, request.event_type))

    await AnalyticsService(FakeRepository()).record_place_event(
        user_id=USER_ID,
        user_role=UserRole.admin.value,
        request=request,
    )

    assert calls == []


async def test_analytics_record_place_event_locks_active_user_before_recording(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    request = PlaceEventRequest(
        place_id=PLACE_ID,
        event_type="open_details",
        anonymous_session_id="session-123",
    )

    async def fake_active_user_exists_for_update(_session, user_id: UUID) -> bool:
        calls.append(("lock_user", user_id))
        return True

    monkeypatch.setattr(
        "app.modules.analytics.analytics_service.active_user_exists_for_update",
        fake_active_user_exists_for_update,
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def accepts_place_events(self, place_id: UUID) -> bool:
            calls.append(("accepts_place_events", place_id))
            return True

        async def has_recent_duplicate_place_event(
            self,
            *,
            user_id: UUID | None,
            request: PlaceEventRequest,
        ) -> bool:
            calls.append(
                (
                    "has_recent_duplicate_place_event",
                    user_id,
                    request.place_id,
                    request.event_type,
                )
            )
            return False

        async def record_place_event(
            self,
            *,
            user_id: UUID | None,
            request: PlaceEventRequest,
        ) -> None:
            calls.append(("record_place_event", user_id, request.place_id, request.event_type))

    await AnalyticsService(FakeRepository()).record_place_event(
        user_id=USER_ID,
        user_role=UserRole.user.value,
        request=request,
    )

    assert calls == [
        ("lock_user", USER_ID),
        ("accepts_place_events", PLACE_ID),
        ("has_recent_duplicate_place_event", USER_ID, PLACE_ID, "open_details"),
        ("record_place_event", USER_ID, PLACE_ID, "open_details"),
        ("commit",),
    ]


async def test_analytics_record_place_event_skips_deleted_user(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    request = PlaceEventRequest(
        place_id=PLACE_ID,
        event_type="open_details",
        anonymous_session_id="session-123",
    )

    async def fake_active_user_exists_for_update(_session, user_id: UUID) -> bool:
        calls.append(("lock_user", user_id))
        return False

    monkeypatch.setattr(
        "app.modules.analytics.analytics_service.active_user_exists_for_update",
        fake_active_user_exists_for_update,
    )

    class FakeRepository:
        session = SimpleNamespace()

        async def accepts_place_events(self, place_id: UUID) -> bool:
            calls.append(("accepts_place_events", place_id))
            return True

        async def record_place_event(
            self,
            *,
            user_id: UUID | None,
            request: PlaceEventRequest,
        ) -> None:
            calls.append(("record_place_event", user_id, request.place_id, request.event_type))

    await AnalyticsService(FakeRepository()).record_place_event(
        user_id=USER_ID,
        user_role=UserRole.user.value,
        request=request,
    )

    assert calls == [("lock_user", USER_ID)]


def test_analytics_rate_limit_identity_requires_anonymous_session_for_guest() -> None:
    class FakeRepository:
        session = SimpleNamespace()

    service = AnalyticsService(FakeRepository())

    with pytest.raises(ApiError):
        service.rate_limit_identity(
            user_id=None,
            request=PlaceEventRequest(event_type="manual_location_search"),
        )

    actor, place = service.rate_limit_identity(
        user_id=None,
        request=PlaceEventRequest(
            event_type="manual_location_search",
            anonymous_session_id="session-123",
        ),
    )

    assert (actor, place) == ("session-123", "global")


async def test_auth_create_guest_commits_inside_service_after_token_storage() -> None:
    calls: list[tuple[object, ...]] = []
    user = SimpleNamespace(
        id=USER_ID,
        email=None,
        display_name=None,
        avatar_url=None,
        auth_provider="guest",
        role="user",
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def create_user(
            self,
            *,
            email: str | None,
            password_hash: str | None,
            display_name: str | None,
            auth_provider: str,
        ):
            calls.append(("create_user", email, password_hash, display_name, auth_provider))
            return user

        async def store_refresh_token(
            self,
            *,
            user_id: UUID,
            token_hash: str,
            expires_at,
        ) -> None:
            calls.append(("store_refresh_token", user_id, len(token_hash), expires_at.tzinfo))

    response = await AuthService(FakeRepository()).create_guest()

    assert response.user.id == USER_ID
    assert calls == [
        ("create_user", None, None, None, "guest"),
        ("store_refresh_token", USER_ID, 64, UTC),
        ("commit",),
    ]


async def test_auth_login_rechecks_locked_user_before_issuing_tokens(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    user = SimpleNamespace(id=USER_ID, password_hash="hash")
    locked_user = SimpleNamespace(
        id=USER_ID,
        email="traveler@example.com",
        display_name="Traveler",
        avatar_url=None,
        auth_provider="email",
        role="user",
        password_hash="hash",
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def get_user_by_email(self, email: str):
            calls.append(("get_user_by_email", email))
            return user

        async def get_user_by_id_for_update(self, user_id: UUID):
            calls.append(("get_user_by_id_for_update", user_id))
            return locked_user

    class FakeAuthService(AuthService):
        async def issue_tokens(self, token_user) -> TokenResponse:
            calls.append(("issue_tokens", token_user.id))
            return TokenResponse(
                access_token="a" * 32,
                refresh_token="b" * 32,
                user=user_response(token_user),
            )

    monkeypatch.setattr("app.modules.auth.auth_service.verify_password", lambda *_: True)

    response = await FakeAuthService(FakeRepository()).login(
        LoginRequest(email="traveler@example.com", password="password")
    )

    assert response.user.id == USER_ID
    assert calls == [
        ("get_user_by_email", "traveler@example.com"),
        ("get_user_by_id_for_update", USER_ID),
        ("issue_tokens", USER_ID),
        ("commit",),
    ]


async def test_auth_refresh_locks_user_before_refresh_token_rotation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    user = SimpleNamespace(
        id=USER_ID,
        email="traveler@example.com",
        display_name="Traveler",
        avatar_url=None,
        auth_provider="email",
        role="user",
    )
    stored_token = SimpleNamespace(user_id=USER_ID)

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def get_user_by_id_for_update(self, user_id: UUID):
            calls.append(("get_user_by_id_for_update", user_id))
            return user

        async def get_refresh_token(self, token_hash: str):
            calls.append(("get_refresh_token", len(token_hash)))
            return stored_token

        async def revoke_refresh_token(self, token_hash: str) -> None:
            calls.append(("revoke_refresh_token", len(token_hash)))

    class FakeAuthService(AuthService):
        async def issue_tokens(self, token_user) -> TokenResponse:
            calls.append(("issue_tokens", token_user.id))
            return TokenResponse(
                access_token="a" * 32,
                refresh_token="b" * 32,
                user=user_response(token_user),
            )

    monkeypatch.setattr(
        "app.modules.auth.auth_service.decode_token",
        lambda _: SimpleNamespace(token_type=TokenType.refresh, sub=USER_ID),
    )

    response = await FakeAuthService(FakeRepository()).refresh("refresh-token")

    assert response.user.id == USER_ID
    assert calls == [
        ("get_user_by_id_for_update", USER_ID),
        ("get_refresh_token", 64),
        ("revoke_refresh_token", 64),
        ("issue_tokens", USER_ID),
        ("commit",),
    ]


async def test_auth_register_locks_guest_user_before_upgrade(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    current_user = SimpleNamespace(id=USER_ID, auth_provider="guest")
    locked_user = SimpleNamespace(
        id=USER_ID,
        email="traveler@example.com",
        display_name="Traveler",
        avatar_url=None,
        auth_provider="email",
        role="user",
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def get_user_by_id_for_update(self, user_id: UUID):
            calls.append(("get_user_by_id_for_update", user_id))
            return SimpleNamespace(id=user_id, auth_provider="guest")

        async def get_user_by_email(self, email: str):
            calls.append(("get_user_by_email", email))
            return None

        async def upgrade_guest_user(
            self,
            *,
            user,
            email: str,
            password_hash: str,
            display_name: str | None,
        ):
            calls.append(("upgrade_guest_user", user.id, email, password_hash, display_name))
            return locked_user

        async def revoke_user_refresh_tokens(self, user_id: UUID) -> None:
            calls.append(("revoke_user_refresh_tokens", user_id))

    class FakeAuthService(AuthService):
        async def issue_tokens(self, user) -> TokenResponse:
            calls.append(("issue_tokens", user.id))
            return TokenResponse(
                access_token="a" * 32,
                refresh_token="b" * 32,
                user=user_response(user),
            )

    monkeypatch.setattr("app.modules.auth.auth_service.hash_password", lambda _: "hash")

    response = await FakeAuthService(FakeRepository()).register(
        RegisterRequest(
            email="traveler@example.com",
            password="correct horse battery staple",
            display_name="Traveler",
        ),
        current_user=current_user,
    )

    assert response.user.id == USER_ID
    assert calls == [
        ("get_user_by_id_for_update", USER_ID),
        ("get_user_by_email", "traveler@example.com"),
        ("upgrade_guest_user", USER_ID, "traveler@example.com", "hash", "Traveler"),
        ("revoke_user_refresh_tokens", USER_ID),
        ("issue_tokens", USER_ID),
        ("commit",),
    ]


async def test_auth_register_maps_duplicate_email_integrity_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []

    class FakeSession:
        async def rollback(self) -> None:
            calls.append(("rollback",))

    class FakeRepository:
        session = FakeSession()

        async def get_user_by_email(self, email: str):
            calls.append(("get_user_by_email", email))
            return None

        async def create_user(
            self,
            *,
            email: str | None,
            password_hash: str | None,
            display_name: str | None,
            auth_provider: str,
        ):
            calls.append(("create_user", email, password_hash, display_name, auth_provider))
            raise IntegrityError("insert users", {}, Exception("duplicate email"))

    monkeypatch.setattr("app.modules.auth.auth_service.hash_password", lambda _: "hash")

    with pytest.raises(ApiError) as exc_info:
        await AuthService(FakeRepository()).register(
            RegisterRequest(
                email="traveler@example.com",
                password="correct horse battery staple",
                display_name="Traveler",
            )
        )

    assert exc_info.value.status_code == 409
    assert exc_info.value.code == "email_exists"
    assert calls == [
        ("get_user_by_email", "traveler@example.com"),
        ("create_user", "traveler@example.com", "hash", "Traveler", "email"),
        ("rollback",),
    ]


async def test_auth_logout_commits_inside_service() -> None:
    calls: list[tuple[object, ...]] = []

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def revoke_refresh_token(self, token_hash: str) -> None:
            calls.append(("revoke_refresh_token", len(token_hash)))

    await AuthService(FakeRepository()).logout("refresh-token")

    assert calls == [("revoke_refresh_token", 64), ("commit",)]


async def test_places_report_commits_inside_service_for_public_place(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    place = SimpleNamespace(
        place_id=PLACE_ID,
        moderation_status="approved",
        business_status="OPERATIONAL",
        provider_primary="google_places",
    )

    async def fake_require_active_user_for_update(_session, user_id: UUID) -> None:
        calls.append(("lock_user", user_id))

    monkeypatch.setattr(
        "app.modules.places.places_service.require_active_user_for_update",
        fake_require_active_user_for_update,
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def get_place_by_id(self, place_id: UUID):
            calls.append(("get_place_by_id", place_id))
            return place

        async def create_report(
            self,
            *,
            place_id: UUID,
            user_id: UUID | None,
            request: ReportPlaceRequest,
        ):
            calls.append(("create_report", place_id, user_id, request.reason))
            return SimpleNamespace(), False

    await PlacesService(FakeRepository()).report(
        place_id=PLACE_ID,
        user_id=USER_ID,
        request=ReportPlaceRequest(reason="wrong_details", description="stale hours"),
    )

    assert calls == [
        ("lock_user", USER_ID),
        ("get_place_by_id", PLACE_ID),
        ("create_report", PLACE_ID, USER_ID, "wrong_details"),
        ("commit",),
    ]


async def test_places_report_enqueues_provider_refresh_after_commit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    place = SimpleNamespace(
        place_id=PLACE_ID,
        moderation_status="approved",
        business_status="OPERATIONAL",
        provider_primary="google_places",
    )

    async def fake_require_active_user_for_update(_session, user_id: UUID) -> None:
        calls.append(("lock_user", user_id))

    monkeypatch.setattr(
        "app.modules.places.places_service.require_active_user_for_update",
        fake_require_active_user_for_update,
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

        async def get_place_by_id(self, place_id: UUID):
            calls.append(("get_place_by_id", place_id))
            return place

        async def create_report(
            self,
            *,
            place_id: UUID,
            user_id: UUID | None,
            request: ReportPlaceRequest,
        ):
            calls.append(("create_report", place_id, user_id, request.reason))
            return SimpleNamespace(), True

    def fake_enqueue_google_place_refresh(place_id: str) -> None:
        calls.append(("enqueue_google_place_refresh", place_id))

    monkeypatch.setattr(
        "app.modules.places.places_service.enqueue_google_place_refresh",
        fake_enqueue_google_place_refresh,
    )

    await PlacesService(FakeRepository()).report(
        place_id=PLACE_ID,
        user_id=USER_ID,
        request=ReportPlaceRequest(reason="wrong_details", description="stale hours"),
    )

    assert calls == [
        ("lock_user", USER_ID),
        ("get_place_by_id", PLACE_ID),
        ("create_report", PLACE_ID, USER_ID, "wrong_details"),
        ("commit",),
        ("enqueue_google_place_refresh", str(PLACE_ID)),
    ]


async def test_discovery_provider_refresh_commits_inside_service_before_cache_write(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    place_record = discovery_place_record()
    external_place = ExternalPlaceResult(
        provider="google_places",
        provider_place_id="provider-1",
        name="Museum",
        latitude=32.0853,
        longitude=34.7818,
        categories=["museum"],
        rating=4.7,
        review_count=120,
        raw_provider_payload={"id": "provider-1"},
    )

    class FakeSession:
        async def flush(self) -> None:
            calls.append(("flush",))

        async def commit(self) -> None:
            calls.append(("commit",))

    class FakePlacesRepository:
        session = FakeSession()

        def __init__(self) -> None:
            self.search_count = 0

        async def discovery_report_cache_token(self) -> str:
            calls.append(("report_cache_token",))
            return "reports:0:0:0"

        async def search_nearby(self, **kwargs):
            self.search_count += 1
            calls.append(("search_nearby", self.search_count, kwargs["limit"]))
            return [] if self.search_count == 1 else [place_record]

        async def upsert_external_places(self, places: list[ExternalPlaceResult]):
            calls.append(("upsert_external_places", len(places)))
            return [PLACE_ID]

    class FakeProvider:
        async def search_nearby(self, request):
            calls.append(("provider_search", request.max_results))
            return [external_place]

        async def aclose(self) -> None:
            calls.append(("provider_close",))

    class FakeRedis:
        async def get(self, key: str):
            calls.append(("cache_get", key.startswith("discovery:")))
            return None

        async def setex(self, key: str, ttl_seconds: int, value: str) -> None:
            calls.append(("cache_setex", ttl_seconds, "database_provider_refreshed" in value))

    def fake_enqueue_missing_place_enrichment(*, limit: int) -> None:
        calls.append(("enqueue_missing_place_enrichment", limit))

    monkeypatch.setattr(
        "app.modules.discovery.discovery_service.enqueue_missing_place_enrichment",
        fake_enqueue_missing_place_enrichment,
    )

    service = DiscoveryService(
        places_repository=FakePlacesRepository(),
        preferences_repository=SimpleNamespace(),
        personalization_repository=SimpleNamespace(),
        redis=FakeRedis(),
        cache_ttl_seconds=60,
        provider_stale_after_hours=72,
        places_provider_factory=FakeProvider,
    )

    response = await service.nearby(
        DiscoveryNearbyRequest(latitude=32.0853, longitude=34.7818, limit=1),
        None,
    )

    assert response.source == "database_provider_refreshed"
    assert calls == [
        ("report_cache_token",),
        ("cache_get", True),
        ("search_nearby", 1, 30),
        ("provider_search", 10),
        ("provider_close",),
        ("upsert_external_places", 1),
        ("flush",),
        ("search_nearby", 2, 30),
        ("commit",),
        ("enqueue_missing_place_enrichment", 1),
        ("cache_setex", 60, True),
    ]


async def test_discovery_provider_close_failure_does_not_discard_paid_results(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    place_record = discovery_place_record()
    external_place = ExternalPlaceResult(
        provider="google_places",
        provider_place_id="provider-1",
        name="Museum",
        latitude=32.0853,
        longitude=34.7818,
        categories=["museum"],
        rating=4.7,
        review_count=120,
        raw_provider_payload={"id": "provider-1"},
    )

    class FakeSession:
        async def flush(self) -> None:
            calls.append(("flush",))

        async def commit(self) -> None:
            calls.append(("commit",))

    class FakePlacesRepository:
        session = FakeSession()

        def __init__(self) -> None:
            self.search_count = 0

        async def discovery_report_cache_token(self) -> str:
            calls.append(("report_cache_token",))
            return "reports:0:0:0"

        async def search_nearby(self, **kwargs):
            self.search_count += 1
            calls.append(("search_nearby", self.search_count, kwargs["limit"]))
            return [] if self.search_count == 1 else [place_record]

        async def upsert_external_places(self, places: list[ExternalPlaceResult]):
            calls.append(("upsert_external_places", len(places)))
            return [PLACE_ID]

    class FakeProvider:
        async def search_nearby(self, request):
            calls.append(("provider_search", request.max_results))
            return [external_place]

        async def aclose(self) -> None:
            calls.append(("provider_close",))
            raise RuntimeError("close failed")

    class FakeRedis:
        async def get(self, key: str):
            calls.append(("cache_get", key.startswith("discovery:")))
            return None

        async def setex(self, key: str, ttl_seconds: int, value: str) -> None:
            calls.append(("cache_setex", ttl_seconds, "database_provider_refreshed" in value))

    def fake_enqueue_missing_place_enrichment(*, limit: int) -> None:
        calls.append(("enqueue_missing_place_enrichment", limit))

    monkeypatch.setattr(
        "app.modules.discovery.discovery_service.enqueue_missing_place_enrichment",
        fake_enqueue_missing_place_enrichment,
    )

    service = DiscoveryService(
        places_repository=FakePlacesRepository(),
        preferences_repository=SimpleNamespace(),
        personalization_repository=SimpleNamespace(),
        redis=FakeRedis(),
        cache_ttl_seconds=60,
        provider_stale_after_hours=72,
        places_provider_factory=FakeProvider,
    )

    response = await service.nearby(
        DiscoveryNearbyRequest(latitude=32.0853, longitude=34.7818, limit=1),
        None,
    )

    assert response.source == "database_provider_refreshed"
    assert calls == [
        ("report_cache_token",),
        ("cache_get", True),
        ("search_nearby", 1, 30),
        ("provider_search", 10),
        ("provider_close",),
        ("upsert_external_places", 1),
        ("flush",),
        ("search_nearby", 2, 30),
        ("commit",),
        ("enqueue_missing_place_enrichment", 1),
        ("cache_setex", 60, True),
    ]


def discovery_place_record() -> PlaceRecord:
    return PlaceRecord(
        place_id=PLACE_ID,
        provider_primary="google_places",
        provider_place_id="provider-1",
        name="Museum",
        category_labels=["museum", "culture"],
        latitude=32.0853,
        longitude=34.7818,
        distance_meters=120,
        rating=4.7,
        review_count=120,
        price_level=None,
        address="1 Museum Way",
        opening_hours={"openNow": True},
        photos=[],
        business_status="OPERATIONAL",
        moderation_status="approved",
        data_freshness_at=datetime.now(UTC),
        summary="A factual museum summary.",
        tourist_appeal=None,
        best_for=[],
        best_time_to_visit=None,
        estimated_visit_minutes=60,
        practical_notes=[],
        hidden_gem_score=None,
        photo_spot_score=None,
        family_friendly=None,
        rainy_day_friendly=None,
        accessibility_notes=None,
        website_uri=None,
        phone_number=None,
        tourist_quality_score=0.8,
        safety_score=None,
        editorial_tags=["culture"],
        trending_score_7d=0.0,
    )


async def test_admin_update_moderation_commits_inside_service_after_audit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []

    async def fake_require_active_user_for_update(_session, user_id: UUID) -> None:
        calls.append(("lock_user", user_id))

    monkeypatch.setattr(
        "app.modules.admin.admin_service.require_active_user_for_update",
        fake_require_active_user_for_update,
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeAdminRepository:
        session = FakeSession()

        async def update_moderation(self, *, place_id: UUID, status: str) -> bool:
            calls.append(("update_moderation", place_id, status))
            return True

        async def audit(self, **kwargs) -> None:
            calls.append(("audit", kwargs["action"], kwargs["entity_id"], kwargs["metadata"]))

    service = AdminService(
        admin_repository=FakeAdminRepository(),
        places_repository=SimpleNamespace(),
    )

    await service.update_moderation(
        place_id=PLACE_ID,
        request=ModerationUpdateRequest(moderation_status="hidden"),
        actor_user_id=USER_ID,
        ip_address="198.51.100.10",
        user_agent="test-agent",
    )

    assert calls == [
        ("lock_user", USER_ID),
        ("update_moderation", PLACE_ID, "hidden"),
        ("audit", "place.moderation.update", PLACE_ID, {"moderation_status": "hidden"}),
        ("commit",),
    ]


async def test_admin_update_place_metadata_commits_inside_service_after_audit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []

    async def fake_require_active_user_for_update(_session, user_id: UUID) -> None:
        calls.append(("lock_user", user_id))

    monkeypatch.setattr(
        "app.modules.admin.admin_service.require_active_user_for_update",
        fake_require_active_user_for_update,
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeAdminRepository:
        session = FakeSession()

        async def update_place_metadata(
            self,
            *,
            place_id: UUID,
            editorial_tags: list[str],
            tourist_quality_score: float | None,
            safety_score: float | None,
        ) -> bool:
            calls.append(
                (
                    "update_place_metadata",
                    place_id,
                    tuple(editorial_tags),
                    tourist_quality_score,
                    safety_score,
                )
            )
            return True

        async def audit(self, **kwargs) -> None:
            calls.append(("audit", kwargs["action"], kwargs["entity_id"], kwargs["metadata"]))

    service = AdminService(
        admin_repository=FakeAdminRepository(),
        places_repository=SimpleNamespace(),
    )

    await service.update_place_metadata(
        place_id=PLACE_ID,
        request=PlaceMetadataUpdateRequest(
            editorial_tags=["culture", "photo_spots"],
            tourist_quality_score=0.8,
            safety_score=0.9,
        ),
        actor_user_id=USER_ID,
        ip_address="198.51.100.10",
        user_agent="test-agent",
    )

    assert calls == [
        ("lock_user", USER_ID),
        (
            "update_place_metadata",
            PLACE_ID,
            ("culture", "photo_spots"),
            0.8,
            0.9,
        ),
        (
            "audit",
            "place.metadata.update",
            PLACE_ID,
            {
                "editorial_tags": ["culture", "photo_spots"],
                "tourist_quality_score": 0.8,
                "safety_score": 0.9,
            },
        ),
        ("commit",),
    ]


async def test_admin_pending_places_builds_place_responses_inside_service() -> None:
    calls: list[tuple[object, ...]] = []
    place_record = discovery_place_record()

    class FakeAdminRepository:
        async def pending_place_records(self, limit: int) -> list[PlaceRecord]:
            calls.append(("pending_place_records", limit))
            return [place_record]

    service = AdminService(
        admin_repository=FakeAdminRepository(),
        places_repository=SimpleNamespace(),
    )

    response = await service.pending_places(limit=10)

    assert [place.place_id for place in response.results] == [PLACE_ID]
    assert calls == [("pending_place_records", 10)]


async def test_admin_list_places_builds_place_responses_from_joined_records() -> None:
    calls: list[tuple[object, ...]] = []
    place_record = discovery_place_record()

    class FakeAdminRepository:
        async def place_records(
            self,
            *,
            limit: int,
            status: str | None,
            city: str | None,
            category: str | None,
        ) -> list[PlaceRecord]:
            calls.append(("place_records", limit, status, city, category))
            return [place_record]

    service = AdminService(
        admin_repository=FakeAdminRepository(),
        places_repository=SimpleNamespace(),
    )

    response = await service.list_places(
        filters=AdminPlaceFilters(status="approved", city="Tel Aviv", category="museum"),
        limit=20,
    )

    assert [place.place_id for place in response.results] == [PLACE_ID]
    assert calls == [("place_records", 20, "approved", "Tel Aviv", "museum")]


async def test_admin_update_enrichment_commits_inside_service_after_audit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []

    async def fake_require_active_user_for_update(_session, user_id: UUID) -> None:
        calls.append(("lock_user", user_id))

    monkeypatch.setattr(
        "app.modules.admin.admin_service.require_active_user_for_update",
        fake_require_active_user_for_update,
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeAdminRepository:
        session = FakeSession()

        async def audit(self, **kwargs) -> None:
            calls.append(("audit", kwargs["action"], kwargs["entity_id"], kwargs["metadata"]))

    class FakePlacesRepository:
        async def get_provider_identity(self, place_id: UUID):
            calls.append(("get_provider_identity", place_id))
            return ("google_places", "provider-1")

        async def upsert_enrichment(self, **kwargs) -> None:
            calls.append(
                (
                    "upsert_enrichment",
                    kwargs["place_id"],
                    kwargs["reviewed_by_admin"],
                    tuple(kwargs["source_fields_used"]),
                )
            )

    service = AdminService(
        admin_repository=FakeAdminRepository(),
        places_repository=FakePlacesRepository(),
    )

    await service.update_enrichment(
        place_id=PLACE_ID,
        request=EnrichmentUpdateRequest(
            place_id=PLACE_ID,
            summary="Museum summary",
            best_for=["culture"],
        ),
        actor_user_id=USER_ID,
        ip_address="198.51.100.10",
        user_agent="test-agent",
    )

    assert calls == [
        ("lock_user", USER_ID),
        ("get_provider_identity", PLACE_ID),
        ("upsert_enrichment", PLACE_ID, True, ("admin_review",)),
        ("audit", "place.enrichment.update", PLACE_ID, {"reviewed_by_admin": True}),
        ("commit",),
    ]


async def test_admin_update_report_status_commits_inside_service_after_audit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    report_id = UUID("40cd172f-1552-482a-ab3b-b19223a5b24a")

    async def fake_require_active_user_for_update(_session, user_id: UUID) -> None:
        calls.append(("lock_user", user_id))

    monkeypatch.setattr(
        "app.modules.admin.admin_service.require_active_user_for_update",
        fake_require_active_user_for_update,
    )

    class FakeSession:
        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeAdminRepository:
        session = FakeSession()

        async def update_report_status(self, *, report_id: UUID, status: str) -> bool:
            calls.append(("update_report_status", report_id, status))
            return True

        async def audit(self, **kwargs) -> None:
            calls.append(("audit", kwargs["action"], kwargs["entity_id"], kwargs["metadata"]))

    service = AdminService(
        admin_repository=FakeAdminRepository(),
        places_repository=SimpleNamespace(),
    )

    await service.update_report_status(
        report_id=report_id,
        request=ReportStatusUpdateRequest(status="resolved"),
        actor_user_id=USER_ID,
        ip_address="198.51.100.10",
        user_agent="test-agent",
    )

    assert calls == [
        ("lock_user", USER_ID),
        ("update_report_status", report_id, "resolved"),
        ("audit", "report.status.update", report_id, {"status": "resolved"}),
        ("commit",),
    ]


async def test_places_provider_refresh_audit_commits_inside_service(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    refreshed_at = datetime.now(UTC)

    async def fake_require_active_user_for_update(_session, user_id: UUID) -> None:
        calls.append(("lock_user", user_id))

    monkeypatch.setattr(
        "app.modules.places.places_service.require_active_user_for_update",
        fake_require_active_user_for_update,
    )

    class FakeSession:
        def add(self, record) -> None:
            calls.append(("audit", record.action, record.entity_id, record.metadata_json))

        async def commit(self) -> None:
            calls.append(("commit",))

    class FakeRepository:
        session = FakeSession()

    class FakePlacesService(PlacesService):
        async def _fetch_refresh_external_place(self, place_id: UUID, language_code: str):
            calls.append(("fetch_refresh", place_id, language_code))
            return SimpleNamespace(provider_place_id="provider-1")

        async def _persist_refreshed_place(self, external) -> RefreshPlaceResponse:
            calls.append(("persist_refresh", external.provider_place_id))
            return RefreshPlaceResponse(place_id=PLACE_ID, data_freshness_at=refreshed_at)

    response = await FakePlacesService(FakeRepository()).refresh_for_admin(
        PLACE_ID,
        "en",
        actor_user_id=USER_ID,
        ip_address="198.51.100.10",
        user_agent="test-agent",
    )

    assert response.place_id == PLACE_ID
    assert calls == [
        ("fetch_refresh", PLACE_ID, "en"),
        ("lock_user", USER_ID),
        ("persist_refresh", "provider-1"),
        (
            "audit",
            "place.provider.refresh",
            PLACE_ID,
            {
                "language_code": "en",
                "data_freshness_at": refreshed_at.isoformat(),
            },
        ),
        ("commit",),
    ]


async def test_places_refresh_provider_close_failure_does_not_discard_paid_result(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[object, ...]] = []
    refreshed_at = datetime.now(UTC)
    external_place = ExternalPlaceResult(
        provider="google_places",
        provider_place_id="provider-1",
        name="Museum",
        latitude=32.0853,
        longitude=34.7818,
        categories=["museum"],
        rating=4.7,
        review_count=120,
        raw_provider_payload={"id": "provider-1"},
    )

    class FakeGooglePlacesProvider:
        async def get_details(self, provider_place_id: str, language_code: str):
            calls.append(("get_details", provider_place_id, language_code))
            return external_place

        async def aclose(self) -> None:
            calls.append(("provider_close",))
            raise RuntimeError("close failed")

    class FakeRepository:
        async def get_provider_identity(self, place_id: UUID):
            calls.append(("get_provider_identity", place_id))
            return ("google_places", "provider-1")

        async def upsert_external_place(self, external: ExternalPlaceResult) -> UUID:
            calls.append(("upsert_external_place", external.provider_place_id))
            return PLACE_ID

        async def get_place_by_id(self, place_id: UUID):
            calls.append(("get_place_by_id", place_id))
            record = discovery_place_record()
            record.data_freshness_at = refreshed_at
            return record

    monkeypatch.setattr(
        "app.modules.places.places_service.GooglePlacesProvider",
        FakeGooglePlacesProvider,
    )

    response = await PlacesService(FakeRepository()).refresh(PLACE_ID, "en")

    assert response.data_freshness_at == refreshed_at
    assert calls == [
        ("get_provider_identity", PLACE_ID),
        ("get_details", "provider-1", "en"),
        ("provider_close",),
        ("upsert_external_place", "provider-1"),
        ("get_place_by_id", PLACE_ID),
    ]
