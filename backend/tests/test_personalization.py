from app.modules.personalization.personalization_repository import (
    RECENT_CATEGORY_AFFINITIES_SQL,
)


def test_recent_category_affinity_uses_skip_as_negative_signal() -> None:
    sql = RECENT_CATEGORY_AFFINITIES_SQL.casefold()

    assert "when 'skip' then -3.0" in sql
    assert "'skip'" in sql
    assert "having sum(weight) > 0" in sql


def test_recent_category_affinity_bounds_duration_cast() -> None:
    sql = RECENT_CATEGORY_AFFINITIES_SQL.casefold()

    assert "char_length(e.metadata->>'duration_seconds') between 1 and 8" in sql
    assert "e.metadata->>'duration_seconds' ~" in sql
    assert "::numeric / 60.0" in sql


def test_recent_category_affinity_uses_bounded_rating_feedback() -> None:
    sql = RECENT_CATEGORY_AFFINITIES_SQL.casefold()

    assert "when 'rating_submitted' then" in sql
    assert "'rating_submitted'" in sql
    assert "char_length(e.metadata->>'rating') between 1 and 3" in sql
    assert "e.metadata->>'rating' ~" in sql
    assert "(e.metadata->>'rating')::numeric >= 4" in sql
    assert "(e.metadata->>'rating')::numeric <= 5" in sql
    assert "(e.metadata->>'rating')::numeric >= 1" in sql
    assert "(e.metadata->>'rating')::numeric <= 2" in sql
    assert "then 4.0" in sql
    assert "then -4.0" in sql


def test_recent_category_affinity_only_uses_approved_places() -> None:
    sql = RECENT_CATEGORY_AFFINITIES_SQL.casefold()

    assert "p.moderation_status = 'approved'" in sql
    assert "p.business_status is distinct from 'closed_permanently'" in sql
