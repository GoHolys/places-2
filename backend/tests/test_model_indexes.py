from pathlib import Path

from app.models import (
    AuditLog,
    Place,
    PlaceEnrichment,
    PlaceReport,
    PlaceTrendingScore,
    RefreshToken,
    User,
    UserPlaceEvent,
    UserPreferences,
)


ROOT = Path(__file__).resolve().parents[1]


def test_user_place_event_indexes_cover_ranking_jobs() -> None:
    assert {
        "user_place_events_type_created_idx",
        "user_place_events_user_type_created_idx",
        "user_place_events_place_created_idx",
        "user_place_events_user_place_type_created_idx",
        "user_place_events_session_place_type_created_idx",
    }.issubset(index_names(UserPlaceEvent))


def test_user_place_event_type_has_database_constraint() -> None:
    assert {
        "user_place_events_event_type_ck",
        "user_place_events_global_event_place_id_null_ck",
        "user_place_events_global_event_coordinates_null_ck",
        "user_place_events_place_event_place_id_required_ck",
        "user_place_events_anonymous_session_id_format_ck",
        "user_place_events_latitude_range_ck",
        "user_place_events_longitude_range_ck",
        "user_place_events_metadata_json_object_ck",
        "user_place_events_metadata_size_ck",
    }.issubset(constraint_names(UserPlaceEvent))
    assert_constraint_rejects_nan(UserPlaceEvent, "user_place_events_latitude_range_ck")
    assert_constraint_rejects_nan(UserPlaceEvent, "user_place_events_longitude_range_ck")


def test_initial_migration_places_event_type_constraint_on_events_table() -> None:
    migration = ROOT / "migrations" / "versions" / "0001_initial.py"
    text = migration.read_text(encoding="utf-8")

    refresh_tokens = migration_table_block(text, "refresh_tokens")
    user_place_events = migration_table_block(text, "user_place_events")

    assert "user_place_events_event_type_ck" not in refresh_tokens
    assert "user_place_events_event_type_ck" in user_place_events
    assert "user_place_events_global_event_place_id_null_ck" in user_place_events
    assert "user_place_events_global_event_coordinates_null_ck" in user_place_events
    assert "user_place_events_place_event_place_id_required_ck" in user_place_events
    assert "preference_onboarding_completed" in user_place_events
    assert "preference_onboarding_dismissed" in user_place_events
    assert "place_id is null" in user_place_events
    assert "latitude is null and longitude is null" in user_place_events
    assert "user_place_events_latitude_range_ck" in user_place_events
    assert "user_place_events_longitude_range_ck" in user_place_events
    assert "latitude::text <> 'NaN'" in user_place_events
    assert "longitude::text <> 'NaN'" in user_place_events
    assert "user_place_events_metadata_json_object_ck" in user_place_events
    assert "user_place_events_metadata_size_ck" in user_place_events


def test_initial_migration_places_user_display_name_constraint_on_users_table() -> None:
    migration = ROOT / "migrations" / "versions" / "0001_initial.py"
    text = migration.read_text(encoding="utf-8")

    users = migration_table_block(text, "users")
    refresh_tokens = migration_table_block(text, "refresh_tokens")

    assert "users_display_name_format_ck" in users
    assert "users_display_name_format_ck" not in refresh_tokens


def test_initial_migration_places_user_avatar_url_constraint_on_users_table() -> None:
    migration = ROOT / "migrations" / "versions" / "0001_initial.py"
    text = migration.read_text(encoding="utf-8")

    users = migration_table_block(text, "users")
    refresh_tokens = migration_table_block(text, "refresh_tokens")

    assert "users_avatar_url_format_ck" in users
    assert "users_avatar_url_public_host_ck" in users
    assert "avatar_url !~ '@'" in users
    assert "_public_external_url_host_constraint(\"avatar_url\")" in users
    assert "users_avatar_url_format_ck" not in refresh_tokens
    assert "users_avatar_url_public_host_ck" not in refresh_tokens


def test_initial_migration_places_user_email_state_constraints_on_users_table() -> None:
    migration = ROOT / "migrations" / "versions" / "0001_initial.py"
    text = migration.read_text(encoding="utf-8")

    users = migration_table_block(text, "users")
    refresh_tokens = migration_table_block(text, "refresh_tokens")

    assert "users_email_format_ck" in users
    assert "users_auth_state_ck" in users
    assert "role = 'user'" in users
    assert "users_email_format_ck" not in refresh_tokens
    assert "users_auth_state_ck" not in refresh_tokens
    assert "users_password_hash_format_ck" in users
    assert "users_password_hash_format_ck" not in refresh_tokens


def test_refresh_tokens_have_database_constraints() -> None:
    assert {
        "refresh_tokens_token_hash_format_ck",
        "refresh_tokens_expiry_after_created_ck",
        "refresh_tokens_revoked_after_created_ck",
    }.issubset(constraint_names(RefreshToken))


def test_initial_migration_places_refresh_token_constraints_on_refresh_tokens_table() -> None:
    migration = ROOT / "migrations" / "versions" / "0001_initial.py"
    text = migration.read_text(encoding="utf-8")

    refresh_tokens = migration_table_block(text, "refresh_tokens")
    user_preferences = migration_table_block(text, "user_preferences")

    assert "refresh_tokens_token_hash_format_ck" in refresh_tokens
    assert "refresh_tokens_expiry_after_created_ck" in refresh_tokens
    assert "refresh_tokens_revoked_after_created_ck" in refresh_tokens
    assert "refresh_tokens_token_hash_format_ck" not in user_preferences


def test_place_report_indexes_cover_admin_triage() -> None:
    assert "place_reports_status_created_idx" in index_names(PlaceReport)


def test_place_moderation_status_has_database_constraint() -> None:
    assert "places_moderation_status_ck" in constraint_names(Place)


def test_place_quality_fields_have_database_constraints() -> None:
    assert {
        "places_provider_primary_ck",
        "places_name_format_ck",
        "places_normalized_name_format_ck",
        "places_provider_place_id_format_ck",
        "places_country_code_format_ck",
        "places_city_format_ck",
        "places_address_format_ck",
        "places_rating_range_ck",
        "places_review_count_nonnegative_ck",
        "places_price_level_format_ck",
        "places_business_status_format_ck",
        "places_tourist_quality_score_range_ck",
        "places_safety_score_range_ck",
        "places_phone_number_format_ck",
        "places_website_uri_format_ck",
        "places_website_uri_public_host_ck",
        "places_opening_hours_object_size_ck",
        "places_categories_json_array_ck",
        "places_categories_length_ck",
        "places_categories_size_ck",
        "places_photos_json_array_ck",
        "places_photos_length_ck",
        "places_photos_size_ck",
        "places_raw_provider_payload_object_ck",
        "places_raw_provider_payload_size_ck",
        "places_editorial_tags_json_array_ck",
        "places_editorial_tags_length_ck",
        "places_editorial_tags_size_ck",
    }.issubset(constraint_names(Place))
    assert_constraint_rejects_nan(Place, "places_rating_range_ck")
    assert_constraint_rejects_nan(Place, "places_tourist_quality_score_range_ck")
    assert_constraint_rejects_nan(Place, "places_safety_score_range_ck")


def test_initial_migration_places_provider_constraints_on_places_table() -> None:
    migration = ROOT / "migrations" / "versions" / "0001_initial.py"
    text = migration.read_text(encoding="utf-8")

    places = migration_table_block(text, "places")
    place_enrichments = migration_table_block(text, "place_enrichments")

    assert "places_provider_primary_ck" in places
    assert "places_name_format_ck" in places
    assert "places_normalized_name_format_ck" in places
    assert "places_provider_place_id_format_ck" in places
    assert "places_country_code_format_ck" in places
    assert "places_city_format_ck" in places
    assert "places_address_format_ck" in places
    assert "places_price_level_format_ck" in places
    assert "rating::text <> 'NaN'" in places
    assert "places_business_status_format_ck" in places
    assert "tourist_quality_score::text <> 'NaN'" in places
    assert "safety_score::text <> 'NaN'" in places
    assert "places_website_uri_format_ck" in places
    assert "places_website_uri_public_host_ck" in places
    assert "website_uri !~ '@'" in places
    assert "_public_external_url_host_constraint(\"website_uri\")" in places
    assert "places_opening_hours_object_size_ck" in places
    assert "places_categories_json_array_ck" in places
    assert "places_categories_length_ck" in places
    assert "places_categories_size_ck" in places
    assert "places_photos_json_array_ck" in places
    assert "places_photos_length_ck" in places
    assert "places_photos_size_ck" in places
    assert "places_raw_provider_payload_object_ck" in places
    assert "places_raw_provider_payload_size_ck" in places
    assert "places_editorial_tags_json_array_ck" in places
    assert "places_editorial_tags_length_ck" in places
    assert "places_editorial_tags_size_ck" in places
    assert "places_provider_primary_ck" not in place_enrichments


def test_place_enrichment_fields_have_database_constraints() -> None:
    assert {
        "place_enrichments_summary_format_ck",
        "place_enrichments_tourist_appeal_format_ck",
        "place_enrichments_best_time_to_visit_format_ck",
        "place_enrichments_accessibility_notes_format_ck",
        "place_enrichments_ai_model_format_ck",
        "place_enrichments_estimated_visit_minutes_range_ck",
        "place_enrichments_hidden_gem_score_range_ck",
        "place_enrichments_photo_spot_score_range_ck",
        "place_enrichments_ai_confidence_ck",
        "place_enrichments_best_for_json_array_ck",
        "place_enrichments_best_for_size_ck",
        "place_enrichments_practical_notes_json_array_ck",
        "place_enrichments_practical_notes_size_ck",
        "place_enrichments_source_fields_used_json_array_ck",
        "place_enrichments_source_fields_used_size_ck",
    }.issubset(constraint_names(PlaceEnrichment))
    assert_constraint_rejects_nan(
        PlaceEnrichment,
        "place_enrichments_hidden_gem_score_range_ck",
    )
    assert_constraint_rejects_nan(
        PlaceEnrichment,
        "place_enrichments_photo_spot_score_range_ck",
    )


def test_initial_migration_places_enrichment_json_constraints_on_enrichments_table() -> None:
    migration = ROOT / "migrations" / "versions" / "0001_initial.py"
    text = migration.read_text(encoding="utf-8")

    place_enrichments = migration_table_block(text, "place_enrichments")
    saved_places = migration_table_block(text, "saved_places")

    assert "place_enrichments_summary_format_ck" in place_enrichments
    assert "place_enrichments_tourist_appeal_format_ck" in place_enrichments
    assert "place_enrichments_best_time_to_visit_format_ck" in place_enrichments
    assert "place_enrichments_accessibility_notes_format_ck" in place_enrichments
    assert "place_enrichments_ai_model_format_ck" in place_enrichments
    assert "place_enrichments_best_for_json_array_ck" in place_enrichments
    assert "place_enrichments_best_for_size_ck" in place_enrichments
    assert "place_enrichments_practical_notes_json_array_ck" in place_enrichments
    assert "place_enrichments_practical_notes_size_ck" in place_enrichments
    assert "place_enrichments_source_fields_used_json_array_ck" in place_enrichments
    assert "place_enrichments_source_fields_used_size_ck" in place_enrichments
    assert "hidden_gem_score::text <> 'NaN'" in place_enrichments
    assert "photo_spot_score::text <> 'NaN'" in place_enrichments
    assert "place_enrichments_best_for_json_array_ck" not in saved_places


def test_trending_scores_have_database_constraints() -> None:
    assert {
        "place_trending_score_24h_nonnegative_ck",
        "place_trending_score_7d_nonnegative_ck",
        "place_trending_score_30d_nonnegative_ck",
    }.issubset(constraint_names(PlaceTrendingScore))
    assert all(
        "::text <> 'NaN'" in str(constraint.sqltext)
        for constraint in PlaceTrendingScore.__table__.constraints
        if constraint.name and constraint.name.startswith("place_trending_score_")
    )


def test_user_role_and_auth_provider_have_database_constraints() -> None:
    assert {
        "users_role_ck",
        "users_auth_provider_ck",
        "users_email_format_ck",
        "users_display_name_format_ck",
        "users_avatar_url_format_ck",
        "users_avatar_url_public_host_ck",
        "users_password_hash_format_ck",
        "users_auth_state_ck",
    }.issubset(constraint_names(User))


def test_external_url_database_constraints_reject_non_public_hosts() -> None:
    avatar_sql = constraint_sql(User, "users_avatar_url_public_host_ck")
    website_sql = constraint_sql(Place, "places_website_uri_public_host_ck")

    for sql, field in ((avatar_sql, "avatar_url"), (website_sql, "website_uri")):
        assert f"{field} is null or" in sql
        assert "localhost" in sql
        assert "100.64.0.0/10" in sql
        assert "192.168.0.0/16" in sql
        assert "198.51.100.0/24" in sql
        assert "224.0.0.0/3" in sql
        assert "::1/128" in sql
        assert "fc00::/7" in sql
        assert "2001:db8::/32" in sql
        assert "^[a-z0-9]" in sql


def test_user_preferences_have_database_constraints() -> None:
    assert {
        "user_preferences_budget_preference_ck",
        "user_preferences_walking_preference_ck",
        "user_preferences_travel_pace_ck",
        "user_preferences_language_code_length_ck",
        "user_preferences_language_code_format_ck",
        "user_preferences_interests_json_array_ck",
        "user_preferences_interests_size_ck",
        "user_preferences_accessibility_needs_json_object_ck",
        "user_preferences_accessibility_needs_size_ck",
        "user_preferences_avoided_categories_json_array_ck",
        "user_preferences_avoided_categories_size_ck",
        "user_preferences_food_restrictions_json_array_ck",
        "user_preferences_food_restrictions_size_ck",
    }.issubset(constraint_names(UserPreferences))


def test_initial_migration_places_user_preferences_json_constraints_on_preferences_table() -> None:
    migration = ROOT / "migrations" / "versions" / "0001_initial.py"
    text = migration.read_text(encoding="utf-8")

    user_preferences = migration_table_block(text, "user_preferences")
    places = migration_table_block(text, "places")

    assert "user_preferences_interests_json_array_ck" in user_preferences
    assert "user_preferences_interests_size_ck" in user_preferences
    assert "user_preferences_accessibility_needs_json_object_ck" in user_preferences
    assert "user_preferences_accessibility_needs_size_ck" in user_preferences
    assert "user_preferences_avoided_categories_json_array_ck" in user_preferences
    assert "user_preferences_avoided_categories_size_ck" in user_preferences
    assert "user_preferences_food_restrictions_json_array_ck" in user_preferences
    assert "user_preferences_food_restrictions_size_ck" in user_preferences
    assert "user_preferences_interests_json_array_ck" not in places


def test_place_report_status_and_reason_have_database_constraints() -> None:
    assert {
        "place_reports_reason_ck",
        "place_reports_status_ck",
        "place_reports_description_format_ck",
        "place_reports_status_resolved_at_ck",
    }.issubset(constraint_names(PlaceReport))


def test_initial_migration_places_report_constraints_on_reports_table() -> None:
    migration = ROOT / "migrations" / "versions" / "0001_initial.py"
    text = migration.read_text(encoding="utf-8")

    place_reports = migration_table_block(text, "place_reports")
    audit_logs = migration_table_block(text, "audit_logs")

    assert "place_reports_description_format_ck" in place_reports
    assert "place_reports_status_resolved_at_ck" in place_reports
    assert "place_reports_description_format_ck" not in audit_logs


def test_audit_logs_have_database_constraints() -> None:
    assert {
        "audit_logs_action_format_ck",
        "audit_logs_entity_type_format_ck",
        "audit_logs_metadata_json_object_ck",
        "audit_logs_metadata_size_ck",
        "audit_logs_ip_address_format_ck",
        "audit_logs_user_agent_length_ck",
    }.issubset(constraint_names(AuditLog))
    audit_ip_constraint = constraint_sql(AuditLog, "audit_logs_ip_address_format_ck")
    assert "host(ip_address::inet) = ip_address" in audit_ip_constraint
    assert "masklen(ip_address::inet) in (32, 128)" in audit_ip_constraint


def test_initial_migration_places_audit_log_constraints_on_audit_table() -> None:
    migration = ROOT / "migrations" / "versions" / "0001_initial.py"
    text = migration.read_text(encoding="utf-8")

    audit_logs = migration_table_block(text, "audit_logs")
    place_reports = migration_table_block(text, "place_reports")

    assert "audit_logs_action_format_ck" in audit_logs
    assert "audit_logs_entity_type_format_ck" in audit_logs
    assert "audit_logs_metadata_json_object_ck" in audit_logs
    assert "audit_logs_metadata_size_ck" in audit_logs
    assert "audit_logs_ip_address_format_ck" in audit_logs
    assert "host(ip_address::inet) = ip_address" in audit_logs
    assert "masklen(ip_address::inet) in (32, 128)" in audit_logs
    assert "audit_logs_user_agent_length_ck" in audit_logs
    assert "audit_logs_action_format_ck" not in place_reports


def index_names(model: object) -> set[str | None]:
    return {index.name for index in model.__table__.indexes}


def constraint_names(model: object) -> set[str | None]:
    return {constraint.name for constraint in model.__table__.constraints}


def constraint_sql(model: object, name: str) -> str:
    for constraint in model.__table__.constraints:
        if constraint.name == name:
            sqltext = getattr(constraint, "sqltext", None)
            if sqltext is None:
                raise AssertionError(f"Constraint {name} does not have SQL text.")
            return str(sqltext)
    raise AssertionError(f"Constraint {name} was not found.")


def assert_constraint_rejects_nan(model: object, name: str) -> None:
    assert "::text <> 'NaN'" in constraint_sql(model, name)


def migration_table_block(text: str, table_name: str) -> str:
    marker = f'op.create_table(\n        "{table_name}"'
    start = text.index(marker)
    next_table = text.find("    op.create_table(", start + len(marker))
    if next_table == -1:
        return text[start:]
    return text[start:next_table]
