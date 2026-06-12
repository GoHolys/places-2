from app.jobs.compute_trending import (
    COMPUTE_TRENDING_SCORES_SQL,
    DEFAULT_TRENDING_EVENT_WEIGHT,
    RESET_STALE_TRENDING_SCORES_SQL,
    TRENDING_ACTIVITY_WINDOW_DAYS,
    TRENDING_PER_ACTOR_EVENT_HOURLY_CAP,
    trending_event_weight,
)


def test_trending_event_weight_prioritizes_high_intent_events() -> None:
    assert trending_event_weight("save") > trending_event_weight("open_details")
    assert trending_event_weight("directions_tap") > trending_event_weight("share")
    assert trending_event_weight("rating_submitted") == trending_event_weight("share")


def test_trending_event_weight_ignores_passive_events_by_default() -> None:
    assert trending_event_weight("impression") == DEFAULT_TRENDING_EVENT_WEIGHT
    assert DEFAULT_TRENDING_EVENT_WEIGHT == 0


def test_trending_caps_repeated_actor_events_per_hour() -> None:
    assert TRENDING_PER_ACTOR_EVENT_HOURLY_CAP == 3


def test_trending_scores_use_recent_activity_window() -> None:
    assert TRENDING_ACTIVITY_WINDOW_DAYS == 30


def test_trending_scores_only_count_approved_places() -> None:
    compute_sql = COMPUTE_TRENDING_SCORES_SQL.casefold()
    reset_sql = RESET_STALE_TRENDING_SCORES_SQL.casefold()

    assert "join places p on p.id = capped_events.place_id" in compute_sql
    assert "p.moderation_status = 'approved'" in compute_sql
    assert "p.business_status is distinct from 'closed_permanently'" in compute_sql
    assert "p.moderation_status = 'approved'" in reset_sql
    assert "p.business_status is distinct from 'closed_permanently'" in reset_sql


def test_trending_scores_only_count_high_intent_events() -> None:
    compute_sql = COMPUTE_TRENDING_SCORES_SQL.casefold()
    reset_sql = RESET_STALE_TRENDING_SCORES_SQL.casefold()

    for event_type in ["save", "directions_tap", "open_details", "share", "rating_submitted"]:
        assert f"'{event_type}'" in compute_sql
        assert f"'{event_type}'" in reset_sql
    assert "metadata->>'rating'" in compute_sql
    assert "events.metadata->>'rating'" in reset_sql
    assert "::numeric >= 4" in compute_sql
    assert "::numeric >= 4" in reset_sql
    for event_type in ["skip", "unsave", "report", "filter_selected"]:
        assert f"'{event_type}'" not in compute_sql
        assert f"'{event_type}'" not in reset_sql
