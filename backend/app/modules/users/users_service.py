from uuid import UUID

from app.modules.users.users_repository import UsersRepository


class UsersService:
    def __init__(self, repository: UsersRepository) -> None:
        self.repository = repository

    async def delete_account(self, user_id: UUID) -> None:
        await self.repository.soft_delete_user(user_id)
        await self.repository.session.commit()
