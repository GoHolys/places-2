from app.modules.discovery.discovery_ranking import (
    FOOD_RESTRICTION_ALIASES,
    RankedPlace,
    canonical_signal,
)
from app.modules.places.places_service import is_open_now


def recommendation_reason(
    ranked: RankedPlace,
    interests: list[str],
    food_restrictions: list[str] | None = None,
    travel_pace: str | None = None,
) -> str:
    record = ranked.place
    parts: list[str] = []
    if record.rating and record.rating >= 4.5:
        parts.append("highly rated")
    if record.distance_meters is not None and record.distance_meters <= 800:
        parts.append("close to you")
    if is_open_now(record.opening_hours) is True:
        parts.append("open now")
    matched = sorted(set(record.category_labels).intersection(interests))
    if matched:
        parts.append(f"matches your interest in {matched[0].replace('_', ' ')}")
    if record.photo_spot_score and record.photo_spot_score >= 0.7:
        parts.append("good for photos")
    if record.rainy_day_friendly:
        parts.append("works well on a rainy day")
    if ranked.components.get("travel_pace_match_score", 0.0) > 0 and travel_pace:
        matched_pace = travel_pace_label(travel_pace)
        if matched_pace:
            parts.append(f"fits your {matched_pace} pace")
    if ranked.components.get("food_restriction_match_score", 0.0) > 0:
        matched_food = matched_food_restriction(record, food_restrictions or [])
        if matched_food:
            parts.append(f"fits your {matched_food.replace('_', ' ')} preference")
    if not parts:
        parts.append("strong tourist relevance nearby")
    return ", ".join(parts).capitalize() + "."


def travel_pace_label(travel_pace: str) -> str | None:
    labels = {
        "quick_stop": "quick stop",
        "half_day": "half-day",
        "full_day": "full-day",
    }
    return labels.get(travel_pace)


def matched_food_restriction(record, food_restrictions: list[str]) -> str | None:
    signals = {
        canonical_signal(signal)
        for signal in [*record.category_labels, *record.editorial_tags, *record.best_for]
    }
    for restriction in food_restrictions:
        canonical_restriction = canonical_signal(restriction)
        accepted = FOOD_RESTRICTION_ALIASES.get(canonical_restriction, {canonical_restriction})
        if signals.intersection(accepted):
            return canonical_restriction
    return None
