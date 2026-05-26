import pytest

PHONE = "+14155552671"


@pytest.mark.asyncio
async def test_request_otp_returns_ttl(client):
    r = await client.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    assert r.status_code == 200
    body = r.json()
    assert body["expires_in"] > 0


@pytest.mark.asyncio
async def test_request_otp_cooldown(client):
    await client.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    r2 = await client.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    assert r2.status_code == 429


@pytest.mark.asyncio
async def test_invalid_phone_rejected(client):
    r = await client.post("/api/v1/auth/otp/request", json={"phone": "not-a-phone"})
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_verify_with_wrong_code(client):
    await client.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    r = await client.post(
        "/api/v1/auth/otp/verify",
        json={"phone": PHONE, "code": "000000"},
    )
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_full_otp_flow_and_protected_route(client, fake_redis, monkeypatch):
    captured: dict[str, str] = {}

    from app.services import sms

    class CaptureProvider(sms.SMSProvider):
        async def send_otp(self, phone: str, code: str) -> None:
            captured[phone] = code

    monkeypatch.setattr(sms, "get_sms_provider", lambda: CaptureProvider())

    r = await client.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    assert r.status_code == 200
    code = captured[PHONE]

    r = await client.post(
        "/api/v1/auth/otp/verify",
        json={"phone": PHONE, "code": code, "device_label": "iphone-15"},
    )
    assert r.status_code == 200, r.text
    tokens = r.json()
    assert tokens["access_token"]
    assert tokens["refresh_token"]
    assert tokens["token_type"] == "Bearer"

    me = await client.get(
        "/api/v1/users/me",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    )
    assert me.status_code == 200, me.text
    assert me.json()["phone"] == PHONE
    assert me.json()["is_verified"] is True

    refreshed = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert refreshed.status_code == 200
    new_tokens = refreshed.json()
    assert new_tokens["refresh_token"] != tokens["refresh_token"]

    # Old refresh token is now revoked
    replay = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert replay.status_code == 401

    logout = await client.post(
        "/api/v1/auth/logout",
        json={"refresh_token": new_tokens["refresh_token"]},
    )
    assert logout.status_code == 204

    after_logout = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": new_tokens["refresh_token"]},
    )
    assert after_logout.status_code == 401


@pytest.mark.asyncio
async def test_protected_route_without_token(client):
    r = await client.get("/api/v1/users/me")
    assert r.status_code == 401
