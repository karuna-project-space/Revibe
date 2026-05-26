from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from opensearchpy.exceptions import OpenSearchException

from app.schemas.search import (
    SearchHitOut,
    SearchLocation,
    SearchResultOut,
    SortBy,
)
from app.schemas.vendor import VendorCategory
from app.services import search as search_svc

router = APIRouter()


@router.get("/", response_model=SearchResultOut)
async def search(
    q: Annotated[str | None, Query(min_length=1, max_length=200)] = None,
    category: Annotated[VendorCategory | None, Query()] = None,
    country: Annotated[
        str | None, Query(min_length=2, max_length=2, pattern=r"^[A-Za-z]{2}$")
    ] = None,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lng: Annotated[float | None, Query(ge=-180, le=180)] = None,
    radius_km: Annotated[float | None, Query(gt=0, le=200)] = None,
    min_rating: Annotated[float | None, Query(ge=0, le=5)] = None,
    max_price_cents: Annotated[int | None, Query(ge=0)] = None,
    sort_by: Annotated[SortBy, Query()] = "relevance",
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=10_000)] = 0,
) -> SearchResultOut:
    if (lat is None) != (lng is None):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "lat and lng must be provided together",
        )
    if sort_by == "distance" and lat is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "sort_by=distance requires lat and lng",
        )

    backend = search_svc.get_search_backend()
    try:
        result = await backend.search(
            q=q,
            category=category,
            country=country.upper() if country else None,
            lat=lat,
            lng=lng,
            radius_km=radius_km,
            min_rating=min_rating,
            max_price_cents=max_price_cents,
            sort_by=sort_by,
            limit=limit,
            offset=offset,
        )
    except OpenSearchException as e:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, f"Search unavailable: {e}"
        ) from None

    items = [
        SearchHitOut(
            vendor_id=hit.vendor_id,
            name=hit.name,
            slug=hit.slug,
            category=hit.category,  # type: ignore[arg-type]
            description=hit.description,
            primary_location=SearchLocation(
                address_line1=hit.primary_address,
                city=hit.primary_city,
                country=hit.primary_country,
                lat=hit.primary_lat,
                lng=hit.primary_lng,
            ),
            distance_km=hit.distance_km,
            rating_avg=hit.rating_avg,
            rating_count=hit.rating_count,
            min_price_cents=hit.min_price_cents,
            max_price_cents=hit.max_price_cents,
            cover_image_url=hit.cover_image_url,
        )
        for hit in result.hits
    ]
    return SearchResultOut(items=items, total=result.total, limit=limit, offset=offset)
