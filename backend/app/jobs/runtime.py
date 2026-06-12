import asyncio
from collections.abc import Awaitable
from typing import TypeVar

from app.core.database import engine

T = TypeVar("T")


def run_async_job(awaitable: Awaitable[T]) -> T:
    return asyncio.run(_run_and_dispose_engine(awaitable))


async def _run_and_dispose_engine(awaitable: Awaitable[T]) -> T:
    try:
        return await awaitable
    finally:
        await engine.dispose()
