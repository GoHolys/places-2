from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.redis import get_redis
from app.core.errors import ApiError
from app.modules.common import SessionDep, current_user_id
from app.modules.saved.saved_repository import SavedRepository
from app.modules.saved.saved_schemas import (
    MAX_COLLECTION_NAME_LENGTH,
    MAX_SAVED_PLACES_RESPONSE_ITEMS,
    SavePlaceRequest,
    SavedPlacesResponse,
    normalize_collection_name,
)
from app.modules.saved.saved_service import SavedService
from app.modules.write_limits import enforce_user_write_limit

INVALID_COLLECTION_NAME_MESSAGE = "Collection name is invalid."

router = APIRouter()


def saved_service(session: SessionDep) -> SavedService:
    return SavedService(SavedRepository(session))


@router.get("", response_model=SavedPlacesResponse)
async def list_saved(
    user=Depends(current_user_id),
    service: SavedService = Depends(saved_service),
    limit: int = Query(
        default=MAX_SAVED_PLACES_RESPONSE_ITEMS,
        ge=1,
        le=MAX_SAVED_PLACES_RESPONSE_ITEMS,
    ),
):
    return await service.list_saved(user.id, limit=limit)


@router.post("", status_code=204)
async def save_place(
    request: SavePlaceRequest,
    redis=Depends(get_redis),
    user=Depends(current_user_id),
    service: SavedService = Depends(saved_service),
):
    await enforce_user_write_limit(
        redis,
        user_id=user.id,
        action="save_place",
        limit=60,
        window_seconds=60 * 10,
    )
    await service.save(
        user_id=user.id,
        place_id=request.place_id,
        collection_name=request.collection_name,
    )


@router.delete("/{place_id}", status_code=204)
async def unsave_place(
    place_id: UUID,
    collection_name: str | None = Query(
        default=None,
        min_length=1,
        max_length=MAX_COLLECTION_NAME_LENGTH,
    ),
    redis=Depends(get_redis),
    user=Depends(current_user_id),
    service: SavedService = Depends(saved_service),
):
    await enforce_user_write_limit(
        redis,
        user_id=user.id,
        action="unsave_place",
        limit=60,
        window_seconds=60 * 10,
    )
    normalized_collection_name = normalize_collection_query(collection_name)
    await service.unsave(
        user_id=user.id,
        place_id=place_id,
        collection_name=normalized_collection_name,
    )


def normalize_collection_query(collection_name: str | None) -> str | None:
    if collection_name is None:
        return None
    try:
        normalized = normalize_collection_name(collection_name)
    except ValueError as exc:
        raise ApiError(422, "invalid_collection_name", INVALID_COLLECTION_NAME_MESSAGE) from exc
    if not isinstance(normalized, str):
        raise ApiError(422, "invalid_collection_name", "Collection name must be a string.")
    return normalized
