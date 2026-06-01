# Feature catalog

Every feature, where the code lives, what's worth knowing. Keep this in
sync when you add or rip out functionality.

---

## Auth (phone OTP)

**Surfaces:** customer mobile, merchant, admin
**Backend:**
- `apps/api/app/services/otp.py` — generate + verify, 30s cooldown, 5 attempts
- `apps/api/app/api/v1/endpoints/auth.py` — `request`, `verify`, `refresh`, `logout`
- `apps/api/app/core/security.py` — JWT (HS256) + keyed HMAC-SHA256 for OTP hashing
- `apps/api/app/db/models/refresh_token.py` — JTI store for revocation

**Frontends:** `apps/{mobile,merchant,admin}/src/app/auth/{login,verify}/*`

**Flow:** `POST /otp/request` → SMS provider stub prints to log → user
types 6-digit code → `POST /otp/verify` → JWT pair issued + refresh JTI
persisted.

**Dev shortcut:** OTP `000000` always verifies when
`ENVIRONMENT=development` + `DEV_STATIC_OTP=000000` (gated in
`otp.verify_otp`). Still requires `/otp/request` first so cooldown applies.

**Test logins:**
- Admin: `+19905550200`
- Demo customer: `+19905550100`
- Vendor owners: `+19905550001`…`+19905550010` (Lotus Spa, Glow Studio, …)
- Reviewers: `+19905550101`…`+19905550105`

Promote any user to admin: `cd apps/api && uv run python scripts/promote_admin.py +1...`

---

## Vendor onboarding (5 sequential steps)

**Surface:** merchant portal — `apps/merchant/src/app/onboarding/page.tsx`

**Steps** (gated by `deriveStep`):
1. **Business** — name, category, description, contact (creates `Vendor` row in `draft` status)
2. **Regions** — pick one or more operating countries; first becomes primary
3. **Shops** — for each region, add ≥1 location with address + cover image (gallery optional)
4. **Documents** — 4 mandatory KYC docs: company registration, GST, PAN, tax certificate
5. **Review & submit** — overview + `POST /vendors/me/submit`

**Stepper** (`apps/merchant/src/components/Stepper.tsx`) shows checkmarks
on completed steps and is clickable for backwards navigation. Forward
navigation requires the previous step's gate to pass.

**Submit gate** (`apps.services.vendor.submit_for_review`):
- ≥1 region declared
- every region has ≥1 location, and at least one has `cover_image_url`
- all 4 required `doc_type`s uploaded

**KYC docs:** `app/db/models/vendor.py::VendorDocument`, upload via
`POST /vendors/me/documents` (multipart, ≤8MB, PDF/JPG/PNG/WebP).

---

## Multi-region operations

**Backend:** `app/services/vendor_region.py`, `endpoints/vendor_regions.py`

**Data model:** `vendor_regions(vendor_id, country, currency, is_primary)`
with `UNIQUE(vendor_id, country)`. Backed by a 15-country catalog in the
service (`COUNTRY_DEFAULT_CURRENCY`).

**Endpoints under `/api/v1/vendors/me/regions`:**
- `GET` — list (primary first)
- `POST {country}` — first add becomes primary automatically
- `PATCH /{id}/primary` — switch primary
- `DELETE /{id}` — auto-promotes oldest survivor; rejects last region with 409

**Merchant UI:**
- `apps/merchant/src/app/regions/page.tsx` — chip-row picker + single
  active region block (no scroll wall).
- `apps/merchant/src/components/Shell.tsx` — header region picker drives
  the active region everywhere.
- `apps/merchant/src/lib/use-active-region.ts` — hook returning
  `regions`, `active`, `setActive`. Falls back to primary if no choice yet.

**Currency consequence:** active region's currency drives filters on
bookings, services, and promotions, plus locks the currency dropdown in
create forms (services + promotions).

**Onboarding integration:** Step 2 ("Regions") in the onboarding flow
adds regions via `addMyRegion(code)`.

---

## Shops (per-region locations with images)

**Data model:**
- `vendor_locations` gained `region_id` (FK) + `cover_image_url` in migration 0013
- `vendor_location_images(location_id, url, sort_order)` — gallery (max 12)

**Backend endpoints under `/api/v1/vendors/me/locations`:**
- `POST` — create (requires `region_id`, country must match region's country)
- `PUT /{id}/cover` — upload cover (multipart)
- `GET /{id}/gallery` — list
- `POST /{id}/gallery` — add (returns 409 if at 12)
- `DELETE /{id}/gallery/{image_id}`

**Backfill:** Migration 0013 created a `vendor_region` row per existing
location's `(vendor_id, country)` pair and tied locations to them.

**Shared component:** `apps/merchant/src/components/ShopBlock.tsx`
exports `RegionShopBlock`, `ShopCard`, `NewShopForm`. Used by both the
onboarding "Shops" step and the Regions page.

---

## Bookings

**Backend:**
- `app/services/booking.py` — creation, slot availability, reschedule
- `app/db/models/booking.py` — `pending|confirmed|in_progress|completed|cancelled|no_show`
- `endpoints/bookings.py` — customer-side CRUD + cancel + reschedule
- `endpoints/vendor_bookings.py` — vendor-side list + cancel + stats + reviews

**Business hours model (MVP):** 9am–7pm UTC, 30-min slots, conflict-blocked by
`pending|confirmed|in_progress` bookings. (Per-vendor weekly hours are
stored in `vendor_hours` but the booking validation currently uses the
hardcoded window — TODO to wire `vendor_hours` into slot availability.)

**Booking total composition:**
```
subtotal = service.price_amount_cents
       (− promotion discount)
       + late_fee_amount_cents (pending fees applied at creation)
       (− gift_card_redeemed_cents)
= total_amount_cents
```

Late-fee accrual happens BEFORE gift card resolution so a GC can offset
both the service and the late fee.

**Vendor-side list endpoint** (`GET /vendor-bookings/`) supports
`filter=upcoming|past|all`, `currency`, `location_id`. Returns joined
customer name + phone + service name. Cancellation by vendor accepts a
reason and is always free for the customer.

---

## Cancellation policy (configurable late fee)

**Backend:**
- `app/services/cancellation.py` — quote + cancel + fee accrual
- `app/db/models/cancellation_fee.py` — `pending | applied | waived`
- `app/db/models/platform_settings.py` — singleton with
  `free_cancellation_hours`, `late_cancellation_fee_cents`,
  `late_cancellation_fee_currency`

**Flow:**
1. Customer cancels late → CancellationFee row inserted in `pending`,
   currency = configured fee currency
2. Customer books again → `apply_pending_fees_to_booking` sums pending
   fees in matching currency, adds to total, marks rows `applied`
3. Admin can waive a fee (with reason) → row becomes `waived`

**Endpoints:**
- Customer: `GET /bookings/{id}/cancellation-quote`, `POST /bookings/{id}/cancel`
- Vendor: `POST /vendor-bookings/{id}/cancel` (free, with reason)
- Admin: `GET /admin/cancellation-fees`, `POST /admin/cancellation-fees/{id}/waive`
- Customer pending fees: `GET /bookings/me/pending-fees`

**Currency mismatch behavior:** if the policy currency ≠ booking's
currency, no fee is charged on cancel. Fee stays pending across currencies
indefinitely (admin can waive). This is by design — no FX.

**UI:**
- Mobile cancel sheet (`apps/mobile/app/(tabs)/bookings.tsx`) shows the
  quote inline before confirming.
- Mobile bookings tab shows an amber banner with outstanding fees.
- Merchant bookings page has an inline confirm panel with reason field.
- Admin `/cancellation-fees` lists by status, supports waive with reason.

---

## Reschedule (customer)

**Hard cutoff:** uses the same `free_cancellation_hours` setting as cancel.
Inside the cutoff, the reschedule button is hidden — merchants get a 409
if you call the endpoint anyway.

**Backend:**
- `booking.py::can_reschedule` returns `(allowed, cutoff_hours, hours_until_start)`
- `booking.py::reschedule_booking_by_customer` revalidates the new slot
  against business hours + conflicts + future-only, bumps
  `rescheduled_count`, sets `rescheduled_at`
- Endpoints: `GET /bookings/{id}/reschedule-quote`, `POST /bookings/{id}/reschedule`

**UI:**
- Mobile `RescheduleSheet` — horizontal day picker (T+1..14) + slot list
  via existing `GET /vendors/{id}/services/{id}/slots`. Refuses to render
  the picker if `can_reschedule` is false.
- Merchant bookings page shows a "Rescheduled · Nx" badge with a tooltip
  containing the last reschedule timestamp.

---

## Promotions

**Backend:**
- `app/services/promotion.py` — resolve best promo (explicit code wins,
  else best codeless auto-promo, max one per booking)
- `endpoints/promotions.py` — merchant CRUD + customer-facing previews

**Schema:** `promotions(code, title, discount_type, discount_value, currency,
service_id, starts_at, ends_at, max_redemptions, max_per_user, status)`.
`currency` was added in migration 0014 — backfilled from each vendor's
primary region.

**Discount types:**
- `percent` — `discount_value` is 0–100
- `fixed` — `discount_value` is in cents of the promotion's `currency`

**Listing supports `?currency=` filter** so the merchant promotions page
shows only promos matching the active region.

**UI conventions:**
- Currency dropdown is locked to the active region's currency in the
  create form
- Fixed-amount discounts display via
  `formatPrice(promo.discount_value, promo.currency)` — never hardcoded `$`

---

## Gift cards

**Backend:**
- `app/services/gift_card.py` — purchase, resolve at booking time
- `app/db/models/gift_card.py` — `GiftCard`, `GiftCardOffering`, `GiftCardRedemption`
- `endpoints/gift_cards.py` — public offering query, purchase, my-cards, redemption

**Per-vendor `GiftCardOffering`** controls denominations, custom-amount
allowance, validity days, currency.

**Redemption** at booking time: gift card is applied after promo, capped at
the post-promo total + any late fee. Tracked in `gift_card_redemptions`.

**UI:**
- Merchant offering editor at `/gift-cards`
- Mobile purchase at `/giftcard/buy/[vendorId]`
- Mobile wallet on the Profile screen

---

## Reviews

**Backend:**
- `app/services/review.py::upsert_review` — keeps `vendor.rating_avg/count`
  in sync
- `endpoints/reviews.py` — customer create per booking, public vendor reviews,
  vendor's own rating endpoint

**Merchant-facing reviews:**
- `GET /vendor-bookings/reviews` — denormalized with service + customer name
- `apps/merchant/src/app/reviews/page.tsx` — distribution bar chart,
  rating filter chips, full review cards
- Dashboard shows the latest 3 + the cached `rating_avg`

**Filters:** the reviews endpoint accepts `from`, `to`, `currency`,
`location_id` matching the dashboard filter bar.

---

## Business hours

**Backend:**
- `app/db/models/vendor_hours.py` — `(vendor_id, day_of_week, open_time,
  close_time, is_closed)`, unique on `(vendor_id, day_of_week)`
- `endpoints/vendor_hours.py` — `GET/PUT /vendors/me/hours` (PUT is a
  full-week replacement)

**Validation:** every PUT must include 7 entries (one per day_of_week 0–6);
`close_time > open_time` unless `is_closed`.

**UI:** `apps/merchant/src/app/hours/page.tsx` — 7-row editor with
per-day toggle + time inputs. Dashboard shows today's window.

**Gap:** Not yet wired into the booking slot validation
(`booking.available_slots` still uses the hardcoded 9–19 UTC window).

---

## Support tickets

**Backend:**
- `app/services/support.py` — create, reply, list, set status
- `app/db/models/support.py` — `SupportTicket` + `SupportTicketMessage`
- `endpoints/support.py` — vendor side (`/support/me/tickets`) + admin
  side (`/support/admin/tickets`)

**State transitions** (auto, by reply role):
- Vendor reply while `awaiting_customer | resolved` → re-opens to `open`
- Admin reply while `open` → flips to `awaiting_customer`

**UI:**
- Merchant: list at `/support`, thread view at `/support/[id]`
- (Admin support UI not yet built — admin can use the API)

---

## Search

**Backend:**
- `app/services/search.py` — `SearchBackend` ABC with `OpenSearchBackend`
  and `InMemorySearchBackend`
- `endpoints/search.py` — `GET /search/` with filters

**Filters supported:** `q` (text), `category`, `country`, `lat`+`lng`+
`radius_km`, `min_rating`, `max_price_cents`, `sort_by`, `limit`,
`offset`.

**Indexing:** triggered by `vendor.approve_vendor` (after status flip) and
when ratings/prices change. All wrapped in `safe_index_vendor` which
swallows OpenSearch errors so they never block writes.

**Manual reindex:** `apps/api/scripts/reindex_vendors.py` — useful after
schema changes or when stale docs accumulate from rapid seed/test cycles.

---

## Group classes + packages (yoga / mindfulness flow)

For class-flow vendors (yoga, meditation, retreats, corporate wellness).
Distinct from 1:1 bookings — a session has a capacity and many enrolments,
and attendance is paid with **package credits** or an **active membership**
(no per-class drop-in price).

**Backend:**
- `app/db/models/vendor_class.py` — `VendorClassTemplate`,
  `VendorClassScheduleRule`, `VendorClassSession`, `VendorClassPackage`,
  `CustomerClassPackage`, `VendorClassBooking`
- `app/services/classes.py` — template CRUD, weekly schedule, idempotent
  session generation, package CRUD + purchase, booking via credits/membership
  with capacity + double-book guards, credit refund on cancel
- `endpoints/classes.py` — merchant `/vendors/me/classes/*` +
  `/vendors/me/class-packages`, customer `/classes/*`, public
  `/vendors/{id}/classes` + `/class-packages` (+ purchase). Route order:
  literal `me` routes registered before `{vendor_id}`.
- Migration `20260528_0017_classes_and_packages`

**Model notes:**
- `class_type`: `yoga_class | meditation | retreat | corporate`
- Templates carry a weekly recurrence (`day_of_week` Mon=0…Sun=6, UTC
  `start_time`); `generate_sessions(weeks_ahead)` materialises dated
  sessions, snapshotting title/capacity/instructor. Re-running is a no-op
  (unique on `template_id, starts_at`).
- `credit_cost` per class (membership attendance ignores it);
  `membership_eligible` toggles whether active members attend free.
- Cancelling a session or a booking refunds package credits.

**Merchant UI:** `apps/merchant/src/app/classes/page.tsx` — a "Classes" tab
in the Catalog group with two sections: Classes (templates + inline schedule
editor + session generation + per-session roster) and Packages (credit-pack
CRUD). Lib: `apps/merchant/src/lib/classes.ts`.

**Customer UI:** `apps/mobile/app/vendor/[id]/index.tsx` — Classes section
(upcoming sessions with seats-left + Book), Class packs section (buy), and a
credit balance line. Booking offers credits and/or membership based on what
the customer holds. Lib: `apps/mobile/src/api/classes.ts`.

**Seed:** Asana Yoga (`asana-yoga-berkeley`, owner +19905550005) gets 5
templates (all four class types), ~32 generated sessions, and 2 credit
packages.

---

## Treatment packages + follow-ups (dermatology / skin-care flow)

For booking-flow clinics (dermatology, cosmetology, beauty/skin centers).
Builds on existing pieces — **Doctor profiles** = the Staff feature, and
**Consultation booking** = services with `requires_consultation` — and adds
two new capabilities.

**Treatment packages** — a prepaid course of N sessions of ONE service
(e.g. "6× Laser Therapy"). Buy once, redeem a session per booking; cancelling
restores the session.
- `app/db/models/treatment.py` — `VendorTreatmentPackage` (offering, tied to
  a `service_id`), `CustomerTreatmentPackage` (the session wallet)
- `app/services/treatment.py` — offering CRUD, purchase, `find_usable_wallet`,
  `redeem_session`, `restore_session`
- `endpoints/treatment.py` — merchant `/vendors/me/treatment-packages`,
  customer `/treatment-packages/me`, public `/vendors/{id}/treatment-packages`
  (+ purchase). Route order: literal `me` before `{vendor_id}`.
- Redemption wired into `booking.create_booking` via `use_treatment_package` /
  `treatment_package_id` — a prepaid booking has `total_amount_cents = 0`,
  skips promo/gift-card/late-fee, links `treatment_package_id`. Cancelling
  (customer or vendor) restores the session in `cancellation.py`.

**Follow-up appointments** — a booking can link to a prior one.
- New `bookings` columns: `parent_booking_id` (this visit follows up on that),
  `followup_recommended_at` (clinic's suggested date — a customer prompt),
  `treatment_package_id`.
- `booking.recommend_followup` + `booking.schedule_followup_by_vendor`
  (complimentary linked booking, total 0).
- Endpoints: `POST /vendor-bookings/{id}/recommend-followup` and
  `/schedule-followup`. Customers self-book a follow-up via the normal
  `POST /bookings` passing `parent_booking_id`.
- Migration `20260529_0018_treatment_packages_and_followups`

**Merchant UI:** `apps/merchant/src/app/treatments/page.tsx` — a "Treatments"
tab in the Catalog group (currency-scoped package CRUD, service-linked). The
Bookings page gains a per-row **Follow-up** panel (recommend a date / schedule
a complimentary appointment) plus "Follow-up" / "Follow-up rec." badges.

**Customer UI:** `apps/mobile/app/vendor/[id]/index.tsx` — a "Treatment
courses" section (buy a course, shows sessions you already hold) plus a
"Services" section with a direct **booking sheet** (`BookingSheet`): service
picker → day picker → slot list → optional "Redeem a prepaid session" toggle
(free when redeemed) → confirm. The Bookings tab shows "Follow-up" /
"Course session" badges and a "Follow-up suggested" prompt. The Profile tab
has a **"My courses"** section listing purchased treatment courses across
vendors (sessions remaining / total, expiry) — the `/treatment-packages/me`
response is enriched with `vendor_name` + `service_name`.

**Mobile booking (general):** `BookingSheet` on the vendor page is the first
in-app direct booking flow (previously booking was Concierge-only). It calls
`listSlots` + `createBooking`; slot times are UTC (the MVP business-hours
model). Works for any booking-flow vendor, not just dermatology.

**Seed:** Skin & Co (`skin-and-co-sf`) gets Acne Clear (6×) + Laser Course
(8×); the Mumbai clinic gets a 5× facial course (INR).

---

## Member check-ins (fitness / gym flow)

For subscription-flow vendors — gyms, fitness studios, CrossFit boxes,
personal-training centres. A check-in records a member walking in. Built on
top of the existing Subscription model, so all the membership / billing /
trainer-profile pieces already in place serve gym ops too.

**Backend:**
- `app/db/models/check_in.py` — `GymCheckIn` (customer_id, vendor_id,
  location_id, subscription_id, checked_in_at, checked_out_at, source)
- `app/services/check_in.py` — `record_check_in` (validates an active
  membership + enforces a 4-hour rate-limit so a tap-happy mobile button
  can't duplicate), `list_for_vendor`, `list_for_customer`,
  `members_for_vendor` (active subs joined with last visit + lifetime
  visits), `stats_for_vendor` (today / window / distinct members)
- `endpoints/check_in.py` — merchant `POST /vendors/me/check-ins` (manual
  front-desk log), `GET /vendors/me/check-ins`, `GET /vendors/me/members`,
  `GET /vendors/me/check-ins/stats`; customer `POST /vendors/{id}/check-in`
  (self) + `GET /check-ins/me`. Route order: literal `me` before `{vendor_id}`.
- Migration `20260530_0019_gym_check_ins`

**Validation:**
- Customer must hold an active subscription with the vendor → 402 otherwise
- Same customer within 4 hours → 409 (rate-limit)

**Merchant UI:** new **Members** tab in the Activity group
(`apps/merchant/src/app/members/page.tsx`) with four stat cards (today,
last 7d, distinct members, active members), an active-members roster (plan +
last visit + lifetime visits + "Log check-in" action) and a chronological
"Recent check-ins" feed with **Self** vs **Front desk** source badges.

**Customer UI:** `apps/mobile/app/vendor/[id]/index.tsx` shows a prominent
"You're a member · Check in" cream card on subscription-flow vendor pages
when the customer holds an active membership. Tap → confirm → records a
self check-in.

**Seed:** Iron Forge Gym + Movement Fitness get ~30 backfilled check-ins
across the last 7 days for their seeded members, so the Members tab + stats
have realistic data on first login.

---

## Wellness programs (spa / holistic flow)

For booking-flow spa & wellness vendors — day spas, wellness centres,
massage centres, holistic therapy clinics. Built on top of the existing
services + booking + staff + gift-cards features. The genuinely new piece
is **multi-service bundles**: a program covers several different services in
defined quantities, sold at one price.

**Backend:**
- `app/db/models/wellness_program.py` — four tables: `VendorWellnessProgram`
  (offering), `VendorWellnessProgramItem` (one line per service ×
  quantity), `CustomerWellnessProgram` (purchased wallet), and
  `CustomerWellnessProgramCredit` (one independent pool per service in the
  bundle).
- `app/services/wellness_program.py` — CRUD on offerings + items, purchase
  (creates the customer program + one credit row per item), `find_usable_credit`
  (match wallet to the service being booked), `redeem_credit` /
  `restore_credit` (used by booking create / cancel).
- `endpoints/wellness_program.py` — merchant `/vendors/me/wellness-programs`
  CRUD + `PUT .../items` to replace the line items; customer
  `/wellness-programs/me` (enriched with program + vendor + service names);
  public `/vendors/{id}/wellness-programs` + `/purchase`.
- Redemption wired into `booking.create_booking` via `use_wellness_program`:
  the prepaid path links `wellness_program_credit_id` on the booking; total is
  0, promo / gift-card / late-fee resolution is skipped. Cancelling (customer
  or vendor) restores +1 to the linked credit row.
- Migration `20260530_0020_wellness_programs` adds the four tables + the
  `bookings.wellness_program_credit_id` column.

**Merchant UI:** new "Programs" tab in the Catalog group
(`apps/merchant/src/app/wellness-programs/page.tsx`). Currency-scoped CRUD —
create a program with a price + validity, then add (service, quantity) rows.
List view shows the bundle as chips (`2× Swedish Massage`,
`1× Deep Tissue Massage`, etc.).

**Customer UI:** `apps/mobile/app/vendor/[id]/index.tsx` shows a "Wellness
programs" section listing each program with its included services and a Buy
button. The booking sheet's "Redeem a prepaid session" toggle now picks up
both treatment-course credits **and** wellness-program credits — preferring
treatment courses when both kinds are held for the same service. The Profile
tab has a "**My programs**" section showing each purchased program with a per-
service breakdown (e.g. `1/2 Swedish Massage  ·  1/1 Deep Tissue Massage`).

**Seed:** Lotus Spa gets **Reset & Restore** ($350, 60d: 2× Swedish + 1×
Deep Tissue + 1× Signature Facial) and **Holistic Detox** ($450, 90d: 3×
Deep Tissue + 1× Hot Stone).

---

## AI Concierge

**Backend:**
- `app/services/assistant.py` — manual streaming agent loop, Claude
  Sonnet 4.6
- `app/services/assistant_tools.py` — Anthropic tool schemas + handlers
  (search vendors, get service details, propose booking, list bookings)
- `endpoints/assistant.py` — SSE endpoint, conversation persistence

**Prompt strategy:** system prompt + tool definitions wrapped in
`cache_control: {type: "ephemeral"}` for prompt caching. Tool loop runs
max 8 steps (configurable via `assistant_max_steps`).

**UI:** `apps/mobile/app/(tabs)/assistant.tsx` — SSE reader, renders text
deltas + inline tool-result cards (vendor cards, slot lists, booking
confirmation). Conversation history persisted to
`conversations`/`conversation_messages`.

---

## Admin

**Surfaces:**
- `/overview` — platform stats (vendors, bookings, cancellation rates,
  weighted-avg platform rating, pending fees, top/worst rankings)
- `/vendors` — pending-review queue + approve/reject with reason
- `/settings` — cancellation policy form
- `/cancellation-fees` — filterable list with per-row waive

**Endpoints:**
- `app/api/v1/endpoints/admin_vendors.py` — list, get, approve, reject
- `app/api/v1/endpoints/admin_settings.py` — settings + cancellation fees
- `app/api/v1/endpoints/admin_stats.py` — overview rollups

**Auth:** uses `CurrentAdmin` dependency (= role == "admin"). Promote
users via `scripts/promote_admin.py`.

---

## Dashboard filters (merchant)

`apps/merchant/src/components/DashboardFilters.tsx` provides date presets
(Today / 7d / 30d / 90d / All time / Custom) + a location dropdown that
renders only when the active region has 2+ shops.

The dashboard subtitle echoes the active slice: e.g. *"Showing: Last 30d ·
US · USD · All shops"*.

Backend stats/reviews endpoints accept `from`, `to`, `currency`,
`location_id`. Rating is computed from joined reviews when any filter is
on (so it reflects the slice), and falls back to the cached
`vendor.rating_avg` when unfiltered (for speed).

---

## Platform settings (super-admin)

Single-row `platform_settings` table read on demand and lazy-created with
defaults. Currently:

- `free_cancellation_hours: 2`
- `late_cancellation_fee_cents: 2000`
- `late_cancellation_fee_currency: "USD"`

Admin edits via `PATCH /api/v1/admin/settings`. Read via
`app.services.settings.get_settings(db)`. Used by cancellation +
reschedule logic.

---

## Customer mobile features (not covered above)

- **Region detection:** `expo-localization` → matched against `REGIONS`
  catalog → persisted to `expo-secure-store`. Picker on Profile screen.
- **Location detection:** `expo-location` for distance-based search.
- **Login persistence:** access + refresh tokens via `expo-secure-store`.

---

## Region currency catalog (single source of truth)

Backend: `app/services/vendor_region.py::COUNTRY_DEFAULT_CURRENCY`
Merchant: `apps/merchant/src/lib/region.ts::SUPPORTED_COUNTRIES`
Web: `apps/web/src/lib/region.ts::REGIONS`
Mobile: `apps/mobile/src/lib/region.ts::REGIONS`

All four must stay in sync when adding a country. They don't share a
package today — TODO to extract to `packages/shared-types`.

Currently supported: US, CA, GB, IN, AE, SG, AU, DE, FR, ES, IT, NL,
JP, MX, BR (15 countries).
