# Code conventions

Rules + non-obvious patterns this codebase relies on. Read before
writing.

## Backend (Python / FastAPI)

### Module layout

```
app/
├── api/v1/endpoints/   # HTTP layer — thin, translates HTTP <-> services
├── api/v1/router.py    # router registration
├── api/deps.py         # CurrentUser, CurrentAdmin, DbSession, RedisClient
├── core/               # config, security, redis_client, opensearch
├── db/
│   ├── base.py         # Base, TimestampMixin, UUIDPrimaryKeyMixin
│   ├── session.py      # SessionLocal, get_db
│   └── models/         # one module per domain
├── schemas/            # Pydantic v2 In/Out models per domain
└── services/           # business logic per domain
```

### Endpoints are thin

```python
@router.post("/me", response_model=VendorOut, status_code=201)
async def create_my_vendor(
    payload: VendorCreateIn, user: CurrentUser, db: DbSession
) -> VendorOut:
    try:
        vendor = await vendor_svc.create_vendor(db, user, payload)
    except vendor_svc.AlreadyHasVendor as e:
        raise HTTPException(409, str(e)) from None
    await db.commit()
    await db.refresh(vendor)
    return VendorOut.model_validate(vendor)
```

- No business logic in endpoint body beyond exception → HTTP mapping.
- Always `commit + refresh` for mutating endpoints.
- Custom service exceptions per domain (`AlreadyHasVendor`, `InvalidTransition`,
  `MissingRequirements`, `CancellationError`, `RegionError`, etc.).

### SQLAlchemy 2.0 style

```python
# Good
row = await db.scalar(select(Booking).where(Booking.id == id, Booking.deleted_at.is_(None)))
rows = list(await db.scalars(select(...)))

# Bad — legacy Query API
db.query(Booking).filter(...).first()
```

### Always filter `deleted_at`

Every read of a soft-deletable model must include `.deleted_at.is_(None)`.
This is enforced by convention, not by a query filter — easy to forget.

### Migrations

- Alembic versions live in `apps/api/alembic/versions/`.
- Naming: `YYYYMMDD_NNNN_short_name.py` (e.g. `20260526_0014_promotions_currency.py`).
- Always provide a `downgrade()`.
- For data backfills, embed them in the migration's `upgrade()` (see
  `20260526_0013_location_regions_and_images.py` for an example with a
  `bind.execute(text(...))` backfill).
- Test the migration round-trips locally before committing.

### Async patterns

- All endpoint functions are `async def`.
- Use `await db.scalar(...)`, `await db.scalars(...)`, `await db.execute(...)`.
- Background work uses `app.services` directly (no Celery yet).
- The OpenSearch + SMS + storage providers expose async APIs.

### Service-provider pattern (testability)

Module-level `_provider` global with a `get_*_provider()` accessor.
Tests `monkeypatch` the global so swaps work without touching imports:

```python
# app/services/storage.py
_provider: StorageProvider | None = None

def get_storage_provider() -> StorageProvider:
    global _provider
    if _provider is None:
        _provider = LocalStorageProvider(...)
    return _provider

# In code that uses storage:
from app.services import storage as storage_module
provider = storage_module.get_storage_provider()  # NOT `from .storage import get_storage_provider`
                                                  # — that captures the name at import time

# In tests:
monkeypatch.setattr(storage_module, "_provider", FakeStorage())
```

The same pattern is used for SMS and OpenSearch.

### OpenSearch is best-effort

```python
# Don't:
await opensearch.index(...)

# Do:
await search_svc.safe_index_vendor(vendor)  # logs + swallows errors
```

Search infra hiccups must never block writes (approvals, bookings, etc.).

### Currency handling

- Every priced row has its own `currency` (or `price_currency`) column —
  `Service.price_currency`, `Booking.currency`, `Promotion.currency`,
  `GiftCard.currency`, `VendorRegion.currency`, `CancellationFee.currency`.
- All amounts are integer cents.
- The country → default-currency map lives in
  `app/services/vendor_region.py::COUNTRY_DEFAULT_CURRENCY`.
- Cross-currency operations are explicitly NOT supported (no FX). Logic
  that depends on currency match must check it (e.g. `apply_pending_fees`
  filters by `currency` exact match).

## Frontend (Next.js + React)

### Client components everywhere in apps

Web, merchant, admin pages are mostly `'use client'`. Server components
are reserved for marketing/static pages (e.g. `apps/web/src/app/page.tsx`).

### React Query keys must include filter inputs

```ts
// Good — re-fetches when filters change
useQuery({
  queryKey: ['vendor-bookings', filter, currency, location_id],
  queryFn: () => listVendorBookings(filter, currency, location_id),
});

// Bad — silently reuses cached data after filter change
useQuery({ queryKey: ['vendor-bookings'], queryFn: ... });
```

### Auth pattern (merchant + admin)

Each app has its own `auth-store.ts` with a module-level token store and
a `useSyncExternalStore`-based `useAccessToken()` hook. The Shell
component does the redirect-on-no-token check.

**Hydration race fix**: the Shell uses a `hydrated` state flag + a direct
`localStorage` tiebreaker before redirecting to login. Don't simplify
this — there's a real race where `useSyncExternalStore` returns the
server snapshot (null) before the client snapshot kicks in.

```ts
const [hydrated, setHydrated] = useState(false);
useEffect(() => setHydrated(true), []);
useEffect(() => {
  if (!hydrated) return;
  if (token === null && tokens.access() === null) {
    router.replace('/auth/login');
  }
}, [hydrated, token, router]);
```

### Currency display

```ts
// Good — uses the row's own currency
formatPrice(booking.total_amount_cents, booking.currency)

// Bad — hardcodes $ or USD
`$${(cents / 100).toFixed(2)}`
formatPrice(cents)  // default 'USD'
```

The `formatPrice` helper uses `Intl.NumberFormat` so locale-aware grouping
+ symbols just work. The currency must be passed explicitly.

### Active region drives merchant currency

Use `useActiveRegion()` from `apps/merchant/src/lib/use-active-region.ts`.
The active region's currency is the right input for:

- Filtering bookings: `?currency=USD`
- Filtering services + promotions
- Locking the currency dropdown in create forms

When the user switches region, every query keyed on `active?.currency`
refetches automatically.

### Form validation

- Prefer Zod or inline validators returning a `valid` boolean for the
  Continue button.
- Pydantic models on the backend are the ultimate source of truth — UI
  validation is a UX nicety, not a security boundary.

### Shared components

When a UI block is reused across pages (e.g. shop blocks across onboarding
+ Regions page), extract to `apps/{app}/src/components/`. Keep one
source of truth.

## Mobile (Expo / React Native)

### Routing

- `expo-router` file-based routing.
- Tabs live in `app/(tabs)/`.
- Nested screens like `app/booking/[id]/review.tsx`.

### Styling

- NativeWind for Tailwind classes inside RN components.
- Custom font weights via `@expo-google-fonts/{fraunces,inter}`.
- Design tokens (colors, fonts) match the web design system: warm coffee
  bg, cream text, gold accent, Fraunces serif + Inter sans.

### Persistence

- `expo-secure-store` for auth tokens.
- `AsyncStorage` for non-sensitive state (region preference, etc.).

### Region detection

`expo-localization` → match against catalog → store in `expo-secure-store`.
See `apps/mobile/src/lib/region.ts`.

### API client (`apps/mobile/src/api/client.ts`)

- Auto-attaches `Authorization: Bearer` from the store.
- On 401, attempts refresh once; if that fails, clears the store and the
  next request will be unauthenticated.
- `auth: false` opt-out for public endpoints.

## General

### No emojis in source code

Unless the user explicitly asks. UI emoji icons (e.g. country flags in
the region picker) are fine because they're data, not decoration.

### Comments: WHY not WHAT

- Don't write `// loop over the items` — the code already says that.
- Do write `// Reading from localStorage directly to tiebreak the
  useSyncExternalStore hydration race; see CONVENTIONS.md`.
- Comments age badly — keep them sparse and high-information.

### Don't over-engineer

- Three similar lines beats a premature abstraction.
- Don't add error handling, fallbacks, or validation for cases that
  can't happen.
- Don't add features beyond what the task requires.

### When you add a feature

1. Add code.
2. Update `docs/FEATURES.md` with the new entry — code pointers + flow.
3. If you added a new convention or gotcha, update this file.
4. If you changed the data model, update `docs/ARCHITECTURE.md`.
5. Commit everything together.

## Common pitfalls (real ones we've hit)

### bcrypt 5+ breaks passlib

passlib 1.7.4 (last release: 2020) does a `bcrypt.__about__.__version__`
lookup that fails on bcrypt 5+. We removed passlib entirely. OTP hashing
uses keyed HMAC-SHA256 in `app/core/security.py`. Don't reintroduce
`pwd_context`.

### OTP cooldown UX

A new `/otp/request` invalidates the previous code (correct security
behavior, surprising UX). The verify screen auto-clears its input on
"Resend" — if you change that, surface the invalidation explicitly.

### Static OTP gating

`000000` is gated on `ENVIRONMENT=development` AND `DEV_STATIC_OTP=000000`.
Both checks live in `app/services/otp.py::verify_otp`. Do not weaken.

### Hydration race

The `useSyncExternalStore` server-snapshot is `null`, so the first render
sees `token === null` even when localStorage has a value. The Shell
component fixes this with a `hydrated` flag + direct localStorage read.

### Submit-for-review gates

`vendor.submit_for_review` enforces:

1. ≥1 region declared
2. every region has ≥1 location, and at least one has a cover image
3. all four required KYC docs uploaded

Adding a new gate? Update this list AND the merchant onboarding's
`deriveStep`.

### `Booking.starts_at` vs `Booking.created_at`

Stats and reviews filter on `starts_at` (when the service happened),
NOT `created_at` (when the booking was made). The former is the
analytics-correct lens; the latter is marketing throughput.

### `git add -A` is forbidden

Use specific paths. The repo has a `.local-storage/` directory created
on first upload that should never be committed.

### Migration ordering

If you create a migration in parallel with someone else, the
`down_revision` chain can fork. Always rebase your migration's
`down_revision` to point at the actual current head.
