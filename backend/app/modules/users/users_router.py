from fastapi import APIRouter, Depends

from app.core.redis import get_redis
from app.modules.common import SessionDep, current_user_id
from app.modules.users.users_repository import UsersRepository
from app.modules.users.users_service import UsersService
from app.modules.write_limits import enforce_user_write_limit

router = APIRouter()


def users_service(session: SessionDep) -> UsersService:
    return UsersService(UsersRepository(session))


@router.delete("/me", status_code=204)
async def delete_me(
    redis=Depends(get_redis),
    user=Depends(current_user_id),
    service: UsersService = Depends(users_service),
):
    await enforce_user_write_limit(
        redis,
        user_id=user.id,
        action="delete_account",
        limit=3,
        window_seconds=60 * 60,
    )
    await service.delete_account(user.id)
