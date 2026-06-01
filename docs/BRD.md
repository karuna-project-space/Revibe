# Revibe — Business Requirements Document (BRD)

| | |
|---|---|
| **Product** | Revibe — Wellness & Lifestyle Commerce Marketplace |
| **Document type** | Business Requirements Document |
| **Status** | Reflects implemented state ("built so far") |
| **Version** | 0.16 (aligned to schema migration `0016`) |
| **Last updated** | 2026-05-28 |
| **Owner** | Karuna (technical founder / lead) |

> This BRD describes what the product **does today** in business terms. It is
> grounded in the working codebase, not a forward-looking wishlist. Items not
> yet implemented are called out explicitly in **§10 Gaps & Out of Scope**.
> For the engineering-level feature map see [docs/FEATURES.md](FEATURES.md);
> for original vision see [docs/PRD.md](PRD.md).

---

## 1. Executive summary

Revibe is a multi-sided marketplace connecting consumers with wellness and
lifestyle businesses — salons, spas, gyms, yoga/fitness studios, nail bars,
dermatology and cosmetology clinics, and wellness centres. Consumers discover
providers, book appointments or subscribe to memberships, pay (mock today),
review their experience, and manage everything from a mobile app. Merchants
onboard with KYC, publish their catalogue and team, manage bookings and
memberships, run promotions, and sell gift cards through a web portal.
Platform administrators approve merchants, set policy, and monitor health.

The platform supports **two commerce models** keyed off business category:
**appointment booking** (salons, spas, clinics) and **subscription membership**
(gyms, yoga, fitness studios). A single business may carry both.

---

## 2. Business objectives

| # | Objective | How the product serves it |
|---|---|---|
| O1 | Give consumers a trustworthy, transparent way to discover and book wellness services | Search with rich filters; vendor profiles showing team credentials, amenities, ratings, hours |
| O2 | Let merchants run their business end-to-end without a separate POS | Onboarding, catalogue, bookings, memberships, promotions, gift cards, reviews, hours, support |
| O3 | Operate across countries and currencies from day one | Per-region operations; every priced record carries its own ISO-4217 currency |
| O4 | Maintain marketplace quality and compliance | KYC-gated onboarding, admin approval queue, configurable cancellation policy |
| O5 | Differentiate on experience | AI Concierge for conversational discovery + booking; premium, transparent storefronts |

---

## 3. Stakeholders & user roles

| Role | Surface | Primary needs |
|---|---|---|
| **Consumer / Customer** | Mobile app (Expo), public web | Discover, book, subscribe, pay, review, manage bookings & gift cards |
| **Merchant / Vendor owner** | Merchant web portal | Onboard, manage catalogue/team/storefront, fulfil bookings & memberships, market |
| **Platform Admin** | Admin web portal | Approve/reject vendors, set policy, waive fees, monitor analytics |
| **Prospective merchant** | Public marketing web (`/for-business`) | Understand the offer, start onboarding |

A single account holds one role; admin is granted out-of-band via CLI
(`scripts/promote_admin.py`), not self-service.

---

## 4. Product scope (delivered surfaces)

Five applications plus a shared backend:

| App | Tech | Audience | Status |
|---|---|---|---|
| **API** | FastAPI + SQLAlchemy 2 (async), Postgres+PostGIS, Redis, OpenSearch | All | ~96 endpoints live |
| **Mobile** | Expo SDK 52 / React Native | Consumers | Core flows live |
| **Web** | Next.js 15 | Consumers + marketing | Discover + vendor detail live |
| **Merchant** | Next.js 15 | Merchants | Full portal live |
| **Admin** | Next.js 15 | Admins | Approval, policy, analytics live |
| **Realtime** | NestJS WebSocket | (internal) | Skeleton, **not yet wired** |

---

## 5. Business requirements — Consumer

### 5.1 Authentication
- **BR-C1** Consumers sign in via phone number + 6-digit OTP (SMS). No passwords.
- **BR-C2** Sessions persist across app launches; tokens refresh silently.
- **BR-C3** OTP requests are rate-limited (30s cooldown, max 5 attempts per code).

### 5.2 Discovery & search
- **BR-C4** Consumers search by free text, category, country, and distance (lat/lng + radius).
- **BR-C5** Results can be filtered by minimum rating and maximum price, and sorted by relevance, distance, rating, or price.
- **BR-C6** Region is auto-detected from device locale and can be changed manually.

### 5.3 Vendor profile (transparency)
- **BR-C7** A vendor profile shows services/plans, ratings & reviews, locations, business hours, **team members with their credentials/certifications**, and **on-site amenities**.

### 5.4 Booking (appointment-flow categories)
- **BR-C8** Consumers book a service at a chosen time slot; double-booking is prevented.
- **BR-C9** Consumers may **reschedule** a booking until a hard cutoff (the platform's free-cancellation window); inside the cutoff, rescheduling is disallowed.
- **BR-C10** Consumers may **cancel**; cancelling late may incur a configurable fee (see BR-A4). A quote is shown before confirming.
- **BR-C11** Outstanding late fees are surfaced to the consumer and applied to their next booking (no separate charge step).

### 5.5 Subscriptions (membership-flow categories)
- **BR-C12** Consumers subscribe to a vendor's membership plan (monthly / quarterly / yearly), optionally capped by max concurrent visits.
- **BR-C13** Cancellation is **at period end** (access retained until the paid period expires).

### 5.6 Payments
- **BR-C14** Pricing always reflects the record's own currency; consumers never see a mismatched or hardcoded currency symbol.
- **BR-C15** Billing is **mocked** today — no real payment processor is integrated (see §10).

### 5.7 Promotions & gift cards
- **BR-C16** Eligible promotions (codeless auto-promos or explicit codes) reduce a booking's price; at most one promotion applies per booking.
- **BR-C17** Consumers can buy a vendor's gift card (preset or custom amount within vendor limits) and redeem stored value against bookings.

### 5.8 Reviews
- **BR-C18** After a completed booking, the consumer can leave a 1–5 star rating with optional text; vendor aggregate rating updates immediately.

### 5.9 AI Concierge
- **BR-C19** Consumers can chat with an AI assistant that searches vendors, explains services, proposes bookings, and lists their bookings, streaming responses in real time.

---

## 6. Business requirements — Merchant

### 6.1 Onboarding (KYC-gated, 5 steps)
- **BR-M1** Business basics → operating regions → shops (locations + mandatory cover image) → 4 KYC documents (company registration, GST, PAN, tax certificate) → review & submit.
- **BR-M2** Submission is gated: ≥1 region, every region has a shop with a cover image, and all 4 KYC docs uploaded. A merchant cannot go live until an admin approves.

### 6.2 Multi-region operations
- **BR-M3** A merchant declares one or more operating countries; each region has its own currency. At least one region is required before adding shops.
- **BR-M4** An active-region switcher drives currency context across the portal (filters, create-form currency locks).

### 6.3 Catalogue
- **BR-M5** Booking-flow merchants publish **services** (name, duration, price, currency, optional consultation requirement).
- **BR-M6** Membership-flow merchants publish **subscription plans** (perks, billing period, price, optional visit cap).
- **BR-M7** Merchants run **promotions** (percent or fixed, currency-scoped, date-bounded, redemption-limited) and configure **gift card** offerings.

### 6.4 Storefront (premium, transparent)
- **BR-M8** Merchants manage **shops** per region (addresses + cover + up to 12 gallery images).
- **BR-M9** Merchants set **weekly business hours** (per-day open/close or closed).
- **BR-M10** Merchants add **staff** with bios, photos, experience, languages, and **credentials/certifications** (issuer + dates).
- **BR-M11** Merchants declare **amenities** from a curated catalogue (23 across 6 groups) plus custom labels.

### 6.5 Operations
- **BR-M12** Merchants view and manage bookings (upcoming / past / all), filterable by location and currency, with customer contact details.
- **BR-M13** Merchants can cancel a booking (free to the customer) with a reason.
- **BR-M14** Merchants view reviews with rating distribution and filters, and a dashboard summarising revenue/activity (MRR + active members for membership vendors).
- **BR-M15** Merchants raise and reply to **support tickets**; ticket status transitions automatically based on who replied.

### 6.6 Merchant portal navigation
- **BR-M16** The portal groups its screens into five areas — Dashboard, Activity (Bookings, Reviews), Catalog (Services, Plans, Promotions, Gift cards), Storefront (Regions, Hours, Staff, Amenities), Support — with second-level tabs to minimise screen sprawl.

---

## 7. Business requirements — Admin

- **BR-A1** Admins review a queue of pending vendors and **approve or reject** with a reason. Approval makes the vendor publicly discoverable (search-indexed).
- **BR-A2** Admins view platform analytics: vendor/booking counts, cancellation rates, weighted-average platform rating, pending-fee totals, and best/worst vendor rankings.
- **BR-A3** Admins configure the **cancellation policy** (free-cancellation window, late-fee amount + currency) as a single platform setting.
- **BR-A4** Admins can **waive** an individual cancellation fee with a reason.

---

## 8. Non-functional requirements

| # | Requirement | Implementation note |
|---|---|---|
| NFR1 | **Multi-currency correctness** | Every priced row stores its own ISO-4217 code; no FX conversion (cross-currency fees stay pending by design) |
| NFR2 | **Data retention / auditability** | Soft deletes (`deleted_at`) on long-lived tables; cancellation fees and reviews retained |
| NFR3 | **Search resilience** | Indexing is best-effort — OpenSearch failures never block writes; manual reindex CLI available |
| NFR4 | **Security** | JWT (HS256) auth, OTP hashed with keyed HMAC-SHA256, refresh-token revocation via JTI store |
| NFR5 | **Internationalisation** | 15-country region catalogue (US, CA, GB, IN, AE, SG, AU, DE, FR, ES, IT, NL, JP, MX, BR) |
| NFR6 | **Testability** | Service providers (storage, SMS, search) are swappable at module level for tests |
| NFR7 | **Storage** | Pluggable provider (local filesystem or S3) for covers, galleries, KYC docs |

---

## 9. Assumptions & constraints

- **A1** Phone+OTP is the sole identity mechanism; one account = one role.
- **A2** Admin elevation is manual (CLI), not self-service — a quality gate.
- **A3** Booking availability currently uses a fixed 9am–7pm UTC, 30-minute-slot window (see gap G1).
- **A4** No real money moves; all billing is simulated for demos.
- **A5** Cross-currency operations are intentionally not reconciled with FX.

---

## 10. Gaps & out of scope (not built yet)

| # | Gap | Impact |
|---|---|---|
| G1 | **Business hours not wired into booking availability** — merchants can set weekly hours, but slot validation still uses the hardcoded 9–19 UTC window | Bookings may be offered outside a vendor's real hours |
| G2 | **Payments are mocked** — no Stripe/PSP integration; subscription billing transactions are simulated | Cannot transact real revenue |
| G3 | **Realtime service is skeletal** — NestJS WebSocket app exists but is not wired to any flow | No live notifications/presence yet |
| G4 | **Admin support UI absent** — admins can act on tickets only via API | Manual ops overhead |
| G5 | **Region catalogue duplicated** across 4 codebases (not yet a shared package) | Maintenance risk when adding countries |
| G6 | Real SMS delivery is stubbed (codes print to logs) | Dev-only auth |

---

## 11. Glossary

- **Region** — a country + its currency that a merchant operates in.
- **Shop / Location** — a physical address tied to a region.
- **Commerce flow** — `booking` (appointments) or `subscription` (memberships), chosen by category, non-exclusive.
- **KYC** — the 4 mandatory merchant documents (company registration, GST, PAN, tax certificate).
- **Late fee** — a configurable charge for cancelling inside the free window, applied to the consumer's next booking.
