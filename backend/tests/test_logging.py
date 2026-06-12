from app.core.logging import safe_log_error, safe_log_text


def test_safe_log_text_redacts_assignment_and_header_secrets() -> None:
    value = safe_log_text(
        "request failed password: hunter2 authorization: Bearer abc.def.ghi "
        "api key = AIzaSecretValue1234567890"
    )

    assert "hunter2" not in value
    assert "abc.def.ghi" not in value
    assert "AIzaSecretValue" not in value
    assert "password=[redacted]" in value
    assert "authorization=[redacted]" in value
    assert "api key=[redacted]" in value


def test_safe_log_error_bounds_controls_and_url_credentials() -> None:
    error = RuntimeError(
        "bad\nredis://user:secret@example.com/0 token=abcdef " + ("x" * 500)
    )

    value = safe_log_error(error)

    assert "\n" not in value
    assert "user:secret" not in value
    assert "abcdef" not in value
    assert len(value) <= 240
