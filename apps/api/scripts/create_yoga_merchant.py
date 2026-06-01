"""Create a standalone, approved yoga merchant — ready to log in and manage.

Unlike scripts/seed.py, this lives OUTSIDE the +1990555 seed phone range, so
re-running `seed.py` will not wipe it. Re-running this script is idempotent:
it tears down the previously created merchant (by slug) and rebuilds it.

Usage:
    uv run python scripts/create_yoga_merchant.py
"""

import asyncio
import sys
from datetime import UTC, datetime, time, timedelta
from pathlib import Path
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import delete, select  # noqa: E402

from app.db.models.staff import VendorStaff, VendorStaffCredential  # noqa: E402
from app.db.models.subscription import (  # noqa: E402
    Subscription,
    SubscriptionPlan,
    SubscriptionTransaction,
)
from app.db.models.user import User  # noqa: E402
from app.db.models.vendor import Vendor, VendorDocument, VendorLocation  # noqa: E402
from app.db.models.vendor_class import (  # noqa: E402
    CustomerClassPackage,
    VendorClassBooking,
    VendorClassPackage,
    VendorClassScheduleRule,
    VendorClassSession,
    VendorClassTemplate,
)
from app.db.models.vendor_region import VendorRegion  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.services import classes as class_svc  # noqa: E402
from app.services import search as search_svc  # noqa: E402
from app.services import vendor as vendor_svc  # noqa: E402
from app.services import vendor_region as region_svc  # noqa: E402

OWNER_PHONE = "+14155551200"
OWNER_NAME = "Prana Yoga Owner"
SLUG = "prana-yoga-studio"
NAME = "Prana Yoga Studio"
COVER = (
    "https://images.unsplash.com/photo-1506126613408-eca07ce68773"
    "?w=1600&q=80&auto=format&fit=crop"
)
NOW = datetime.now(UTC).replace(microsecond=0)

CLASS_TEMPLATES = [
    {
        "title": "Vinyasa Flow",
        "type": "yoga_class",
        "desc": "Breath-linked flow for all levels. Mats provided.",
        "cap": 22,
        "dur": 60,
        "cost": 1,
        "schedule": [(0, time(18, 0)), (2, time(18, 0)), (4, time(18, 0))],
    },
    {
        "title": "Morning Meditation",
        "type": "meditation",
        "desc": "Guided stillness and breathwork to start the day.",
        "cap": 30,
        "dur": 30,
        "cost": 1,
        "schedule": [(1, time(7, 0)), (3, time(7, 0))],
    },
    {
        "title": "Weekend Restorative",
        "type": "yoga_class",
        "desc": "Slow, prop-supported deep release. No experience needed.",
        "cap": 16,
        "dur": 75,
        "cost": 1,
        "schedule": [(5, time(9, 0))],
    },
    {
        "title": "Deep Rest Retreat",
        "type": "retreat",
        "desc": "Half-day immersion: asana, meditation, and a sattvic lunch.",
        "cap": 12,
        "dur": 240,
        "cost": 4,
        "schedule": [(6, time(10, 0))],
    },
    {
        "title": "Corporate Wellness (On-site)",
        "type": "corporate",
        "desc": "45-minute desk-reset session delivered at your office.",
        "cap": 25,
        "dur": 45,
        "cost": 2,
        "schedule": [(3, time(12, 0))],
    },
]

CLASS_PACKAGES = [
    {"name": "Intro 5-Pack", "credits": 5, "price": 9000, "validity": 60,
     "desc": "Five classes to find your rhythm."},
    {"name": "Class Pack 10", "credits": 10, "price": 16000, "validity": 90,
     "desc": "Ten classes — best value for regulars."},
]


async def _teardown(db, owner: User | None) -> None:
    """Remove a previously created merchant so re-runs are clean."""
    vendor = await db.scalar(select(Vendor).where(Vendor.slug == SLUG))
    if vendor is not None:
        vid = vendor.id
        await db.execute(
            delete(VendorClassBooking).where(VendorClassBooking.vendor_id == vid)
        )
        await db.execute(
            delete(CustomerClassPackage).where(
                CustomerClassPackage.vendor_id == vid
            )
        )
        await db.execute(
            delete(VendorClassSession).where(VendorClassSession.vendor_id == vid)
        )
        await db.execute(
            delete(VendorClassPackage).where(VendorClassPackage.vendor_id == vid)
        )
        await db.execute(
            delete(VendorClassTemplate).where(VendorClassTemplate.vendor_id == vid)
        )
        sub_ids = list(
            await db.scalars(
                select(Subscription.id).where(Subscription.vendor_id == vid)
            )
        )
        if sub_ids:
            await db.execute(
                delete(SubscriptionTransaction).where(
                    SubscriptionTransaction.subscription_id.in_(sub_ids)
                )
            )
            await db.execute(
                delete(Subscription).where(Subscription.id.in_(sub_ids))
            )
        await db.execute(
            delete(SubscriptionPlan).where(SubscriptionPlan.vendor_id == vid)
        )
        await db.execute(
            delete(VendorStaff).where(VendorStaff.vendor_id == vid)
        )
        await db.execute(
            delete(VendorDocument).where(VendorDocument.vendor_id == vid)
        )
        await db.execute(
            delete(VendorLocation).where(VendorLocation.vendor_id == vid)
        )
        await db.execute(
            delete(VendorRegion).where(VendorRegion.vendor_id == vid)
        )
        await db.execute(delete(Vendor).where(Vendor.id == vid))
        await db.flush()
        try:
            backend = search_svc.get_search_backend()
            await backend.delete_vendor(vid)
        except Exception:
            pass


async def main() -> int:
    async with SessionLocal() as db:
        owner = await db.scalar(select(User).where(User.phone == OWNER_PHONE))
        await _teardown(db, owner)

        if owner is None:
            owner = User(
                phone=OWNER_PHONE,
                role="vendor_owner",
                is_verified=True,
                full_name=OWNER_NAME,
            )
            db.add(owner)
            await db.flush()
        else:
            owner.role = "vendor_owner"

        admin = await db.scalar(select(User).where(User.role == "admin"))

        vendor = Vendor(
            owner_user_id=owner.id,
            name=NAME,
            slug=SLUG,
            category="yoga",
            description=(
                "A neighbourhood yoga & mindfulness studio — daily flow, "
                "meditation, restorative classes, and seasonal retreats."
            ),
            status="approved",
            submitted_at=NOW - timedelta(days=2),
            reviewed_at=NOW - timedelta(days=1),
            reviewed_by=admin.id if admin else None,
            cover_image_url=COVER,
        )
        db.add(vendor)
        await db.flush()

        region = await region_svc.add_region(
            db, vendor_id=vendor.id, country="US", currency="USD", is_primary=True
        )

        location = VendorLocation(
            vendor_id=vendor.id,
            region_id=region.id,
            label="Studio",
            address_line1="1500 Valencia St",
            city="San Francisco",
            state="CA",
            country="US",
            postal_code="94110",
            lat=37.7480,
            lng=-122.4205,
            is_primary=True,
            cover_image_url=COVER,
        )
        db.add(location)

        # Second region so the merchant portal shows the currency switcher.
        india_region = await region_svc.add_region(
            db, vendor_id=vendor.id, country="IN", currency="INR", is_primary=False
        )
        db.add(
            VendorLocation(
                vendor_id=vendor.id,
                region_id=india_region.id,
                label="Bengaluru Studio",
                address_line1="100 Ft Road, Indiranagar",
                city="Bengaluru",
                state="KA",
                country="IN",
                postal_code="560038",
                lat=12.9719,
                lng=77.6412,
                is_primary=False,
                cover_image_url=COVER,
            )
        )

        for doc_type in ("business_license", "id_proof"):
            db.add(
                VendorDocument(
                    vendor_id=vendor.id,
                    doc_type=doc_type,
                    storage_key=f"seed/{SLUG}/{doc_type}.pdf",
                    file_name=f"{doc_type}.pdf",
                    mime_type="application/pdf",
                    size_bytes=12345,
                    status="uploaded",
                )
            )

        # Membership plans — one per region currency so switching the active
        # region in the portal swaps which plan is shown (USD ⇄ INR).
        db.add(
            SubscriptionPlan(
                vendor_id=vendor.id,
                name="Unlimited Monthly",
                description="Unlimited classes, cancel anytime.",
                perks="Unlimited classes\nFree mat hire\n10% off retreats",
                billing_period="monthly",
                price_amount_cents=12000,
                price_currency="USD",
                is_active=True,
            )
        )
        db.add(
            SubscriptionPlan(
                vendor_id=vendor.id,
                name="Unlimited Monthly (India)",
                description="Unlimited classes at the Bengaluru studio.",
                perks="Unlimited classes\nFree mat hire\n10% off retreats",
                billing_period="monthly",
                price_amount_cents=300000,  # ₹3,000
                price_currency="INR",
                is_active=True,
            )
        )

        # Instructor
        instructor = VendorStaff(
            vendor_id=vendor.id,
            name="Ananya Rao",
            title="Founder & Lead Teacher",
            bio="E-RYT 500. Trained in Mysore; teaching breath and asana since 2010.",
            photo_url=(
                "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2"
                "?w=400&q=80&auto=format&fit=crop"
            ),
            years_experience=14,
            languages="English, Hindi, Kannada",
            display_order=0,
            is_active=True,
        )
        db.add(instructor)
        await db.flush()
        db.add(
            VendorStaffCredential(
                staff_id=instructor.id, name="E-RYT 500", issuer="Yoga Alliance"
            )
        )

        # Classes + schedule + generated sessions
        session_count = 0
        for spec in CLASS_TEMPLATES:
            tmpl = VendorClassTemplate(
                vendor_id=vendor.id,
                location_id=location.id,
                instructor_staff_id=instructor.id,
                title=spec["title"],
                description=spec["desc"],
                class_type=spec["type"],
                capacity=spec["cap"],
                duration_minutes=spec["dur"],
                credit_cost=spec["cost"],
                membership_eligible=True,
                is_active=True,
            )
            db.add(tmpl)
            await db.flush()
            for dow, start in spec["schedule"]:
                db.add(
                    VendorClassScheduleRule(
                        template_id=tmpl.id, day_of_week=dow, start_time=start
                    )
                )
            await db.flush()
            created = await class_svc.generate_sessions(
                db, template=tmpl, weeks_ahead=4
            )
            session_count += len(created)

        for spec in CLASS_PACKAGES:
            db.add(
                VendorClassPackage(
                    vendor_id=vendor.id,
                    name=spec["name"],
                    description=spec["desc"],
                    credit_count=spec["credits"],
                    price_amount_cents=spec["price"],
                    price_currency="USD",
                    validity_days=spec["validity"],
                    is_active=True,
                )
            )
        # An INR pack so the Classes → Packages list also switches on region.
        db.add(
            VendorClassPackage(
                vendor_id=vendor.id,
                name="Class Pack 10 (India)",
                description="Ten classes at the Bengaluru studio.",
                credit_count=10,
                price_amount_cents=800000,  # ₹8,000
                price_currency="INR",
                validity_days=90,
                is_active=True,
            )
        )

        await db.commit()

        try:
            backend = search_svc.get_search_backend()
            await backend.ensure_ready()
            await vendor_svc.reindex(db, vendor.id)
            indexed = "indexed in search"
        except Exception as e:
            indexed = f"search index skipped ({e})"

    rule = "─" * 60
    print(
        f"\n{rule}\n"
        f"Yoga merchant created.\n"
        f"{rule}\n"
        f"  Name:     {NAME}\n"
        f"  Slug:     {SLUG}\n"
        f"  Login:    {OWNER_PHONE}   (merchant portal :3002, OTP 000000)\n"
        f"  Status:   approved · 2 regions (US/USD + IN/INR) · 2 shops\n"
        f"            (San Francisco + Bengaluru)\n"
        f"  Classes:  {len(CLASS_TEMPLATES)} templates, {session_count} sessions\n"
        f"  Packages: {len(CLASS_PACKAGES) + 1} credit packs (USD + INR) "
        f"+ 2 membership plans (USD + INR)\n"
        f"  Search:   {indexed}\n"
        f"{rule}\n"
        f"  Outside the +1990555 seed range — re-running seed.py won't wipe it.\n"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
