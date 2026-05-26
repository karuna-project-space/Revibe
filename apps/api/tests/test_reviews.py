import io
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.db.models.booking import Booking
from app.db.models.service import Service
from app.db.models.vendor import Vendor
from tests.factories import auth_headers, make_authed_user


async def _vendor_with_service(
    client,
    db_session,
    *,
    owner_phone,
    admin_phone,
    name="Calm Spa",
    price_cents=8000,
):
    _, owner_token = await make_authed_user(db_session, phone=owner_phone)
    _, admin_token = await make_authed_user(db_session, phone=admin_phone, role="admin")

    r = await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": name, "category": "spa"},
    )
    vendor_id = r.json()["id"]
    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "1 Quiet St",
            "city": "Pune",
            "country": "IN",
            "lat": 18.52,
            "lng": 73.85,
        },
    )
    for doc_type in ("business_license", "id_proof"):
        await client.post(
            "/api/v1/vendors/me/documents",
            headers=auth_headers(owner_token),
            data={"doc_type": doc_type},
            files={"file": (f"{doc_type}.pdf", io.BytesIO(b"x"), "application/pdf")},
        )
    await client.post("/api/v1/vendors/me/submit", headers=auth_headers(owner_token))
    await client.post(
        f"/api/v1/admin/vendors/{vendor_id}/approve", headers=auth_headers(admin_token)
    )
    r = await client.post(
        "/api/v1/vendors/me/services",
        headers=auth_headers(owner_token),
        json={
            "name": "Reflexology",
            "duration_minutes": 45,
            "price_amount_cents": price_cents,
            "price_currency": "USD",
        },
    )
    return vendor_id, r.json()["id"]


async def _past_booking(
    db_session, *, vendor_id: str, service_id: str, customer_id
) -> str:
    """Insert a past, completed booking directly (slot-checker wouldn't allow it)."""
    starts = datetime.now(UTC) - timedelta(days=2)
    booking = Booking(
        customer_id=customer_id,
        vendor_id=vendor_id,
        service_id=service_id,
        starts_at=starts,
        ends_at=starts + timedelta(minutes=45),
        status="completed",
        total_amount_cents=8000,
        currency="USD",
    )
    db_session.add(booking)
    await db_session.commit()
    await db_session.refresh(booking)
    return str(booking.id)


@pytest.mark.asyncio
async def test_review_updates_vendor_aggregate_and_index(client, db_session, _in_memory_search):
    vendor_id, service_id = await _vendor_with_service(
        client, db_session, owner_phone="+14155570001", admin_phone="+14155579001"
    )
    customer, customer_token = await make_authed_user(db_session, phone="+14155570101")
    booking_id = await _past_booking(
        db_session, vendor_id=vendor_id, service_id=service_id, customer_id=customer.id
    )

    r = await client.post(
        f"/api/v1/bookings/{booking_id}/review",
        headers=auth_headers(customer_token),
        json={"rating": 5, "body": "Wonderful, deeply relaxing."},
    )
    assert r.status_code == 201, r.text
    assert r.json()["rating"] == 5

    # Vendor aggregate updated
    vendor = await db_session.scalar(select(Vendor).where(Vendor.id == vendor_id))
    await db_session.refresh(vendor)
    assert vendor.rating_count == 1
    assert float(vendor.rating_avg) == 5.0

    # Search index updated — filtering by min_rating=5 finds it
    r = await client.get("/api/v1/search/?min_rating=5")
    assert any(h["vendor_id"] == vendor_id for h in r.json()["items"])


@pytest.mark.asyncio
async def test_one_review_per_booking(client, db_session):
    vendor_id, service_id = await _vendor_with_service(
        client, db_session, owner_phone="+14155570002", admin_phone="+14155579002"
    )
    customer, customer_token = await make_authed_user(db_session, phone="+14155570102")
    booking_id = await _past_booking(
        db_session, vendor_id=vendor_id, service_id=service_id, customer_id=customer.id
    )

    r1 = await client.post(
        f"/api/v1/bookings/{booking_id}/review",
        headers=auth_headers(customer_token),
        json={"rating": 4},
    )
    assert r1.status_code == 201
    r2 = await client.post(
        f"/api/v1/bookings/{booking_id}/review",
        headers=auth_headers(customer_token),
        json={"rating": 3},
    )
    assert r2.status_code == 409


@pytest.mark.asyncio
async def test_future_booking_cannot_be_reviewed(client, db_session):
    vendor_id, service_id = await _vendor_with_service(
        client, db_session, owner_phone="+14155570003", admin_phone="+14155579003"
    )
    customer, customer_token = await make_authed_user(db_session, phone="+14155570103")

    # Insert a booking in the future
    starts = datetime.now(UTC) + timedelta(days=2)
    future_booking = Booking(
        customer_id=customer.id,
        vendor_id=vendor_id,
        service_id=service_id,
        starts_at=starts,
        ends_at=starts + timedelta(minutes=45),
        status="confirmed",
        total_amount_cents=8000,
        currency="USD",
    )
    db_session.add(future_booking)
    await db_session.commit()
    await db_session.refresh(future_booking)

    r = await client.post(
        f"/api/v1/bookings/{future_booking.id}/review",
        headers=auth_headers(customer_token),
        json={"rating": 5},
    )
    assert r.status_code == 404


@pytest.mark.asyncio
async def test_search_min_rating_filters_out_unrated(client, db_session, _in_memory_search):
    vendor_a, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155570004", admin_phone="+14155579004",
        name="Rated Spa",
    )
    vendor_b, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155570005", admin_phone="+14155579004",
        name="Unrated Spa",
    )

    # Rate only A
    customer, customer_token = await make_authed_user(db_session, phone="+14155570104")
    rated_service = await db_session.scalar(
        select(Service).where(Service.vendor_id == vendor_a)
    )
    bid = await _past_booking(
        db_session,
        vendor_id=vendor_a,
        service_id=str(rated_service.id),
        customer_id=customer.id,
    )
    await client.post(
        f"/api/v1/bookings/{bid}/review",
        headers=auth_headers(customer_token),
        json={"rating": 5},
    )

    r = await client.get("/api/v1/search/?min_rating=4")
    ids = [h["vendor_id"] for h in r.json()["items"]]
    assert vendor_a in ids
    assert vendor_b not in ids


@pytest.mark.asyncio
async def test_search_sort_by_price_asc(client, db_session, _in_memory_search):
    cheap, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155570006", admin_phone="+14155579005",
        name="Cheap Spa", price_cents=2500,
    )
    pricey, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155570007", admin_phone="+14155579005",
        name="Pricey Spa", price_cents=12000,
    )

    r = await client.get("/api/v1/search/?sort_by=price_asc")
    items = r.json()["items"]
    assert items[0]["vendor_id"] == cheap
    assert items[-1]["vendor_id"] == pricey


@pytest.mark.asyncio
async def test_search_max_price_filter(client, db_session, _in_memory_search):
    affordable, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155570008", admin_phone="+14155579006",
        name="Affordable", price_cents=3000,
    )
    too_pricey, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155570009", admin_phone="+14155579006",
        name="Too Pricey", price_cents=20000,
    )

    r = await client.get("/api/v1/search/?max_price_cents=5000")
    ids = [h["vendor_id"] for h in r.json()["items"]]
    assert affordable in ids
    assert too_pricey not in ids


@pytest.mark.asyncio
async def test_vendor_rating_endpoint(client, db_session):
    vendor_id, service_id = await _vendor_with_service(
        client, db_session, owner_phone="+14155570010", admin_phone="+14155579007"
    )
    customer, customer_token = await make_authed_user(db_session, phone="+14155570105")
    bid = await _past_booking(
        db_session, vendor_id=vendor_id, service_id=service_id, customer_id=customer.id
    )
    await client.post(
        f"/api/v1/bookings/{bid}/review",
        headers=auth_headers(customer_token),
        json={"rating": 4},
    )

    r = await client.get(f"/api/v1/vendors/{vendor_id}/rating")
    body = r.json()
    assert body["rating_count"] == 1
    assert body["rating_avg"] == 4.0
