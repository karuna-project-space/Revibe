import io

import pytest

from app.services import assistant_tools
from tests.factories import auth_headers, make_authed_user


@pytest.mark.asyncio
async def test_dermatology_vendor_can_be_created_and_searched(
    client, db_session, _in_memory_search
):
    _, owner_token = await make_authed_user(db_session, phone="+14155580001")
    _, admin_token = await make_authed_user(
        db_session, phone="+14155580101", role="admin"
    )

    r = await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": "Skin & Co", "category": "dermatology"},
    )
    assert r.status_code == 201, r.text
    vendor_id = r.json()["id"]
    assert r.json()["category"] == "dermatology"

    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "1 Derm Way",
            "city": "Mumbai",
            "country": "IN",
            "lat": 19.07,
            "lng": 72.87,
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

    r = await client.get("/api/v1/search/?category=dermatology")
    assert r.status_code == 200
    assert any(h["vendor_id"] == vendor_id for h in r.json()["items"])


@pytest.mark.asyncio
async def test_service_requires_consultation_round_trips(client, db_session):
    _, owner_token = await make_authed_user(db_session, phone="+14155580002")
    _, admin_token = await make_authed_user(
        db_session, phone="+14155580102", role="admin"
    )

    r = await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": "Glow Aesthetic", "category": "cosmetology"},
    )
    vendor_id = r.json()["id"]
    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "1 Glow St",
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

    # Service that needs a consult (e.g. Botox)
    r = await client.post(
        "/api/v1/vendors/me/services",
        headers=auth_headers(owner_token),
        json={
            "name": "Botox (per area)",
            "duration_minutes": 30,
            "price_amount_cents": 35000,
            "price_currency": "USD",
            "requires_consultation": True,
        },
    )
    assert r.status_code == 201, r.text
    service_id = r.json()["id"]
    assert r.json()["requires_consultation"] is True

    # Consultation service (no prior consult needed)
    r = await client.post(
        "/api/v1/vendors/me/services",
        headers=auth_headers(owner_token),
        json={
            "name": "Initial consultation",
            "duration_minutes": 30,
            "price_amount_cents": 0,
            "price_currency": "USD",
        },
    )
    assert r.json()["requires_consultation"] is False

    # Public listing surfaces the flag
    r = await client.get(f"/api/v1/vendors/{vendor_id}/services")
    by_id = {s["id"]: s for s in r.json()}
    assert by_id[service_id]["requires_consultation"] is True

    # Assistant tool surfaces the flag too
    customer, _ = await make_authed_user(db_session, phone="+14155580202")
    out = await assistant_tools.dispatch(
        name="list_services",
        tool_input={"vendor_id": vendor_id},
        db=db_session,
        user=customer,
    )
    flags = {s["service_id"]: s["requires_consultation"] for s in out["services"]}
    assert flags[service_id] is True


@pytest.mark.asyncio
async def test_invalid_category_rejected(client, db_session):
    _, owner_token = await make_authed_user(db_session, phone="+14155580003")
    r = await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": "Bad Cat", "category": "barbershop"},  # not in enum
    )
    assert r.status_code == 422
