from fastapi import APIRouter, Depends

from app.core.redis import get_redis
from app.modules.common import SessionDep, current_user_id
from app.modules.preferences.preferences_repository import PreferencesRepository
from app.modules.preferences.preferences_schemas import PreferencesResponse, PreferencesUpdate
from app.modules.preferences.preferences_service import PreferencesService
from app.modules.write_limits import enforce_user_write_limit

router = APIRouter()


def preferences_service(session: SessionDep) -> PreferencesService:
    return PreferencesService(PreferencesRepository(session))


@router.get("/me", response_model=PreferencesResponse)
async def get_preferences(
    user=Depends(current_user_id),
    service: PreferencesService = Depends(preferences_service),
):
    return await service.get(user.id)


@router.put("/me", response_model=PreferencesResponse)
async def update_preferences(
    request: PreferencesUpdate,
    redis=Depends(get_redis),
    user=Depends(current_user_id),
    service: PreferencesService = Depends(preferences_service),
):
    await enforce_user_write_limit(
        redis,
        user_id=user.id,
        action="update_preferences",
        limit=30,
        window_seconds=60 * 10,
    )
    return await service.update(user.id, request)
