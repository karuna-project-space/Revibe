from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import UTC, datetime
from math import asin, cos, radians, sin, sqrt
from typing import Any, Literal
from uuid import UUID

import structlog
from opensearchpy import NotFoundError
from opensearchpy.exceptions import OpenSearchException

from app.core.opensearch import get_opensearch_client

logger = structlog.get_logger()

VENDOR_INDEX = "vendors"
SortBy = Literal["relevance", "distance", "rating", "price_asc", "price_desc"]

VENDOR_INDEX_MAPPING: dict[str, Any] = {
    "settings": {
        "analysis": {
            "analyzer": {
                "name_analyzer": {
                    "type": "custom",
                    "tokenizer": "standard",
                    "filter": ["lowercase", "asciifolding"],
                }
            }
        }
    },
    "mappings": {
        "properties": {
            "vendor_id": {"type": "keyword"},
            "name": {
                "type": "text",
                "analyzer": "name_analyzer",
                "fields": {"keyword": {"type": "keyword"}},
            },
            "slug": {"type": "keyword"},
            "category": {"type": "keyword"},
            "description": {"type": "text"},
            "status": {"type": "keyword"},
            "primary_city": {"type": "keyword"},
            "primary_country": {"type": "keyword"},
            "primary_address": {"type": "text"},
            "primary_geo": {"type": "geo_point"},
            "rating_avg": {"type": "float"},
            "rating_count": {"type": "integer"},
            "min_price_cents": {"type": "integer"},
            "max_price_cents": {"type": "integer"},
            "indexed_at": {"type": "date"},
        }
    },
}


@dataclass
class IndexedLocation:
    address_line1: str
    city: str
    country: str
    lat: float
    lng: float


@dataclass
class IndexedVendor:
    vendor_id: UUID
    name: str
    slug: str
    category: str
    description: str | None
    primary_location: IndexedLocation | None
    rating_avg: float | None = None
    rating_count: int = 0
    min_price_cents: int | None = None
    max_price_cents: int | None = None
    cover_image_url: str | None = None


@dataclass
class SearchHit:
    vendor_id: str
    name: str
    slug: str
    category: str
    description: str | None
    primary_city: str | None
    primary_country: str | None
    primary_address: str | None
    primary_lat: float | None
    primary_lng: float | None
    distance_km: float | None
    rating_avg: float | None
    rating_count: int
    min_price_cents: int | None
    max_price_cents: int | None
    cover_image_url: str | None


@dataclass
class SearchResult:
    hits: list[SearchHit] = field(default_factory=list)
    total: int = 0


def _doc_from(vendor: IndexedVendor) -> dict[str, Any]:
    loc = vendor.primary_location
    doc: dict[str, Any] = {
        "vendor_id": str(vendor.vendor_id),
        "name": vendor.name,
        "slug": vendor.slug,
        "category": vendor.category,
        "description": vendor.description,
        "status": "approved",
        "rating_avg": vendor.rating_avg,
        "rating_count": vendor.rating_count,
        "min_price_cents": vendor.min_price_cents,
        "max_price_cents": vendor.max_price_cents,
        "cover_image_url": vendor.cover_image_url,
        "indexed_at": datetime.now(UTC).isoformat(),
    }
    if loc is not None:
        doc.update(
            {
                "primary_address": loc.address_line1,
                "primary_city": loc.city,
                "primary_country": loc.country,
                "primary_geo": {"lat": loc.lat, "lon": loc.lng},
            }
        )
    return doc


def _hit_from_doc(
    src: dict[str, Any], *, distance_km: float | None = None
) -> SearchHit:
    geo = src.get("primary_geo") or {}
    return SearchHit(
        vendor_id=src["vendor_id"],
        name=src["name"],
        slug=src["slug"],
        category=src["category"],
        description=src.get("description"),
        primary_city=src.get("primary_city"),
        primary_country=src.get("primary_country"),
        primary_address=src.get("primary_address"),
        primary_lat=geo.get("lat"),
        primary_lng=geo.get("lon"),
        distance_km=distance_km,
        rating_avg=src.get("rating_avg"),
        rating_count=int(src.get("rating_count") or 0),
        min_price_cents=src.get("min_price_cents"),
        max_price_cents=src.get("max_price_cents"),
        cover_image_url=src.get("cover_image_url"),
    )


class SearchBackend(ABC):
    @abstractmethod
    async def ensure_ready(self) -> None: ...

    @abstractmethod
    async def index_vendor(self, vendor: IndexedVendor) -> None: ...

    @abstractmethod
    async def delete_vendor(self, vendor_id: UUID) -> None: ...

    @abstractmethod
    async def search(
        self,
        *,
        q: str | None = None,
        category: str | None = None,
        country: str | None = None,
        lat: float | None = None,
        lng: float | None = None,
        radius_km: float | None = None,
        min_rating: float | None = None,
        max_price_cents: int | None = None,
        sort_by: SortBy = "relevance",
        limit: int = 20,
        offset: int = 0,
    ) -> SearchResult: ...


class OpenSearchBackend(SearchBackend):
    def __init__(self, index: str = VENDOR_INDEX) -> None:
        self.index = index

    async def ensure_ready(self) -> None:
        client = get_opensearch_client()
        if not await client.indices.exists(index=self.index):
            await client.indices.create(index=self.index, body=VENDOR_INDEX_MAPPING)
            return
        # Index exists — make sure new fields are mapped. put_mapping is
        # idempotent for compatible additions.
        try:
            await client.indices.put_mapping(
                index=self.index,
                body=VENDOR_INDEX_MAPPING["mappings"],
            )
        except OpenSearchException as e:
            logger.warning("search.put_mapping_failed", error=str(e))

    async def index_vendor(self, vendor: IndexedVendor) -> None:
        client = get_opensearch_client()
        await self.ensure_ready()
        await client.index(
            index=self.index,
            id=str(vendor.vendor_id),
            body=_doc_from(vendor),
            refresh="wait_for",
        )

    async def delete_vendor(self, vendor_id: UUID) -> None:
        client = get_opensearch_client()
        try:
            await client.delete(index=self.index, id=str(vendor_id), refresh="wait_for")
        except NotFoundError:
            pass

    async def search(
        self,
        *,
        q: str | None = None,
        category: str | None = None,
        country: str | None = None,
        lat: float | None = None,
        lng: float | None = None,
        radius_km: float | None = None,
        min_rating: float | None = None,
        max_price_cents: int | None = None,
        sort_by: SortBy = "relevance",
        limit: int = 20,
        offset: int = 0,
    ) -> SearchResult:
        client = get_opensearch_client()
        await self.ensure_ready()

        must: list[dict[str, Any]] = []
        filters: list[dict[str, Any]] = [{"term": {"status": "approved"}}]
        if country:
            filters.append({"term": {"primary_country": country.upper()}})

        if q:
            must.append(
                {
                    "multi_match": {
                        "query": q,
                        "fields": ["name^3", "description"],
                        "type": "best_fields",
                        "fuzziness": "AUTO",
                    }
                }
            )

        if category:
            filters.append({"term": {"category": category}})

        if min_rating is not None:
            filters.append({"range": {"rating_avg": {"gte": min_rating}}})

        if max_price_cents is not None:
            # vendor has at least one service ≤ max_price_cents
            filters.append({"range": {"min_price_cents": {"lte": max_price_cents}}})

        geo_filter_active = lat is not None and lng is not None
        if geo_filter_active:
            radius = f"{radius_km or 25}km"
            filters.append(
                {
                    "geo_distance": {
                        "distance": radius,
                        "primary_geo": {"lat": lat, "lon": lng},
                    }
                }
            )

        sort = _opensearch_sort(sort_by, lat, lng, geo_filter_active)

        body = {
            "from": offset,
            "size": limit,
            "query": {"bool": {"must": must, "filter": filters}},
            "sort": sort,
        }

        result = await client.search(index=self.index, body=body)
        total = result["hits"]["total"]["value"]
        hits: list[SearchHit] = []
        for h in result["hits"]["hits"]:
            src = h["_source"]
            distance: float | None = None
            sort_arr = h.get("sort")
            if (
                geo_filter_active
                and sort_by in ("distance", "relevance")
                and isinstance(sort_arr, list)
                and sort_arr
                and isinstance(sort_arr[0], (int, float))
            ):
                distance = float(sort_arr[0])
            hits.append(_hit_from_doc(src, distance_km=distance))
        return SearchResult(hits=hits, total=total)


def _opensearch_sort(
    sort_by: SortBy, lat: float | None, lng: float | None, geo_active: bool
) -> list[dict[str, Any]]:
    if sort_by == "rating":
        return [
            {"rating_avg": {"order": "desc", "missing": "_last"}},
            {"rating_count": {"order": "desc"}},
        ]
    if sort_by == "price_asc":
        return [{"min_price_cents": {"order": "asc", "missing": "_last"}}]
    if sort_by == "price_desc":
        return [{"min_price_cents": {"order": "desc", "missing": "_last"}}]
    if sort_by == "distance" and geo_active:
        return [
            {
                "_geo_distance": {
                    "primary_geo": {"lat": lat, "lon": lng},
                    "order": "asc",
                    "unit": "km",
                }
            }
        ]
    # relevance (default) — when geo is active, distance becomes a tie-breaker
    sort: list[dict[str, Any]] = [{"_score": {"order": "desc"}}]
    if geo_active:
        sort.insert(
            0,
            {
                "_geo_distance": {
                    "primary_geo": {"lat": lat, "lon": lng},
                    "order": "asc",
                    "unit": "km",
                }
            },
        )
    return sort


class InMemorySearchBackend(SearchBackend):
    """For tests. Mirrors OpenSearchBackend semantics in Python."""

    def __init__(self) -> None:
        self._docs: dict[str, dict[str, Any]] = {}

    async def ensure_ready(self) -> None:
        return None

    async def index_vendor(self, vendor: IndexedVendor) -> None:
        self._docs[str(vendor.vendor_id)] = _doc_from(vendor)

    async def delete_vendor(self, vendor_id: UUID) -> None:
        self._docs.pop(str(vendor_id), None)

    async def search(
        self,
        *,
        q: str | None = None,
        category: str | None = None,
        country: str | None = None,
        lat: float | None = None,
        lng: float | None = None,
        radius_km: float | None = None,
        min_rating: float | None = None,
        max_price_cents: int | None = None,
        sort_by: SortBy = "relevance",
        limit: int = 20,
        offset: int = 0,
    ) -> SearchResult:
        candidates = [d for d in self._docs.values() if d.get("status") == "approved"]
        if category:
            candidates = [d for d in candidates if d.get("category") == category]
        if country:
            cc = country.upper()
            candidates = [d for d in candidates if d.get("primary_country") == cc]
        if q:
            ql = q.lower()
            candidates = [
                d
                for d in candidates
                if ql in (d.get("name") or "").lower()
                or ql in (d.get("description") or "").lower()
            ]
        if min_rating is not None:
            candidates = [
                d for d in candidates if (d.get("rating_avg") or 0) >= min_rating
            ]
        if max_price_cents is not None:
            candidates = [
                d
                for d in candidates
                if d.get("min_price_cents") is not None
                and d["min_price_cents"] <= max_price_cents
            ]

        scored: list[tuple[dict[str, Any], float | None]] = []
        for d in candidates:
            distance: float | None = None
            geo = d.get("primary_geo")
            if lat is not None and lng is not None and geo:
                distance = _haversine_km(lat, lng, geo["lat"], geo["lon"])
                if radius_km is not None and distance > radius_km:
                    continue
            scored.append((d, distance))

        if sort_by == "rating":
            scored.sort(key=lambda p: (-(p[0].get("rating_avg") or -1.0)))
        elif sort_by == "price_asc":
            scored.sort(
                key=lambda p: (
                    p[0].get("min_price_cents") is None,
                    p[0].get("min_price_cents") or 0,
                )
            )
        elif sort_by == "price_desc":
            scored.sort(
                key=lambda p: -(p[0].get("min_price_cents") or 0),
            )
        elif lat is not None and lng is not None:
            scored.sort(key=lambda p: (p[1] is None, p[1] or 0.0))

        sliced = scored[offset : offset + limit]
        hits = [_hit_from_doc(d, distance_km=dist) for d, dist in sliced]
        return SearchResult(hits=hits, total=len(scored))


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    dlat = radians(lat2 - lat1)
    dlng = radians(lng2 - lng1)
    a = (
        sin(dlat / 2) ** 2
        + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlng / 2) ** 2
    )
    return 2 * r * asin(sqrt(a))


# Module-level factory so it can be monkeypatched in tests (same pattern as sms/storage)
_default_backend: SearchBackend | None = None


def get_search_backend() -> SearchBackend:
    global _default_backend
    if _default_backend is None:
        _default_backend = OpenSearchBackend()
    return _default_backend


def set_search_backend(backend: SearchBackend) -> None:
    global _default_backend
    _default_backend = backend


async def safe_index_vendor(vendor: IndexedVendor) -> None:
    try:
        await get_search_backend().index_vendor(vendor)
    except OpenSearchException as e:
        logger.warning("search.index_failed", vendor_id=str(vendor.vendor_id), error=str(e))


async def safe_delete_vendor(vendor_id: UUID) -> None:
    try:
        await get_search_backend().delete_vendor(vendor_id)
    except OpenSearchException as e:
        logger.warning("search.delete_failed", vendor_id=str(vendor_id), error=str(e))


__all__ = [
    "IndexedLocation",
    "IndexedVendor",
    "InMemorySearchBackend",
    "OpenSearchBackend",
    "SearchBackend",
    "SearchHit",
    "SearchResult",
    "SortBy",
    "VENDOR_INDEX",
    "VENDOR_INDEX_MAPPING",
    "get_search_backend",
    "safe_delete_vendor",
    "safe_index_vendor",
    "set_search_backend",
]
