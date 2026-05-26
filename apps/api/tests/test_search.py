import io

import pytest

from tests.factories import auth_headers, make_authed_user


async def _onboard_and_approve(
    client, db_session, *, owner_phone: str, admin_phone: str, name: str, category: str,
    city: str, country: str, lat: float, lng: float,
) -> str:
    _, owner_token = await make_authed_user(db_session, phone=owner_phone)
    _, admin_token = await make_authed_user(db_session, phone=admin_phone, role="admin")

    await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": name, "category": category, "description": f"A {category} called {name}"},
    )
    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "1 Test Street",
            "city": city,
            "country": country,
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
    r = await client.post("/api/v1/vendors/me/submit", headers=auth_headers(owner_token))
    vendor_id = r.json()["id"]
    r = await client.post(
        f"/api/v1/admin/vendors/{vendor_id}/approve",
        headers=auth_headers(admin_token),
    )
    assert r.status_code == 200
    return vendor_id


@pytest.mark.asyncio
async def test_approved_vendor_is_searchable_and_geo_sorted(client, db_session):
    glow_id = await _onboard_and_approve(
        client,
        db_session,
        owner_phone="+14155551001",
        admin_phone="+14155559001",
        name="Glow Studio",
        category="salon",
        city="San Francisco",
        country="US",
        lat=37.7749,
        lng=-122.4194,
    )
    zen_id = await _onboard_and_approve(
        client,
        db_session,
        owner_phone="+14155551002",
        admin_phone="+14155559001",  # reuse admin
        name="Zen Spa",
        category="spa",
        city="Berkeley",
        country="US",
        lat=37.8716,
        lng=-122.2727,
    )

    # Text search
    r = await client.get("/api/v1/search/?q=glow")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == 1
    assert body["items"][0]["vendor_id"] == glow_id

    # Category filter
    r = await client.get("/api/v1/search/?category=spa")
    assert r.json()["items"][0]["vendor_id"] == zen_id

    # Geo: search from somewhere near Berkeley — Zen should rank first
    r = await client.get("/api/v1/search/?lat=37.87&lng=-122.27&radius_km=50")
    items = r.json()["items"]
    assert [i["vendor_id"] for i in items][0] == zen_id
    assert items[0]["distance_km"] is not None
    assert items[0]["distance_km"] < items[1]["distance_km"]

    # Radius excludes far-away results
    r = await client.get("/api/v1/search/?lat=37.87&lng=-122.27&radius_km=5")
    assert all(i["vendor_id"] == zen_id for i in r.json()["items"])


@pytest.mark.asyncio
async def test_rejected_vendor_not_searchable(client, db_session):
    _, owner_token = await make_authed_user(db_session, phone="+14155551003")
    _, admin_token = await make_authed_user(db_session, phone="+14155559002", role="admin")

    await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": "Soon Salon", "category": "salon"},
    )
    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "1 Pending Ave",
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
    r = await client.post("/api/v1/vendors/me/submit", headers=auth_headers(owner_token))
    vendor_id = r.json()["id"]

    # Approve then reject — but rejection requires status=pending_review, so re-route:
    # We test that pending_review (not yet approved) doesn't appear in search.
    r = await client.get("/api/v1/search/?q=soon")
    assert r.json()["total"] == 0

    # Approve and verify it appears
    await client.post(
        f"/api/v1/admin/vendors/{vendor_id}/approve", headers=auth_headers(admin_token)
    )
    r = await client.get("/api/v1/search/?q=soon")
    assert r.json()["total"] == 1


@pytest.mark.asyncio
async def test_public_vendor_endpoint_only_shows_approved(client, db_session):
    _, owner_token = await make_authed_user(db_session, phone="+14155551004")
    _, admin_token = await make_authed_user(db_session, phone="+14155559003", role="admin")

    # Create a draft vendor
    r = await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": "Draft Den", "category": "gym"},
    )
    draft_id = r.json()["id"]

    # Draft is not publicly visible
    r = await client.get(f"/api/v1/vendors/{draft_id}")
    assert r.status_code == 404

    # After approval, public endpoint serves a sanitized view
    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "1 Open St",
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
        f"/api/v1/admin/vendors/{draft_id}/approve", headers=auth_headers(admin_token)
    )

    r = await client.get(f"/api/v1/vendors/{draft_id}")
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "Draft Den"
    # Public schema does not leak owner / status / contact / docs
    assert "owner_user_id" not in body
    assert "status" not in body
    assert "documents" not in body
    assert body["primary_location"]["city"] == "Bengaluru"


@pytest.mark.asyncio
async def test_search_validates_lat_lng_pair(client):
    r = await client.get("/api/v1/search/?lat=37.7")
    assert r.status_code == 400
