import os

os.environ["ENVIRONMENT"] = "test"
os.environ["DATABASE_URL"] = "postgresql+asyncpg://places:places@localhost:5432/places_test"
os.environ["REDIS_URL"] = "redis://localhost:6379/0"
os.environ["JWT_SECRET_KEY"] = "test-secret-with-enough-length"  # noqa: S105
os.environ["GOOGLE_PLACES_API_KEY"] = "test-google-key"  # noqa: S105
os.environ["OPENAI_API_KEY"] = "test-openai-key"  # noqa: S105
