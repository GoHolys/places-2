from collections.abc import Protocol

from app.modules.places.places_schemas import ExternalPlaceResult, SearchNearbyPlacesInput


class PlaceProviderClient(Protocol):
    async def search_nearby(self, request: SearchNearbyPlacesInput) -> list[ExternalPlaceResult]:
        ...

    async def get_details(self, provider_place_id: str, language_code: str) -> ExternalPlaceResult:
        ...


CATEGORY_TO_GOOGLE_TYPES: dict[str, list[str]] = {
    "culture": ["museum", "art_gallery", "historical_landmark", "tourist_attraction"],
    "food": ["restaurant", "cafe", "bakery", "bar"],
    "nightlife": ["bar", "night_club"],
    "nature": ["park", "tourist_attraction"],
    "shopping": ["shopping_mall", "store"],
    "family": ["amusement_park", "zoo", "aquarium", "park"],
    "romantic": ["restaurant", "park", "tourist_attraction"],
    "photo_spots": ["tourist_attraction", "historical_landmark", "park"],
    "hidden_gems": ["tourist_attraction", "museum", "park", "cafe"],
    "rainy_day": ["museum", "art_gallery", "shopping_mall", "cafe"],
    "short_visit": ["tourist_attraction", "cafe", "park"],
}

DEFAULT_GOOGLE_TYPES = ["tourist_attraction", "museum", "park", "restaurant", "cafe"]


def included_google_types(categories: list[str]) -> list[str]:
    if not categories:
        return DEFAULT_GOOGLE_TYPES.copy()
    included: list[str] = []
    for category in categories:
        for provider_type in CATEGORY_TO_GOOGLE_TYPES.get(category, []):
            if provider_type not in included:
                included.append(provider_type)
    if not included:
        return DEFAULT_GOOGLE_TYPES.copy()
    return included[:10]
