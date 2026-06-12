from hashlib import sha256
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from redis.exceptions import RedisError

from app.core.errors import ApiError
from app.modules.places.places_router import (
    PHOTO_PROXY_RATE_LIMIT,
    PHOTO_PROXY_RATE_WINDOW_SECONDS,
    enforce_photo_proxy_rate_limit,
    photo_proxy_rate_limit_key,
    proxy_place_photo,
)
from app.modules.places.places_service import (
    MAX_PROXY_PHOTO_BYTES,
    google_photo_media_url,
    photo_content_too_large,
    photo_name_is_allowed,
    photo_response_is_redirect,
    photo_url,
    safe_google_photo_redirect_url,
    safe_photo_media_type,
)
from app.modules.places.places_schemas import safe_provider_photo_name

PLACE_ID = UUID("6f356772-d559-4e67-ad97-b9444b66293f")
PHOTO_NAME = "places/abc/photos/photo-one"


def test_photo_name_must_match_persisted_photo_name() -> None:
    photos = [
        {"name": "places/abc/photos/one"},
        {"name": "places/abc/photos/two"},
        {"name": 123},
    ]

    assert photo_name_is_allowed(photos, "places/abc/photos/one")
    assert not photo_name_is_allowed(photos, "places/abc/photos/missing")
    assert not photo_name_is_allowed(photos, "places/abc/photos/../secret")


def test_provider_photo_names_are_safely_bounded() -> None:
    assert safe_provider_photo_name(" places/abc/photos/one ") == "places/abc/photos/one"
    assert safe_provider_photo_name("places/abc/photos/one?bad=true") is None
    assert safe_provider_photo_name("../places/abc/photos/one") is None
    assert safe_provider_photo_name("places/abc/photos/" + "x" * 600) is None


def test_photo_urls_reject_invalid_persisted_names() -> None:
    assert photo_url(uuid4(), {"name": "places/abc/photos/one"})
    assert photo_url(uuid4(), {"name": "places/abc/photos/one?bad=true"}) is None


def test_google_photo_media_url_encodes_valid_resource_name() -> None:
    assert google_photo_media_url(
        "https://places.googleapis.com/v1/",
        "places/abc/photos/photo-one",
    ) == "https://places.googleapis.com/v1/places/abc/photos/photo-one/media"
    assert google_photo_media_url(
        "https://places.googleapis.com/v1",
        "places/abc/photos/photo one",
    ) is None


def test_safe_google_photo_redirect_url_accepts_google_https_image_hosts() -> None:
    assert (
        safe_google_photo_redirect_url("https://lh3.googleusercontent.com/places/photo")
        == "https://lh3.googleusercontent.com/places/photo"
    )
    assert (
        safe_google_photo_redirect_url(
            "https://streetviewpixels-pa.googleapis.com/v1/thumbnail?cb_client=places"
        )
        == "https://streetviewpixels-pa.googleapis.com/v1/thumbnail?cb_client=places"
    )


def test_safe_google_photo_redirect_url_rejects_unsafe_targets() -> None:
    assert safe_google_photo_redirect_url(None) is None
    assert safe_google_photo_redirect_url("http://lh3.googleusercontent.com/photo") is None
    assert safe_google_photo_redirect_url("https://evil.example.com/photo") is None
    assert safe_google_photo_redirect_url("https://user:pass@lh3.googleusercontent.com/photo") is None
    assert safe_google_photo_redirect_url("https://lh3.googleusercontent.com/photo\nbad") is None
    assert safe_google_photo_redirect_url("https://examplegoogleusercontent.com/photo") is None


def test_photo_response_redirect_detection_is_explicit() -> None:
    assert photo_response_is_redirect(301)
    assert photo_response_is_redirect(302)
    assert photo_response_is_redirect(303)
    assert photo_response_is_redirect(307)
    assert photo_response_is_redirect(308)
    assert not photo_response_is_redirect(200)
    assert not photo_response_is_redirect(304)
    assert not photo_response_is_redirect(400)


def test_safe_photo_media_type_accepts_known_bitmap_images() -> None:
    assert safe_photo_media_type("image/jpeg") == "image/jpeg"
    assert safe_photo_media_type("IMAGE/WEBP; charset=binary") == "image/webp"


def test_safe_photo_media_type_rejects_non_bitmap_or_missing_content_types() -> None:
    assert safe_photo_media_type("text/html") is None
    assert safe_photo_media_type("image/svg+xml") is None
    assert safe_photo_media_type(None) is None


def test_photo_proxy_size_limit_uses_declared_and_actual_bytes() -> None:
    assert not photo_content_too_large(str(MAX_PROXY_PHOTO_BYTES))
    assert photo_content_too_large(str(MAX_PROXY_PHOTO_BYTES + 1))
    assert photo_content_too_large(None, actual_bytes=MAX_PROXY_PHOTO_BYTES + 1)
    assert not photo_content_too_large("not-a-number", actual_bytes=MAX_PROXY_PHOTO_BYTES)


def test_photo_proxy_rate_limit_key_hashes_photo_resource_name() -> None:
    key = photo_proxy_rate_limit_key(
        actor="198.51.100.9",
        place_id=PLACE_ID,
        photo_name=PHOTO_NAME,
    )

    expected_actor_hash = sha256("198.51.100.9".encode("utf-8")).hexdigest()[:16]
    expected_place_hash = sha256(str(PLACE_ID).encode("utf-8")).hexdigest()[:16]
    expected_hash = sha256(PHOTO_NAME.encode("utf-8")).hexdigest()[:16]
    assert key == f"photo:{expected_actor_hash}:{expected_place_hash}:{expected_hash}"
    assert "198.51.100.9" not in key
    assert str(PLACE_ID) not in key
    assert PHOTO_NAME not in key
    assert "photo-one" not in key


async def test_photo_proxy_rate_limit_allows_requests_below_limit() -> None:
    redis = FakeRedis(current=1)
    request = request_from_client("198.51.100.9")

    await enforce_photo_proxy_rate_limit(
        redis,
        request,
        place_id=PLACE_ID,
        photo_name=PHOTO_NAME,
    )

    assert len(redis.expired_keys) == 1
    redis_key, window_seconds = redis.expired_keys[0]
    assert window_seconds == PHOTO_PROXY_RATE_WINDOW_SECONDS
    assert "198.51.100.9" not in redis_key
    assert str(PLACE_ID) not in redis_key
    assert PHOTO_NAME not in redis_key
    assert "photo-one" not in redis_key


async def test_photo_proxy_rate_limit_rejects_requests_above_limit() -> None:
    with pytest.raises(ApiError) as exc_info:
        await enforce_photo_proxy_rate_limit(
            FakeRedis(current=PHOTO_PROXY_RATE_LIMIT + 1),
            request_from_client("198.51.100.9"),
            place_id=PLACE_ID,
            photo_name=PHOTO_NAME,
        )

    assert exc_info.value.status_code == 429
    assert exc_info.value.code == "photo_rate_limit_exceeded"


async def test_photo_proxy_rate_limit_fails_closed_when_redis_is_unavailable() -> None:
    with pytest.raises(ApiError) as exc_info:
        await enforce_photo_proxy_rate_limit(
            FailingRedis(),
            request_from_client("198.51.100.9"),
            place_id=PLACE_ID,
            photo_name=PHOTO_NAME,
        )

    assert exc_info.value.status_code == 429
    assert exc_info.value.code == "photo_rate_limit_exceeded"


async def test_photo_proxy_rate_limit_runs_before_database_lookup() -> None:
    service = FakePhotoService()

    with pytest.raises(ApiError) as exc_info:
        await proxy_place_photo(
            PLACE_ID,
            request_from_client("198.51.100.9"),
            name=PHOTO_NAME,
            redis=FakeRedis(current=PHOTO_PROXY_RATE_LIMIT + 1),
            service=service,
        )

    assert exc_info.value.status_code == 429
    assert exc_info.value.code == "photo_rate_limit_exceeded"
    assert service.calls == []


def request_from_client(host: str):
    return SimpleNamespace(headers={}, client=SimpleNamespace(host=host))


class FakeRedis:
    def __init__(self, *, current: int) -> None:
        self.current = current
        self.expired_keys: list[tuple[str, int]] = []

    async def eval(
        self,
        script: str,
        numkeys: int,
        key: str,
        limit: int,
        window_seconds: int,
    ) -> list[int]:
        assert script
        assert numkeys == 1
        if self.current > limit:
            return [0, self.current]
        if self.current == 1:
            self.expired_keys.append((key, window_seconds))
        return [1, self.current]


class FailingRedis:
    async def eval(
        self,
        script: str,
        numkeys: int,
        key: str,
        limit: int,
        window_seconds: int,
    ) -> list[int]:
        raise RedisError("down")


class FakePhotoService:
    def __init__(self) -> None:
        self.calls: list[str] = []

    async def prepare_photo_proxy(self, place_id: UUID, photo_name: str):
        self.calls.append("prepare_photo_proxy")
        return SimpleNamespace(media_url="https://example.com/photo")

    async def fetch_prepared_photo(self, prepared, *, max_width_px: int):
        self.calls.append("fetch_prepared_photo")
        return SimpleNamespace(content=b"image", media_type="image/jpeg")
