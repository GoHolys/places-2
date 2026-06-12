import pytest

from app.core.errors import ApiError
from app.modules.places.google_places import (
    MAX_GOOGLE_PLACES_RESPONSE_BYTES,
    decode_google_places_json_content,
    google_place_details_url,
    google_places_normalized_search_results,
    google_places_json_content_type,
    google_places_response_too_large,
    google_places_search_results,
    read_limited_google_places_response_content,
)


def test_google_place_details_url_encodes_provider_place_id_path_segment() -> None:
    url = google_place_details_url(
        "https://places.googleapis.com/v1",
        "places/unsafe id?field=bad",
    )

    assert url == "https://places.googleapis.com/v1/places/places%2Funsafe%20id%3Ffield%3Dbad"


def test_google_places_response_too_large_rejects_declared_and_actual_size() -> None:
    assert not google_places_response_too_large(str(MAX_GOOGLE_PLACES_RESPONSE_BYTES))
    assert google_places_response_too_large(str(MAX_GOOGLE_PLACES_RESPONSE_BYTES + 1))
    assert google_places_response_too_large(
        None,
        actual_bytes=MAX_GOOGLE_PLACES_RESPONSE_BYTES + 1,
    )
    assert not google_places_response_too_large(
        "not-a-number",
        actual_bytes=MAX_GOOGLE_PLACES_RESPONSE_BYTES,
    )


def test_google_places_json_content_type_accepts_json_media_types() -> None:
    assert google_places_json_content_type("application/json")
    assert google_places_json_content_type("Application/Json; charset=utf-8")
    assert google_places_json_content_type("application/problem+json")


def test_google_places_json_content_type_rejects_non_json_media_types() -> None:
    assert not google_places_json_content_type(None)
    assert not google_places_json_content_type("text/html")
    assert not google_places_json_content_type("application/javascript")


def test_decode_google_places_json_content_requires_utf8() -> None:
    assert decode_google_places_json_content(b'{"places":[]}') == '{"places":[]}'

    with pytest.raises(ApiError) as exc_info:
        decode_google_places_json_content(b"\xff\xfe{\x00}\x00")

    assert exc_info.value.status_code == 502
    assert exc_info.value.code == "provider_invalid_response"


def test_google_places_search_results_treats_missing_places_as_empty() -> None:
    assert google_places_search_results({}) == []


def test_google_places_search_results_rejects_malformed_places_field() -> None:
    with pytest.raises(ApiError) as exc_info:
        google_places_search_results({"places": {"id": "not-a-list"}})

    assert exc_info.value.status_code == 502
    assert exc_info.value.code == "provider_invalid_response"


def test_google_places_search_results_rejects_malformed_place_items() -> None:
    with pytest.raises(ApiError) as exc_info:
        google_places_search_results({"places": [{"id": "valid-shape"}, None]})

    assert exc_info.value.status_code == 502
    assert exc_info.value.code == "provider_invalid_response"


def test_google_places_normalized_search_results_returns_valid_places() -> None:
    results = google_places_normalized_search_results(
        [
            {
                "id": "places/place-id",
                "displayName": {"text": "Museum"},
                "location": {"latitude": 32.0776, "longitude": 34.7868},
                "types": ["museum"],
            }
        ]
    )

    assert len(results) == 1
    assert results[0].provider_place_id == "places/place-id"
    assert results[0].name == "Museum"


def test_google_places_normalized_search_results_rejects_incomplete_places() -> None:
    with pytest.raises(ApiError) as exc_info:
        google_places_normalized_search_results(
            [
                {
                    "id": "places/place-id",
                    "displayName": {"text": "Museum"},
                    "location": {"latitude": 32.0776},
                }
            ]
        )

    assert exc_info.value.status_code == 502
    assert exc_info.value.code == "provider_invalid_response"


async def test_read_limited_google_places_response_content_rejects_streamed_oversize() -> None:
    response = ChunkedResponse([b"x" * (MAX_GOOGLE_PLACES_RESPONSE_BYTES + 1)])

    with pytest.raises(ApiError) as exc_info:
        await read_limited_google_places_response_content(response)

    assert exc_info.value.status_code == 502
    assert exc_info.value.code == "provider_invalid_response"


async def test_read_limited_google_places_response_content_returns_bounded_bytes() -> None:
    response = ChunkedResponse([b'{"places":', b"[]}"])

    assert await read_limited_google_places_response_content(response) == b'{"places":[]}'


class ChunkedResponse:
    def __init__(self, chunks: list[bytes]) -> None:
        self.chunks = chunks

    async def aiter_bytes(self):
        for chunk in self.chunks:
            yield chunk
