import io
from datetime import UTC, datetime, timedelta

import pytest

from tests.factories import auth_headers, make_authed_user


async def _approve_vendor_with_service(
    client,
    db_session,
    *,
    owner_phone: str,
    admin_phone: str,
    vendor_name: str = "Test Spa",
    duration_minutes: int = 60,
    price_cents: int = 8000,
) -> tuple[str, str, str]:
    """Returns (owner_token, vendor_id, service_id)."""
    _, owner_token = await make_authed_user(db_session, phone=owner_phone)
    _, admin_token = await make_authed_user(db_session, phone=admin_phone, role="admin")

    r = await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": vendor_name, "category": "spa"},
    )
    vendor_id = r.json()["id"]
    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "1 Bliss St",
            "city": "Bengaluru",
            "country": "IN",
            "lat": 12.97,
            "lng": 77.59,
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
        f"/api/v1/admin/vendors/{vendor_id}/approve",
        headers=auth_headers(admin_token),
    )

    r = await client.post(
        "/api/v1/vendors/me/services",
        headers=auth_headers(owner_token),
        json={
            "name": "Swedish Massage",
            "description": "60-minute full body relaxation",
            "duration_minutes": duration_minutes,
            "price_amount_cents": price_cents,
            "price_currency": "INR",
        },
    )
    assert r.status_code == 201
    service_id = r.json()["id"]
    return owner_token, vendor_id, service_id


@pytest.mark.asyncio
async def test_slots_excludes_existing_bookings(client, db_session):
    _, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155557001", admin_phone="+14155558001"
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155557101")

    tomorrow = (datetime.now(UTC).date() + timedelta(days=1)).isoformat()
    r = await client.get(
        f"/api/v1/vendors/{vendor_id}/services/{service_id}/slots?date={tomorrow}"
    )
    assert r.status_code == 200, r.text
    initial_slots = r.json()["slots"]
    assert len(initial_slots) > 0
    first = initial_slots[0]["starts_at"]

    # Book that slot
    r = await client.post(
        "/api/v1/bookings/",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "service_id": service_id, "starts_at": first},
    )
    assert r.status_code == 201, r.text

    # That slot is now gone
    r = await client.get(
        f"/api/v1/vendors/{vendor_id}/services/{service_id}/slots?date={tomorrow}"
    )
    after = [s["starts_at"] for s in r.json()["slots"]]
    assert first not in after


@pytest.mark.asyncio
async def test_double_booking_rejected(client, db_session):
    _, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155557002", admin_phone="+14155558002"
    )
    _, c1 = await make_authed_user(db_session, phone="+14155557201")
    _, c2 = await make_authed_user(db_session, phone="+14155557202")

    tomorrow = (datetime.now(UTC).date() + timedelta(days=1)).isoformat()
    r = await client.get(
        f"/api/v1/vendors/{vendor_id}/services/{service_id}/slots?date={tomorrow}"
    )
    slot = r.json()["slots"][0]["starts_at"]

    r1 = await client.post(
        "/api/v1/bookings/",
        headers=auth_headers(c1),
        json={"vendor_id": vendor_id, "service_id": service_id, "starts_at": slot},
    )
    assert r1.status_code == 201

    r2 = await client.post(
        "/api/v1/bookings/",
        headers=auth_headers(c2),
        json={"vendor_id": vendor_id, "service_id": service_id, "starts_at": slot},
    )
    assert r2.status_code == 409


@pytest.mark.asyncio
async def test_past_slot_rejected(client, db_session):
    _, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155557003", admin_phone="+14155558003"
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155557301")

    past = (datetime.now(UTC) - timedelta(days=1)).replace(hour=10, minute=0).isoformat()
    r = await client.post(
        "/api/v1/bookings/",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "service_id": service_id, "starts_at": past},
    )
    assert r.status_code == 409


@pytest.mark.asyncio
async def test_list_my_bookings(client, db_session):
    _, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155557004", admin_phone="+14155558004"
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155557401")

    tomorrow = (datetime.now(UTC).date() + timedelta(days=1)).isoformat()
    r = await client.get(
        f"/api/v1/vendors/{vendor_id}/services/{service_id}/slots?date={tomorrow}"
    )
    slot = r.json()["slots"][0]["starts_at"]

    await client.post(
        "/api/v1/bookings/",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "service_id": service_id, "starts_at": slot},
    )

    r = await client.get("/api/v1/bookings/me", headers=auth_headers(customer_token))
    assert r.status_code == 200
    bookings = r.json()
    assert len(bookings) == 1
    assert bookings[0]["status"] == "confirmed"
    assert bookings[0]["total_amount_cents"] == 8000
    assert bookings[0]["currency"] == "INR"
