from opensearchpy._async.client import AsyncOpenSearch

from app.core.config import settings

_client: AsyncOpenSearch | None = None


def get_opensearch_client() -> AsyncOpenSearch:
    global _client
    if _client is None:
        _client = AsyncOpenSearch(
            hosts=[settings.opensearch_url],
            verify_certs=False,
            ssl_show_warn=False,
            timeout=10,
            max_retries=2,
        )
    return _client


async def close_opensearch_client() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None
