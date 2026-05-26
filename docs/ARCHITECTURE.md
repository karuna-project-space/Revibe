# Architecture

System-level view: services, data model, request flows, integrations. Pair
this with [FEATURES.md](FEATURES.md) (feature-by-feature) and
[CONVENTIONS.md](CONVENTIONS.md) (code rules).

## Services

```
┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐
│  apps/web :3000  │   │ apps/admin :3001 │   │apps/merchant:3002│
│  (customers,     │   │  (super-admin)   │   │ (merchants)      │
│   marketing)     │   │                  │   │                  │
└────────┬─────────┘   └─────────┬────────┘   └────────┬─────────┘
         │                       │                     │
         │       ┌───────────────┼─────────────────────┘
         │       │               │
         ▼       ▼               ▼
   ┌─────────────────────────────────────┐
   │      apps/api :8000  (FastAPI)      │
   │  bookings · vendors · regions ·     │
   │  promotions · giftcards · support · │
   │  reviews · assistant · admin · ...  │
   └──────┬───────────────────────┬──────┘
          │                       │
   ┌──────┴────────┐         ┌────┴─────────────┐
   │ Postgres 16   │         │ Redis 7          │
   │ + PostGIS     │         │ (OTP, cooldowns) │
   └───────────────┘         └──────────────────┘
          │
   ┌──────┴────────────┐
   │ OpenSearch 2.18   │
   │ (vendor search)   │
   └───────────────────┘

   ┌──────────────────┐                       ┌──────────────────┐
   │  apps/mobile     │ ─── REST + Concierge ▶│ Anthropic API    │
   │  (Expo)          │      streaming SSE    │ (Claude)         │
   └──────────────────┘                       └──────────────────┘
```

All HTTP traffic from frontends hits `apps/api`. The API owns Postgres
state, talks to Redis for ephemeral data (OTPs, cooldowns), indexes vendors
into OpenSearch on approval, and streams Claude tool-use events back to
mobile clients for the AI Concierge.

`apps/realtime` (NestJS) is a skeleton for WebSocket fan-out (booking
status updates, etc.) — not currently wired into any flow.

## Data model (current as of migration 0014)

```
users
  ├─ phone (E.164, unique)
  ├─ role (customer | vendor_owner | admin)
  └─ ...

vendors
  ├─ owner_user_id → users
  ├─ status (draft | pending_review | approved | rejected)
  ├─ category, slug, cover_image_url
  ├─ rating_avg, rating_count (denormalized aggregates)
  └─ min_/max_service_price_cents (price band)

vendor_regions          ← operating markets
  ├─ vendor_id
  ├─ country (ISO-2)
  ├─ currency (ISO-4217)
  └─ is_primary

vendor_locations         ← physical shops
  ├─ vendor_id
  ├─ region_id → vendor_regions   (every shop belongs to one region)
  ├─ address fields + lat/lng
  ├─ is_primary
  └─ cover_image_url

vendor_location_images   ← gallery photos
  └─ location_id, url, sort_order

vendor_documents         ← KYC
  └─ doc_type (company_registration | gst_certificate | pan |
              tax_certificate | + legacy: business_license | id_proof | ...)

vendor_hours
  └─ vendor_id, day_of_week (0=Mon), open_time, close_time, is_closed

services
  ├─ vendor_id
  ├─ price_amount_cents + price_currency
  └─ duration_minutes, is_active, requires_consultation

bookings
  ├─ customer_id, vendor_id, location_id, service_id
  ├─ starts_at, ends_at
  ├─ status (pending | confirmed | in_progress | completed | cancelled | no_show)
  ├─ subtotal + discount + late_fee + gift_card_redeemed → total
  ├─ currency
  ├─ promotion_id, gift_card_id
  ├─ cancelled_at/_by/cancellation_reason
  └─ rescheduled_at/_count

cancellation_fees        ← late-cancel accrual
  ├─ user_id, source_booking_id
  ├─ amount_cents, currency
  ├─ status (pending | applied | waived)
  └─ applied_to_booking_id / waived_by/_at/_reason

promotions
  ├─ vendor_id
  ├─ code (NULL = auto-applied), discount_type, discount_value
  ├─ currency                                ← added in 0014
  ├─ service_id (optional restriction)
  └─ starts_at, ends_at, status, caps

promotion_redemptions    ← one per booking that used a promo

gift_card_offerings, gift_cards, gift_card_redemptions   ← per-vendor cards

reviews                  ← one per booking, 1-5 stars + body

support_tickets + support_ticket_messages   ← merchant ↔ admin threads

platform_settings        ← singleton row (free_cancellation_hours,
                            late_cancellation_fee_cents+currency)

refresh_tokens           ← JTI store for revocation
conversations, conversation_messages   ← AI Concierge history
```

Soft deletes everywhere: `deleted_at IS NULL` filter is mandatory on every
read. `created_at`/`updated_at` via `TimestampMixin`.

## Request flow examples

### Customer makes a booking

```
mobile → POST /api/v1/bookings/
        │
        ▼
booking.create_booking(...)
  1. fetch service + verify vendor approved
  2. validate slot (business hours + no conflict in BLOCKING_STATUSES)
  3. resolve promotion (explicit code wins, else best codeless)
  4. apply pending cancellation_fees for this customer in matching currency
  5. resolve gift card against (subtotal − promo + late_fee)
  6. insert booking, mark fees applied, record promo + GC redemptions
  7. return BookingOut
```

### Customer cancels (late window)

```
mobile → GET /api/v1/bookings/{id}/cancellation-quote     (will charge?)
mobile → POST /api/v1/bookings/{id}/cancel  body: {reason}
        │
        ▼
cancellation.cancel_booking_by_customer(...)
  1. check ownership + non-terminal status
  2. compute hours_until_start
  3. if < free_cancellation_hours AND same-currency as policy:
       create pending CancellationFee
  4. set booking status=cancelled + reason
```

### Vendor onboarding submit

```
merchant → POST /api/v1/vendors/me/submit
        │
        ▼
vendor.submit_for_review(vendor)
  1. status must be draft|rejected
  2. ≥1 region declared
  3. every region has ≥1 location with cover_image_url
  4. all REQUIRED_DOC_TYPES uploaded
       (company_registration, gst_certificate, pan, tax_certificate)
  5. status → pending_review, submitted_at = now()
```

### Admin approves vendor

```
admin → POST /api/v1/admin/vendors/{id}/approve
        │
        ▼
vendor.approve_vendor(...)
  status = approved
  → _index(vendor) → safe_index_vendor → OpenSearch
```

### Customer search

```
mobile/web → GET /api/v1/search/?country=US&category=spa&...
        │
        ▼
search.OpenSearchBackend.search(...)  (or InMemorySearchBackend in tests)
  - bool query: must (q text match) + filter (status=approved, country, category, rating, price)
  - sort: relevance | distance (geo_distance from lat/lng) | rating | price
```

## Backend conventions

- **One service module per domain** (`app/services/{booking,vendor,...}.py`).
- **Endpoints are thin** — they translate HTTP to/from service calls. No
  business logic in endpoint functions beyond mapping exceptions to HTTPException.
- **Custom exceptions** per domain (e.g. `BookingError`, `CancellationError`,
  `RegionError`) and the endpoint maps them to HTTP codes.
- **`AsyncSession` everywhere**; SQLAlchemy 2.0 style (`select(...)`, no
  legacy Query API).
- **Pydantic v2 models** in `app/schemas/{domain}.py`. `model_config =
  ConfigDict(from_attributes=True)` on Out models.

## Frontend architecture

### Merchant portal

- Shell-based layout (`apps/merchant/src/components/Shell.tsx`) with a
  side-nav, mobile chip-row, and a region picker chip in the header.
- All pages are client components (`'use client'`) — uses React Query for
  data fetching.
- The auth store uses `useSyncExternalStore` with a hydration guard to
  avoid redirect-on-mount races (see CONVENTIONS.md).
- Active region drives currency throughout. The `useActiveRegion` hook
  surfaces `regions`, `active`, and `setActive`. Filtered queries should
  key on `active?.currency`.

### Customer mobile

- Expo Router, tabs for Home / Discover / Bookings / Assistant / Profile.
- NativeWind for Tailwind classes inside RN.
- Region picker on Profile screen, persisted via `expo-secure-store`.
- The AI Concierge tab streams from the API via SSE; tool calls render
  inline cards (vendor results, booking confirmation, etc.).

### Customer web

- Next.js 15 App Router, server components for marketing/discover pages.
- Region detection on server via cookie → CDN headers → Accept-Language.
- `RegionPicker` is a client component that writes the `revibe-region`
  cookie.

### Admin

- Compact Next.js app with Overview / Vendors / Cancellation fees /
  Settings. Login redirects to `/overview`.

## Storage

`app.services.storage` provides a `StorageProvider` ABC with two
implementations:

- `LocalStorageProvider` (dev): writes to `.local-storage/`, served via
  the `/static` mount in `app.main`.
- `S3StorageProvider` (stub): real production target.

Files are addressed by `prefix` + filename. Used for KYC docs, location
cover images, and gallery photos. Access via
`storage.get_storage_provider()` so tests can monkey-patch the singleton.

## Search

`app.services.search.SearchBackend` is an ABC. Two impls:

- `OpenSearchBackend` — production. Index mapping in `VENDOR_INDEX_MAPPING`.
- `InMemorySearchBackend` — tests. Mirrors the same filters in Python.

`vendor.approve_vendor` calls `safe_index_vendor` on commit. Mutations
to services or rating recompute the band and re-index. Mid-flight search
failures are logged and swallowed — they never block approvals or bookings.

## AI Concierge

`app/services/assistant.py` runs a manual streaming agent loop over
Claude. Tools are defined in `assistant_tools.py` (search vendors, get
service details, propose a booking, list customer bookings). System prompt
and tool list are wrapped in `cache_control` for prompt caching.

The endpoint streams SSE events to mobile (`apps/mobile/app/(tabs)/assistant.tsx`)
which renders text deltas plus inline tool-result cards. Conversation
history is persisted to `conversations` + `conversation_messages`.

## Auth + sessions

- Phone OTP → JWT access (15 min) + refresh (30 d).
- OTP is a 6-digit code, keyed HMAC-SHA256 with the JWT secret (see
  `app/core/security.py` — passlib was removed due to bcrypt 5+ incompat).
- Refresh token JTIs are stored in `refresh_tokens` for revocation.
- Dev shortcut: when `ENVIRONMENT=development` + `DEV_STATIC_OTP=000000`,
  the code `000000` always verifies (after a `/otp/request`).

## Configurable platform policy

`platform_settings` is a singleton row read on demand and lazy-created
with defaults. Currently exposes:

- `free_cancellation_hours` (also used as the reschedule cutoff)
- `late_cancellation_fee_cents`
- `late_cancellation_fee_currency`

Admin edits via `PATCH /api/v1/admin/settings`.

## Testing strategy

- Pytest + pytest-asyncio for the API.
- `fakeredis` replaces real Redis.
- `InMemorySearchBackend` replaces OpenSearch.
- Storage provider is a module-level global so tests `monkeypatch` the
  `_provider` variable to inject a fake.

End-to-end smoke against the running stack: `bash /tmp/cancel_test.sh`
(or similar) using the dev static OTP for fast auth.
