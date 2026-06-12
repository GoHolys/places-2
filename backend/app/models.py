from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4

from geoalchemy2 import Geography
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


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


class UserRole(StrEnum):
    user = "user"
    admin = "admin"


class ModerationStatus(StrEnum):
    approved = "approved"
    hidden = "hidden"
    needs_review = "needs_review"
    pending = "pending"


class ReportStatus(StrEnum):
    open = "open"
    resolved = "resolved"
    rejected = "rejected"


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role in ('user', 'admin')", name="users_role_ck"),
        CheckConstraint(
            "auth_provider in ('email', 'guest', 'deleted')",
            name="users_auth_provider_ck",
        ),
        CheckConstraint(
            "email is null or "
            "(char_length(email) <= 320 and email = lower(email) and "
            "email !~ '[[:space:]]' and "
            "email ~ '^[^@]+@[^@]+\\.[^@]+$')",
            name="users_email_format_ck",
        ),
        CheckConstraint(
            "display_name is null or "
            "(char_length(display_name) between 1 and 120 and "
            "display_name !~ '^[[:space:]]|[[:space:]]$')",
            name="users_display_name_format_ck",
        ),
        CheckConstraint(
            "avatar_url is null or "
            "(char_length(avatar_url) <= 2048 and "
            "avatar_url !~ '@' and "
            "avatar_url ~* '^https?://[^/@[:space:]?#][^@[:space:]]*$')",
            name="users_avatar_url_format_ck",
        ),
        CheckConstraint(
            _public_external_url_host_constraint("avatar_url"),
            name="users_avatar_url_public_host_ck",
        ),
        CheckConstraint(
            "password_hash is null or "
            "(char_length(password_hash) <= 512 and "
            "password_hash ~ '^\\$argon2(id|i|d)\\$' and "
            "password_hash !~ '[[:space:]]')",
            name="users_password_hash_format_ck",
        ),
        CheckConstraint(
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

    id: Mapped[UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True, default=uuid4)
    email: Mapped[str | None] = mapped_column(Text, unique=True)
    password_hash: Mapped[str | None] = mapped_column(Text)
    display_name: Mapped[str | None] = mapped_column(Text)
    avatar_url: Mapped[str | None] = mapped_column(Text)
    auth_provider: Mapped[str] = mapped_column(Text, nullable=False)
    role: Mapped[str] = mapped_column(Text, nullable=False, default=UserRole.user.value)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    preferences: Mapped["UserPreferences | None"] = relationship(back_populates="user")


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"
    __table_args__ = (
        CheckConstraint(
            "char_length(token_hash) = 64 and token_hash ~ '^[0-9a-f]{64}$'",
            name="refresh_tokens_token_hash_format_ck",
        ),
        CheckConstraint(
            "expires_at > created_at",
            name="refresh_tokens_expiry_after_created_ck",
        ),
        CheckConstraint(
            "revoked_at is null or revoked_at >= created_at",
            name="refresh_tokens_revoked_after_created_ck",
        ),
    )

    id: Mapped[UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class UserPreferences(Base):
    __tablename__ = "user_preferences"
    __table_args__ = (
        CheckConstraint(
            "budget_preference is null or "
            "budget_preference in ('free', 'budget', 'mid_range', 'premium')",
            name="user_preferences_budget_preference_ck",
        ),
        CheckConstraint(
            "walking_preference is null or "
            "walking_preference in ('nearby_only', 'transit_ok', 'taxi_ok')",
            name="user_preferences_walking_preference_ck",
        ),
        CheckConstraint(
            "travel_pace is null or travel_pace in ('quick_stop', 'half_day', 'full_day')",
            name="user_preferences_travel_pace_ck",
        ),
        CheckConstraint(
            "char_length(language_code) >= 2 and char_length(language_code) <= 8",
            name="user_preferences_language_code_length_ck",
        ),
        CheckConstraint(
            "language_code ~ '^[a-z]{2,3}(-[a-z0-9]{2,4})?$'",
            name="user_preferences_language_code_format_ck",
        ),
        CheckConstraint(
            "case when jsonb_typeof(interests) = 'array' "
            "then jsonb_array_length(interests) <= 12 else false end",
            name="user_preferences_interests_json_array_ck",
        ),
        CheckConstraint(
            "char_length(interests::text) <= 1000",
            name="user_preferences_interests_size_ck",
        ),
        CheckConstraint(
            "jsonb_typeof(accessibility_needs) = 'object'",
            name="user_preferences_accessibility_needs_json_object_ck",
        ),
        CheckConstraint(
            "char_length(accessibility_needs::text) <= 14000",
            name="user_preferences_accessibility_needs_size_ck",
        ),
        CheckConstraint(
            "case when jsonb_typeof(avoided_categories) = 'array' "
            "then jsonb_array_length(avoided_categories) <= 50 else false end",
            name="user_preferences_avoided_categories_json_array_ck",
        ),
        CheckConstraint(
            "char_length(avoided_categories::text) <= 5000",
            name="user_preferences_avoided_categories_size_ck",
        ),
        CheckConstraint(
            "case when jsonb_typeof(food_restrictions) = 'array' "
            "then jsonb_array_length(food_restrictions) <= 30 else false end",
            name="user_preferences_food_restrictions_json_array_ck",
        ),
        CheckConstraint(
            "char_length(food_restrictions::text) <= 3000",
            name="user_preferences_food_restrictions_size_ck",
        ),
    )

    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    interests: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    budget_preference: Mapped[str | None] = mapped_column(Text)
    walking_preference: Mapped[str | None] = mapped_column(Text)
    travel_pace: Mapped[str | None] = mapped_column(Text)
    language_code: Mapped[str] = mapped_column(Text, nullable=False, default="en")
    accessibility_needs: Mapped[dict[str, str]] = mapped_column(JSONB, nullable=False, default=dict)
    avoided_categories: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    food_restrictions: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    user: Mapped[User] = relationship(back_populates="preferences")


class Place(Base):
    __tablename__ = "places"
    __table_args__ = (
        UniqueConstraint("provider_primary", "provider_place_id", name="places_provider_place_uq"),
        CheckConstraint(
            "provider_primary in ('google_places', 'foursquare', 'internal_curated')",
            name="places_provider_primary_ck",
        ),
        CheckConstraint(
            "char_length(name) between 1 and 300 and "
            "name !~ '^[[:space:]]|[[:space:]]$'",
            name="places_name_format_ck",
        ),
        CheckConstraint(
            "char_length(normalized_name) between 1 and 300 and "
            "normalized_name !~ '^[[:space:]]|[[:space:]]$'",
            name="places_normalized_name_format_ck",
        ),
        CheckConstraint(
            "char_length(provider_place_id) between 1 and 500 and "
            "provider_place_id !~ '^[[:space:]]|[[:space:]]$'",
            name="places_provider_place_id_format_ck",
        ),
        CheckConstraint(
            "country_code is null or country_code ~ '^[A-Z]{2}$'",
            name="places_country_code_format_ck",
        ),
        CheckConstraint(
            "city is null or (char_length(city) <= 120 and "
            "city !~ '^[[:space:]]|[[:space:]]$')",
            name="places_city_format_ck",
        ),
        CheckConstraint(
            "address is null or (char_length(address) <= 1000 and "
            "address !~ '^[[:space:]]|[[:space:]]$')",
            name="places_address_format_ck",
        ),
        CheckConstraint(
            "moderation_status in ('approved', 'hidden', 'needs_review', 'pending')",
            name="places_moderation_status_ck",
        ),
        CheckConstraint(
            "rating is null or (rating >= 0 and rating <= 5 and rating::text <> 'NaN')",
            name="places_rating_range_ck",
        ),
        CheckConstraint(
            "review_count is null or review_count >= 0",
            name="places_review_count_nonnegative_ck",
        ),
        CheckConstraint(
            "price_level is null or (char_length(price_level) between 1 and 80 and "
            "price_level !~ '^[[:space:]]|[[:space:]]$')",
            name="places_price_level_format_ck",
        ),
        CheckConstraint(
            "business_status is null or (char_length(business_status) between 1 and 80 and "
            "business_status !~ '^[[:space:]]|[[:space:]]$')",
            name="places_business_status_format_ck",
        ),
        CheckConstraint(
            "tourist_quality_score is null or "
            "(tourist_quality_score >= 0 and tourist_quality_score <= 1 and "
            "tourist_quality_score::text <> 'NaN')",
            name="places_tourist_quality_score_range_ck",
        ),
        CheckConstraint(
            "safety_score is null or "
            "(safety_score >= 0 and safety_score <= 1 and safety_score::text <> 'NaN')",
            name="places_safety_score_range_ck",
        ),
        CheckConstraint(
            "phone_number is null or ("
            "char_length(phone_number) <= 40 and "
            "phone_number ~ '^[+]?[0-9][0-9 .()-]*$' and "
            "char_length(regexp_replace(phone_number, '[^0-9]', '', 'g')) between 3 and 20"
            ")",
            name="places_phone_number_format_ck",
        ),
        CheckConstraint(
            "website_uri is null or "
            "(char_length(website_uri) <= 2048 and "
            "website_uri !~ '@' and "
            "website_uri ~* '^https?://[^/@[:space:]?#][^@[:space:]]*$')",
            name="places_website_uri_format_ck",
        ),
        CheckConstraint(
            _public_external_url_host_constraint("website_uri"),
            name="places_website_uri_public_host_ck",
        ),
        CheckConstraint(
            "opening_hours is null or "
            "(jsonb_typeof(opening_hours) = 'object' and "
            "char_length(opening_hours::text) <= 8000)",
            name="places_opening_hours_object_size_ck",
        ),
        CheckConstraint(
            "jsonb_typeof(categories) = 'array'",
            name="places_categories_json_array_ck",
        ),
        CheckConstraint(
            "jsonb_array_length(categories) <= 50",
            name="places_categories_length_ck",
        ),
        CheckConstraint(
            "char_length(categories::text) <= 5000",
            name="places_categories_size_ck",
        ),
        CheckConstraint(
            "jsonb_typeof(photos) = 'array'",
            name="places_photos_json_array_ck",
        ),
        CheckConstraint(
            "jsonb_array_length(photos) <= 20",
            name="places_photos_length_ck",
        ),
        CheckConstraint(
            "char_length(photos::text) <= 24000",
            name="places_photos_size_ck",
        ),
        CheckConstraint(
            "jsonb_typeof(raw_provider_payload) = 'object'",
            name="places_raw_provider_payload_object_ck",
        ),
        CheckConstraint(
            "char_length(raw_provider_payload::text) <= 32000",
            name="places_raw_provider_payload_size_ck",
        ),
        CheckConstraint(
            "jsonb_typeof(editorial_tags) = 'array'",
            name="places_editorial_tags_json_array_ck",
        ),
        CheckConstraint(
            "jsonb_array_length(editorial_tags) <= 40",
            name="places_editorial_tags_length_ck",
        ),
        CheckConstraint(
            "char_length(editorial_tags::text) <= 4000",
            name="places_editorial_tags_size_ck",
        ),
        Index("places_location_gix", "location", postgresql_using="gist"),
        Index("places_city_idx", "city"),
        Index("places_categories_gin", "categories", postgresql_using="gin"),
        Index("places_rating_idx", "rating"),
    )

    id: Mapped[UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    normalized_name: Mapped[str] = mapped_column(Text, nullable=False)
    provider_primary: Mapped[str] = mapped_column(Text, nullable=False)
    provider_place_id: Mapped[str] = mapped_column(Text, nullable=False)
    location: Mapped[str] = mapped_column(
        Geography(geometry_type="POINT", srid=4326),
        nullable=False,
    )
    address: Mapped[str | None] = mapped_column(Text)
    country_code: Mapped[str | None] = mapped_column(String(2))
    city: Mapped[str | None] = mapped_column(Text)
    categories: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    rating: Mapped[float | None] = mapped_column(Numeric)
    review_count: Mapped[int | None] = mapped_column(Integer)
    price_level: Mapped[str | None] = mapped_column(Text)
    website_uri: Mapped[str | None] = mapped_column(Text)
    phone_number: Mapped[str | None] = mapped_column(Text)
    opening_hours: Mapped[dict[str, object] | None] = mapped_column(JSONB)
    photos: Mapped[list[dict[str, object]]] = mapped_column(JSONB, nullable=False, default=list)
    business_status: Mapped[str | None] = mapped_column(Text)
    raw_provider_payload: Mapped[dict[str, object]] = mapped_column(JSONB, nullable=False)
    data_freshness_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    moderation_status: Mapped[str] = mapped_column(
        Text, nullable=False, default=ModerationStatus.approved.value
    )
    tourist_quality_score: Mapped[float | None] = mapped_column(Numeric)
    safety_score: Mapped[float | None] = mapped_column(Numeric)
    editorial_tags: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    enrichment: Mapped["PlaceEnrichment | None"] = relationship(back_populates="place")


class PlaceEnrichment(Base):
    __tablename__ = "place_enrichments"
    __table_args__ = (
        CheckConstraint(
            "summary is null or (char_length(summary) between 1 and 420 and "
            "summary !~ '^[[:space:]]|[[:space:]]$')",
            name="place_enrichments_summary_format_ck",
        ),
        CheckConstraint(
            "tourist_appeal is null or (char_length(tourist_appeal) between 1 and 700 and "
            "tourist_appeal !~ '^[[:space:]]|[[:space:]]$')",
            name="place_enrichments_tourist_appeal_format_ck",
        ),
        CheckConstraint(
            "best_time_to_visit is null or "
            "(char_length(best_time_to_visit) between 1 and 160 and "
            "best_time_to_visit !~ '^[[:space:]]|[[:space:]]$')",
            name="place_enrichments_best_time_to_visit_format_ck",
        ),
        CheckConstraint(
            "accessibility_notes is null or "
            "(char_length(accessibility_notes) between 1 and 1000 and "
            "accessibility_notes !~ '^[[:space:]]|[[:space:]]$')",
            name="place_enrichments_accessibility_notes_format_ck",
        ),
        CheckConstraint(
            "ai_model is null or (char_length(ai_model) between 1 and 120 and "
            "ai_model !~ '[[:space:]]')",
            name="place_enrichments_ai_model_format_ck",
        ),
        CheckConstraint(
            "estimated_visit_minutes is null or "
            "(estimated_visit_minutes >= 10 and estimated_visit_minutes <= 480)",
            name="place_enrichments_estimated_visit_minutes_range_ck",
        ),
        CheckConstraint(
            "hidden_gem_score is null or "
            "(hidden_gem_score >= 0 and hidden_gem_score <= 1 and "
            "hidden_gem_score::text <> 'NaN')",
            name="place_enrichments_hidden_gem_score_range_ck",
        ),
        CheckConstraint(
            "photo_spot_score is null or "
            "(photo_spot_score >= 0 and photo_spot_score <= 1 and "
            "photo_spot_score::text <> 'NaN')",
            name="place_enrichments_photo_spot_score_range_ck",
        ),
        CheckConstraint(
            "ai_confidence is null or ai_confidence in ('high', 'medium', 'low')",
            name="place_enrichments_ai_confidence_ck",
        ),
        CheckConstraint(
            "case when jsonb_typeof(best_for) = 'array' "
            "then jsonb_array_length(best_for) <= 12 else false end",
            name="place_enrichments_best_for_json_array_ck",
        ),
        CheckConstraint(
            "char_length(best_for::text) <= 1200",
            name="place_enrichments_best_for_size_ck",
        ),
        CheckConstraint(
            "case when jsonb_typeof(practical_notes) = 'array' "
            "then jsonb_array_length(practical_notes) <= 12 else false end",
            name="place_enrichments_practical_notes_json_array_ck",
        ),
        CheckConstraint(
            "char_length(practical_notes::text) <= 3600",
            name="place_enrichments_practical_notes_size_ck",
        ),
        CheckConstraint(
            "case when jsonb_typeof(source_fields_used) = 'array' "
            "then jsonb_array_length(source_fields_used) <= 16 and "
            "(ai_confidence is null or jsonb_array_length(source_fields_used) >= 1) "
            "else false end",
            name="place_enrichments_source_fields_used_json_array_ck",
        ),
        CheckConstraint(
            "char_length(source_fields_used::text) <= 2400",
            name="place_enrichments_source_fields_used_size_ck",
        ),
    )

    place_id: Mapped[UUID] = mapped_column(ForeignKey("places.id"), primary_key=True)
    summary: Mapped[str | None] = mapped_column(Text)
    tourist_appeal: Mapped[str | None] = mapped_column(Text)
    best_for: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    practical_notes: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    estimated_visit_minutes: Mapped[int | None] = mapped_column(Integer)
    best_time_to_visit: Mapped[str | None] = mapped_column(Text)
    hidden_gem_score: Mapped[float | None] = mapped_column(Numeric)
    photo_spot_score: Mapped[float | None] = mapped_column(Numeric)
    family_friendly: Mapped[bool | None] = mapped_column(Boolean)
    rainy_day_friendly: Mapped[bool | None] = mapped_column(Boolean)
    accessibility_notes: Mapped[str | None] = mapped_column(Text)
    ai_model: Mapped[str | None] = mapped_column(Text)
    ai_confidence: Mapped[str | None] = mapped_column(Text)
    source_fields_used: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    reviewed_by_admin: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    place: Mapped[Place] = relationship(back_populates="enrichment")


class SavedPlace(Base):
    __tablename__ = "saved_places"
    __table_args__ = (
        CheckConstraint(
            "collection_name ~ '^[a-z0-9]+(_[a-z0-9]+)*$' "
            "and char_length(collection_name) <= 80",
            name="saved_places_collection_name_format_ck",
        ),
        UniqueConstraint("user_id", "place_id", "collection_name", name="saved_places_uq"),
    )

    id: Mapped[UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    place_id: Mapped[UUID] = mapped_column(ForeignKey("places.id"), nullable=False, index=True)
    collection_name: Mapped[str] = mapped_column(Text, nullable=False, default="want_to_visit")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class UserPlaceEvent(Base):
    __tablename__ = "user_place_events"
    __table_args__ = (
        CheckConstraint(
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
        CheckConstraint(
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
        CheckConstraint(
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
        CheckConstraint(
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
        CheckConstraint(
            "anonymous_session_id is null or ("
            "char_length(anonymous_session_id) <= 120 and "
            "anonymous_session_id ~ '^[A-Za-z0-9._-]+$'"
            ")",
            name="user_place_events_anonymous_session_id_format_ck",
        ),
        CheckConstraint(
            "latitude is null or "
            "(latitude >= -90 and latitude <= 90 and latitude::text <> 'NaN')",
            name="user_place_events_latitude_range_ck",
        ),
        CheckConstraint(
            "longitude is null or "
            "(longitude >= -180 and longitude <= 180 and longitude::text <> 'NaN')",
            name="user_place_events_longitude_range_ck",
        ),
        CheckConstraint(
            "(latitude is null and longitude is null) or "
            "(latitude is not null and longitude is not null)",
            name="user_place_events_coordinate_pair_ck",
        ),
        CheckConstraint(
            "jsonb_typeof(metadata) = 'object'",
            name="user_place_events_metadata_json_object_ck",
        ),
        CheckConstraint(
            "char_length(metadata::text) <= 12000",
            name="user_place_events_metadata_size_ck",
        ),
        Index("user_place_events_type_created_idx", "event_type", "created_at"),
        Index("user_place_events_created_idx", "created_at"),
        Index("user_place_events_user_type_created_idx", "user_id", "event_type", "created_at"),
        Index("user_place_events_place_created_idx", "place_id", "created_at"),
        Index(
            "user_place_events_user_place_type_created_idx",
            "user_id",
            "place_id",
            "event_type",
            "created_at",
        ),
        Index(
            "user_place_events_session_place_type_created_idx",
            "anonymous_session_id",
            "place_id",
            "event_type",
            "created_at",
        ),
    )

    id: Mapped[UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"), index=True)
    anonymous_session_id: Mapped[str | None] = mapped_column(Text, index=True)
    place_id: Mapped[UUID | None] = mapped_column(ForeignKey("places.id"), index=True)
    event_type: Mapped[str] = mapped_column(Text, nullable=False)
    latitude: Mapped[float | None] = mapped_column(Numeric)
    longitude: Mapped[float | None] = mapped_column(Numeric)
    metadata_json: Mapped[dict[str, object]] = mapped_column(
        "metadata",
        JSONB,
        nullable=False,
        default=dict,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PlaceTrendingScore(Base):
    __tablename__ = "place_trending_scores"
    __table_args__ = (
        CheckConstraint(
            "score_24h >= 0 and score_24h::text <> 'NaN'",
            name="place_trending_score_24h_nonnegative_ck",
        ),
        CheckConstraint(
            "score_7d >= 0 and score_7d::text <> 'NaN'",
            name="place_trending_score_7d_nonnegative_ck",
        ),
        CheckConstraint(
            "score_30d >= 0 and score_30d::text <> 'NaN'",
            name="place_trending_score_30d_nonnegative_ck",
        ),
    )

    place_id: Mapped[UUID] = mapped_column(ForeignKey("places.id"), primary_key=True)
    score_24h: Mapped[float] = mapped_column(Numeric, nullable=False, default=0)
    score_7d: Mapped[float] = mapped_column(Numeric, nullable=False, default=0)
    score_30d: Mapped[float] = mapped_column(Numeric, nullable=False, default=0)
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class PlaceReport(Base):
    __tablename__ = "place_reports"
    __table_args__ = (
        CheckConstraint(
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
        CheckConstraint(
            "status in ('open', 'resolved', 'rejected')",
            name="place_reports_status_ck",
        ),
        CheckConstraint(
            "description is null or "
            "(char_length(description) between 1 and 1000 and "
            "description !~ '^[[:space:]]|[[:space:]]$')",
            name="place_reports_description_format_ck",
        ),
        CheckConstraint(
            "(status = 'open' and resolved_at is null) or "
            "(status in ('resolved', 'rejected') and resolved_at is not null)",
            name="place_reports_status_resolved_at_ck",
        ),
        Index("place_reports_status_created_idx", "status", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"), index=True)
    place_id: Mapped[UUID] = mapped_column(ForeignKey("places.id"), nullable=False, index=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, nullable=False, default=ReportStatus.open.value)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        CheckConstraint(
            "char_length(action) between 1 and 120 and "
            "action ~ '^[a-z][a-z0-9_]*(\\.[a-z0-9_]+)*$'",
            name="audit_logs_action_format_ck",
        ),
        CheckConstraint(
            "char_length(entity_type) between 1 and 80 and "
            "entity_type ~ '^[a-z][a-z0-9_]*$'",
            name="audit_logs_entity_type_format_ck",
        ),
        CheckConstraint(
            "jsonb_typeof(metadata) = 'object'",
            name="audit_logs_metadata_json_object_ck",
        ),
        CheckConstraint(
            "char_length(metadata::text) <= 12000",
            name="audit_logs_metadata_size_ck",
        ),
        CheckConstraint(
            "ip_address is null or (char_length(ip_address) <= 45 and "
            "ip_address !~ '[[:space:]]' and "
            "host(ip_address::inet) = ip_address and "
            "masklen(ip_address::inet) in (32, 128))",
            name="audit_logs_ip_address_format_ck",
        ),
        CheckConstraint(
            "user_agent is null or char_length(user_agent) <= 512",
            name="audit_logs_user_agent_length_ck",
        ),
        Index("audit_logs_actor_created_idx", "actor_user_id", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True, default=uuid4)
    actor_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"), index=True)
    action: Mapped[str] = mapped_column(Text, nullable=False)
    entity_type: Mapped[str] = mapped_column(Text, nullable=False)
    entity_id: Mapped[UUID | None] = mapped_column(PgUUID(as_uuid=True))
    metadata_json: Mapped[dict[str, object]] = mapped_column(
        "metadata",
        JSONB,
        nullable=False,
        default=dict,
    )
    ip_address: Mapped[str | None] = mapped_column(Text)
    user_agent: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
