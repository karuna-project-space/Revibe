import os
import tempfile
from collections.abc import AsyncIterator
from pathlib import Path

import fakeredis.aioredis
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.core.redis_client import get_redis
from app.db import models  # noqa: F401  register mappers
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.services import search as search_module
from app.services import storage as storage_module

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+asyncpg://revibe:revibe_dev@localhost:5432/revibe_test",
)


@pytest_asyncio.fixture(scope="session")
async def _engine():
    settings.environment = "test"
    engine = create_async_engine(TEST_DATABASE_URL, future=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest_asyncio.fixture
async def db_session(_engine) -> AsyncIterator[AsyncSession]:
    SessionMaker = async_sessionmaker(_engine, expire_on_commit=False)
    async with SessionMaker() as session:
        yield session
        await session.rollback()


@pytest.fixture
def fake_redis():
    return fakeredis.aioredis.FakeRedis(decode_responses=True)


@pytest.fixture(autouse=True)
def _tmp_storage(monkeypatch):
    """Redirect uploads to a temp dir so tests never touch real storage."""
    with tempfile.TemporaryDirectory() as tmp:
        provider = storage_module.LocalStorageProvider(
            base_dir=Path(tmp), base_url="http://test/static"
        )
        monkeypatch.setattr(storage_module, "get_storage_provider", lambda: provider)
        yield


@pytest.fixture(autouse=True)
def _in_memory_search(monkeypatch):
    """Swap OpenSearch for an in-memory backend; isolated per test."""
    backend = search_module.InMemorySearchBackend()
    monkeypatch.setattr(search_module, "get_search_backend", lambda: backend)
    yield backend


@pytest_asyncio.fixture
async def client(_engine, fake_redis) -> AsyncIterator[AsyncClient]:
    SessionMaker = async_sessionmaker(_engine, expire_on_commit=False)

    async def _override_db() -> AsyncIterator[AsyncSession]:
        async with SessionMaker() as session:
            yield session

    def _override_redis():
        return fake_redis

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_redis] = _override_redis

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()
