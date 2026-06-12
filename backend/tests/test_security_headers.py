from starlette.responses import Response

from app.core.security_headers import apply_security_headers, should_prevent_http_cache


def test_security_headers_apply_baseline_headers() -> None:
    response = Response()

    apply_security_headers(response, production=False, prevent_http_cache=True)

    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"
    assert (
        response.headers["Permissions-Policy"]
        == "camera=(), geolocation=(), microphone=()"
    )
    assert response.headers["Cache-Control"] == "no-store"
    assert "Strict-Transport-Security" not in response.headers


def test_security_headers_add_production_only_headers() -> None:
    response = Response()

    apply_security_headers(response, production=True, prevent_http_cache=True)

    assert response.headers["Strict-Transport-Security"] == "max-age=31536000; includeSubDomains"
    assert response.headers["Content-Security-Policy"] == "default-src 'none'"


def test_security_headers_preserve_existing_cache_and_security_header_overrides() -> None:
    response = Response(headers={"X-Frame-Options": "SAMEORIGIN"})

    apply_security_headers(response, production=True, prevent_http_cache=False)

    assert response.headers["X-Frame-Options"] == "SAMEORIGIN"
    assert "Cache-Control" not in response.headers


def test_photo_proxy_can_be_http_cached_by_infrastructure() -> None:
    assert not should_prevent_http_cache(
        "/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/photo"
    )
    assert should_prevent_http_cache("/discovery/nearby")
    assert should_prevent_http_cache("/places/not-a-uuid/photo")
    assert should_prevent_http_cache("/users/avatar/photo")
    assert should_prevent_http_cache(
        "/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/photo/extra"
    )
