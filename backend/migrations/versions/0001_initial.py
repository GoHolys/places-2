"""initial production schema

Revision ID: 0001_initial
Revises:
Create Date: 2026-06-09 00:00:00
"""
from collections.abc import Sequence

from alembic import op
import geoalchemy2
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


_PUBLIC_HOST_IPV4_PATTERN = (
    r"^(([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])\.){3}"
    r"([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])$"
)
_PUBLIC_HOST_DNS_PATTERN = (
    r"^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$"
)


def _public_external_url_host_constraint(field: str) -> str:
    host = (
        "regexp_replace("
        f"coalesce(substring(lower({field}) from '^https?://\\[([^\\]]+)\\]'), "
        f"substring(lower({field}) from '^https?://([^/:?#]+)')), "
        "'\\.$', "
        "''"
        ")"
    )
    private_ipv4_checks = (
        f"({host})::inet <<= inet '0.0.0.0/8' or "
        f"({host})::inet <<= inet '10.0.0.0/8' or "
        f"({host})::inet <<= inet '127.0.0.0/8' or "
        f"({host})::inet <<= inet '100.64.0.0/10' or "
        f"({host})::inet <<= inet '169.254.0.0/16' or "
        f"({host})::inet <<= inet '172.16.0.0/12' or "
        f"({host})::inet <<= inet '192.168.0.0/16' or "
        f"({host})::inet <<= inet '192.0.0.0/24' or "
        f"({host})::inet <<= inet '192.0.2.0/24' or "
        f"({host})::inet <<= inet '198.18.0.0/15' or "
        f"({host})::inet <<= inet '198.51.100.0/24' or "
        f"({host})::inet <<= inet '203.0.113.0/24' or "
        f"({host})::inet <<= inet '224.0.0.0/3'"
    )
    private_ipv6_checks = (
        f"({host})::inet <<= inet '::/128' or "
        f"({host})::inet <<= inet '::1/128' or "
        f"({host})::inet <<= inet '::ffff:0:0/96' or "
        f"({host})::inet <<= inet 'fc00::/7' or "
        f"({host})::inet <<= inet 'fe80::/10' or "
        f"({host})::inet <<= inet 'ff00::/8' or "
        f"({host})::inet <<= inet '2001:db8::/32'"
    )
    return (
        f"{field} is null or ("
        f"{host} is not null and "
        f"{host} <> 'localhost' and "
        f"{host} !~ '(^|\\.)localhost$' and "
        "case "
        f"when {host} ~ '{_PUBLIC_HOST_IPV4_PATTERN}' then "
        f"not ({private_ipv4_checks}) "
        f"when {host} ~ '^[0-9a-f:.]+$' and {host} ~ ':' then "
        f"not ({private_ipv6_checks}) "
        f"else {host} ~ '{_PUBLIC_HOST_DNS_PATTERN}' "
        "end"
        ")"
    )


def upgrade() -> None:
    op.execute("create extension if not exists postgis")

    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("email", sa.Text(), unique=True),
        sa.Column("password_hash", sa.Text()),
        sa.Column("display_name", sa.Text()),
        sa.Column("avatar_url", sa.Text()),
        sa.Column("auth_provider", sa.Text(), nullable=False),
        sa.Column("role", sa.Text(), nullable=False, server_default="user"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("role in ('user', 'admin')", name="users_role_ck"),
        sa.CheckConstraint(
            "auth_provider in ('email', 'guest', 'deleted')",
            name="users_auth_provider_ck",
        ),
        sa.CheckConstraint(
            "email is null or "
            "(char_length(email) <= 320 and email = lower(email) and "
            "email !~ '[[:space:]]' and "
            "email ~ '^[^@]+@[^@]+\\.[^@]+$')",
            name="users_email_format_ck",
        ),
        sa.CheckConstraint(
            "display_name is null or "
            "(char_length(display_name) between 1 and 120 and "
            "display_name !~ '^[[:space:]]|[[:space:]]$')",
            name="users_display_name_format_ck",
        ),
        sa.CheckConstraint(
            "avatar_url is null or "
            "(char_length(avatar_url) <= 2048 and "
            "avatar_url !~ '@' and "
            "avatar_url ~* '^https?://[^/@[:space:]?#][^@[:space:]]*$')",
            name="users_avatar_url_format_ck",
        ),
        sa.CheckConstraint(
            _public_external_url_host_constraint("avatar_url"),
            name="users_avatar_url_public_host_ck",
        ),
        sa.CheckConstraint(
            "password_hash is null or "
            "(char_length(password_hash) <= 512 and "
            "password_hash ~ '^\\$argon2(id|i|d)\\$' and "
            "password_hash !~ '[[:space:]]')",
            name="users_password_hash_format_ck",
        ),
        sa.CheckConstraint(
            "("
            "auth_provider = 'email' and email is not null and "
            "password_hash is not null and char_length(password_hash) > 0 and "
            "deleted_at is null"
            ") or ("
            "auth_provider = 'guest' and email is null and password_hash is null and "
            "deleted_at is null"
            ") or ("
            "auth_provider = 'deleted' and email is null and password_hash is null and "
            "display_name is null and avatar_url is null and role = 'user' and "
            "deleted_at is not null"
            ")",
            name="users_auth_state_ck",
        ),
    )

    op.create_table(
        "refresh_tokens",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.Text(), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "char_length(token_hash) = 64 and token_hash ~ '^[0-9a-f]{64}$'",
            name="refresh_tokens_token_hash_format_ck",
        ),
        sa.CheckConstraint(
            "expires_at > created_at",
            name="refresh_tokens_expiry_after_created_ck",
        ),
        sa.CheckConstraint(
            "revoked_at is null or revoked_at >= created_at",
            name="refresh_tokens_revoked_after_created_ck",
        ),
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])

    op.create_table(
        "user_preferences",
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id"),
            primary_key=True,
        ),
        sa.Column(
            "interests",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("budget_preference", sa.Text()),
        sa.Column("walking_preference", sa.Text()),
        sa.Column("travel_pace", sa.Text()),
        sa.Column("language_code", sa.Text(), nullable=False, server_default="en"),
        sa.Column(
            "accessibility_needs",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "avoided_categories",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "food_restrictions",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "budget_preference is null or "
            "budget_preference in ('free', 'budget', 'mid_range', 'premium')",
            name="user_preferences_budget_preference_ck",
        ),
        sa.CheckConstraint(
            "walking_preference is null or "
            "walking_preference in ('nearby_only', 'transit_ok', 'taxi_ok')",
            name="user_preferences_walking_preference_ck",
        ),
        sa.CheckConstraint(
            "travel_pace is null or travel_pace in ('quick_stop', 'half_day', 'full_day')",
            name="user_preferences_travel_pace_ck",
        ),
        sa.CheckConstraint(
            "char_length(language_code) >= 2 and char_length(language_code) <= 8",
            name="user_preferences_language_code_length_ck",
        ),
        sa.CheckConstraint(
            "language_code ~ '^[a-z]{2,3}(-[a-z0-9]{2,4})?$'",
            name="user_preferences_language_code_format_ck",
        ),
        sa.CheckConstraint(
            "case when jsonb_typeof(interests) = 'array' "
            "then jsonb_array_length(interests) <= 12 else false end",
            name="user_preferences_interests_json_array_ck",
        ),
        sa.CheckConstraint(
            "char_length(interests::text) <= 1000",
            name="user_preferences_interests_size_ck",
        ),
        sa.CheckConstraint(
            "jsonb_typeof(accessibility_needs) = 'object'",
            name="user_preferences_accessibility_needs_json_object_ck",
        ),
        sa.CheckConstraint(
            "char_length(accessibility_needs::text) <= 14000",
            name="user_preferences_accessibility_needs_size_ck",
        ),
        sa.CheckConstraint(
            "case when jsonb_typeof(avoided_categories) = 'array' "
            "then jsonb_array_length(avoided_categories) <= 50 else false end",
            name="user_preferences_avoided_categories_json_array_ck",
        ),
        sa.CheckConstraint(
            "char_length(avoided_categories::text) <= 5000",
            name="user_preferences_avoided_categories_size_ck",
        ),
        sa.CheckConstraint(
            "case when jsonb_typeof(food_restrictions) = 'array' "
            "then jsonb_array_length(food_restrictions) <= 30 else false end",
            name="user_preferences_food_restrictions_json_array_ck",
        ),
        sa.CheckConstraint(
            "char_length(food_restrictions::text) <= 3000",
            name="user_preferences_food_restrictions_size_ck",
        ),
    )

    op.create_table(
        "places",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("normalized_name", sa.Text(), nullable=False),
        sa.Column("provider_primary", sa.Text(), nullable=False),
        sa.Column("provider_place_id", sa.Text(), nullable=False),
        sa.Column(
            "location",
            geoalchemy2.types.Geography(geometry_type="POINT", srid=4326),
            nullable=False,
        ),
        sa.Column("address", sa.Text()),
        sa.Column("country_code", sa.String(length=2)),
        sa.Column("city", sa.Text()),
        sa.Column(
            "categories",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("rating", sa.Numeric()),
        sa.Column("review_count", sa.Integer()),
        sa.Column("price_level", sa.Text()),
        sa.Column("website_uri", sa.Text()),
        sa.Column("phone_number", sa.Text()),
        sa.Column("opening_hours", postgresql.JSONB()),
        sa.Column(
            "photos",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("business_status", sa.Text()),
        sa.Column("raw_provider_payload", postgresql.JSONB(), nullable=False),
        sa.Column("data_freshness_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("moderation_status", sa.Text(), nullable=False, server_default="approved"),
        sa.Column("tourist_quality_score", sa.Numeric()),
        sa.Column("safety_score", sa.Numeric()),
        sa.Column(
            "editorial_tags",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.UniqueConstraint(
            "provider_primary",
            "provider_place_id",
            name="places_provider_place_uq",
        ),
        sa.CheckConstraint(
            "provider_primary in ('google_places', 'foursquare', 'internal_curated')",
            name="places_provider_primary_ck",
        ),
        sa.CheckConstraint(
            "char_length(name) between 1 and 300 and "
            "name !~ '^[[:space:]]|[[:space:]]$'",
            name="places_name_format_ck",
        ),
        sa.CheckConstraint(
            "char_length(normalized_name) between 1 and 300 and "
            "normalized_name !~ '^[[:space:]]|[[:space:]]$'",
            name="places_normalized_name_format_ck",
        ),
        sa.CheckConstraint(
            "char_length(provider_place_id) between 1 and 500 and "
            "provider_place_id !~ '^[[:space:]]|[[:space:]]$'",
            name="places_provider_place_id_format_ck",
        ),
        sa.CheckConstraint(
            "country_code is null or country_code ~ '^[A-Z]{2}$'",
            name="places_country_code_format_ck",
        ),
        sa.CheckConstraint(
            "city is null or (char_length(city) <= 120 and "
            "city !~ '^[[:space:]]|[[:space:]]$')",
            name="places_city_format_ck",
        ),
        sa.CheckConstraint(
            "address is null or (char_length(address) <= 1000 and "
            "address !~ '^[[:space:]]|[[:space:]]$')",
            name="places_address_format_ck",
        ),
        sa.CheckConstraint(
            "moderation_status in ('approved', 'hidden', 'needs_review', 'pending')",
            name="places_moderation_status_ck",
        ),
        sa.CheckConstraint(
            "rating is null or (rating >= 0 and rating <= 5 and rating::text <> 'NaN')",
            name="places_rating_range_ck",
        ),
        sa.CheckConstraint(
            "review_count is null or review_count >= 0",
            name="places_review_count_nonnegative_ck",
        ),
        sa.CheckConstraint(
            "price_level is null or (char_length(price_level) between 1 and 80 and "
            "price_level !~ '^[[:space:]]|[[:space:]]$')",
            name="places_price_level_format_ck",
        ),
        sa.CheckConstraint(
            "business_status is null or (char_length(business_status) between 1 and 80 and "
            "business_status !~ '^[[:space:]]|[[:space:]]$')",
            name="places_business_status_format_ck",
        ),
        sa.CheckConstraint(
            "tourist_quality_score is null or "
            "(tourist_quality_score >= 0 and tourist_quality_score <= 1 and "
            "tourist_quality_score::text <> 'NaN')",
            name="places_tourist_quality_score_range_ck",
        ),
        sa.CheckConstraint(
            "safety_score is null or "
            "(safety_score >= 0 and safety_score <= 1 and safety_score::text <> 'NaN')",
            name="places_safety_score_range_ck",
        ),
        sa.CheckConstraint(
            "phone_number is null or ("
            "char_length(phone_number) <= 40 and "
            "phone_number ~ '^[+]?[0-9][0-9 .()-]*$' and "
            "char_length(regexp_replace(phone_number, '[^0-9]', '', 'g')) between 3 and 20"
            ")",
            name="places_phone_number_format_ck",
        ),
        sa.CheckConstraint(
            "website_uri is null or "
            "(char_length(website_uri) <= 2048 and "
            "website_uri !~ '@' and "
            "website_uri ~* '^https?://[^/@[:space:]?#][^@[:space:]]*$')",
            name="places_website_uri_format_ck",
        ),
        sa.CheckConstraint(
            _public_external_url_host_constraint("website_uri"),
            name="places_website_uri_public_host_ck",
        ),
        sa.CheckConstraint(
            "opening_hours is null or "
            "(jsonb_typeof(opening_hours) = 'object' and "
            "char_length(opening_hours::text) <= 8000)",
            name="places_opening_hours_object_size_ck",
        ),
        sa.CheckConstraint(
            "jsonb_typeof(categories) = 'array'",
            name="places_categories_json_array_ck",
        ),
        sa.CheckConstraint(
            "jsonb_array_length(categories) <= 50",
            name="places_categories_length_ck",
        ),
        sa.CheckConstraint(
            "char_length(categories::text) <= 5000",
            name="places_categories_size_ck",
        ),
        sa.CheckConstraint(
            "jsonb_typeof(photos) = 'array'",
            name="places_photos_json_array_ck",
        ),
        sa.CheckConstraint(
            "jsonb_array_length(photos) <= 20",
            name="places_photos_length_ck",
        ),
        sa.CheckConstraint(
            "char_length(photos::text) <= 24000",
            name="places_photos_size_ck",
        ),
        sa.CheckConstraint(
            "jsonb_typeof(raw_provider_payload) = 'object'",
            name="places_raw_provider_payload_object_ck",
        ),
        sa.CheckConstraint(
            "char_length(raw_provider_payload::text) <= 32000",
            name="places_raw_provider_payload_size_ck",
        ),
        sa.CheckConstraint(
            "jsonb_typeof(editorial_tags) = 'array'",
            name="places_editorial_tags_json_array_ck",
        ),
        sa.CheckConstraint(
            "jsonb_array_length(editorial_tags) <= 40",
            name="places_editorial_tags_length_ck",
        ),
        sa.CheckConstraint(
            "char_length(editorial_tags::text) <= 4000",
            name="places_editorial_tags_size_ck",
        ),
    )
    op.create_index("places_location_gix", "places", ["location"], postgresql_using="gist")
    op.create_index("places_city_idx", "places", ["city"])
    op.create_index("places_categories_gin", "places", ["categories"], postgresql_using="gin")
    op.create_index("places_rating_idx", "places", ["rating"])

    op.create_table(
        "place_enrichments",
        sa.Column(
            "place_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("places.id"),
            primary_key=True,
        ),
        sa.Column("summary", sa.Text()),
        sa.Column("tourist_appeal", sa.Text()),
        sa.Column(
            "best_for",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "practical_notes",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("estimated_visit_minutes", sa.Integer()),
        sa.Column("best_time_to_visit", sa.Text()),
        sa.Column("hidden_gem_score", sa.Numeric()),
        sa.Column("photo_spot_score", sa.Numeric()),
        sa.Column("family_friendly", sa.Boolean()),
        sa.Column("rainy_day_friendly", sa.Boolean()),
        sa.Column("accessibility_notes", sa.Text()),
        sa.Column("ai_model", sa.Text()),
        sa.Column("ai_confidence", sa.Text()),
        sa.Column(
            "source_fields_used",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("reviewed_by_admin", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "summary is null or (char_length(summary) between 1 and 420 and "
            "summary !~ '^[[:space:]]|[[:space:]]$')",
            name="place_enrichments_summary_format_ck",
        ),
        sa.CheckConstraint(
            "tourist_appeal is null or (char_length(tourist_appeal) between 1 and 700 and "
            "tourist_appeal !~ '^[[:space:]]|[[:space:]]$')",
            name="place_enrichments_tourist_appeal_format_ck",
        ),
        sa.CheckConstraint(
            "best_time_to_visit is null or "
            "(char_length(best_time_to_visit) between 1 and 160 and "
            "best_time_to_visit !~ '^[[:space:]]|[[:space:]]$')",
            name="place_enrichments_best_time_to_visit_format_ck",
        ),
        sa.CheckConstraint(
            "accessibility_notes is null or "
            "(char_length(accessibility_notes) between 1 and 1000 and "
            "accessibility_notes !~ '^[[:space:]]|[[:space:]]$')",
            name="place_enrichments_accessibility_notes_format_ck",
        ),
        sa.CheckConstraint(
            "ai_model is null or (char_length(ai_model) between 1 and 120 and "
            "ai_model !~ '[[:space:]]')",
            name="place_enrichments_ai_model_format_ck",
        ),
        sa.CheckConstraint(
            "estimated_visit_minutes is null or "
            "(estimated_visit_minutes >= 10 and estimated_visit_minutes <= 480)",
            name="place_enrichments_estimated_visit_minutes_range_ck",
        ),
        sa.CheckConstraint(
            "hidden_gem_score is null or "
            "(hidden_gem_score >= 0 and hidden_gem_score <= 1 and "
            "hidden_gem_score::text <> 'NaN')",
            name="place_enrichments_hidden_gem_score_range_ck",
        ),
        sa.CheckConstraint(
            "photo_spot_score is null or "
            "(photo_spot_score >= 0 and photo_spot_score <= 1 and "
            "photo_spot_score::text <> 'NaN')",
            name="place_enrichments_photo_spot_score_range_ck",
        ),
        sa.CheckConstraint(
            "ai_confidence is null or ai_confidence in ('high', 'medium', 'low')",
            name="place_enrichments_ai_confidence_ck",
        ),
        sa.CheckConstraint(
            "case when jsonb_typeof(best_for) = 'array' "
            "then jsonb_array_length(best_for) <= 12 else false end",
            name="place_enrichments_best_for_json_array_ck",
        ),
        sa.CheckConstraint(
            "char_length(best_for::text) <= 1200",
            name="place_enrichments_best_for_size_ck",
        ),
        sa.CheckConstraint(
            "case when jsonb_typeof(practical_notes) = 'array' "
            "then jsonb_array_length(practical_notes) <= 12 else false end",
            name="place_enrichments_practical_notes_json_array_ck",
        ),
        sa.CheckConstraint(
            "char_length(practical_notes::text) <= 3600",
            name="place_enrichments_practical_notes_size_ck",
        ),
        sa.CheckConstraint(
            "case when jsonb_typeof(source_fields_used) = 'array' "
            "then jsonb_array_length(source_fields_used) <= 16 and "
            "(ai_confidence is null or jsonb_array_length(source_fields_used) >= 1) "
            "else false end",
            name="place_enrichments_source_fields_used_json_array_ck",
        ),
        sa.CheckConstraint(
            "char_length(source_fields_used::text) <= 2400",
            name="place_enrichments_source_fields_used_size_ck",
        ),
    )

    op.create_table(
        "saved_places",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id"),
            nullable=False,
        ),
        sa.Column(
            "place_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("places.id"),
            nullable=False,
        ),
        sa.Column("collection_name", sa.Text(), nullable=False, server_default="want_to_visit"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "collection_name ~ '^[a-z0-9]+(_[a-z0-9]+)*$' "
            "and char_length(collection_name) <= 80",
            name="saved_places_collection_name_format_ck",
        ),
        sa.UniqueConstraint("user_id", "place_id", "collection_name", name="saved_places_uq"),
    )
    op.create_index("ix_saved_places_user_id", "saved_places", ["user_id"])
    op.create_index("ix_saved_places_place_id", "saved_places", ["place_id"])

    op.create_table(
        "user_place_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id")),
        sa.Column("anonymous_session_id", sa.Text()),
        sa.Column("place_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("places.id")),
        sa.Column("event_type", sa.Text(), nullable=False),
        sa.Column("latitude", sa.Numeric()),
        sa.Column("longitude", sa.Numeric()),
        sa.Column(
            "metadata",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "event_type in ("
            "'impression', "
            "'open_details', "
            "'save', "
            "'unsave', "
            "'directions_tap', "
            "'share', "
            "'skip', "
            "'report', "
            "'rating_submitted', "
            "'filter_selected', "
            "'location_permission_granted', "
            "'location_permission_denied', "
            "'location_unavailable', "
            "'manual_location_search', "
            "'route_directions_opened', "
            "'preference_onboarding_completed', "
            "'preference_onboarding_dismissed', "
            "'discovery_success', "
            "'discovery_failure', "
            "'place_detail_time_spent'"
            ")",
            name="user_place_events_event_type_ck",
        ),
        sa.CheckConstraint(
            "event_type not in ("
            "'filter_selected', "
            "'location_permission_granted', "
            "'location_permission_denied', "
            "'location_unavailable', "
            "'manual_location_search', "
            "'route_directions_opened', "
            "'preference_onboarding_completed', "
            "'preference_onboarding_dismissed', "
            "'discovery_success', "
            "'discovery_failure'"
            ") or place_id is null",
            name="user_place_events_global_event_place_id_null_ck",
        ),
        sa.CheckConstraint(
            "event_type not in ("
            "'filter_selected', "
            "'location_permission_granted', "
            "'location_permission_denied', "
            "'location_unavailable', "
            "'manual_location_search', "
            "'route_directions_opened', "
            "'preference_onboarding_completed', "
            "'preference_onboarding_dismissed', "
            "'discovery_success', "
            "'discovery_failure'"
            ") or (latitude is null and longitude is null)",
            name="user_place_events_global_event_coordinates_null_ck",
        ),
        sa.CheckConstraint(
            "event_type in ("
            "'filter_selected', "
            "'location_permission_granted', "
            "'location_permission_denied', "
            "'location_unavailable', "
            "'manual_location_search', "
            "'route_directions_opened', "
            "'preference_onboarding_completed', "
            "'preference_onboarding_dismissed', "
            "'discovery_success', "
            "'discovery_failure'"
            ") or place_id is not null",
            name="user_place_events_place_event_place_id_required_ck",
        ),
        sa.CheckConstraint(
            "anonymous_session_id is null or ("
            "char_length(anonymous_session_id) <= 120 and "
            "anonymous_session_id ~ '^[A-Za-z0-9._-]+$'"
            ")",
            name="user_place_events_anonymous_session_id_format_ck",
        ),
        sa.CheckConstraint(
            "latitude is null or "
            "(latitude >= -90 and latitude <= 90 and latitude::text <> 'NaN')",
            name="user_place_events_latitude_range_ck",
        ),
        sa.CheckConstraint(
            "longitude is null or "
            "(longitude >= -180 and longitude <= 180 and longitude::text <> 'NaN')",
            name="user_place_events_longitude_range_ck",
        ),
        sa.CheckConstraint(
            "(latitude is null and longitude is null) or "
            "(latitude is not null and longitude is not null)",
            name="user_place_events_coordinate_pair_ck",
        ),
        sa.CheckConstraint(
            "jsonb_typeof(metadata) = 'object'",
            name="user_place_events_metadata_json_object_ck",
        ),
        sa.CheckConstraint(
            "char_length(metadata::text) <= 12000",
            name="user_place_events_metadata_size_ck",
        ),
    )
    op.create_index("ix_user_place_events_user_id", "user_place_events", ["user_id"])
    op.create_index("ix_user_place_events_place_id", "user_place_events", ["place_id"])
    op.create_index(
        "ix_user_place_events_anonymous_session_id",
        "user_place_events",
        ["anonymous_session_id"],
    )
    op.create_index(
        "user_place_events_type_created_idx",
        "user_place_events",
        ["event_type", "created_at"],
    )
    op.create_index(
        "user_place_events_created_idx",
        "user_place_events",
        ["created_at"],
    )
    op.create_index(
        "user_place_events_user_type_created_idx",
        "user_place_events",
        ["user_id", "event_type", "created_at"],
    )
    op.create_index(
        "user_place_events_place_created_idx",
        "user_place_events",
        ["place_id", "created_at"],
    )
    op.create_index(
        "user_place_events_user_place_type_created_idx",
        "user_place_events",
        ["user_id", "place_id", "event_type", "created_at"],
    )
    op.create_index(
        "user_place_events_session_place_type_created_idx",
        "user_place_events",
        ["anonymous_session_id", "place_id", "event_type", "created_at"],
    )

    op.create_table(
        "place_trending_scores",
        sa.Column(
            "place_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("places.id"),
            primary_key=True,
        ),
        sa.Column("score_24h", sa.Numeric(), nullable=False, server_default="0"),
        sa.Column("score_7d", sa.Numeric(), nullable=False, server_default="0"),
        sa.Column("score_30d", sa.Numeric(), nullable=False, server_default="0"),
        sa.Column("computed_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "score_24h >= 0 and score_24h::text <> 'NaN'",
            name="place_trending_score_24h_nonnegative_ck",
        ),
        sa.CheckConstraint(
            "score_7d >= 0 and score_7d::text <> 'NaN'",
            name="place_trending_score_7d_nonnegative_ck",
        ),
        sa.CheckConstraint(
            "score_30d >= 0 and score_30d::text <> 'NaN'",
            name="place_trending_score_30d_nonnegative_ck",
        ),
    )

    op.create_table(
        "place_reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id")),
        sa.Column(
            "place_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("places.id"),
            nullable=False,
        ),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("status", sa.Text(), nullable=False, server_default="open"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "reason in ("
            "'wrong_hours', "
            "'closed', "
            "'wrong_location', "
            "'wrong_details', "
            "'unsafe_or_inappropriate', "
            "'duplicate', "
            "'other'"
            ")",
            name="place_reports_reason_ck",
        ),
        sa.CheckConstraint(
            "status in ('open', 'resolved', 'rejected')",
            name="place_reports_status_ck",
        ),
        sa.CheckConstraint(
            "description is null or "
            "(char_length(description) between 1 and 1000 and "
            "description !~ '^[[:space:]]|[[:space:]]$')",
            name="place_reports_description_format_ck",
        ),
        sa.CheckConstraint(
            "(status = 'open' and resolved_at is null) or "
            "(status in ('resolved', 'rejected') and resolved_at is not null)",
            name="place_reports_status_resolved_at_ck",
        ),
    )
    op.create_index("ix_place_reports_user_id", "place_reports", ["user_id"])
    op.create_index("ix_place_reports_place_id", "place_reports", ["place_id"])
    op.create_index("place_reports_status_created_idx", "place_reports", ["status", "created_at"])

    op.create_table(
        "audit_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id")),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("entity_type", sa.Text(), nullable=False),
        sa.Column("entity_id", postgresql.UUID(as_uuid=True)),
        sa.Column(
            "metadata",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("ip_address", sa.Text()),
        sa.Column("user_agent", sa.Text()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "char_length(action) between 1 and 120 and "
            "action ~ '^[a-z][a-z0-9_]*(\\.[a-z0-9_]+)*$'",
            name="audit_logs_action_format_ck",
        ),
        sa.CheckConstraint(
            "char_length(entity_type) between 1 and 80 and "
            "entity_type ~ '^[a-z][a-z0-9_]*$'",
            name="audit_logs_entity_type_format_ck",
        ),
        sa.CheckConstraint(
            "jsonb_typeof(metadata) = 'object'",
            name="audit_logs_metadata_json_object_ck",
        ),
        sa.CheckConstraint(
            "char_length(metadata::text) <= 12000",
            name="audit_logs_metadata_size_ck",
        ),
        sa.CheckConstraint(
            "ip_address is null or (char_length(ip_address) <= 45 and "
            "ip_address !~ '[[:space:]]' and "
            "host(ip_address::inet) = ip_address and "
            "masklen(ip_address::inet) in (32, 128))",
            name="audit_logs_ip_address_format_ck",
        ),
        sa.CheckConstraint(
            "user_agent is null or char_length(user_agent) <= 512",
            name="audit_logs_user_agent_length_ck",
        ),
    )
    op.create_index("ix_audit_logs_actor_user_id", "audit_logs", ["actor_user_id"])
    op.create_index("audit_logs_actor_created_idx", "audit_logs", ["actor_user_id", "created_at"])


def downgrade() -> None:
    op.drop_index("audit_logs_actor_created_idx", table_name="audit_logs")
    op.drop_index("ix_audit_logs_actor_user_id", table_name="audit_logs")
    op.drop_table("audit_logs")
    op.drop_index("place_reports_status_created_idx", table_name="place_reports")
    op.drop_index("ix_place_reports_place_id", table_name="place_reports")
    op.drop_index("ix_place_reports_user_id", table_name="place_reports")
    op.drop_table("place_reports")
    op.drop_table("place_trending_scores")
    op.drop_index(
        "user_place_events_session_place_type_created_idx",
        table_name="user_place_events",
    )
    op.drop_index(
        "user_place_events_user_place_type_created_idx",
        table_name="user_place_events",
    )
    op.drop_index("user_place_events_place_created_idx", table_name="user_place_events")
    op.drop_index("user_place_events_user_type_created_idx", table_name="user_place_events")
    op.drop_index("user_place_events_created_idx", table_name="user_place_events")
    op.drop_index("user_place_events_type_created_idx", table_name="user_place_events")
    op.drop_index("ix_user_place_events_anonymous_session_id", table_name="user_place_events")
    op.drop_index("ix_user_place_events_place_id", table_name="user_place_events")
    op.drop_index("ix_user_place_events_user_id", table_name="user_place_events")
    op.drop_table("user_place_events")
    op.drop_index("ix_saved_places_place_id", table_name="saved_places")
    op.drop_index("ix_saved_places_user_id", table_name="saved_places")
    op.drop_table("saved_places")
    op.drop_table("place_enrichments")
    op.drop_index("places_rating_idx", table_name="places")
    op.drop_index("places_categories_gin", table_name="places")
    op.drop_index("places_city_idx", table_name="places")
    op.drop_index("places_location_gix", table_name="places")
    op.drop_table("places")
    op.drop_table("user_preferences")
    op.drop_index("ix_refresh_tokens_user_id", table_name="refresh_tokens")
    op.drop_table("refresh_tokens")
    op.drop_table("users")
