import json as json_module
from collections.abc import Mapping
from dataclasses import dataclass
from json import JSONDecodeError
from urllib.parse import quote

import httpx

from app.core.config import get_settings
from app.core.errors import ApiError
from app.modules.places.normalizer import google_place_to_external
from app.modules.places.provider_metrics import record_provider_call, reserve_provider_call_budget
from app.modules.places.places_schemas import ExternalPlaceResult, SearchNearbyPlacesInput


SEARCH_FIELD_MASK = ",".join(
    [
        "places.id",
        "places.displayName",
        "places.location",
        "places.primaryType",
        "places.types",
        "places.rating",
        "places.userRatingCount",
        "places.priceLevel",
        "places.formattedAddress",
        "places.currentOpeningHours",
        "places.regularOpeningHours",
        "places.businessStatus",
        "places.photos",
        "places.websiteUri",
        "places.nationalPhoneNumber",
        "places.internationalPhoneNumber",
        "places.addressComponents",
    ]
)

DETAIL_FIELD_MASK = ",".join(
    field.removeprefix("places.") for field in SEARCH_FIELD_MASK.split(",")
)
PROVIDER_TIMEOUT = httpx.Timeout(10.0, connect=3.0)
MAX_GOOGLE_PLACES_RESPONSE_BYTES = 1 * 1024 * 1024


@dataclass(frozen=True)
class GooglePlacesResponse:
    status_code: int
    content: bytes


class GooglePlacesProvider:
    base_url = "https://places.googleapis.com/v1"

    def __init__(self, client: httpx.AsyncClient | None = None) -> None:
        settings = get_settings()
        if settings.google_places_api_key is None:
            raise ApiError(
                503,
                "provider_not_configured",
                "Google Places API key is not configured.",
            )
        self.api_key = settings.google_places_api_key.get_secret_value()
        self.daily_call_limit = settings.google_places_daily_call_limit
        self._owns_client = client is None
        self.client = client or httpx.AsyncClient(timeout=PROVIDER_TIMEOUT)

    def _headers(self, field_mask: str) -> dict[str, str]:
        return {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": self.api_key,
            "X-Goog-FieldMask": field_mask,
        }

    async def aclose(self) -> None:
        if self._owns_client:
            await self.client.aclose()

    async def _request(
        self,
        method: str,
        url: str,
        *,
        endpoint: str,
        headers: dict[str, str],
        json: dict[str, object] | None = None,
        params: dict[str, object] | None = None,
    ) -> GooglePlacesResponse:
        await reserve_provider_call_budget("google_places", self.daily_call_limit)
        try:
            async with self.client.stream(
                method,
                url,
                headers=headers,
                json=json,
                params=params,
                follow_redirects=False,
            ) as response:
                await record_provider_call("google_places", endpoint, response.status_code)
                if response.status_code >= 400:
                    return GooglePlacesResponse(status_code=response.status_code, content=b"")
                if response.status_code >= 300:
                    raise ApiError(
                        502,
                        "provider_invalid_response",
                        "Google Places response redirected unexpectedly.",
                    )
                if not google_places_json_content_type(response.headers.get("content-type")):
                    raise ApiError(
                        502,
                        "provider_invalid_response",
                        "Google Places returned a non-JSON response.",
                    )
                if google_places_response_too_large(response.headers.get("content-length")):
                    raise ApiError(
                        502,
                        "provider_invalid_response",
                        "Google Places response was too large.",
                    )
                content = await read_limited_google_places_response_content(response)
                return GooglePlacesResponse(status_code=response.status_code, content=content)
        except httpx.TimeoutException as exc:
            await record_provider_call("google_places", endpoint, 504)
            raise ApiError(
                504,
                "provider_timeout",
                "Google Places request timed out.",
            ) from exc
        except httpx.HTTPError as exc:
            await record_provider_call("google_places", endpoint, 502)
            raise ApiError(
                502,
                "provider_unavailable",
                "Google Places request failed.",
            ) from exc

    def _json_payload(self, response: GooglePlacesResponse) -> Mapping[str, object]:
        response_text = decode_google_places_json_content(response.content)
        try:
            payload = json_module.loads(response_text)
        except JSONDecodeError as exc:
            raise ApiError(
                502,
                "provider_invalid_response",
                "Google Places returned invalid JSON.",
            ) from exc
        if not isinstance(payload, Mapping):
            raise ApiError(502, "provider_invalid_response", "Google Places returned invalid data.")
        return payload

    async def search_nearby(self, request: SearchNearbyPlacesInput) -> list[ExternalPlaceResult]:
        body: dict[str, object] = {
            "includedTypes": request.included_types,
            "maxResultCount": request.max_results,
            "languageCode": request.language_code,
            "locationRestriction": {
                "circle": {
                    "center": {
                        "latitude": request.latitude,
                        "longitude": request.longitude,
                    },
                    "radius": request.radius_meters,
                }
            },
        }
        if request.open_now is True:
            body["rankPreference"] = "POPULARITY"

        response = await self._request(
            "POST",
            f"{self.base_url}/places:searchNearby",
            endpoint="search_nearby",
            headers=self._headers(SEARCH_FIELD_MASK),
            json=body,
        )
        if response.status_code >= 400:
            raise ApiError(response.status_code, "provider_error", "Google Places search failed.")
        payload = self._json_payload(response)
        places = google_places_search_results(payload)
        return google_places_normalized_search_results(places)

    async def get_details(self, provider_place_id: str, language_code: str) -> ExternalPlaceResult:
        response = await self._request(
            "GET",
            google_place_details_url(self.base_url, provider_place_id),
            endpoint="details",
            params={"languageCode": language_code},
            headers=self._headers(DETAIL_FIELD_MASK),
        )
        if response.status_code == 404:
            raise ApiError(404, "provider_place_not_found", "Provider place was not found.")
        if response.status_code >= 400:
            raise ApiError(response.status_code, "provider_error", "Google Places details failed.")
        payload = self._json_payload(response)
        normalized = google_place_to_external(payload)
        if normalized is None:
            raise ApiError(
                502,
                "provider_invalid_response",
                "Google Places returned incomplete data.",
            )
        return normalized


def google_places_search_results(payload: Mapping[str, object]) -> list[Mapping[str, object]]:
    places = payload.get("places", [])
    if not isinstance(places, list):
        raise ApiError(
            502,
            "provider_invalid_response",
            "Google Places returned invalid search results.",
        )
    results: list[Mapping[str, object]] = []
    for item in places:
        if not isinstance(item, Mapping):
            raise ApiError(
                502,
                "provider_invalid_response",
                "Google Places returned invalid search result items.",
            )
        results.append(item)
    return results


def google_places_normalized_search_results(
    places: list[Mapping[str, object]],
) -> list[ExternalPlaceResult]:
    normalized: list[ExternalPlaceResult] = []
    for item in places:
        result = google_place_to_external(item)
        if result is None:
            raise ApiError(
                502,
                "provider_invalid_response",
                "Google Places returned incomplete search result data.",
            )
        normalized.append(result)
    return normalized


def google_places_response_too_large(
    content_length: str | None,
    *,
    actual_bytes: int | None = None,
    max_bytes: int = MAX_GOOGLE_PLACES_RESPONSE_BYTES,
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


def google_places_json_content_type(content_type: str | None) -> bool:
    if content_type is None:
        return False
    media_type = content_type.split(";", maxsplit=1)[0].strip().casefold()
    return media_type == "application/json" or media_type.endswith("+json")


def decode_google_places_json_content(content: bytes) -> str:
    try:
        return content.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ApiError(
            502,
            "provider_invalid_response",
            "Google Places returned non-UTF-8 JSON.",
        ) from exc


async def read_limited_google_places_response_content(response: httpx.Response) -> bytes:
    content = bytearray()
    async for chunk in response.aiter_bytes():
        content.extend(chunk)
        if google_places_response_too_large(None, actual_bytes=len(content)):
            raise ApiError(
                502,
                "provider_invalid_response",
                "Google Places response was too large.",
            )
    if len(content) > MAX_GOOGLE_PLACES_RESPONSE_BYTES:
        raise ApiError(502, "provider_invalid_response", "Google Places response was too large.")
    return bytes(content)


def google_place_details_url(base_url: str, provider_place_id: str) -> str:
    return f"{base_url}/places/{quote(provider_place_id, safe='')}"
