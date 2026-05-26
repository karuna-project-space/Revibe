import io
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.db.models.gift_card import GiftCard
from tests.factories import auth_headers, make_authed_user


async def _vendor_with_service(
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
        json={"name": "GC Spa", "category": "spa"},
    )
    vendor_id = r.json()["id"]
    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "1 Bliss Ave",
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
            "name": "Signature Massage",
            "duration_minutes": 60,
            "price_amount_cents": price_cents,
            "price_currency": "USD",
        },
    )
    return owner_token, vendor_id, r.json()["id"]


async def _setup_offering(client, owner_token, **overrides):
    payload = {
        "is_active": True,
        "denominations_cents": [5000, 10000, 20000],
        "allow_custom_amount": False,
        "validity_days": 365,
        "currency": "USD",
        **overrides,
    }
    r = await client.put(
        "/api/v1/vendors/me/gift-card-offering",
        headers=auth_headers(owner_token),
        json=payload,
    )
    assert r.status_code == 200, r.text
    return r.json()


async def _book_first_slot(
    client, *, customer_token, vendor_id, service_id, **extra
):
    tomorrow = (datetime.now(UTC).date() + timedelta(days=1)).isoformat()
    r = await client.get(
        f"/api/v1/vendors/{vendor_id}/services/{service_id}/slots?date={tomorrow}"
    )
    slot = r.json()["slots"][0]["starts_at"]
    body = {"vendor_id": vendor_id, "service_id": service_id, "starts_at": slot, **extra}
    return await client.post(
        "/api/v1/bookings/", headers=auth_headers(customer_token), json=body
    )


@pytest.mark.asyncio
async def test_offering_required_for_purchase(client, db_session):
    _, vendor_id, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155591001", admin_phone="+14155598001"
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155591101")

    r = await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "amount_cents": 5000},
    )
    assert r.status_code == 404


@pytest.mark.asyncio
async def test_purchase_then_full_redeem(client, db_session):
    owner_token, vendor_id, service_id = await _vendor_with_service(
        client, db_session, owner_phone="+14155591002", admin_phone="+14155598002",
        price_cents=5000,
    )
    await _setup_offering(client, owner_token)
    _, customer_token = await make_authed_user(db_session, phone="+14155591102")

    # Purchase $50 card
    r = await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "amount_cents": 5000},
    )
    assert r.status_code == 201, r.text
    card = r.json()
    assert card["current_balance_cents"] == 5000
    code = card["code"]
    assert "-" in code and len(code) == 14  # XXXX-XXXX-XXXX

    # Redeem fully on a $50 booking
    r = await _book_first_slot(
        client,
        customer_token=customer_token,
        vendor_id=vendor_id,
        service_id=service_id,
        gift_card_code=code,
    )
    assert r.status_code == 201, r.text
    booking = r.json()
    assert booking["gift_card_redeemed_cents"] == 5000
    assert booking["total_amount_cents"] == 5000  # value of the service stays the same
    # Out-of-pocket = total - gift_card_redeemed
    assert booking["total_amount_cents"] - booking["gift_card_redeemed_cents"] == 0

    # Card is now empty
    db_card = await db_session.scalar(select(GiftCard).where(GiftCard.code == code))
    await db_session.refresh(db_card)
    assert db_card.current_balance_cents == 0


@pytest.mark.asyncio
async def test_partial_redeem_leaves_balance(client, db_session):
    owner_token, vendor_id, service_id = await _vendor_with_service(
        client, db_session, owner_phone="+14155591003", admin_phone="+14155598003",
        price_cents=10000,
    )
    await _setup_offering(client, owner_token)
    _, customer_token = await make_authed_user(db_session, phone="+14155591103")

    # Buy $200 card, spend $100 → $100 left
    r = await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "amount_cents": 20000},
    )
    code = r.json()["code"]

    r = await _book_first_slot(
        client,
        customer_token=customer_token,
        vendor_id=vendor_id,
        service_id=service_id,
        gift_card_code=code,
    )
    assert r.status_code == 201
    assert r.json()["gift_card_redeemed_cents"] == 10000

    # Balance endpoint reflects the partial draw
    r = await client.get(
        f"/api/v1/gift-cards/balance/{code}", headers=auth_headers(customer_token)
    )
    assert r.status_code == 200
    assert r.json()["current_balance_cents"] == 10000
    assert r.json()["status"] == "active"


@pytest.mark.asyncio
async def test_oversized_card_pays_full_value_caps_at_total(client, db_session):
    owner_token, vendor_id, service_id = await _vendor_with_service(
        client, db_session, owner_phone="+14155591004", admin_phone="+14155598004",
        price_cents=5000,
    )
    await _setup_offering(client, owner_token)
    _, customer_token = await make_authed_user(db_session, phone="+14155591104")

    # $200 card, $50 booking → only $50 deducted, $150 remains
    r = await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "amount_cents": 20000},
    )
    code = r.json()["code"]

    r = await _book_first_slot(
        client,
        customer_token=customer_token,
        vendor_id=vendor_id,
        service_id=service_id,
        gift_card_code=code,
    )
    assert r.json()["gift_card_redeemed_cents"] == 5000

    r = await client.get(
        f"/api/v1/gift-cards/balance/{code}", headers=auth_headers(customer_token)
    )
    assert r.json()["current_balance_cents"] == 15000


@pytest.mark.asyncio
async def test_wrong_vendor_rejected(client, db_session):
    owner1_token, vendor1_id, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155591005", admin_phone="+14155598005"
    )
    owner2_token, vendor2_id, service2_id = await _vendor_with_service(
        client, db_session, owner_phone="+14155591006", admin_phone="+14155598005"
    )
    await _setup_offering(client, owner1_token)
    _, customer_token = await make_authed_user(db_session, phone="+14155591105")

    # Buy card at vendor 1, try to use at vendor 2
    r = await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor1_id, "amount_cents": 5000},
    )
    code = r.json()["code"]

    r = await _book_first_slot(
        client,
        customer_token=customer_token,
        vendor_id=vendor2_id,
        service_id=service2_id,
        gift_card_code=code,
    )
    assert r.status_code == 400


@pytest.mark.asyncio
async def test_unknown_code_404s(client, db_session):
    _, vendor_id, service_id = await _vendor_with_service(
        client, db_session, owner_phone="+14155591007", admin_phone="+14155598006"
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155591106")
    r = await _book_first_slot(
        client,
        customer_token=customer_token,
        vendor_id=vendor_id,
        service_id=service_id,
        gift_card_code="ZZZZ-ZZZZ-ZZZZ",
    )
    assert r.status_code == 404


@pytest.mark.asyncio
async def test_expired_card_rejected(client, db_session):
    owner_token, vendor_id, service_id = await _vendor_with_service(
        client, db_session, owner_phone="+14155591008", admin_phone="+14155598007"
    )
    await _setup_offering(client, owner_token, validity_days=1)
    _, customer_token = await make_authed_user(db_session, phone="+14155591107")

    r = await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "amount_cents": 5000},
    )
    code = r.json()["code"]

    # Force the card to be expired by backdating expires_at
    card = await db_session.scalar(select(GiftCard).where(GiftCard.code == code))
    card.expires_at = datetime.now(UTC) - timedelta(days=1)
    await db_session.commit()

    r = await _book_first_slot(
        client,
        customer_token=customer_token,
        vendor_id=vendor_id,
        service_id=service_id,
        gift_card_code=code,
    )
    assert r.status_code == 400


@pytest.mark.asyncio
async def test_custom_amount_rules(client, db_session):
    owner_token, vendor_id, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155591009", admin_phone="+14155598008"
    )
    # Custom allowed between $25 and $500
    await _setup_offering(
        client,
        owner_token,
        denominations_cents=[],
        allow_custom_amount=True,
        min_amount_cents=2500,
        max_amount_cents=50000,
    )
    _, customer_token = await make_authed_user(db_session, phone="+14155591108")

    # In range
    r = await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "amount_cents": 15000},
    )
    assert r.status_code == 201

    # Below min
    r = await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "amount_cents": 1000},
    )
    assert r.status_code == 400

    # Above max
    r = await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "amount_cents": 99999},
    )
    assert r.status_code == 400


@pytest.mark.asyncio
async def test_public_offering_endpoint(client, db_session):
    owner_token, vendor_id, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155591010", admin_phone="+14155598009"
    )
    # No offering yet → null
    r = await client.get(f"/api/v1/vendors/{vendor_id}/gift-card-offering")
    assert r.status_code == 200
    assert r.json() is None

    await _setup_offering(client, owner_token)
    r = await client.get(f"/api/v1/vendors/{vendor_id}/gift-card-offering")
    assert r.status_code == 200
    body = r.json()
    assert body["denominations_cents"] == [5000, 10000, 20000]
    assert body["currency"] == "USD"


@pytest.mark.asyncio
async def test_my_gift_cards_listing(client, db_session):
    owner_token, vendor_id, _ = await _vendor_with_service(
        client, db_session, owner_phone="+14155591011", admin_phone="+14155598010"
    )
    await _setup_offering(client, owner_token)
    _, customer_token = await make_authed_user(db_session, phone="+14155591109")

    await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "amount_cents": 5000},
    )
    await client.post(
        "/api/v1/gift-cards",
        headers=auth_headers(customer_token),
        json={"vendor_id": vendor_id, "amount_cents": 10000},
    )

    r = await client.get("/api/v1/gift-cards/me", headers=auth_headers(customer_token))
    body = r.json()
    assert len(body) == 2
    assert {c["initial_amount_cents"] for c in body} == {5000, 10000}
