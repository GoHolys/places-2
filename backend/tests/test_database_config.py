from app.core.database import sync_database_url


def test_sync_database_url_uses_declared_psycopg_driver_for_alembic() -> None:
    url = "postgresql+asyncpg://places:places@postgres:5432/places"

    assert sync_database_url(url) == "postgresql+psycopg://places:places@postgres:5432/places"


def test_sync_database_url_leaves_non_asyncpg_urls_unchanged() -> None:
    url = "postgresql+psycopg://places:places@postgres:5432/places"

    assert sync_database_url(url) == url
