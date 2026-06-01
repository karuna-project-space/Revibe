"""Populate Prana Yoga Studio with live activity — memberships + class bookings.

Creates a handful of dedicated customers (outside the +1990555 seed range),
subscribes some to the membership plan, buys class packs for others, and books
them into upcoming sessions. Idempotent: clears Prana's prior customer activity
first, so re-running gives a clean, predictable state.

Run AFTER scripts/create_yoga_merchant.py.

Usage:
    uv run python scripts/seed_prana_activity.py
"""

import asyncio
import sys
from pathlib import Path
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import delete, select, update  # noqa: E402

from app.db.models.subscription import (  # noqa: E402
    Subscription,
    SubscriptionPlan,
    SubscriptionTransaction,
)
from app.db.models.user import User  # noqa: E402
from app.db.models.vendor import Vendor  # noqa: E402
from app.db.models.vendor_class import (  # noqa: E402
    CustomerClassPackage,
    VendorClassBooking,
    VendorClassPackage,
    VendorClassSession,
)
from app.db.session import SessionLocal  # noqa: E402
from app.services import classes as class_svc  # noqa: E402
from app.services import subscription as sub_svc  # noqa: E402

SLUG = "prana-yoga-studio"

# Dedicated demo customers (persist across seed.py re-runs).
CUSTOMERS = [
    ("+14155551301", "Maya Student"),
    ("+14155551302", "Arjun Student"),
    ("+14155551303", "Priya Student"),
    ("+14155551304", "Sam Student"),
]


async def _get_or_create_customer(db, phone: str, name: str) -> User:
    u = await db.scalar(select(User).where(User.phone == phone))
    if u is None:
        u = User(phone=phone, role="customer", is_verified=True, full_name=name)
        db.add(u)
        await db.flush()
    return u


async def main() -> int:
    async with SessionLocal() as db:
        vendor = await db.scalar(select(Vendor).where(Vendor.slug == SLUG))
        if vendor is None:
            print("Prana not found — run scripts/create_yoga_merchant.py first.")
            return 1
        vid = vendor.id

        usd_plan = await db.scalar(
            select(SubscriptionPlan).where(
                SubscriptionPlan.vendor_id == vid,
                SubscriptionPlan.price_currency == "USD",
                SubscriptionPlan.deleted_at.is_(None),
            )
        )
        pack10 = await db.scalar(
            select(VendorClassPackage).where(
                VendorClassPackage.vendor_id == vid,
                VendorClassPackage.credit_count == 10,
                VendorClassPackage.price_currency == "USD",
                VendorClassPackage.deleted_at.is_(None),
            )
        )
        pack5 = await db.scalar(
            select(VendorClassPackage).where(
                VendorClassPackage.vendor_id == vid,
                VendorClassPackage.credit_count == 5,
                VendorClassPackage.price_currency == "USD",
                VendorClassPackage.deleted_at.is_(None),
            )
        )

        sessions = await class_svc.list_sessions(db, vid, upcoming_only=True)
        if not sessions:
            print("No upcoming sessions — nothing to book.")
            return 1
        retreat = next((s for s in sessions if s.class_type == "retreat"), None)
        # Cost-1 sessions for predictable credit math.
        cheap = [s for s in sessions if s.class_type != "retreat"]

        customers = [
            await _get_or_create_customer(db, phone, name)
            for phone, name in CUSTOMERS
        ]
        cust_ids = [c.id for c in customers]

        # ---- Idempotent cleanup: wipe these customers' Prana activity -----
        await db.execute(
            delete(VendorClassBooking).where(
                VendorClassBooking.vendor_id == vid,
                VendorClassBooking.customer_id.in_(cust_ids),
            )
        )
        await db.execute(
            delete(CustomerClassPackage).where(
                CustomerClassPackage.vendor_id == vid,
                CustomerClassPackage.customer_id.in_(cust_ids),
            )
        )
        old_subs = list(
            await db.scalars(
                select(Subscription.id).where(
                    Subscription.vendor_id == vid,
                    Subscription.customer_id.in_(cust_ids),
                )
            )
        )
        if old_subs:
            await db.execute(
                delete(SubscriptionTransaction).where(
                    SubscriptionTransaction.subscription_id.in_(old_subs)
                )
            )
            await db.execute(
                delete(Subscription).where(Subscription.id.in_(old_subs))
            )
        # Reset seat counts so re-runs don't inflate booked_count.
        await db.execute(
            update(VendorClassSession)
            .where(VendorClassSession.vendor_id == vid)
            .values(booked_count=0)
        )
        await db.flush()

        maya, arjun, priya, sam = customers
        subs_made = 0
        bookings_made = 0
        packs_sold = 0

        # ---- Maya + Arjun: membership, then book via membership ----------
        for cust, picks in ((maya, cheap[:2]), (arjun, cheap[:1] + cheap[2:3])):
            if usd_plan is not None:
                await sub_svc.subscribe(db, customer_id=cust.id, plan_id=usd_plan.id)
                subs_made += 1
            for s in picks:
                await class_svc.book_class(
                    db, session=s, customer_id=cust.id, payment_method="membership"
                )
                bookings_made += 1

        # ---- Priya: 10-credit pack, books 2 cheap + 1 retreat ------------
        if pack10 is not None:
            await class_svc.purchase_package(db, customer_id=priya.id, package=pack10)
            packs_sold += 1
            picks = cheap[:2] + ([retreat] if retreat else [])
            for s in picks:
                await class_svc.book_class(
                    db, session=s, customer_id=priya.id, payment_method="package"
                )
                bookings_made += 1

        # ---- Sam: 5-credit pack, books 2 cheap ---------------------------
        if pack5 is not None:
            await class_svc.purchase_package(db, customer_id=sam.id, package=pack5)
            packs_sold += 1
            for s in cheap[1:3]:
                await class_svc.book_class(
                    db, session=s, customer_id=sam.id, payment_method="package"
                )
                bookings_made += 1

        await db.commit()

    rule = "─" * 60
    print(
        f"\n{rule}\n"
        f"Prana Yoga activity seeded.\n"
        f"{rule}\n"
        f"  {subs_made} active memberships (USD plan)\n"
        f"  {packs_sold} class packs purchased\n"
        f"  {bookings_made} class bookings across upcoming sessions\n"
        f"\n"
        f"  Demo customers (mobile login, OTP 000000):\n"
        + "".join(f"    {p}  {n}\n" for p, n in CUSTOMERS)
        + f"\n"
        f"  Merchant view: sign in as +14155551200 →\n"
        f"    • Dashboard shows MRR + active members\n"
        f"    • Catalog → Classes → a session's Roster lists who's booked\n"
        f"{rule}\n"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
