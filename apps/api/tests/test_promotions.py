import io
from datetime import UTC, datetime, timedelta

import pytest

from tests.factories import auth_headers, make_authed_user


async def _approve_vendor_with_service(
    client,
    db_session,
    *,
    owner_phone,
    admin_phone,
    price_cents=10000,
):
    _, owner_token = await make_authed_user(db_session, phone=owner_phone)
    _, admin_token = await make_authed_user(db_session, phone=admin_phone, role="admin")

    r = await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": "Promo Spa", "category": "spa"},
    )
    vendor_id = r.json()["id"]
    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "1 Promo Way",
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
            "name": "Aromatherapy",
            "duration_minutes": 60,
            "price_amount_cents": price_cents,
            "price_currency": "USD",
        },
    )
    return owner_token, vendor_id, r.json()["id"]


async def _book_first_slot(
    client, *, customer_token, vendor_id, service_id, promo_code=None
):
    tomorrow = (datetime.now(UTC).date() + timedelta(days=1)).isoformat()
    r = await client.get(
        f"/api/v1/vendors/{vendor_id}/services/{service_id}/slots?date={tomorrow}"
    )
    slot = r.json()["slots"][0]["starts_at"]
    body = {"vendor_id": vendor_id, "service_id": service_id, "starts_at": slot}
    if promo_code is not None:
        body["promo_code"] = promo_code
    return await client.post(
        "/api/v1/bookings/", headers=auth_headers(customer_token), json=body
    )


def _window():
    now = datetime.now(UTC)
    return {
        "starts_at": (now - timedelta(hours=1)).isoformat(),
        "ends_at": (now + timedelta(days=7)).isoformat(),
    }


@pytest.mark.asyncio
async def test_codeless_promo_auto_applies(client, db_session):
    owner_token, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155571001", admin_phone="+14155578001"
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155571101")

    await client.post(
        "/api/v1/vendors/me/promotions",
        headers=auth_headers(owner_token),
        json={
            "title": "Launch week",
            "discount_type": "percent",
            "discount_value": 20,
            **_window(),
        },
    )

    r = await _book_first_slot(
        client, customer_token=customer_token, vendor_id=vendor_id, service_id=service_id
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["discount_amount_cents"] == 2000  # 20% of 10000
    assert body["total_amount_cents"] == 8000
    assert body["promotion_id"] is not None


@pytest.mark.asyncio
async def test_code_required_promo_only_with_code(client, db_session):
    owner_token, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155571002", admin_phone="+14155578002"
    )
    _, c1 = await make_authed_user(db_session, phone="+14155571102")
    _, c2 = await make_authed_user(db_session, phone="+14155571103")

    await client.post(
        "/api/v1/vendors/me/promotions",
        headers=auth_headers(owner_token),
        json={
            "code": "vip50",
            "title": "VIP fifty off",
            "discount_type": "fixed",
            "discount_value": 5000,
            **_window(),
        },
    )

    # Without the code → no discount
    r = await _book_first_slot(
        client, customer_token=c1, vendor_id=vendor_id, service_id=service_id
    )
    assert r.json()["discount_amount_cents"] == 0

    # With the code (lowercased input is fine — server normalizes) → discount
    r = await _book_first_slot(
        client,
        customer_token=c2,
        vendor_id=vendor_id,
        service_id=service_id,
        promo_code="vip50",
    )
    assert r.status_code == 201, r.text
    assert r.json()["discount_amount_cents"] == 5000


@pytest.mark.asyncio
async def test_unknown_code_404s(client, db_session):
    _, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155571003", admin_phone="+14155578003"
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155571104")
    r = await _book_first_slot(
        client,
        customer_token=customer_token,
        vendor_id=vendor_id,
        service_id=service_id,
        promo_code="DOES_NOT_EXIST",
    )
    assert r.status_code == 404


@pytest.mark.asyncio
async def test_expired_promo_rejected_when_user_supplies_code(client, db_session):
    owner_token, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155571004", admin_phone="+14155578004"
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155571105")

    # Window already ended yesterday
    now = datetime.now(UTC)
    await client.post(
        "/api/v1/vendors/me/promotions",
        headers=auth_headers(owner_token),
        json={
            "code": "old",
            "title": "Old promo",
            "discount_type": "percent",
            "discount_value": 10,
            "starts_at": (now - timedelta(days=7)).isoformat(),
            "ends_at": (now - timedelta(days=1)).isoformat(),
        },
    )

    r = await _book_first_slot(
        client,
        customer_token=customer_token,
        vendor_id=vendor_id,
        service_id=service_id,
        promo_code="OLD",
    )
    assert r.status_code == 400


@pytest.mark.asyncio
async def test_per_user_cap_enforced(client, db_session):
    owner_token, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155571005", admin_phone="+14155578005"
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155571106")

    await client.post(
        "/api/v1/vendors/me/promotions",
        headers=auth_headers(owner_token),
        json={
            "code": "once",
            "title": "Once per customer",
            "discount_type": "fixed",
            "discount_value": 1000,
            "max_per_user": 1,
            **_window(),
        },
    )

    r1 = await _book_first_slot(
        client,
        customer_token=customer_token,
        vendor_id=vendor_id,
        service_id=service_id,
        promo_code="ONCE",
    )
    assert r1.status_code == 201
    r2 = await _book_first_slot(
        client,
        customer_token=customer_token,
        vendor_id=vendor_id,
        service_id=service_id,
        promo_code="ONCE",
    )
    # Re-using a one-per-user promo should 409
    assert r2.status_code == 409


@pytest.mark.asyncio
async def test_global_cap_enforced(client, db_session):
    owner_token, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155571006", admin_phone="+14155578006"
    )
    _, c1 = await make_authed_user(db_session, phone="+14155571107")
    _, c2 = await make_authed_user(db_session, phone="+14155571108")

    await client.post(
        "/api/v1/vendors/me/promotions",
        headers=auth_headers(owner_token),
        json={
            "code": "rare",
            "title": "First two only",
            "discount_type": "percent",
            "discount_value": 50,
            "max_redemptions": 1,
            "max_per_user": 5,
            **_window(),
        },
    )

    r1 = await _book_first_slot(
        client, customer_token=c1, vendor_id=vendor_id, service_id=service_id, promo_code="RARE"
    )
    assert r1.status_code == 201
    r2 = await _book_first_slot(
        client, customer_token=c2, vendor_id=vendor_id, service_id=service_id, promo_code="RARE"
    )
    assert r2.status_code == 409


@pytest.mark.asyncio
async def test_paused_promo_not_applied(client, db_session):
    owner_token, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155571007", admin_phone="+14155578007"
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155571109")

    r = await client.post(
        "/api/v1/vendors/me/promotions",
        headers=auth_headers(owner_token),
        json={
            "title": "Paused",
            "discount_type": "percent",
            "discount_value": 30,
            **_window(),
        },
    )
    promo_id = r.json()["id"]
    await client.patch(
        f"/api/v1/vendors/me/promotions/{promo_id}",
        headers=auth_headers(owner_token),
        json={"status": "paused"},
    )

    r = await _book_first_slot(
        client, customer_token=customer_token, vendor_id=vendor_id, service_id=service_id
    )
    assert r.status_code == 201
    assert r.json()["discount_amount_cents"] == 0


@pytest.mark.asyncio
async def test_public_promotions_endpoint_redacts_codes(client, db_session):
    owner_token, vendor_id, _ = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155571008", admin_phone="+14155578008"
    )
    await client.post(
        "/api/v1/vendors/me/promotions",
        headers=auth_headers(owner_token),
        json={
            "code": "secret",
            "title": "Code-gated",
            "discount_type": "percent",
            "discount_value": 25,
            **_window(),
        },
    )
    await client.post(
        "/api/v1/vendors/me/promotions",
        headers=auth_headers(owner_token),
        json={
            "title": "Open to all",
            "discount_type": "fixed",
            "discount_value": 500,
            **_window(),
        },
    )

    r = await client.get(f"/api/v1/vendors/{vendor_id}/promotions")
    assert r.status_code == 200
    body = r.json()
    assert len(body) == 2
    # Codes never leak in the public preview, only the requires_code flag
    for promo in body:
        assert "code" not in promo
    titles_to_requires_code = {p["title"]: p["requires_code"] for p in body}
    assert titles_to_requires_code["Code-gated"] is True
    assert titles_to_requires_code["Open to all"] is False


@pytest.mark.asyncio
async def test_promotion_stats(client, db_session):
    owner_token, vendor_id, service_id = await _approve_vendor_with_service(
        client, db_session, owner_phone="+14155571009", admin_phone="+14155578009"
    )
    _, c1 = await make_authed_user(db_session, phone="+14155571110")

    r = await client.post(
        "/api/v1/vendors/me/promotions",
        headers=auth_headers(owner_token),
        json={
            "code": "test",
            "title": "Trackable",
            "discount_type": "fixed",
            "discount_value": 1500,
            "max_per_user": 5,
            **_window(),
        },
    )
    promo_id = r.json()["id"]

    await _book_first_slot(
        client, customer_token=c1, vendor_id=vendor_id, service_id=service_id, promo_code="TEST"
    )

    r = await client.get(
        f"/api/v1/vendors/me/promotions/{promo_id}/stats",
        headers=auth_headers(owner_token),
    )
    body = r.json()
    assert body["redemptions"] == 1
    assert body["discount_amount_cents"] == 1500
