import re
from dataclasses import dataclass, field
from datetime import datetime
from math import log10

from app.modules.places.places_repository import PlaceRecord
from app.modules.places.places_service import is_open_now

CLOSING_SOON_MINUTES = 90
OPENING_SOON_MINUTES = 120
OPENING_MUCH_LATER_MINUTES = 360
LOW_QUALITY_RATING_THRESHOLD = 3.2
LOW_QUALITY_MIN_REVIEW_COUNT = 20
HIDDEN_GEM_EXCEPTION_THRESHOLD = 0.65
LOW_REVIEW_COUNT_PENALTY_THRESHOLD = 10
LOW_REVIEW_COUNT_PENALTY = 0.08
OPEN_REPORT_COUNT_PENALTY = 0.06
OPEN_REPORT_COUNT_PENALTY_CAP = 0.18
PROVIDER_CONFIDENCE_SCORES = {
    "google_places": 0.92,
    "foursquare": 0.84,
    "internal_curated": 0.78,
}
DEFAULT_PROVIDER_CONFIDENCE_SCORE = 0.5
ADMIN_REVIEWED_QUALITY_BOOST = 0.08
GENERIC_TOURIST_RELEVANCE_BASE = 0.28
CURATED_TOURIST_RELEVANCE_BASE = 0.45
WEEKDAY_NAMES = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
TIME_PATTERN = re.compile(r"\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?\b", re.IGNORECASE)
IMPORTANT_TOURIST_CATEGORIES = {
    "tourist_attraction",
    "historical_landmark",
    "landmark",
    "museum",
    "art_gallery",
    "park",
}
TOURIST_CONTEXT_CATEGORIES = IMPORTANT_TOURIST_CATEGORIES | {
    "restaurant",
    "cafe",
    "bakery",
    "bar",
    "market",
    "shopping_mall",
    "church",
    "synagogue",
    "mosque",
}


@dataclass(frozen=True)
class RankingPreferences:
    interests: list[str]
    budget_preference: str | None
    walking_preference: str | None
    travel_pace: str | None = None
    implicit_interests: list[str] = field(default_factory=list)
    avoided_categories: list[str] = field(default_factory=list)
    accessibility_needs: dict[str, str] = field(default_factory=dict)
    food_restrictions: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class RankedPlace:
    place: PlaceRecord
    score: float
    components: dict[str, float]


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return min(high, max(low, value))


def distance_score(distance_meters: int | None, walking_preference: str | None) -> float:
    if distance_meters is None:
        return 0.4
    if distance_meters <= 500:
        base = 1.0
    elif distance_meters <= 1500:
        base = 0.82
    elif distance_meters <= 3000:
        base = 0.58
    elif distance_meters <= 8000:
        base = 0.34
    else:
        base = 0.18
    if walking_preference == "nearby_only" and distance_meters > 1500:
        base *= 0.55
    if walking_preference == "taxi_ok" and distance_meters > 3000:
        base += 0.12
    return clamp(base)


def quality_score(place: PlaceRecord) -> float:
    rating_component = ((place.rating or 3.5) - 3.0) / 2.0
    review_component = clamp(log10(max(place.review_count or 1, 1)) / 4.0)
    photo_component = 0.12 if place.photos else 0.0
    editorial_component = place.tourist_quality_score or 0.0
    provider_component = provider_confidence_score(place) * 0.08
    admin_review_component = (
        ADMIN_REVIEWED_QUALITY_BOOST if place.enrichment_reviewed_by_admin else 0.0
    )
    moderation_component = -0.25 if place.moderation_status != "approved" else 0.0
    report_component = -min(
        place.open_report_count * OPEN_REPORT_COUNT_PENALTY,
        OPEN_REPORT_COUNT_PENALTY_CAP,
    )
    thin_review_penalty = -LOW_REVIEW_COUNT_PENALTY if has_weak_review_support(place) else 0.0
    return clamp(
        0.55 * rating_component
        + 0.25 * review_component
        + photo_component
        + editorial_component * 0.2
        + provider_component
        + admin_review_component
        + moderation_component
        + report_component
        + thin_review_penalty
    )


def provider_confidence_score(place: PlaceRecord) -> float:
    return clamp(
        PROVIDER_CONFIDENCE_SCORES.get(
            place.provider_primary,
            DEFAULT_PROVIDER_CONFIDENCE_SCORE,
        )
    )


def tourist_relevance_score(place: PlaceRecord) -> float:
    category_hits = len(TOURIST_CONTEXT_CATEGORIES.intersection(place.category_labels))
    curated_tags = len(
        {"culture", "photo_spots", "hidden_gems", "family", "romantic"}.intersection(
            place.editorial_tags
        )
    )
    enrichment = 0.18 if place.summary or place.tourist_appeal else 0.0
    base = (
        CURATED_TOURIST_RELEVANCE_BASE
        if category_hits or curated_tags or enrichment
        else GENERIC_TOURIST_RELEVANCE_BASE
    )
    return clamp(base + category_hits * 0.12 + curated_tags * 0.08 + enrichment)


def open_now_score(place: PlaceRecord, *, now: datetime | None = None) -> float:
    if place.business_status == "CLOSED_TEMPORARILY":
        return 0.02
    value = is_open_now(place.opening_hours)
    if value is True:
        minutes = minutes_until_closing(place.opening_hours, now=now)
        if minutes is not None and minutes <= CLOSING_SOON_MINUTES:
            return 0.62
        return 1.0
    if value is False:
        minutes = minutes_until_next_opening(place.opening_hours, now=now)
        if minutes is not None:
            if minutes <= OPENING_SOON_MINUTES:
                return 0.35
            if minutes >= OPENING_MUCH_LATER_MINUTES:
                return 0.08
        return 0.15
    return 0.55


def minutes_until_closing(
    opening_hours: dict[str, object] | None,
    *,
    now: datetime | None = None,
) -> int | None:
    current = now or datetime.now().astimezone()
    ranges = opening_ranges_for_weekday(opening_hours, current.weekday())
    current_minute = minute_of_day(current)
    for start, end in ranges:
        if start == 0 and end == 24 * 60:
            return None
        adjusted_end = end + 24 * 60 if end <= start else end
        if start <= current_minute <= adjusted_end:
            return max(0, adjusted_end - current_minute)
    return None


def minutes_until_next_opening(
    opening_hours: dict[str, object] | None,
    *,
    now: datetime | None = None,
) -> int | None:
    current = now or datetime.now().astimezone()
    current_minute = minute_of_day(current)
    for day_offset in range(7):
        weekday_index = (current.weekday() + day_offset) % 7
        for start, _end in opening_ranges_for_weekday(opening_hours, weekday_index):
            candidate = start + day_offset * 24 * 60
            if candidate > current_minute:
                return candidate - current_minute
    return None


def opening_ranges_for_weekday(
    opening_hours: dict[str, object] | None,
    weekday_index: int,
) -> list[tuple[int, int]]:
    if opening_hours is None:
        return []
    lines = opening_hours.get("weekdayDescriptions")
    if not isinstance(lines, list):
        return []
    weekday_name = WEEKDAY_NAMES[weekday_index].casefold()
    for line in lines:
        if not isinstance(line, str):
            continue
        day, separator, schedule = line.partition(":")
        if separator and day.strip().casefold() == weekday_name:
            return opening_ranges_from_text(schedule)
    return []


def opening_ranges_from_text(schedule: str) -> list[tuple[int, int]]:
    normalized = schedule.strip().casefold()
    if "closed" in normalized:
        return []
    if "open 24 hours" in normalized:
        return [(0, 24 * 60)]
    ranges: list[tuple[int, int]] = []
    for segment in schedule.split(","):
        times = [parse_clock_time(match) for match in TIME_PATTERN.finditer(segment)]
        valid_times = [time for time in times if time is not None]
        if len(valid_times) >= 2:
            ranges.append((valid_times[0], valid_times[1]))
    return ranges


def parse_clock_time(match: re.Match[str]) -> int | None:
    hour = int(match.group(1))
    minute = int(match.group(2) or "0")
    period = match.group(3).casefold()
    if hour < 1 or hour > 12 or minute > 59:
        return None
    if period == "p" and hour != 12:
        hour += 12
    if period == "a" and hour == 12:
        hour = 0
    return hour * 60 + minute


def minute_of_day(value: datetime) -> int:
    return value.hour * 60 + value.minute


def preference_match_score(place: PlaceRecord, preferences: RankingPreferences) -> float:
    signals = set(place.category_labels).union(place.editorial_tags, place.best_for)
    explicit_interests = set(preferences.interests)
    implicit_interests = set(preferences.implicit_interests) - explicit_interests
    interest_matches = len(signals.intersection(explicit_interests))
    implicit_matches = len(signals.intersection(implicit_interests))
    score = (
        0.35
        + min(interest_matches * 0.18, 0.45)
        + min(implicit_matches * 0.08, 0.16)
    )
    if preferences.budget_preference == "free" and place.price_level in {None, "PRICE_LEVEL_FREE"}:
        score += 0.18
    if preferences.budget_preference == "budget" and place.price_level in {
        None,
        "PRICE_LEVEL_FREE",
        "PRICE_LEVEL_INEXPENSIVE",
    }:
        score += 0.14
    if travel_pace_match_score(place, preferences) > 0:
        score += 0.10
    if preferences.accessibility_needs and place.accessibility_notes:
        score += 0.10
    if matches_food_restriction(place, preferences):
        score += 0.12
    return clamp(score)


def travel_pace_match_score(place: PlaceRecord, preferences: RankingPreferences) -> float:
    if preferences.travel_pace is None or place.estimated_visit_minutes is None:
        return 0.0
    minutes = place.estimated_visit_minutes
    if preferences.travel_pace == "quick_stop":
        return 1.0 if minutes <= 60 else 0.0
    if preferences.travel_pace == "half_day":
        return 1.0 if 60 <= minutes <= 180 else 0.0
    if preferences.travel_pace == "full_day":
        return 1.0 if minutes >= 120 else 0.0
    return 0.0


FOOD_RESTRICTION_ALIASES = {
    "vegetarian": {"vegetarian", "vegan", "plant_based"},
    "vegan": {"vegan", "plant_based"},
    "gluten_free": {"gluten_free", "celiac_friendly"},
    "kosher": {"kosher"},
    "halal": {"halal"},
}


def matches_food_restriction(place: PlaceRecord, preferences: RankingPreferences) -> bool:
    if not preferences.food_restrictions:
        return False
    signals = {
        canonical_signal(signal)
        for signal in [*place.category_labels, *place.editorial_tags, *place.best_for]
    }
    for restriction in preferences.food_restrictions:
        canonical_restriction = canonical_signal(restriction)
        accepted = FOOD_RESTRICTION_ALIASES.get(canonical_restriction, {canonical_restriction})
        if signals.intersection(accepted):
            return True
    return False


def matches_avoided_category(place: PlaceRecord, preferences: RankingPreferences) -> bool:
    if not preferences.avoided_categories:
        return False
    signals = {
        canonical_signal(signal)
        for signal in [*place.category_labels, *place.editorial_tags]
    }
    avoided = {canonical_signal(category) for category in preferences.avoided_categories}
    return bool(signals.intersection(avoided))


def is_low_quality_non_landmark(place: PlaceRecord) -> bool:
    if place.rating is None or place.review_count is None:
        return False
    if place.rating >= LOW_QUALITY_RATING_THRESHOLD:
        return False
    if place.review_count < LOW_QUALITY_MIN_REVIEW_COUNT:
        return False
    if IMPORTANT_TOURIST_CATEGORIES.intersection(place.category_labels):
        return False
    if (place.hidden_gem_score or 0.0) >= HIDDEN_GEM_EXCEPTION_THRESHOLD:
        return False
    return True


def has_weak_review_support(place: PlaceRecord) -> bool:
    if place.review_count is None:
        return False
    if place.review_count >= LOW_REVIEW_COUNT_PENALTY_THRESHOLD:
        return False
    if (place.hidden_gem_score or 0.0) >= HIDDEN_GEM_EXCEPTION_THRESHOLD:
        return False
    return True


def canonical_signal(value: str) -> str:
    return "_".join(value.strip().casefold().split())


def popularity_score(place: PlaceRecord) -> float:
    reviews = clamp(log10(max(place.review_count or 1, 1)) / 4.5)
    rating = clamp(((place.rating or 3.5) - 3.0) / 2.0)
    engagement = clamp(log10(max(place.trending_score_7d + 1, 1)) / 3.0)
    return clamp(0.45 * reviews + 0.25 * rating + 0.30 * engagement)


def novelty_score(place: PlaceRecord, seen_categories: set[str]) -> float:
    if not place.category_labels:
        return 0.45
    primary = place.category_labels[0]
    return 0.35 if primary in seen_categories else 0.9


def rank_places(
    places: list[PlaceRecord],
    *,
    preferences: RankingPreferences,
    open_now_required: bool,
    min_rating: float | None,
    limit: int,
) -> list[RankedPlace]:
    scored: list[RankedPlace] = []
    for place in places:
        if place.business_status == "CLOSED_PERMANENTLY":
            continue
        if open_now_required and place.business_status == "CLOSED_TEMPORARILY":
            continue
        if is_low_quality_non_landmark(place):
            continue
        if matches_avoided_category(place, preferences):
            continue
        if open_now_required and is_open_now(place.opening_hours) is not True:
            continue
        if min_rating is not None:
            if place.rating is None or place.rating < min_rating:
                continue
        components = {
            "quality_score": quality_score(place),
            "tourist_relevance_score": tourist_relevance_score(place),
            "distance_score": distance_score(place.distance_meters, preferences.walking_preference),
            "open_now_score": open_now_score(place),
            "preference_match_score": preference_match_score(place, preferences),
            "travel_pace_match_score": travel_pace_match_score(place, preferences),
            "food_restriction_match_score": 1.0
            if matches_food_restriction(place, preferences)
            else 0.0,
            "popularity_score": popularity_score(place),
            "novelty_score": 0.5,
            "diversity_score": 0.5,
        }
        base = (
            components["quality_score"] * 0.28
            + components["tourist_relevance_score"] * 0.22
            + components["distance_score"] * 0.14
            + components["open_now_score"] * 0.10
            + components["preference_match_score"] * 0.14
            + components["popularity_score"] * 0.06
            + components["novelty_score"] * 0.03
            + components["diversity_score"] * 0.03
        )
        scored.append(RankedPlace(place=place, score=round(clamp(base), 4), components=components))

    scored.sort(key=lambda item: item.score, reverse=True)
    diversified: list[RankedPlace] = []
    seen_categories: set[str] = set()
    for item in scored:
        novelty = novelty_score(item.place, seen_categories)
        diversity = 0.9 if novelty > 0.5 else 0.35
        components = {**item.components, "novelty_score": novelty, "diversity_score": diversity}
        adjusted = (
            components["quality_score"] * 0.28
            + components["tourist_relevance_score"] * 0.22
            + components["distance_score"] * 0.14
            + components["open_now_score"] * 0.10
            + components["preference_match_score"] * 0.14
            + components["popularity_score"] * 0.06
            + components["novelty_score"] * 0.03
            + components["diversity_score"] * 0.03
        )
        ranked = RankedPlace(
            place=item.place,
            score=round(clamp(adjusted), 4),
            components=components,
        )
        diversified.append(ranked)
        if item.place.category_labels:
            seen_categories.add(item.place.category_labels[0])

    diversified.sort(key=lambda item: item.score, reverse=True)
    return diversified[:limit]
