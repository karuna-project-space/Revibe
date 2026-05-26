# Revibe — agent guide

You're an AI coding agent (Claude Code, Cursor, etc.) picking up this repo.
This file is the fastest path to being useful. Read it end-to-end before
making non-trivial changes.

## What this is

Revibe is a wellness/lifestyle marketplace — customers book salons, spas,
gyms, yoga studios, dermatology clinics, etc. through a mobile app + public
web; merchants run their business through a portal; admins approve vendors,
manage policies, and review analytics.

The full original requirements live in **[docs/PRD.md](docs/PRD.md)** — the
PRD captures the original vision; the codebase has evolved past it
(cancellation fees, reschedules, regions, KYC, etc.). Treat PRD as
"original intent", not current state.

## Repository layout

```
revibe/
├── apps/
│   ├── api/        FastAPI + SQLAlchemy 2 async backend (Python 3.12, uv)
│   ├── web/        Next.js 15 customer marketplace + marketing site
│   ├── mobile/     Expo SDK 52 / React Native 0.76 customer app
│   ├── merchant/   Next.js 15 merchant portal
│   ├── admin/      Next.js 15 super-admin portal
│   └── realtime/   NestJS WebSocket service (skeletal, not yet wired)
├── packages/
│   ├── shared-types/    Cross-app TypeScript domain types
│   ├── tsconfig/        Shared TS configs (base / nextjs / node / react-native)
│   └── eslint-config/   Shared ESLint configs
├── infra/docker/   Local docker-compose for Postgres + Redis + OpenSearch
├── docs/           Deep-dive docs (read these before changing the relevant area)
└── apps/api/scripts/  Seed + admin promotion CLIs
```

JS/TS apps and packages use **pnpm workspaces + Turborepo**. The Python
`apps/api` lives outside the pnpm workspace and uses **uv**.

Run everything locally → **[docs/DEV_SETUP.md](docs/DEV_SETUP.md)**.

## Where things live (cheatsheet)

| Topic | Backend | Frontends |
|---|---|---|
| OTP auth | `apps/api/app/services/otp.py`, `app/api/v1/endpoints/auth.py` | `apps/*/src/app/auth/*` |
| Vendor profile + KYC | `app/services/vendor.py`, `app/api/v1/endpoints/vendors.py` | `apps/merchant/src/app/onboarding/page.tsx` |
| Operating regions | `app/services/vendor_region.py`, `endpoints/vendor_regions.py` | `apps/merchant/src/{app/regions,lib/region.ts,components/Shell.tsx}` |
| Shops (locations + images) | `app/db/models/vendor.py` + `vendor_location_image.py`, `endpoints/vendor_location_images.py` | `apps/merchant/src/components/ShopBlock.tsx` |
| Bookings | `app/services/booking.py`, `endpoints/bookings.py` + `vendor_bookings.py` | `apps/mobile/app/(tabs)/bookings.tsx`, `apps/merchant/src/app/bookings/page.tsx` |
| Cancellation + late fees | `app/services/cancellation.py`, `app/db/models/cancellation_fee.py` | mobile cancel sheet in `bookings.tsx`; merchant inline confirm |
| Reschedule | `booking.py::reschedule_booking_by_customer` (hard cutoff) | mobile `RescheduleSheet`, merchant "Rescheduled" badge |
| Promotions | `app/services/promotion.py`, `endpoints/promotions.py` (currency!) | `apps/merchant/src/app/promotions/page.tsx` |
| Gift cards | `app/services/gift_card.py`, `endpoints/gift_cards.py` | merchant `/gift-cards`, mobile `/giftcard/buy/[id]` |
| Reviews | `app/db/models/review.py`, `endpoints/reviews.py` | `apps/merchant/src/app/reviews/page.tsx`, mobile review flow |
| Hours | `app/db/models/vendor_hours.py`, `endpoints/vendor_hours.py` | `apps/merchant/src/app/hours/page.tsx` |
| Search | `app/services/search.py` (ABC + OpenSearch + in-memory backends) | `apps/web/src/app/discover`, `apps/mobile/app/(tabs)/discover.tsx` |
| AI Concierge | `app/services/assistant.py` + `assistant_tools.py`, `endpoints/assistant.py` | `apps/mobile/app/(tabs)/assistant.tsx` |
| Admin: vendor approval | `endpoints/admin_vendors.py` | `apps/admin/src/app/vendors/*` |
| Admin: cancel policy + fee waive | `endpoints/admin_settings.py` | `apps/admin/src/app/{settings,cancellation-fees}/page.tsx` |
| Admin: platform analytics | `endpoints/admin_stats.py` | `apps/admin/src/app/overview/page.tsx` |
| Support tickets | `app/services/support.py`, `endpoints/support.py` | `apps/merchant/src/app/support/*` |
| Storage (cover + gallery + KYC docs) | `app/services/storage.py` (Local + S3 providers) | inline upload `<label>`s with hidden file inputs |
| Platform settings | `app/db/models/platform_settings.py` (singleton), `app/services/settings.py` | admin Settings page |

Full feature index → **[docs/FEATURES.md](docs/FEATURES.md)**.

## Core conventions

**Read [docs/CONVENTIONS.md](docs/CONVENTIONS.md) before writing code.** Highlights:

- **Currency follows the data, not the UI.** Every priced row carries its own
  ISO-4217 code (`Service.price_currency`, `Booking.currency`,
  `Promotion.currency`, `GiftCard.currency`, `VendorRegion.currency`). Never
  hardcode `$`. Always format with `Intl.NumberFormat` keyed off that field.
- **Region = country + currency**, declared via `vendor_regions`. A vendor
  must declare at least one region before adding shops. Each shop (location)
  is tied to a region and inherits its currency.
- **Soft deletes:** every long-lived table has `deleted_at`. Always filter
  with `Booking.deleted_at.is_(None)` etc. Use `TimestampMixin` from
  `app/db/base.py`.
- **Storage provider is module-level**, not injected per call. Use
  `app.services.storage.get_storage_provider()`. This pattern is reused
  for `sms` and others — it makes `monkeypatch` work cleanly in tests.
- **The OpenSearch index is best-effort.** All indexing happens via
  `app.services.search.safe_index_vendor` / `safe_delete_vendor`; failures
  log but never raise. Run `scripts/reindex_vendors.py` to backfill.
- **Frontend currency**: the merchant portal has an "active region" picker
  in the header (`useActiveRegion` hook). Pages should key React Query keys
  on the active currency so they refetch on switch.
- **Migrations:** Alembic versions are timestamped + sequential. Latest is
  `20260526_0014_promotions_currency.py`. Add new ones with the next index.
- **Tests:** `apps/api/tests/` uses pytest-asyncio + fakeredis. Mocking the
  storage/SMS provider relies on `monkeypatch` of the `_provider` global —
  not of named imports.
- **No emojis in code unless explicitly asked.**

## Common pitfalls (real ones we've hit)

- **bcrypt 5+ breaks passlib 1.7.4.** OTP hashing uses keyed HMAC-SHA256
  instead — see `app/core/security.py`. Don't reintroduce `pwd_context`.
- **OTP cooldown is 30s per phone.** A new OTP request invalidates the
  previous code. The verify UI auto-clears the field on resend; if you
  change that, surface the invalidation explicitly.
- **Static OTP `000000` works in dev** when `ENVIRONMENT=development` +
  `DEV_STATIC_OTP=000000`. Gated by `app/services/otp.py::verify_otp`. Must
  not work in production.
- **`useSyncExternalStore` hydration race** for auth — the Merchant Shell
  uses a `hydrated` flag + direct `localStorage` tiebreaker to avoid
  redirecting to login on first render. Don't simplify it back.
- **Next.js 15 typed routes** are strict — when adding new routes, update
  the link string in the same change.
- **Mobile env vars** for the API base URL are read at build time —
  changing `EXPO_PUBLIC_API_BASE_URL` requires `expo start --clear`.
- **Submit-for-review gating** validates: ≥1 region, every region has a
  shop with a cover image, plus the four KYC docs (company_registration,
  gst_certificate, pan, tax_certificate). See
  `app.services.vendor.submit_for_review`.

## How to test changes

- **Backend smoke**: `apps/api/tests/` runs against fakeredis + in-memory
  search; `uv run pytest`. End-to-end against the running stack uses the
  dev static OTP — see `/tmp/smoketest.sh` examples or `docs/DEV_SETUP.md`.
- **Frontends**: each app has `pnpm dev` on its own port — web :3000,
  admin :3001, merchant :3002, api :8000. Mobile via Expo Go.
- **Seed**: `apps/api/scripts/seed.py` creates 10 demo vendors, 1 admin
  (`+19905550200`), 1 demo customer (`+19905550100`), and 5 reviewer
  personas. Re-run anytime — it wipes seeded data first.

## When in doubt

1. Look at recent git log for context: `git log --oneline -20`.
2. The deep-dive docs in `docs/` are organized by feature.
3. The PRD captures the original vision but the code has moved past it —
   prefer the code + this file as ground truth.
4. If something is missing from the docs, **update them in the same
   commit** as your code change. Stale docs are worse than no docs.
