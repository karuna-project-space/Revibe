# Revibe — Functional Requirements Document

**Status:** as-built, covering everything implemented and merged on `main`
as of the latest release (Alembic migration `0020_wellness_programs`).
**Owner:** Karuna.
**Companion docs:** [PRD.md](PRD.md) (original vision),
[FEATURES.md](FEATURES.md) (engineering catalogue with file paths),
[CONVENTIONS.md](CONVENTIONS.md) (currency / soft-delete / region rules).

> This document is **what the product does today**, written for product,
> QA, and stakeholders. It is intentionally tech-light — for code
> pointers, see [FEATURES.md](FEATURES.md).

---

## 1. Product summary

Revibe is a multi-vertical wellness & lifestyle marketplace covering:

- Spas, day spas, holistic therapy and massage centres
- Salons, beauty bars and aesthetics clinics
- Dermatology, cosmetology and skin-care clinics
- Gyms, fitness studios, CrossFit boxes and personal-training centres
- Yoga, meditation, retreat and corporate-wellness studios

It serves three audiences from one codebase:

| Audience | Surface | Tech |
|---|---|---|
| Customers | iOS / Android app + public web | Expo SDK 52, Next.js 15 |
| Merchants | Web portal | Next.js 15 |
| Super-admin / ops | Web portal | Next.js 15 |

A single API ([apps/api](../apps/api)) backs all three.

---

## 2. Actors & roles

| Role | How obtained | Capabilities |
|---|---|---|
| **Guest** | Anyone hitting the public web / app | Browse, search, view approved vendor pages, purchase gift cards (after sign-in) |
| **Customer** | Phone-OTP sign-in | Book, subscribe, redeem packages, leave reviews, manage profile + wallet, check in at gyms |
| **Merchant owner** | Sign-up & complete onboarding | Operate one vendor: catalogue, schedule, staff, regions, shops, promotions, KYC |
| **Super-admin** | Promoted via CLI ([scripts/promote_admin.py](../apps/api/scripts/promote_admin.py)) | Approve/reject vendors, set platform cancellation policy, waive fees, view rollups |

Roles are stored on the `users` table; a single account can be promoted —
there are no parallel user pools.

---

## 3. Functional requirements

### FR-1. Authentication (phone OTP)

**Scope:** customer mobile/web, merchant portal, admin portal.

| ID | Requirement |
|---|---|
| FR-1.1 | The system shall issue a 6-digit OTP on `POST /auth/otp/request` and "send" it via the SMS provider (stub prints to log in dev). |
| FR-1.2 | An OTP shall expire after 5 minutes, allow ≤5 verification attempts, and impose a 30-second cooldown between requests for the same phone. Requesting a new OTP invalidates the previous one. |
| FR-1.3 | `POST /auth/otp/verify` shall issue a JWT access token (15-min TTL) + refresh token (30-day TTL, JTI persisted for revocation). |
| FR-1.4 | `POST /auth/refresh` shall mint a new access token; `POST /auth/logout` shall revoke the refresh JTI. |
| FR-1.5 | In `ENVIRONMENT=development` with `DEV_STATIC_OTP=000000` set, the static code `000000` shall always verify. The production validator shall refuse to boot if either guard is missing. |
| FR-1.6 | JWT secret in production must be set explicitly and be ≥32 bytes; the random per-process dev default must be rejected. |

### FR-2. Customer profile & wallet

| ID | Requirement |
|---|---|
| FR-2.1 | A customer shall have a phone, optional display name, optional email, and a persisted preferred country (`expo-localization` → matched against the 15-country region catalogue → `expo-secure-store`). |
| FR-2.2 | The mobile **Profile** tab shall surface the customer's gift-card balance, active treatment courses ("My courses"), active wellness programs ("My programs"), and an "Outstanding fees" banner if applicable. |
| FR-2.3 | The customer can change country / language preferences inline. |

### FR-3. Vendor onboarding (5 steps)

Merchants self-serve onboarding through the portal at
[apps/merchant/src/app/onboarding/page.tsx](../apps/merchant/src/app/onboarding/page.tsx).

| ID | Requirement |
|---|---|
| FR-3.1 | **Business** — Capture name, category, description, contact. Creates a `Vendor` row in `draft` status. |
| FR-3.2 | **Regions** — Pick ≥1 operating country from the 15-country catalogue. The first added is the primary; primary can be switched; deleting the last region is rejected. |
| FR-3.3 | **Shops** — For each region, add ≥1 location with address + cover image (gallery up to 12 images, optional). Location's country must match its region. |
| FR-3.4 | **Documents** — Upload all four KYC documents: company registration, GST certificate, PAN, tax certificate (≤8 MB, PDF/JPG/PNG/WebP). |
| FR-3.5 | **Review & submit** — `POST /vendors/me/submit` shall succeed only when ≥1 region, every region has ≥1 location with a cover image, and all four KYC docs are uploaded. Otherwise the API returns an actionable error. |
| FR-3.6 | The stepper shall mark completed steps with a check; backward navigation is allowed; forward navigation is gated by completion. |
| FR-3.7 | Submitted vendors enter `pending_review` status and are hidden from all public endpoints. |

### FR-4. Vendor approval (admin)

| ID | Requirement |
|---|---|
| FR-4.1 | The admin **Vendors** queue shall list `pending_review` vendors. |
| FR-4.2 | Approve shall flip status to `approved` and trigger a (best-effort) OpenSearch index. Re-approving an `approved` vendor returns 409. |
| FR-4.3 | Reject shall record a reason (≥3 chars) and flip status to `rejected`. Re-rejecting an `approved` vendor returns 409. |
| FR-4.4 | Only `approved` vendors shall be visible on public endpoints, search, and discovery. |

### FR-5. Multi-region operations & currency

| ID | Requirement |
|---|---|
| FR-5.1 | Each vendor shall maintain a set of `vendor_regions(country, currency, is_primary)` rows; `(vendor_id, country)` is unique. |
| FR-5.2 | The country → default-currency mapping covers 15 countries: US, CA, GB, IN, AE, SG, AU, DE, FR, ES, IT, NL, JP, MX, BR. |
| FR-5.3 | Every priced row (`Service`, `Booking`, `Promotion`, `GiftCard`, `VendorRegion`) shall persist its own ISO-4217 currency code. The UI shall format every price via `Intl.NumberFormat` keyed off that field — no hard-coded `$`. |
| FR-5.4 | The merchant portal shall show an active-region picker in the global header. Every catalogue and analytics page shall re-key its data on the active region. |
| FR-5.5 | Create forms (services, promotions, treatment packages, wellness programs) shall lock the currency dropdown to the active region's currency. |

### FR-6. Catalogue — services

| ID | Requirement |
|---|---|
| FR-6.1 | A `Service` shall carry `name`, `description`, `duration_minutes`, `price_amount_cents`, `price_currency`, `category`, `requires_consultation` flag, optional `location_id` constraint, and `deleted_at`. |
| FR-6.2 | A merchant can CRUD their own services via `/vendors/me/services`. Soft delete is supported. |
| FR-6.3 | Public discovery exposes services through `/vendors/{id}` and `/vendors/{id}/services/{id}/slots`. |

### FR-7. Catalogue — staff (doctors / trainers / therapists)

| ID | Requirement |
|---|---|
| FR-7.1 | A vendor can maintain a Staff roster (`name`, `title`, `bio`, `photo_url`, `is_active`). Staff doubles as doctor profiles for clinics and trainer profiles for gyms. |
| FR-7.2 | Endpoints: `/vendors/me/staff` (CRUD), public `/vendors/{id}/staff`. |
| FR-7.3 | Staff photos upload via the storage provider; the provider is module-level for test monkey-patching. |

### FR-8. Catalogue — amenities

| ID | Requirement |
|---|---|
| FR-8.1 | A 30-ish item canonical amenity catalogue is exposed at `/amenities/catalog`. |
| FR-8.2 | A vendor selects amenities via `PUT /vendors/me/amenities`; the public vendor page lists them. |

### FR-9. Catalogue — class templates & packages (classes flow)

For yoga / meditation / retreat / corporate-wellness vendors.

| ID | Requirement |
|---|---|
| FR-9.1 | A merchant can create class templates (`title`, `class_type`, `duration`, `capacity`, `credit_cost`, `membership_eligible`, weekly schedule by `day_of_week` + `start_time` UTC). |
| FR-9.2 | `POST /vendors/me/classes/{id}/generate-sessions` shall materialise dated sessions for the next N weeks; idempotent (unique on `template_id, starts_at`). |
| FR-9.3 | A merchant can sell credit packages (N credits, validity days, price + currency). |
| FR-9.4 | A customer purchases a package, then books a session using credits or an active membership; `credit_cost` is deducted, capacity is enforced, double-booking by the same customer is blocked. |
| FR-9.5 | Cancelling a session (vendor) or a booking (customer) shall refund credits to the wallet. |

### FR-10. Catalogue — treatment packages & follow-ups (clinics flow)

For dermatology / cosmetology / skin-care clinics.

| ID | Requirement |
|---|---|
| FR-10.1 | A merchant can create a treatment package = a prepaid course of N sessions of one service (e.g. "6× Laser Therapy"), with validity days, price + currency. |
| FR-10.2 | A customer purchases the package; the system creates a session wallet. |
| FR-10.3 | Booking with `use_treatment_package=true` shall redeem the soonest-expiring usable session; the booking total is 0, and promo / gift-card / late-fee resolution is skipped. |
| FR-10.4 | Cancelling that booking (customer or vendor) shall restore the session. |
| FR-10.5 | A booking can link to a `parent_booking_id` (follow-up). A merchant can recommend a follow-up date on a completed booking or schedule a complimentary follow-up (total 0). |
| FR-10.6 | Mobile shows "Follow-up suggested" prompts and "Follow-up" / "Course session" badges. |

### FR-11. Catalogue — wellness programs (spa flow)

For spa / wellness / holistic vendors.

| ID | Requirement |
|---|---|
| FR-11.1 | A merchant can create a wellness program (one price, validity days, currency) with a list of `(service, quantity)` lines — a multi-service bundle (e.g. 2× Swedish + 1× Deep Tissue + 1× Signature Facial). |
| FR-11.2 | On purchase, the system creates one independent credit pool per service in the bundle. |
| FR-11.3 | Booking with `use_wellness_program=true` shall redeem one credit from the pool that matches the service being booked. Total is 0, promo / gift-card / late-fee resolution is skipped. |
| FR-11.4 | Cancelling shall restore +1 to the linked credit pool. |
| FR-11.5 | If a customer holds both a treatment-course credit and a wellness-program credit for the same service, the treatment course is preferred. |

### FR-12. Bookings (1:1)

| ID | Requirement |
|---|---|
| FR-12.1 | A customer can book a service slot via the in-app booking sheet (vendor page) or via the AI Concierge. |
| FR-12.2 | Business hours validation (MVP): 9:00–19:00 UTC, 30-minute grid. Conflict-blocked by `pending|confirmed|in_progress` bookings on the same slot. (Per-vendor weekly hours are stored in `vendor_hours` but not yet wired into slot availability.) |
| FR-12.3 | Booking total composition:<br>`subtotal = service.price` − promo discount + pending late fees − gift card → `total_amount_cents`. Late-fee accrual happens **before** gift-card resolution so a GC can offset both. |
| FR-12.4 | Booking states: `pending → confirmed → in_progress → completed`, or `cancelled` / `no_show`. |
| FR-12.5 | Customer-side endpoints: `GET /bookings/me`, `GET /bookings/me/pending-fees`, `POST /bookings/`, `POST /bookings/{id}/cancel`, `POST /bookings/{id}/reschedule`, plus the two quote endpoints. |
| FR-12.6 | Vendor-side list at `GET /vendor-bookings/` shall support `filter=upcoming|past|all`, `currency`, `location_id`; returns joined customer + service info. |
| FR-12.7 | Vendor-side cancellation accepts a reason and is always free for the customer. |

### FR-13. Cancellation policy (configurable)

| ID | Requirement |
|---|---|
| FR-13.1 | A super-admin shall configure `free_cancellation_hours`, `late_cancellation_fee_cents`, `late_cancellation_fee_currency` on the singleton `platform_settings`. |
| FR-13.2 | Cancelling inside the cutoff window shall insert a `CancellationFee` row in `pending`, using the policy currency. |
| FR-13.3 | On the customer's next booking, `apply_pending_fees_to_booking` shall sum matching-currency pending fees, add them to the booking total, and mark the rows `applied`. |
| FR-13.4 | If the policy currency ≠ the booking currency, no fee is charged on cancel (no FX). Fee stays `pending` indefinitely; admin can waive. |
| FR-13.5 | Admin shall list pending fees, filter by status, and waive any fee with a reason. |
| FR-13.6 | The mobile cancel sheet shall display the quote (free vs. fee + currency) before confirming; mobile shows an amber outstanding-fee banner. |

### FR-14. Reschedule (customer)

| ID | Requirement |
|---|---|
| FR-14.1 | The reschedule cutoff is the same as `free_cancellation_hours`. Inside the cutoff, the reschedule button is hidden; the endpoint returns 409 if called. |
| FR-14.2 | The new slot is re-validated against business hours + conflicts + future-only. |
| FR-14.3 | `rescheduled_count` is bumped, `rescheduled_at` is set, and the merchant Bookings page shows a "Rescheduled · Nx" badge with a tooltip. |
| FR-14.4 | Mobile `RescheduleSheet` exposes a T+1…14 day picker plus the standard slot list. |

### FR-15. Promotions

| ID | Requirement |
|---|---|
| FR-15.1 | A merchant can create promotions: `code` (optional), `title`, `discount_type` (percent or fixed-cents), `discount_value`, `currency`, optional `service_id`, `starts_at`, `ends_at`, `max_redemptions`, `max_per_user`. |
| FR-15.2 | At booking time, an explicit code wins; otherwise the best codeless auto-promo applies. Maximum one promotion per booking. |
| FR-15.3 | Listing accepts `?currency=` to scope to the merchant's active region. |
| FR-15.4 | Fixed-amount discounts always display via `formatPrice(value, currency)` — never hardcoded `$`. |

### FR-16. Gift cards

| ID | Requirement |
|---|---|
| FR-16.1 | A merchant can publish a `GiftCardOffering` with denominations, custom-amount allowance, validity days, currency. |
| FR-16.2 | A customer can purchase a gift card; it appears in the mobile wallet with a remaining balance. |
| FR-16.3 | At booking time, redemption is applied **after** promo, capped at (post-promo total + late fee). |
| FR-16.4 | The wallet endpoint enriches gift cards with vendor name + offering metadata. |

### FR-17. Subscriptions (memberships)

For gym, yoga and fitness flows.

| ID | Requirement |
|---|---|
| FR-17.1 | A merchant can publish subscription plans (`name`, `price + currency`, `billing_interval`, optional `class_credits`). |
| FR-17.2 | A customer can subscribe (`POST /subscriptions`). Subscribing twice to the same vendor returns 409. |
| FR-17.3 | A customer can cancel (`POST /subscriptions/{id}/cancel`). Cross-customer cancellation returns 404 (intentional non-disclosure). |
| FR-17.4 | A scheduled "renewals" admin endpoint shall mark expired subscriptions and renew active ones (`POST /admin/subscriptions/run-renewals`). |
| FR-17.5 | Active membership enables: gym check-ins, membership-paid class sessions (when `membership_eligible=true`). |

### FR-18. Member check-ins (gyms / fitness flow)

| ID | Requirement |
|---|---|
| FR-18.1 | A customer with an active membership can self check-in via the vendor page (`POST /vendors/{id}/check-in`). |
| FR-18.2 | A merchant can manually log a front-desk check-in (`POST /vendors/me/check-ins` with `customer_id`). |
| FR-18.3 | Validation: customer must hold an active membership with the vendor (else 402); same customer within a 4-hour window is rejected (409). |
| FR-18.4 | The merchant **Members** tab shows: today / 7-day / distinct / active stat cards, an active-members roster with "last visit + lifetime visits + Log check-in", and a chronological feed with **Self** vs **Front desk** source badges. |
| FR-18.5 | The mobile vendor page shows a prominent "You're a member · Check in" card on subscription-flow vendors when the customer holds an active membership. |

### FR-19. Reviews

| ID | Requirement |
|---|---|
| FR-19.1 | A customer can submit one review per completed booking (`rating 1–5`, optional `body`). Re-submitting updates the same row (`upsert_review`). |
| FR-19.2 | `vendor.rating_avg` and `rating_count` are maintained in sync. |
| FR-19.3 | Public vendor pages show recent reviews and an average. |
| FR-19.4 | Merchant **Reviews** page shows distribution bar chart, rating filter chips, and reviewer detail; supports `from`, `to`, `currency`, `location_id` filters that match the dashboard. |
| FR-19.5 | The merchant dashboard shows latest 3 reviews + the cached rating average. |

### FR-20. Business hours (merchant)

| ID | Requirement |
|---|---|
| FR-20.1 | Merchant can edit weekly hours via `PUT /vendors/me/hours` — a full-week replacement (7 rows, one per `day_of_week 0–6`). |
| FR-20.2 | Validation: `close_time > open_time` unless `is_closed`. |
| FR-20.3 | The merchant dashboard shows "Today's window". |
| FR-20.4 | **Known gap:** booking slot validation still uses the hardcoded 9–19 UTC window. |

### FR-21. Search & discovery

| ID | Requirement |
|---|---|
| FR-21.1 | `GET /search/` supports filters: `q` (text), `category`, `country`, `lat`+`lng`+`radius_km`, `min_rating`, `max_price_cents`, `sort_by`, `limit`, `offset`. |
| FR-21.2 | Two backends are pluggable behind a single ABC: `OpenSearchBackend` and `InMemorySearchBackend` (tests / dev). |
| FR-21.3 | Indexing is best-effort — `safe_index_vendor` swallows errors so they never block writes. |
| FR-21.4 | A manual reindex CLI is provided ([scripts/reindex_vendors.py](../apps/api/scripts/reindex_vendors.py)). |
| FR-21.5 | Only `approved` vendors appear in search. |

### FR-22. Support tickets

| ID | Requirement |
|---|---|
| FR-22.1 | A merchant can open a ticket via the portal (`subject`, `body`, optional category). |
| FR-22.2 | Both sides can reply. State transitions are automatic by reply role: a vendor reply on `awaiting_customer|resolved` → `open`; an admin reply on `open` → `awaiting_customer`. |
| FR-22.3 | Endpoints: `/support/me/tickets` (vendor), `/support/admin/tickets` (admin). |
| FR-22.4 | Merchant has list + thread UI; admin UI is API-only today. |

### FR-23. AI Concierge

| ID | Requirement |
|---|---|
| FR-23.1 | The mobile **Assistant** tab opens a streaming conversation with Claude Sonnet 4.6. |
| FR-23.2 | Tools available to the assistant: search vendors, get service details, propose a booking, list the user's bookings. |
| FR-23.3 | The tool loop runs up to 8 steps (configurable via `assistant_max_steps`); the system prompt + tool list are prompt-cached. |
| FR-23.4 | Inline tool-result cards render in the chat (vendor cards, slot list, booking confirmation). Conversations persist across sessions. |
| FR-23.5 | The assistant respects the customer's auth context — it can only act on the signed-in user's data. |

### FR-24. Merchant dashboard & filters

| ID | Requirement |
|---|---|
| FR-24.1 | Dashboard filter bar: date preset (Today / 7d / 30d / 90d / All time / Custom), location dropdown (rendered only when active region has ≥2 shops). |
| FR-24.2 | Subtitle echoes the active slice (e.g. *"Showing: Last 30d · US · USD · All shops"*). |
| FR-24.3 | Backend stats endpoints honour `from`, `to`, `currency`, `location_id`. Rating is recomputed from joined reviews when any filter is active; falls back to the cached `vendor.rating_avg` when unfiltered. |
| FR-24.4 | Tabs / sections: Dashboard, Bookings, Members, Reviews, Catalog (Services / Classes / Treatments / Programs / Promotions / Gift cards), Onboarding (Regions / Shops / Hours / Staff / Amenities / Documents), Settings (Plans / Support). |

### FR-25. Admin portal

| ID | Requirement |
|---|---|
| FR-25.1 | `/overview` — vendors total, bookings totals + cancellation rate, weighted-average platform rating, pending fees, top & worst vendor lists. |
| FR-25.2 | `/vendors` — pending-review queue with approve/reject. |
| FR-25.3 | `/settings` — edit the cancellation policy (singleton). |
| FR-25.4 | `/cancellation-fees` — filterable fee list with per-row waive (reason required). |
| FR-25.5 | All admin endpoints gate on `CurrentAdmin` (role == `admin`); customer / merchant tokens get 403. |

### FR-26. Storage

| ID | Requirement |
|---|---|
| FR-26.1 | All file uploads (vendor cover, gallery, staff photo, KYC docs, gift-card art) go through a module-level storage provider (`local` for dev, `s3` for prod-style; CloudFront URL rewriting supported). |
| FR-26.2 | Provider is selected by env; tests `monkeypatch` the module-level `_provider` global rather than imports. |
| FR-26.3 | File-size and mime-type constraints are enforced server-side at the upload route. |

### FR-27. Observability / ops

| ID | Requirement |
|---|---|
| FR-27.1 | Optional Sentry DSN (`SENTRY_DSN`) — initialised at startup when present. |
| FR-27.2 | Structured logging via stdlib `logging`; `LOG_LEVEL` env-tunable. |
| FR-27.3 | Health endpoint at `/healthz` returns 200 with no DB/redis touch (suitable for liveness probes). |
| FR-27.4 | Seeds and admin promotion scripts live under `apps/api/scripts/` and are idempotent. |

---

## 4. Cross-cutting rules

These constraints apply to every feature above; they're recorded once to
keep the FRs readable.

| ID | Rule |
|---|---|
| X-1 | **Soft delete.** Every long-lived table has `deleted_at`. All reads filter with `Model.deleted_at.is_(None)`. |
| X-2 | **Currency follows the data, not the UI.** Every priced row carries its own ISO-4217 code. |
| X-3 | **Region = country + currency.** A vendor must declare ≥1 region before adding shops; each location inherits its region's country + currency. |
| X-4 | **Pending vendors are invisible.** Public endpoints return 404 for any non-`approved` vendor. |
| X-5 | **Cross-tenant isolation.** Merchant endpoints scope by `vendor_id` derived from `current_user`. Cross-vendor reads/writes return 404 (intentional non-disclosure). |
| X-6 | **Cross-customer isolation.** Customer endpoints scope by `customer_id`; another user looking up your booking / subscription / wallet gets 404, not 403. |
| X-7 | **Best-effort search index.** OpenSearch writes never raise — they only log. A reindex CLI exists for backfill. |
| X-8 | **Idempotent generators.** Class session generation, seed scripts, and migrations are safe to re-run. |
| X-9 | **No emojis in code unless explicitly requested.** |

---

## 5. Out of scope (today)

Tracked here so they're not mistaken for bugs:

- Payment gateway integration (Stripe / RazorPay) — totals are computed, charge is not collected
- Real SMS provider — log-only stub in dev
- Admin UI for support tickets — API-only
- Per-vendor weekly hours wired into slot availability (FR-20.4)
- FX between currencies for cancellation fees (FR-13.4)
- Push notifications and email — neither integrated
- WebSocket realtime app — skeletal NestJS service exists but is not wired
- Shared region catalogue — currently duplicated across 4 frontends (FEATURES.md §"Region currency catalog")

---

## 6. Acceptance & test coverage

- Backend unit + integration: `apps/api/tests/` (pytest-asyncio, fakeredis, in-memory search).
- End-to-end positive: `/tmp/e2e_smoke.sh` — 46 / 46 assertions passing against the running stack with dev OTP.
- End-to-end negative (auth, role gates, cross-tenant, input validation, business rules): `/tmp/e2e_negative.sh` — in progress; the booking-section flakiness is a script issue, not a server issue (verified by curl-in-isolation).

---

## 7. Document control

| Field | Value |
|---|---|
| Document | Revibe Functional Requirements |
| Status | As-built |
| Last code revision | Alembic migration `20260530_0020_wellness_programs` |
| Source of truth | The code in [apps/api](../apps/api) + [FEATURES.md](FEATURES.md) |
| Update rule | Treat this doc as part of the change. PRs that add/remove a feature must update the corresponding FR section in the same commit. |
