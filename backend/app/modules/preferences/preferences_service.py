from uuid import UUID

from app.models import UserPreferences
from app.modules.preferences.preferences_repository import PreferencesRepository
from app.modules.preferences.preferences_schemas import PreferencesResponse, PreferencesUpdate
from app.modules.user_locks import require_active_user_for_update


def preferences_response(preferences: UserPreferences | None) -> PreferencesResponse:
    if preferences is None:
        return PreferencesResponse()
    return PreferencesResponse(
        interests=preferences.interests,
        budget_preference=preferences.budget_preference,
        walking_preference=preferences.walking_preference,
        travel_pace=preferences.travel_pace,
        language_code=preferences.language_code,
        accessibility_needs=preferences.accessibility_needs,
        avoided_categories=preferences.avoided_categories,
        food_restrictions=preferences.food_restrictions,
    )


class PreferencesService:
    def __init__(self, repository: PreferencesRepository) -> None:
        self.repository = repository

    async def get(self, user_id: UUID) -> PreferencesResponse:
        return preferences_response(await self.repository.get(user_id))

    async def update(self, user_id: UUID, request: PreferencesUpdate) -> PreferencesResponse:
        await require_active_user_for_update(self.repository.session, user_id)
        preferences = await self.repository.upsert(user_id, request)
        await self.repository.session.commit()
        return preferences_response(preferences)
