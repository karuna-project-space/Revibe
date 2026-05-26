import re
from abc import ABC, abstractmethod
from pathlib import Path
from uuid import uuid4

import structlog

from app.core.config import settings

logger = structlog.get_logger()

SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]")


def _safe(name: str) -> str:
    return SAFE_NAME.sub("_", name)[:200]


class StoredObject:
    def __init__(self, key: str, url: str):
        self.key = key
        self.url = url


class StorageProvider(ABC):
    @abstractmethod
    async def save(
        self, *, prefix: str, file_name: str, content: bytes, mime_type: str
    ) -> StoredObject: ...

    @abstractmethod
    def public_url(self, key: str) -> str: ...


class LocalStorageProvider(StorageProvider):
    """Dev-only: writes files under ``settings.local_storage_dir``."""

    def __init__(self, base_dir: Path, base_url: str):
        self.base_dir = base_dir
        self.base_url = base_url.rstrip("/")
        self.base_dir.mkdir(parents=True, exist_ok=True)

    async def save(
        self, *, prefix: str, file_name: str, content: bytes, mime_type: str
    ) -> StoredObject:
        ext = Path(file_name).suffix
        key = f"{prefix.strip('/')}/{uuid4().hex}{ext}"
        path = self.base_dir / key
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        logger.info("storage.saved", key=key, mime=mime_type, bytes=len(content))
        return StoredObject(key=key, url=self.public_url(key))

    def public_url(self, key: str) -> str:
        return f"{self.base_url}/{key}"


class S3StorageProvider(StorageProvider):
    """Stub for production S3 — wire up boto3 when AWS creds are configured."""

    async def save(
        self, *, prefix: str, file_name: str, content: bytes, mime_type: str
    ) -> StoredObject:
        raise NotImplementedError("S3 storage not wired up yet")

    def public_url(self, key: str) -> str:
        return f"{settings.cloudfront_base_url}/{key}" if settings.cloudfront_base_url else key


def get_storage_provider() -> StorageProvider:
    if settings.environment == "production":
        return S3StorageProvider()
    return LocalStorageProvider(
        base_dir=Path(settings.local_storage_dir),
        base_url=settings.local_storage_base_url,
    )


__all__ = [
    "LocalStorageProvider",
    "S3StorageProvider",
    "StorageProvider",
    "StoredObject",
    "_safe",
    "get_storage_provider",
]
