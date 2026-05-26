"""Tests for assistant tool dispatch.

Exercises the tool layer directly (no live Anthropic call). The agent loop
itself is integration-tested separately when ANTHROPIC_API_KEY is set.
"""
import io
from datetime import UTC, datetime, timedelta

import pytest

from app.services import assistant_tools
from tests.factories import auth_headers, make_authed_user


async def _seed_vendor_with_service(
    client, db_session, *, owner_phone, admin_phone, lat=12.97, lng=77.59
):
    _, owner_token = await make_authed_user(db_session, phone=owner_phone)
    _, admin_token = await make_authed_user(db_session, phone=admin_phone, role="admin")

    r = await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": "Lotus Spa", "category": "spa", "description": "Calm hands."},
    )
    vendor_id = r.json()["id"]
    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "1 Lotus Way",
            "city": "Bengaluru",
            "country": "IN",
            "lat": lat,
            "lng": lng,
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
            "price_amount_cents": 3500,
            "price_currency": "USD",
        },
    )
    return vendor_id, r.json()["id"]


@pytest.mark.asyncio
async def test_search_then_detail_then_services(client, db_session):
    vendor_id, service_id = await _seed_vendor_with_service(
        client,
        db_session,
        owner_phone="+14155556001",
        admin_phone="+14155556002",
    )
    customer, _ = await make_authed_user(db_session, phone="+14155556101")

    # search_vendors
    out = await assistant_tools.dispatch(
        name="search_vendors",
        tool_input={"q": "Lotus"},
        db=db_session,
        user=customer,
    )
    assert out["total"] == 1
    assert out["results"][0]["vendor_id"] == vendor_id

    # get_vendor_detail
    out = await assistant_tools.dispatch(
        name="get_vendor_detail",
        tool_input={"vendor_id": vendor_id},
        db=db_session,
        user=customer,
    )
    assert out["name"] == "Lotus Spa"
    assert out["primary_location"]["city"] == "Bengaluru"

    # list_services
    out = await assistant_tools.dispatch(
        name="list_services",
        tool_input={"vendor_id": vendor_id},
        db=db_session,
        user=customer,
    )
    assert len(out["services"]) == 1
    assert out["services"][0]["service_id"] == service_id


@pytest.mark.asyncio
async def test_slots_then_booking(client, db_session):
    vendor_id, service_id = await _seed_vendor_with_service(
        client,
        db_session,
        owner_phone="+14155556003",
        admin_phone="+14155556004",
    )
    customer, _ = await make_authed_user(db_session, phone="+14155556102")

    tomorrow = (datetime.now(UTC).date() + timedelta(days=1)).isoformat()
    out = await assistant_tools.dispatch(
        name="list_available_slots",
        tool_input={"vendor_id": vendor_id, "service_id": service_id, "date": tomorrow},
        db=db_session,
        user=customer,
    )
    assert len(out["slots"]) > 0
    first_slot = out["slots"][0]["starts_at"]

    # Book that slot via the tool
    out = await assistant_tools.dispatch(
        name="create_booking",
        tool_input={
            "vendor_id": vendor_id,
            "service_id": service_id,
            "starts_at": first_slot,
        },
        db=db_session,
        user=customer,
    )
    assert out["status"] == "confirmed"
    assert out["total"]["display"] == "$35.00"

    # Second attempt at the same slot blows up
    with pytest.raises(assistant_tools.ToolError):
        await assistant_tools.dispatch(
            name="create_booking",
            tool_input={
                "vendor_id": vendor_id,
                "service_id": service_id,
                "starts_at": first_slot,
            },
            db=db_session,
            user=customer,
        )


@pytest.mark.asyncio
async def test_unknown_tool_raises(db_session):
    customer, _ = await make_authed_user(db_session, phone="+14155556103")
    with pytest.raises(assistant_tools.ToolError):
        await assistant_tools.dispatch(
            name="hack_the_planet",
            tool_input={},
            db=db_session,
            user=customer,
        )
