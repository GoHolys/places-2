import json
from json import JSONDecodeError

import httpx
from pydantic import ValidationError

from app.core.config import get_settings
from app.core.errors import ApiError
from app.modules.ai_enrichment.ai_enrichment_schemas import (
    PlaceAiEnrichment,
    PlaceEnrichmentInput,
)


AI_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "summary",
        "tourist_appeal",
        "best_for",
        "estimated_visit_minutes",
        "practical_notes",
        "confidence",
        "source_fields_used",
    ],
    "properties": {
        "summary": {"type": "string", "minLength": 20, "maxLength": 420},
        "tourist_appeal": {"type": "string", "minLength": 20, "maxLength": 700},
        "best_for": {
            "type": "array",
            "items": {"type": "string", "maxLength": 80},
            "maxItems": 8,
        },
        "estimated_visit_minutes": {"type": ["integer", "null"], "minimum": 10, "maximum": 480},
        "practical_notes": {
            "type": "array",
            "items": {"type": "string", "maxLength": 180},
            "maxItems": 8,
        },
        "confidence": {"type": "string", "enum": ["high", "medium", "low"]},
        "source_fields_used": {
            "type": "array",
            "items": {"type": "string", "maxLength": 120},
            "minItems": 1,
            "maxItems": 16,
        },
    },
}
MAX_AI_PROVIDER_RESPONSE_BYTES = 64 * 1024
MAX_AI_OUTPUT_TEXT_CHARS = 10_000


class AiEnrichmentService:
    async def enrich_place(self, data: PlaceEnrichmentInput) -> PlaceAiEnrichment:
        settings = get_settings()
        if settings.openai_api_key is None:
            raise ApiError(503, "ai_not_configured", "OpenAI API key is not configured.")
        allowed_source_fields = data.source_field_names()
        prompt = (
            "Create a concise tourist-facing enrichment from only the provided factual fields. "
            "Do not invent opening hours, prices, safety claims, reviews, or facts not present. "
            "If facts are insufficient, keep confidence low and use cautious language. "
            "The source_fields_used array must only contain exact names from this allowed list: "
            f"{json.dumps(sorted(allowed_source_fields))}.\n\n"
            f"Retrieved place data:\n{data.model_dump_json()}"
        )
        response_content: bytes
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                async with client.stream(
                    "POST",
                    "https://api.openai.com/v1/responses",
                    headers={
                        "Authorization": f"Bearer {settings.openai_api_key.get_secret_value()}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": settings.openai_model,
                        "input": prompt,
                        "text": {
                            "format": {
                                "type": "json_schema",
                                "name": "place_ai_enrichment",
                                "schema": AI_SCHEMA,
                                "strict": True,
                            }
                        },
                    },
                    follow_redirects=False,
                ) as response:
                    if response.status_code >= 400:
                        raise ApiError(
                            response.status_code,
                            "ai_provider_error",
                            "AI enrichment failed.",
                        )
                    if response.status_code >= 300:
                        raise ApiError(
                            502,
                            "ai_invalid_response",
                            "AI enrichment response redirected unexpectedly.",
                        )
                    if not ai_json_content_type(response.headers.get("content-type")):
                        raise ApiError(
                            502,
                            "ai_invalid_response",
                            "AI enrichment returned a non-JSON response.",
                        )
                    if ai_response_too_large(response.headers.get("content-length")):
                        raise ApiError(
                            502,
                            "ai_invalid_response",
                            "AI enrichment response was too large.",
                        )
                    response_content = await read_limited_ai_response_content(response)
        except httpx.TimeoutException as exc:
            raise ApiError(504, "ai_provider_timeout", "AI enrichment timed out.") from exc
        except httpx.HTTPError as exc:
            raise ApiError(502, "ai_provider_unavailable", "AI enrichment failed.") from exc
        response_text = decode_ai_json_content(response_content)
        try:
            payload = json.loads(response_text)
        except JSONDecodeError as exc:
            raise ApiError(
                502,
                "ai_invalid_response",
                "AI enrichment returned invalid JSON.",
            ) from exc
        output_text = extract_output_text(payload)
        if not isinstance(output_text, str):
            raise ApiError(502, "ai_invalid_response", "AI enrichment response was not JSON text.")
        return parse_enrichment_output(output_text, allowed_source_fields=allowed_source_fields)


def parse_enrichment_output(
    output_text: str,
    *,
    allowed_source_fields: set[str] | None = None,
) -> PlaceAiEnrichment:
    if len(output_text) > MAX_AI_OUTPUT_TEXT_CHARS:
        raise ApiError(
            502,
            "ai_invalid_response",
            "AI enrichment response was too large.",
        )
    try:
        enrichment = PlaceAiEnrichment.model_validate(json.loads(output_text))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise ApiError(
            502,
            "ai_invalid_response",
            "AI enrichment response did not match the required schema.",
        ) from exc
    if allowed_source_fields is not None:
        unknown_fields = sorted(set(enrichment.source_fields_used) - allowed_source_fields)
        if unknown_fields:
            raise ApiError(
                502,
                "ai_invalid_response",
                "AI enrichment referenced source fields that were not provided.",
            )
    return enrichment


def ai_response_too_large(
    content_length: str | None,
    *,
    actual_bytes: int | None = None,
    max_bytes: int = MAX_AI_PROVIDER_RESPONSE_BYTES,
) -> bool:
    if actual_bytes is not None and actual_bytes > max_bytes:
        return True
    if content_length is None:
        return False
    try:
        declared_length = int(content_length.strip())
    except ValueError:
        return False
    return declared_length > max_bytes


def ai_json_content_type(content_type: str | None) -> bool:
    if content_type is None:
        return False
    media_type = content_type.split(";", maxsplit=1)[0].strip().casefold()
    return media_type == "application/json" or media_type.endswith("+json")


def decode_ai_json_content(content: bytes) -> str:
    try:
        return content.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ApiError(502, "ai_invalid_response", "AI enrichment returned non-UTF-8 JSON.") from exc


async def read_limited_ai_response_content(response: httpx.Response) -> bytes:
    content = bytearray()
    async for chunk in response.aiter_bytes():
        content.extend(chunk)
        if ai_response_too_large(None, actual_bytes=len(content)):
            raise ApiError(502, "ai_invalid_response", "AI enrichment response was too large.")
    if len(content) > MAX_AI_PROVIDER_RESPONSE_BYTES:
        raise ApiError(502, "ai_invalid_response", "AI enrichment response was too large.")
    return bytes(content)


def extract_output_text(payload: object) -> str | None:
    if not isinstance(payload, dict):
        return None
    direct = payload.get("output_text")
    if isinstance(direct, str):
        return direct
    output = payload.get("output")
    if not isinstance(output, list):
        return None
    for item in output:
        if not isinstance(item, dict):
            continue
        content = item.get("content")
        if not isinstance(content, list):
            continue
        for content_item in content:
            if not isinstance(content_item, dict):
                continue
            text = content_item.get("text")
            if isinstance(text, str):
                return text
    return None
