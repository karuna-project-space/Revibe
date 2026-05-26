import io

import pytest

from tests.factories import auth_headers, make_authed_user


@pytest.mark.asyncio
async def test_full_onboarding_flow_and_admin_approval(client, db_session):
    owner, owner_token = await make_authed_user(
        db_session, phone="+14155551111", role="customer"
    )
    admin, admin_token = await make_authed_user(
        db_session, phone="+14155559999", role="admin"
    )

    # 1. Create vendor profile
    r = await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={
            "name": "Glow Studio",
            "category": "salon",
            "description": "Premium hair & nail studio",
            "contact_email": "hello@glow.example",
        },
    )
    assert r.status_code == 201, r.text
    vendor = r.json()
    assert vendor["status"] == "draft"
    assert vendor["slug"].startswith("glow-studio-")

    # Owner role should have been promoted
    await db_session.refresh(owner)
    assert owner.role == "vendor_owner"

    # 2. Submitting without location or docs fails
    r = await client.post("/api/v1/vendors/me/submit", headers=auth_headers(owner_token))
    assert r.status_code == 422

    # 3. Add a location
    r = await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "123 Wellness Ave",
            "city": "San Francisco",
            "country": "US",
            "lat": 37.7749,
            "lng": -122.4194,
        },
    )
    assert r.status_code == 201, r.text
    assert r.json()["is_primary"] is True  # auto-promoted as first location

    # 4. Submitting still fails — docs missing
    r = await client.post("/api/v1/vendors/me/submit", headers=auth_headers(owner_token))
    assert r.status_code == 422
    assert "business_license" in r.text or "id_proof" in r.text

    # 5. Upload required KYC documents
    for doc_type in ("business_license", "id_proof"):
        r = await client.post(
            "/api/v1/vendors/me/documents",
            headers=auth_headers(owner_token),
            data={"doc_type": doc_type},
            files={"file": (f"{doc_type}.png", io.BytesIO(b"fake-png-bytes"), "image/png")},
        )
        assert r.status_code == 201, r.text
        assert r.json()["doc_type"] == doc_type

    # 6. Submit for review succeeds now
    r = await client.post("/api/v1/vendors/me/submit", headers=auth_headers(owner_token))
    assert r.status_code == 200, r.text
    submitted = r.json()
    assert submitted["status"] == "pending_review"
    assert submitted["submitted_at"] is not None
    vendor_id = submitted["id"]

    # 7. Owner cannot edit profile while pending
    r = await client.patch(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"description": "tweaked"},
    )
    assert r.status_code == 409

    # 8. Non-admin cannot access admin endpoints
    r = await client.get("/api/v1/admin/vendors", headers=auth_headers(owner_token))
    assert r.status_code == 403

    # 9. Admin lists pending vendors
    r = await client.get(
        "/api/v1/admin/vendors?status=pending_review", headers=auth_headers(admin_token)
    )
    assert r.status_code == 200
    pending = r.json()
    assert any(v["id"] == vendor_id for v in pending)

    # 10. Admin views detail
    r = await client.get(
        f"/api/v1/admin/vendors/{vendor_id}", headers=auth_headers(admin_token)
    )
    assert r.status_code == 200
    detail = r.json()
    assert len(detail["locations"]) == 1
    assert len(detail["documents"]) == 2

    # 11. Admin approves
    r = await client.post(
        f"/api/v1/admin/vendors/{vendor_id}/approve", headers=auth_headers(admin_token)
    )
    assert r.status_code == 200
    assert r.json()["status"] == "approved"

    # 12. Cannot re-approve
    r = await client.post(
        f"/api/v1/admin/vendors/{vendor_id}/approve", headers=auth_headers(admin_token)
    )
    assert r.status_code == 409


@pytest.mark.asyncio
async def test_rejection_unlocks_editing_and_resubmit(client, db_session):
    owner, owner_token = await make_authed_user(
        db_session, phone="+14155552222", role="customer"
    )
    admin, admin_token = await make_authed_user(
        db_session, phone="+14155558888", role="admin"
    )

    # Create + submit
    await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"name": "Zen Spa", "category": "spa"},
    )
    await client.post(
        "/api/v1/vendors/me/locations",
        headers=auth_headers(owner_token),
        json={
            "address_line1": "9 Calm Way",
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
    r = await client.post("/api/v1/vendors/me/submit", headers=auth_headers(owner_token))
    vendor_id = r.json()["id"]

    # Admin rejects with reason
    r = await client.post(
        f"/api/v1/admin/vendors/{vendor_id}/reject",
        headers=auth_headers(admin_token),
        json={"reason": "Business license document is illegible"},
    )
    assert r.status_code == 200
    rejected = r.json()
    assert rejected["status"] == "rejected"
    assert "illegible" in rejected["rejection_reason"]

    # Owner can edit again
    r = await client.patch(
        "/api/v1/vendors/me",
        headers=auth_headers(owner_token),
        json={"description": "fresh attempt"},
    )
    assert r.status_code == 200

    # And resubmit
    r = await client.post("/api/v1/vendors/me/submit", headers=auth_headers(owner_token))
    assert r.status_code == 200
    assert r.json()["status"] == "pending_review"


@pytest.mark.asyncio
async def test_duplicate_vendor_rejected(client, db_session):
    _, token = await make_authed_user(db_session, phone="+14155553333")
    payload = {"name": "First Shop", "category": "gym"}

    r1 = await client.post("/api/v1/vendors/me", headers=auth_headers(token), json=payload)
    assert r1.status_code == 201

    r2 = await client.post("/api/v1/vendors/me", headers=auth_headers(token), json=payload)
    assert r2.status_code == 409


@pytest.mark.asyncio
async def test_document_size_and_mime_validation(client, db_session, tmp_path, monkeypatch):
    _, token = await make_authed_user(db_session, phone="+14155554444")
    await client.post(
        "/api/v1/vendors/me",
        headers=auth_headers(token),
        json={"name": "Brave Bar", "category": "nail_bar"},
    )

    # Wrong mime
    r = await client.post(
        "/api/v1/vendors/me/documents",
        headers=auth_headers(token),
        data={"doc_type": "business_license"},
        files={"file": ("evil.exe", io.BytesIO(b"x"), "application/x-msdownload")},
    )
    assert r.status_code == 415

    # Oversize (force the limit down for the test)
    from app.api.v1.endpoints import vendors as vendors_ep

    monkeypatch.setattr(vendors_ep, "MAX_DOC_BYTES", 8)
    r = await client.post(
        "/api/v1/vendors/me/documents",
        headers=auth_headers(token),
        data={"doc_type": "business_license"},
        files={"file": ("license.pdf", io.BytesIO(b"way-too-many-bytes"), "application/pdf")},
    )
    assert r.status_code == 413
