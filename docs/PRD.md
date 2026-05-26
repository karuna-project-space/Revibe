# Revibe – Production Grade AI-Powered Wellness & Lifestyle Platform

## Enterprise Architecture & Product Requirement Document

> Source-of-truth product brief for the Revibe platform. This document is referenced by the [root README](../README.md).

---

## 1. Vision

Build a production-grade, scalable, mobile-first wellness commerce platform called **Revibe**.

Revibe should become a unified ecosystem for:

- Salons
- Wellness centers
- Nail bars
- Gyms
- Fitness studios
- Yoga centers
- Beauty clinics
- Spa chains

The platform supports:

- Consumer bookings
- Merchant onboarding
- Marketplace management
- AI-driven personalization
- Real-time availability
- Enterprise analytics
- Multi-vendor operations
- Future conversational commerce capabilities

Target experience quality: Cult.fit, Fresha, Urban Company, ClassPass, Mindbody.

---

## 2. Engineering Philosophy

Scalable · cloud-native · modular · event-driven · API-first · mobile-first · AI-ready · production-grade.

Architecture supports multi-city scaling, multi-country expansion, multi-tenant onboarding, real-time booking, and future AI/agentic workflows.

---

## 3. Technology Stack

### Mobile
React Native + TypeScript + Expo; Zustand + TanStack Query; NativeWind; Reanimated + Gesture Handler; push, biometrics, deep links, offline cache, secure storage.

### Web
Next.js 15 + TypeScript + Tailwind + ShadCN UI (admin & merchant).

### Backend
- **Primary:** Python FastAPI — fast, async-native, AI-friendly.
- **Secondary:** Node.js (NestJS) — realtime, WebSockets, queues, chat/voice.

### Data
- **Postgres** (with PostGIS) — ACID, JSONB, geo, marketplace-grade.
- **Redis** — sessions, availability cache, OTP, queues, booking locks.
- **OpenSearch** — geo + full-text discovery, AI-ready.
- **S3 + CloudFront** — media.

### Infra & Ops
AWS (ECS/Kubernetes, RDS, Elasticache, S3, CloudFront, API Gateway); GitHub Actions, Docker, Terraform, Kubernetes; Grafana, Prometheus, ELK, Sentry.

---

## 4. System Architecture

**Pattern:** Modular monolith first → microservice-ready.

**Core services:** Auth · User · Booking · Vendor · Payment · Notification · Search · Recommendation · Analytics · Approval Workflow.

---

## 5. Customer Mobile App

- **Auth:** OTP, social, JWT + refresh, device management.
- **Home:** nearby salons, trending wellness, premium gyms, recommended services, offers, AI recommendations.
- **Search & discovery:** full-text + geo + AI + filters + availability.
- **Booking:** realtime slot booking, staff selection, bundles, instant confirmation, calendar sync, slot locking.
- **Payments:** Stripe, Razorpay, Apple Pay, Google Pay.
- **Loyalty:** wallet, points, memberships, referrals.

---

## 6. Merchant/Vendor Platform

**Onboarding workflow:** registration → business verification → KYC upload → admin review → approval/rejection.

**Vendor dashboard:** services, staff scheduling, revenue, promotions, availability, bookings, analytics.

---

## 7. Admin Console

- **Operations:** vendor approvals, user moderation, booking oversight, refunds, review moderation.
- **CMS:** banners, offers, homepage personalization, featured businesses.
- **Analytics:** revenue, active bookings, GMV, retention, vendor performance.

---

## 8. AI & Future-Ready Features

Architecture supports future conversational booking AI, AI concierge, AI recommendations, agentic workflows, voice booking, and AI personalization.

---

## 9. Real-Time System Design

Redis Streams + WebSockets + event queues for slot updates, booking locks, notifications, and live availability.

---

## 10. Database Design Principles

### Core domains

- **User:** `users`, `user_profiles`, `user_addresses`, `user_devices`
- **Vendor:** `vendors`, `vendor_documents`, `vendor_staff`, `vendor_locations`
- **Booking:** `bookings`, `booking_services`, `booking_slots`, `payments`
- **Discovery:** `services`, `categories`, `promotions`, `reviews`

### Practices

UUID primary keys · soft deletes · audit columns · composite indexing · partitioning for bookings.

---

## 11. Scalability Strategy

**Phase 1:** modular monolith.
**Phase 2:** extract Notifications, Search, AI, Analytics into microservices.

**Performance:** CDN · Redis caching · lazy loading · pagination · query optimization · connection pooling.

---

> 🚧 The repository scaffold under this PRD is intentionally a thin skeleton. Each domain module above will be filled in iteratively. See `docs/` for upcoming ADRs.
