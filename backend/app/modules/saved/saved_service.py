from uuid import UUID

from app.core.errors import ApiError
from app.modules.places.places_service import public_place_is_available, summary_response
from app.modules.saved.saved_repository import SavedRepository
from app.modules.saved.saved_schemas import (
    MAX_SAVED_PLACES_RESPONSE_ITEMS,
    SavedPlacesResponse,
    SavedPlaceSummaryResponse,
)
from app.modules.user_locks import require_active_user_for_update


class SavedService:
    def __init__(self, repository: SavedRepository) -> None:
        self.repository = repository

    async def list_saved(
        self,
        user_id: UUID,
        *,
        limit: int = MAX_SAVED_PLACES_RESPONSE_ITEMS,
    ) -> SavedPlacesResponse:
        saved_items = await self.repository.list_saved_place_records(user_id, limit=limit)
        places = []
        for record, collection_name in saved_items:
            if public_place_is_available(record):
                summary = summary_response(record)
                places.append(
                    SavedPlaceSummaryResponse(
                        **summary.model_dump(),
                        collection_name=collection_name,
                    )
                )
        return SavedPlacesResponse(results=places)

    async def save(self, *, user_id: UUID, place_id: UUID, collection_name: str) -> None:
        await require_active_user_for_update(self.repository.session, user_id)
        place = await self.repository.places.get_place_by_id(place_id)
        if not public_place_is_available(place):
            raise ApiError(404, "place_not_found", "Place was not found.")
        await self.repository.save(
            user_id=user_id,
            place_id=place_id,
            collection_name=collection_name,
        )
        await self.repository.session.commit()

    async def unsave(
        self,
        *,
        user_id: UUID,
        place_id: UUID,
        collection_name: str | None = None,
    ) -> None:
        await require_active_user_for_update(self.repository.session, user_id)
        await self.repository.unsave(
            user_id=user_id,
            place_id=place_id,
            collection_name=collection_name,
        )
        await self.repository.session.commit()
