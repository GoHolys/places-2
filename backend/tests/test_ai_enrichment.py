import pytest
from pydantic import ValidationError

from app.core.errors import ApiError
from app.jobs.enrich_places import (
    DEFAULT_MISSING_PLACE_ENRICHMENT_LIMIT,
    MAX_AI_PROVIDER_FACTS_JSON_CHARS,
    MAX_MISSING_PLACE_ENRICHMENT_LIMIT,
    bounded_enrichment_limit,
    json_char_length,
    missing_place_enrichment_query,
    provider_facts_for_ai,
)
from app.modules.ai_enrichment.ai_enrichment_schemas import PlaceEnrichmentInput
from app.modules.ai_enrichment.ai_enrichment_service import (
    MAX_AI_OUTPUT_TEXT_CHARS,
    MAX_AI_PROVIDER_RESPONSE_BYTES,
    ai_json_content_type,
    ai_response_too_large,
    decode_ai_json_content,
    extract_output_text,
    parse_enrichment_output,
)


def test_extract_output_text_direct_payload() -> None:
    assert extract_output_text({"output_text": '{"summary":"ok"}'}) == '{"summary":"ok"}'


def test_extract_output_text_nested_payload() -> None:
    assert (
        extract_output_text(
            {
                "output": [
                    {
                        "content": [
                            {
                                "type": "output_text",
                                "text": '{"summary":"nested"}',
                            }
                        ]
                    }
                ]
            }
        )
        == '{"summary":"nested"}'
    )


def test_parse_enrichment_output_validates_schema() -> None:
    enrichment = parse_enrichment_output(
        """
        {
          "summary": "A concise factual summary.",
          "tourist_appeal": "Good permanent collection for visitors.",
          "best_for": ["culture"],
          "estimated_visit_minutes": 90,
          "practical_notes": ["Check current opening hours before going."],
          "confidence": "medium",
          "source_fields_used": ["displayName", "rating"]
        }
        """
    )

    assert enrichment.confidence == "medium"


def test_parse_enrichment_output_rejects_unknown_fields() -> None:
    with pytest.raises(ApiError) as exc_info:
        parse_enrichment_output(
            """
            {
              "summary": "A concise factual summary.",
              "tourist_appeal": "Good permanent collection for visitors.",
              "best_for": ["culture"],
              "estimated_visit_minutes": 90,
              "practical_notes": ["Check current opening hours before going."],
              "confidence": "medium",
              "source_fields_used": ["rating"],
              "invented_fact": "usually free after sunset"
            }
            """
        )

    assert exc_info.value.code == "ai_invalid_response"


def test_parse_enrichment_output_rejects_unknown_source_fields() -> None:
    input_data = PlaceEnrichmentInput(
        name="Tel Aviv Museum of Art",
        categories=["museum"],
        rating=4.6,
        provider_facts={"displayName": {"text": "Tel Aviv Museum of Art"}},
    )

    with pytest.raises(ApiError) as exc_info:
        parse_enrichment_output(
            """
            {
              "summary": "A concise factual museum summary for tourists.",
              "tourist_appeal": "Good permanent collection for culture-focused visitors.",
              "best_for": ["culture"],
              "estimated_visit_minutes": 90,
              "practical_notes": ["Check current opening hours before going."],
              "confidence": "medium",
              "source_fields_used": ["rating", "reviews"]
            }
            """,
            allowed_source_fields=input_data.source_field_names(),
        )

    assert exc_info.value.code == "ai_invalid_response"


def test_parse_enrichment_output_rejects_too_many_source_fields() -> None:
    source_fields = ", ".join(f'"field_{index}"' for index in range(17))

    with pytest.raises(ApiError) as exc_info:
        parse_enrichment_output(
            f"""
            {{
              "summary": "A concise factual museum summary for tourists.",
              "tourist_appeal": "Good permanent collection for culture-focused visitors.",
              "best_for": ["culture"],
              "estimated_visit_minutes": 90,
              "practical_notes": ["Check current opening hours before going."],
              "confidence": "medium",
              "source_fields_used": [{source_fields}]
            }}
            """
        )

    assert exc_info.value.code == "ai_invalid_response"


def test_parse_enrichment_output_rejects_too_many_list_items() -> None:
    best_for = ", ".join(f'"tag_{index}"' for index in range(9))
    practical_notes = ", ".join(f'"note_{index}"' for index in range(9))

    with pytest.raises(ApiError) as exc_info:
        parse_enrichment_output(
            f"""
            {{
              "summary": "A concise factual museum summary for tourists.",
              "tourist_appeal": "Good permanent collection for culture-focused visitors.",
              "best_for": [{best_for}],
              "estimated_visit_minutes": 90,
              "practical_notes": [{practical_notes}],
              "confidence": "medium",
              "source_fields_used": ["rating"]
            }}
            """
        )

    assert exc_info.value.code == "ai_invalid_response"


def test_parse_enrichment_output_rejects_oversized_output_text() -> None:
    with pytest.raises(ApiError) as exc_info:
        parse_enrichment_output("x" * (MAX_AI_OUTPUT_TEXT_CHARS + 1))

    assert exc_info.value.code == "ai_invalid_response"


def test_ai_response_size_limit_uses_declared_and_actual_bytes() -> None:
    assert not ai_response_too_large(str(MAX_AI_PROVIDER_RESPONSE_BYTES))
    assert ai_response_too_large(str(MAX_AI_PROVIDER_RESPONSE_BYTES + 1))
    assert ai_response_too_large(None, actual_bytes=MAX_AI_PROVIDER_RESPONSE_BYTES + 1)
    assert not ai_response_too_large("not-a-number", actual_bytes=MAX_AI_PROVIDER_RESPONSE_BYTES)


def test_ai_json_content_type_accepts_json_media_types() -> None:
    assert ai_json_content_type("application/json")
    assert ai_json_content_type("Application/Json; charset=utf-8")
    assert ai_json_content_type("application/vnd.openai+json")


def test_ai_json_content_type_rejects_non_json_media_types() -> None:
    assert not ai_json_content_type(None)
    assert not ai_json_content_type("text/html")
    assert not ai_json_content_type("application/javascript")


def test_decode_ai_json_content_requires_utf8() -> None:
    assert decode_ai_json_content(b'{"output_text":"{}"}') == '{"output_text":"{}"}'

    with pytest.raises(ApiError) as exc_info:
        decode_ai_json_content(b"\xff\xfe{\x00}\x00")

    assert exc_info.value.status_code == 502
    assert exc_info.value.code == "ai_invalid_response"


def test_enrichment_input_exposes_provider_fact_source_fields() -> None:
    input_data = PlaceEnrichmentInput(
        name="Tel Aviv Museum of Art",
        categories=["museum"],
        provider_facts={"displayName": {"text": "Tel Aviv Museum of Art"}},
    )

    assert "provider_facts.displayName" in input_data.source_field_names()
    assert "address" not in input_data.source_field_names()


def test_enrichment_input_normalizes_prompt_fields() -> None:
    input_data = PlaceEnrichmentInput(
        name=" Tel Aviv Museum of Art ",
        categories=[" Culture ", "culture", "Photo Spot"],
        address=" 27 Shaul Hamelech Blvd ",
        price_level=" PRICE_LEVEL_FREE ",
        provider_facts={"displayName": {"text": "Tel Aviv Museum of Art"}},
    )

    assert input_data.name == "Tel Aviv Museum of Art"
    assert input_data.categories == ["culture", "photo_spot"]
    assert input_data.address == "27 Shaul Hamelech Blvd"
    assert input_data.price_level == "PRICE_LEVEL_FREE"


def test_enrichment_input_rejects_non_finite_rating() -> None:
    with pytest.raises(ValidationError):
        PlaceEnrichmentInput(
            name="Tel Aviv Museum of Art",
            categories=["museum"],
            rating=float("nan"),
        )


def test_enrichment_input_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        PlaceEnrichmentInput(
            name="Tel Aviv Museum of Art",
            categories=["museum"],
            untrusted_fact="open all night",
        )


def test_enrichment_input_rejects_oversized_prompt_fields() -> None:
    with pytest.raises(ValidationError):
        PlaceEnrichmentInput(name="x" * 301, categories=[])

    with pytest.raises(ValidationError):
        PlaceEnrichmentInput(
            name="Tel Aviv Museum of Art",
            categories=[],
            opening_hours={"weekdayDescriptions": ["x" * 8_001]},
        )

    with pytest.raises(ValidationError):
        PlaceEnrichmentInput(
            name="Tel Aviv Museum of Art",
            categories=[],
            provider_facts={"displayName": "x" * (MAX_AI_PROVIDER_FACTS_JSON_CHARS + 1)},
        )


def test_enrichment_input_rejects_unsafe_provider_fact_keys() -> None:
    with pytest.raises(ValidationError):
        PlaceEnrichmentInput(
            name="Tel Aviv Museum of Art",
            categories=[],
            provider_facts={"bad key": "value"},
        )


def test_provider_facts_for_ai_uses_bounded_allowlist() -> None:
    facts = provider_facts_for_ai(
        {
            "id": "places/example",
            "displayName": {"text": "Tel Aviv Museum of Art"},
            "types": ["museum", "tourist_attraction"],
            "photos": [{"name": "places/example/photos/large"}],
            "reviews": [{"text": {"text": "long review text"}}],
            "unexpected": "ignored",
        }
    )

    assert facts == {
        "id": "places/example",
        "displayName": {"text": "Tel Aviv Museum of Art"},
        "types": ["museum", "tourist_attraction"],
    }


def test_provider_facts_for_ai_skips_fields_that_exceed_context_cap() -> None:
    facts = provider_facts_for_ai(
        {
            "id": "places/example",
            "displayName": {"text": "x" * (MAX_AI_PROVIDER_FACTS_JSON_CHARS + 1)},
            "primaryType": "museum",
        }
    )

    assert facts == {"id": "places/example", "primaryType": "museum"}
    assert json_char_length(facts) <= MAX_AI_PROVIDER_FACTS_JSON_CHARS


def test_parse_enrichment_output_rejects_invalid_schema() -> None:
    with pytest.raises(ApiError) as exc_info:
        parse_enrichment_output('{"summary": "missing required fields"}')

    assert exc_info.value.code == "ai_invalid_response"


def test_missing_place_enrichment_limit_is_bounded() -> None:
    assert bounded_enrichment_limit(0) == 1
    assert bounded_enrichment_limit(1) == 1
    assert bounded_enrichment_limit(10) == 10
    assert bounded_enrichment_limit(10_000) == MAX_MISSING_PLACE_ENRICHMENT_LIMIT
    assert bounded_enrichment_limit("25") == DEFAULT_MISSING_PLACE_ENRICHMENT_LIMIT
    assert bounded_enrichment_limit(True) == DEFAULT_MISSING_PLACE_ENRICHMENT_LIMIT


def test_missing_place_enrichment_only_uses_public_places() -> None:
    sql = str(missing_place_enrichment_query(10).compile()).casefold()

    assert "places.moderation_status = " in sql
    assert "places.business_status is distinct from" in sql
