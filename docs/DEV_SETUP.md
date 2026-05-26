# Local development setup

How to get everything running on macOS / Linux. Should take ~15 min from
a clean checkout.

## Prereqs

| Tool | Why | Install |
|---|---|---|
| **Docker Desktop** | Postgres + Redis + OpenSearch | docker.com |
| **Node 20+** | Web / merchant / admin / mobile builds | `brew install node` or `mise use node@20` |
| **pnpm 9+** | Workspace package manager | `npm install -g pnpm` |
| **Python 3.12** | API runtime | `brew install python@3.12` |
| **uv** | Python package manager for the API | `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| **Expo Go** (optional) | Run mobile on your phone | App Store / Play Store |

## One-time setup

```bash
# 1. Install JS deps for the whole workspace
pnpm install

# 2. Set up the Python API
cd apps/api
uv sync
cd ../..

# 3. Bring up infra (Postgres + Redis + OpenSearch)
cd infra/docker
docker compose up -d
cd ../..

# 4. Create .env files (copies from .env.example where present)
cp .env.example .env             # root, if you use it
cp apps/api/.env.example apps/api/.env   # if present; otherwise see below
```

### Minimum `apps/api/.env`

```ini
DATABASE_URL=postgresql+asyncpg://revibe:revibe_dev@localhost:5432/revibe
REDIS_URL=redis://localhost:6379/0
OPENSEARCH_URL=http://localhost:9200
JWT_SECRET=dev-secret-change-me-please-use-something-longer
ENVIRONMENT=development
DEV_STATIC_OTP=000000
# Only needed if you want the AI Concierge to actually call Claude
# ANTHROPIC_API_KEY=sk-ant-...
```

### Run database migrations + seed

```bash
cd apps/api
uv run alembic upgrade head
uv run python scripts/seed.py
cd ../..
```

The seed creates 10 demo vendors, 1 admin, 1 demo customer, 5 reviewer
personas, and a sample gift card. It's idempotent — re-running wipes seed
data first.

## Running it

Each app on its own terminal (or use `turbo dev` from root, which fans
out — except the Python API which needs uv).

```bash
# Terminal 1 — API
cd apps/api && uv run uvicorn app.main:app --reload --port 8000

# Terminal 2 — customer web
pnpm --filter @revibe/web dev          # http://localhost:3000

# Terminal 3 — admin
pnpm --filter @revibe/admin dev        # http://localhost:3001

# Terminal 4 — merchant
pnpm --filter @revibe/merchant dev     # http://localhost:3002

# Terminal 5 — mobile (Expo)
pnpm --filter @revibe/mobile start     # opens Expo dev tools
```

## Test credentials

All seeded users sign in via OTP. In dev mode, the static OTP **`000000`**
verifies for any phone after a `/otp/request` call.

| Role | Phone | Surface |
|---|---|---|
| **Super-admin** | `+19905550200` | http://localhost:3001 |
| **Vendor owner** (Lotus Spa, approved) | `+19905550001` | http://localhost:3002 |
| Vendor owners 2–10 | `+19905550002`…`+19905550010` | ↑ |
| **Pending merchant** (Mirros) | `+9492921350` | http://localhost:3002 |
| **Demo customer** (has bookings + gift card) | `+19905550100` | Mobile (Expo Go) |
| Reviewers | `+19905550101`…`+19905550105` | Mobile |

To promote any user to admin after they've signed in once:

```bash
cd apps/api && uv run python scripts/promote_admin.py +1...
```

## Sign-in flow (any surface)

1. Enter phone in E.164 format (`+19905550001`).
2. Click "Send code".
3. On the verify screen, type **`000000`**.

If you see "incorrect code" — you may have requested a new code which
invalidated the old one. The verify screen auto-clears the field on
"Resend" but a copy/paste of a stale code will still fail.

If you see "OTP recently sent; wait" — that's the 30-second cooldown.
Wait it out or clear it manually:

```bash
cd apps/api && uv run python -c "
import asyncio
from app.core.redis_client import get_redis
async def main():
    r = get_redis()
    keys = [k async for k in r.scan_iter('otp:*')]
    if keys: await r.delete(*keys)
asyncio.run(main())
"
```

## Useful one-liners

```bash
# Re-run a single migration
cd apps/api && uv run alembic upgrade +1

# Roll back the latest migration
cd apps/api && uv run alembic downgrade -1

# Re-index OpenSearch after schema changes
cd apps/api && uv run python scripts/reindex_vendors.py

# Reset everything: drop containers + volumes + re-create
cd infra/docker && docker compose down -v && docker compose up -d
cd ../../apps/api && uv run alembic upgrade head && uv run python scripts/seed.py

# Tail the API console SMS logs (printed OTPs)
# The console SMS provider emits structured JSON with phone + code
# Use: grep 'otp.sent' in your uvicorn output

# Smoke-test the cancellation flow against the running stack
bash /tmp/cancel_test.sh   # if you have the test script handy
```

## Ports

| Service | Port |
|---|---|
| API | 8000 |
| Customer web | 3000 |
| Admin | 3001 |
| Merchant | 3002 |
| Postgres | 5432 |
| Redis | 6379 |
| OpenSearch | 9200 |

## Common dev issues

**`Failed to spawn: uvicorn`** — you're not in `apps/api`. `cd apps/api`
first or use the absolute path to `.venv/bin/uvicorn`.

**`InsecureKeyLengthWarning` from pyjwt** — your `JWT_SECRET` is short.
Cosmetic in dev; lengthen for prod.

**Postgres connection refused** — Docker may have stopped. `docker compose ps`
to check; `docker compose up -d` to bring back.

**OpenSearch returns 0 results after re-seeding** — stale docs from
previous seed runs may have shadowed new ones. Drop the index and reindex:

```bash
curl -X DELETE http://localhost:9200/vendors
cd apps/api && uv run python scripts/reindex_vendors.py
```

**Merchant portal redirects to login on first load** — Shell has a
hydration guard now; refresh once. If it keeps happening, the access
token expired (15min TTL) and the refresh failed (e.g. refresh token
revoked by reseed). Sign out and back in.

**Mobile API calls fail with 404 / refused** — check
`EXPO_PUBLIC_API_BASE_URL`. On a real device it must be your machine's
LAN IP, not `localhost`. Restart Expo with `--clear` after changing.
