from fastapi import FastAPI
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

from app.core.config import get_settings


def configure_telemetry(app: FastAPI) -> None:
    settings = get_settings()
    if settings.otel_exporter_otlp_endpoint:
        tracer_provider = TracerProvider(
            resource=Resource.create(
                {
                    "service.name": "smart-tourist-discovery-api",
                    "deployment.environment": settings.environment,
                }
            )
        )
        tracer_provider.add_span_processor(
            BatchSpanProcessor(
                OTLPSpanExporter(endpoint=settings.otel_exporter_otlp_endpoint)
            )
        )
        trace.set_tracer_provider(tracer_provider)
        FastAPIInstrumentor.instrument_app(app)
