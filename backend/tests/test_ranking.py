from datetime import UTC, datetime
from uuid import uuid4

from app.modules.discovery.discovery_explanations import recommendation_reason
from app.modules.discovery.discovery_ranking import (
    RankedPlace,
    RankingPreferences,
    matches_food_restriction,
    open_now_score,
    preference_match_score,
    provider_confidence_score,
    quality_score,
    rank_places,
    tourist_relevance_score,
    travel_pace_match_score,
)
from app.modules.places.places_repository import PlaceRecord


def place_record(
    *,
    name: str,
    distance_meters: int,
    categories: list[str],
    rating: float | None,
    review_count: int,
    open_now: bool | None,
    accessibility_notes: str | None = None,
    best_for: list[str] | None = None,
    editorial_tags: list[str] | None = None,
    opening_hours: dict[str, object] | None = None,
    business_status: str | None = "OPERATIONAL",
    hidden_gem_score: float | None = None,
    summary: str | None = "A factual summary.",
    tourist_appeal: str | None = "Appeal.",
    estimated_visit_minutes: int | None = 90,
    open_report_count: int = 0,
    provider_primary: str = "google_places",
    enrichment_reviewed_by_admin: bool = False,
) -> PlaceRecord:
    return PlaceRecord(
        place_id=uuid4(),
        provider_primary=provider_primary,
        provider_place_id=name,
        name=name,
        category_labels=categories,
        latitude=32.0,
        longitude=34.0,
        distance_meters=distance_meters,
        rating=rating,
        review_count=review_count,
        price_level=None,
        address=None,
        opening_hours=opening_hours
        if opening_hours is not None
        else ({"openNow": open_now} if open_now is not None else None),
        photos=[{"name": "places/place-ref/photos/photo"}],
        business_status=business_status,
        moderation_status="approved",
        data_freshness_at=datetime.now(UTC),
        summary=summary,
        tourist_appeal=tourist_appeal,
        best_for=best_for or [],
        best_time_to_visit=None,
        estimated_visit_minutes=estimated_visit_minutes,
        practical_notes=[],
        hidden_gem_score=hidden_gem_score,
        photo_spot_score=None,
        family_friendly=None,
        rainy_day_friendly=None,
        accessibility_notes=accessibility_notes,
        website_uri=None,
        phone_number=None,
        tourist_quality_score=None,
        safety_score=None,
        editorial_tags=editorial_tags or [],
        trending_score_7d=0.0,
        open_report_count=open_report_count,
        enrichment_reviewed_by_admin=enrichment_reviewed_by_admin,
    )


def test_ranking_does_not_put_closed_place_first_when_open_now_required() -> None:
    closed = place_record(
        name="Closed Excellent Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.9,
        review_count=10000,
        open_now=False,
    )
    open_place = place_record(
        name="Open Solid Museum",
        distance_meters=900,
        categories=["museum"],
        rating=4.4,
        review_count=500,
        open_now=True,
    )

    ranked = rank_places(
        [closed, open_place],
        preferences=RankingPreferences(
            interests=["museum"],
            budget_preference=None,
            walking_preference=None,
        ),
        open_now_required=True,
        min_rating=None,
        limit=5,
    )

    assert [item.place.name for item in ranked] == ["Open Solid Museum"]


def test_open_now_filter_requires_known_open_status() -> None:
    unknown_hours = place_record(
        name="Unknown Hours Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.8,
        review_count=1000,
        open_now=None,
    )
    open_place = place_record(
        name="Open Museum",
        distance_meters=900,
        categories=["museum"],
        rating=4.3,
        review_count=300,
        open_now=True,
    )

    ranked = rank_places(
        [unknown_hours, open_place],
        preferences=RankingPreferences(
            interests=["museum"],
            budget_preference=None,
            walking_preference=None,
        ),
        open_now_required=True,
        min_rating=None,
        limit=5,
    )

    assert [item.place.name for item in ranked] == ["Open Museum"]


def test_open_now_filter_excludes_temporarily_closed_places() -> None:
    temporarily_closed = place_record(
        name="Temporarily Closed Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.9,
        review_count=10000,
        open_now=True,
        business_status="CLOSED_TEMPORARILY",
    )
    open_place = place_record(
        name="Open Museum",
        distance_meters=900,
        categories=["museum"],
        rating=4.3,
        review_count=300,
        open_now=True,
    )

    ranked = rank_places(
        [temporarily_closed, open_place],
        preferences=RankingPreferences(
            interests=["museum"],
            budget_preference=None,
            walking_preference=None,
        ),
        open_now_required=True,
        min_rating=None,
        limit=5,
    )

    assert [item.place.name for item in ranked] == ["Open Museum"]


def test_open_now_score_strongly_downgrades_temporarily_closed_places() -> None:
    temporarily_closed = place_record(
        name="Temporarily Closed Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.9,
        review_count=10000,
        open_now=True,
        business_status="CLOSED_TEMPORARILY",
    )
    open_place = place_record(
        name="Open Museum",
        distance_meters=900,
        categories=["museum"],
        rating=4.3,
        review_count=300,
        open_now=True,
    )

    assert open_now_score(temporarily_closed) < open_now_score(open_place)


def test_open_now_score_penalizes_places_closing_soon() -> None:
    closing_soon = place_record(
        name="Closing Soon Museum",
        distance_meters=300,
        categories=["museum"],
        rating=4.5,
        review_count=1000,
        open_now=True,
        opening_hours={
            "openNow": True,
            "weekdayDescriptions": ["Monday: 10:00 AM - 6:00 PM"],
        },
    )
    open_later = place_record(
        name="Open Later Museum",
        distance_meters=300,
        categories=["museum"],
        rating=4.5,
        review_count=1000,
        open_now=True,
        opening_hours={
            "openNow": True,
            "weekdayDescriptions": ["Monday: 10:00 AM - 11:00 PM"],
        },
    )
    monday_late_afternoon = datetime(2026, 6, 8, 17, 15, tzinfo=UTC)

    assert open_now_score(closing_soon, now=monday_late_afternoon) < open_now_score(
        open_later,
        now=monday_late_afternoon,
    )


def test_open_now_score_does_not_penalize_twenty_four_hour_places() -> None:
    open_all_day = place_record(
        name="All Day Viewpoint",
        distance_meters=300,
        categories=["tourist_attraction"],
        rating=4.5,
        review_count=1000,
        open_now=True,
        opening_hours={
            "openNow": True,
            "weekdayDescriptions": ["Monday: Open 24 hours"],
        },
    )
    late_monday = datetime(2026, 6, 8, 23, 30, tzinfo=UTC)

    assert open_now_score(open_all_day, now=late_monday) == 1.0


def test_open_now_score_favors_places_opening_soon_over_much_later() -> None:
    opening_soon = place_record(
        name="Opening Soon Gallery",
        distance_meters=300,
        categories=["art_gallery"],
        rating=4.5,
        review_count=1000,
        open_now=False,
        opening_hours={
            "openNow": False,
            "weekdayDescriptions": ["Monday: 7:00 PM - 11:00 PM"],
        },
    )
    opening_later = place_record(
        name="Opening Later Gallery",
        distance_meters=300,
        categories=["art_gallery"],
        rating=4.5,
        review_count=1000,
        open_now=False,
        opening_hours={
            "openNow": False,
            "weekdayDescriptions": ["Tuesday: 10:00 AM - 6:00 PM"],
        },
    )
    monday_evening = datetime(2026, 6, 8, 17, 30, tzinfo=UTC)

    assert open_now_score(opening_soon, now=monday_evening) > open_now_score(
        opening_later,
        now=monday_evening,
    )


def test_min_rating_filter_excludes_unrated_places() -> None:
    unrated = place_record(
        name="Unrated Gallery",
        distance_meters=100,
        categories=["art_gallery"],
        rating=None,
        review_count=0,
        open_now=True,
    )
    rated = place_record(
        name="Rated Gallery",
        distance_meters=300,
        categories=["art_gallery"],
        rating=4.6,
        review_count=400,
        open_now=True,
    )

    ranked = rank_places(
        [unrated, rated],
        preferences=RankingPreferences(
            interests=["art_gallery"],
            budget_preference=None,
            walking_preference=None,
        ),
        open_now_required=False,
        min_rating=4.5,
        limit=5,
    )

    assert [item.place.name for item in ranked] == ["Rated Gallery"]


def test_ranking_excludes_established_low_rated_non_landmarks() -> None:
    low_rated_restaurant = place_record(
        name="Low Rated Restaurant",
        distance_meters=100,
        categories=["restaurant"],
        rating=2.8,
        review_count=200,
        open_now=True,
    )
    reliable_cafe = place_record(
        name="Reliable Cafe",
        distance_meters=300,
        categories=["cafe"],
        rating=4.2,
        review_count=80,
        open_now=True,
    )

    ranked = rank_places(
        [low_rated_restaurant, reliable_cafe],
        preferences=RankingPreferences(
            interests=["food"],
            budget_preference=None,
            walking_preference=None,
        ),
        open_now_required=False,
        min_rating=None,
        limit=5,
    )

    assert [item.place.name for item in ranked] == ["Reliable Cafe"]


def test_ranking_keeps_low_rated_landmarks_and_hidden_gems() -> None:
    landmark = place_record(
        name="Important Landmark",
        distance_meters=100,
        categories=["historical_landmark"],
        rating=2.9,
        review_count=200,
        open_now=True,
    )
    hidden_gem = place_record(
        name="Rough Hidden Gem",
        distance_meters=300,
        categories=["cafe"],
        rating=2.9,
        review_count=60,
        open_now=True,
        hidden_gem_score=0.8,
    )

    ranked = rank_places(
        [landmark, hidden_gem],
        preferences=RankingPreferences(
            interests=[],
            budget_preference=None,
            walking_preference=None,
        ),
        open_now_required=False,
        min_rating=None,
        limit=5,
    )

    assert {item.place.name for item in ranked} == {"Important Landmark", "Rough Hidden Gem"}


def test_quality_score_downgrades_few_reviews_unless_hidden_gem() -> None:
    thinly_reviewed = place_record(
        name="Thinly Reviewed Cafe",
        distance_meters=100,
        categories=["cafe"],
        rating=4.6,
        review_count=3,
        open_now=True,
    )
    hidden_gem = place_record(
        name="Thinly Reviewed Hidden Gem",
        distance_meters=100,
        categories=["cafe"],
        rating=4.6,
        review_count=3,
        open_now=True,
        hidden_gem_score=0.8,
    )

    assert quality_score(thinly_reviewed) < quality_score(hidden_gem)


def test_quality_score_downgrades_open_report_signals_before_review() -> None:
    clean = place_record(
        name="Clean Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.6,
        review_count=300,
        open_now=True,
    )
    reported_once = place_record(
        name="Reported Once Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.6,
        review_count=300,
        open_now=True,
        open_report_count=1,
    )
    repeatedly_reported = place_record(
        name="Repeatedly Reported Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.6,
        review_count=300,
        open_now=True,
        open_report_count=10,
    )

    clean_score = quality_score(clean)
    reported_once_score = quality_score(reported_once)
    repeatedly_reported_score = quality_score(repeatedly_reported)

    assert reported_once_score < clean_score
    assert repeatedly_reported_score < reported_once_score
    assert round(clean_score - repeatedly_reported_score, 2) == 0.18


def test_quality_score_uses_provider_confidence_and_admin_review() -> None:
    google_backed = place_record(
        name="Google Backed Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.4,
        review_count=200,
        open_now=True,
        provider_primary="google_places",
    )
    internal_curated = place_record(
        name="Internal Curated Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.4,
        review_count=200,
        open_now=True,
        provider_primary="internal_curated",
    )
    admin_reviewed = place_record(
        name="Admin Reviewed Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.4,
        review_count=200,
        open_now=True,
        provider_primary="google_places",
        enrichment_reviewed_by_admin=True,
    )

    assert provider_confidence_score(google_backed) > provider_confidence_score(
        internal_curated,
    )
    assert quality_score(google_backed) > quality_score(internal_curated)
    assert quality_score(admin_reviewed) > quality_score(google_backed)


def test_tourist_relevance_downgrades_generic_uncurated_places() -> None:
    generic = place_record(
        name="Generic Bank",
        distance_meters=100,
        categories=["bank"],
        rating=4.6,
        review_count=300,
        open_now=True,
        summary=None,
        tourist_appeal=None,
    )
    museum = place_record(
        name="Museum",
        distance_meters=100,
        categories=["museum"],
        rating=4.6,
        review_count=300,
        open_now=True,
        summary=None,
        tourist_appeal=None,
    )
    curated = place_record(
        name="Curated Market",
        distance_meters=100,
        categories=["bank"],
        rating=4.6,
        review_count=300,
        open_now=True,
        editorial_tags=["hidden_gems"],
        summary=None,
        tourist_appeal=None,
    )

    assert tourist_relevance_score(generic) < tourist_relevance_score(museum)
    assert tourist_relevance_score(generic) < tourist_relevance_score(curated)


def test_far_place_does_not_dominate_near_high_quality_choice() -> None:
    near = place_record(
        name="Nearby Museum",
        distance_meters=350,
        categories=["museum"],
        rating=4.6,
        review_count=2500,
        open_now=True,
    )
    far = place_record(
        name="Far Restaurant",
        distance_meters=7000,
        categories=["restaurant"],
        rating=4.8,
        review_count=7000,
        open_now=True,
    )

    ranked = rank_places(
        [far, near],
        preferences=RankingPreferences(
            interests=["museum"],
            budget_preference=None,
            walking_preference="nearby_only",
        ),
        open_now_required=False,
        min_rating=None,
        limit=2,
    )

    assert ranked[0].place.name == "Nearby Museum"


def test_implicit_preference_adds_small_category_boost() -> None:
    restaurant = place_record(
        name="Recent Interest Restaurant",
        distance_meters=500,
        categories=["restaurant"],
        rating=4.5,
        review_count=1000,
        open_now=True,
    )
    museum = place_record(
        name="Museum",
        distance_meters=500,
        categories=["museum"],
        rating=4.5,
        review_count=1000,
        open_now=True,
    )
    preferences = RankingPreferences(
        interests=[],
        budget_preference=None,
        walking_preference=None,
        implicit_interests=["restaurant"],
    )

    assert preference_match_score(restaurant, preferences) > preference_match_score(
        museum,
        preferences,
    )


def test_avoided_categories_exclude_matching_places() -> None:
    nightlife = place_record(
        name="Night Club",
        distance_meters=200,
        categories=["nightlife"],
        rating=4.7,
        review_count=1200,
        open_now=True,
    )
    museum = place_record(
        name="Museum",
        distance_meters=300,
        categories=["museum"],
        rating=4.5,
        review_count=1000,
        open_now=True,
    )

    ranked = rank_places(
        [nightlife, museum],
        preferences=RankingPreferences(
            interests=[],
            budget_preference=None,
            walking_preference=None,
            avoided_categories=["Nightlife"],
        ),
        open_now_required=False,
        min_rating=None,
        limit=5,
    )

    assert [item.place.name for item in ranked] == ["Museum"]


def test_accessibility_notes_boost_matching_user_preferences() -> None:
    documented = place_record(
        name="Documented Museum",
        distance_meters=500,
        categories=["museum"],
        rating=4.5,
        review_count=1000,
        open_now=True,
        accessibility_notes="Step-free entrance and accessible restrooms.",
    )
    undocumented = place_record(
        name="Undocumented Museum",
        distance_meters=500,
        categories=["museum"],
        rating=4.5,
        review_count=1000,
        open_now=True,
    )
    preferences = RankingPreferences(
        interests=[],
        budget_preference=None,
        walking_preference=None,
        accessibility_needs={"mobility": "Step-free routes."},
    )

    assert preference_match_score(documented, preferences) > preference_match_score(
        undocumented,
        preferences,
    )


def test_food_restrictions_boost_explicit_metadata_matches() -> None:
    kosher = place_record(
        name="Documented Kosher Restaurant",
        distance_meters=500,
        categories=["restaurant"],
        rating=4.5,
        review_count=1000,
        open_now=True,
        editorial_tags=["kosher"],
    )
    unspecified = place_record(
        name="Unspecified Restaurant",
        distance_meters=500,
        categories=["restaurant"],
        rating=4.5,
        review_count=1000,
        open_now=True,
    )
    preferences = RankingPreferences(
        interests=[],
        budget_preference=None,
        walking_preference=None,
        food_restrictions=["kosher"],
    )

    assert preference_match_score(kosher, preferences) > preference_match_score(
        unspecified,
        preferences,
    )


def test_travel_pace_boosts_matching_visit_duration() -> None:
    quick_stop = place_record(
        name="Quick Stop Gallery",
        distance_meters=500,
        categories=["museum"],
        rating=4.5,
        review_count=1000,
        open_now=True,
        estimated_visit_minutes=45,
    )
    long_stop = place_record(
        name="Long Visit Museum",
        distance_meters=500,
        categories=["museum"],
        rating=4.5,
        review_count=1000,
        open_now=True,
        estimated_visit_minutes=180,
    )
    preferences = RankingPreferences(
        interests=[],
        budget_preference=None,
        walking_preference=None,
        travel_pace="quick_stop",
    )

    assert travel_pace_match_score(quick_stop, preferences) == 1.0
    assert travel_pace_match_score(long_stop, preferences) == 0.0
    assert preference_match_score(quick_stop, preferences) > preference_match_score(
        long_stop,
        preferences,
    )

    ranked = rank_places(
        [long_stop, quick_stop],
        preferences=preferences,
        open_now_required=False,
        min_rating=None,
        limit=2,
    )

    assert ranked[0].place.name == "Quick Stop Gallery"
    assert ranked[0].components["travel_pace_match_score"] == 1.0
    assert ranked[1].components["travel_pace_match_score"] == 0.0


def test_food_restrictions_do_not_filter_unknown_places() -> None:
    kosher = place_record(
        name="Documented Kosher Restaurant",
        distance_meters=500,
        categories=["restaurant"],
        rating=4.5,
        review_count=1000,
        open_now=True,
        editorial_tags=["kosher"],
    )
    unspecified = place_record(
        name="Unspecified Restaurant",
        distance_meters=500,
        categories=["restaurant"],
        rating=4.5,
        review_count=1000,
        open_now=True,
    )

    ranked = rank_places(
        [unspecified, kosher],
        preferences=RankingPreferences(
            interests=[],
            budget_preference=None,
            walking_preference=None,
            food_restrictions=["kosher"],
        ),
        open_now_required=False,
        min_rating=None,
        limit=5,
    )

    assert [item.place.name for item in ranked] == [
        "Documented Kosher Restaurant",
        "Unspecified Restaurant",
    ]
    assert ranked[0].components["food_restriction_match_score"] == 1.0
    assert ranked[1].components["food_restriction_match_score"] == 0.0


def test_food_restriction_aliases_match_safe_metadata() -> None:
    plant_based = place_record(
        name="Plant Based Cafe",
        distance_meters=500,
        categories=["restaurant"],
        rating=4.5,
        review_count=1000,
        open_now=True,
        best_for=["plant_based"],
    )
    preferences = RankingPreferences(
        interests=[],
        budget_preference=None,
        walking_preference=None,
        food_restrictions=["vegan"],
    )

    assert matches_food_restriction(plant_based, preferences) is True


def test_recommendation_reason_uses_food_restrictions_separately() -> None:
    vegan = place_record(
        name="Plant Based Cafe",
        distance_meters=1200,
        categories=["restaurant"],
        rating=4.0,
        review_count=1000,
        open_now=None,
        best_for=["plant_based"],
    )
    ranked = RankedPlace(
        place=vegan,
        score=0.7,
        components={"food_restriction_match_score": 1.0},
    )

    without_food_preference = recommendation_reason(
        ranked,
        interests=["vegan"],
        food_restrictions=[],
    )
    with_food_preference = recommendation_reason(
        ranked,
        interests=[],
        food_restrictions=["vegan"],
    )

    assert "fits your vegan preference" not in without_food_preference.casefold()
    assert "fits your vegan preference" in with_food_preference.casefold()


def test_recommendation_reason_explains_matching_travel_pace() -> None:
    quick_stop = place_record(
        name="Quick Stop Gallery",
        distance_meters=1200,
        categories=["museum"],
        rating=4.0,
        review_count=1000,
        open_now=None,
        estimated_visit_minutes=45,
    )
    ranked = RankedPlace(
        place=quick_stop,
        score=0.7,
        components={"travel_pace_match_score": 1.0},
    )

    without_pace_preference = recommendation_reason(
        ranked,
        interests=[],
        travel_pace=None,
    )
    with_pace_preference = recommendation_reason(
        ranked,
        interests=[],
        travel_pace="quick_stop",
    )

    assert "fits your quick stop pace" not in without_pace_preference.casefold()
    assert "fits your quick stop pace" in with_pace_preference.casefold()
