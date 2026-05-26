"""Seed the Revibe database with realistic demo data.

Usage:
    uv run python scripts/seed.py              # idempotent — wipes previous seed first
    uv run python scripts/seed.py --keep       # add to existing seed (rarely useful)

Creates:
  • 1 admin user, 1 demo customer, 5 reviewer personas, 10 vendor owners
  • 10 approved vendors across every category (spread across SF, Mumbai, Bengaluru)
  • 30+ services with realistic pricing; clinical services flagged consultation
  • 25+ past bookings → 25+ reviews so rating filters actually have data
  • 1 future + 2 past bookings for the demo customer (one already reviewed, one not)
  • 4 promotions (mix of auto-applied + code-gated)
  • 4 vendor gift card offerings + 1 sample gift card purchased by the demo customer
  • Reindexes everything into OpenSearch

After running, sign in to the mobile app with the demo customer phone printed at the
end. OTPs print in the uvicorn terminal logs.

All seed records use phone numbers in the +1 990 555 0xxx range — re-running this
script wipes only those and leaves any real data you've created alone.
"""
from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from uuid import UUID

# Ensure ``app`` is importable when running this script directly via uv.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import delete, select  # noqa: E402

from app.db.models.booking import Booking  # noqa: E402
from app.db.models.gift_card import GiftCard, GiftCardOffering, GiftCardRedemption
from app.db.models.promotion import Promotion, PromotionRedemption
from app.db.models.refresh_token import RefreshToken
from app.db.models.review import Review
from app.db.models.service import Service
from app.db.models.user import User
from app.db.models.vendor import Vendor, VendorDocument, VendorLocation
from app.db.session import SessionLocal
from app.services import search as search_svc
from app.services import vendor as vendor_svc

# ---- Configuration ----------------------------------------------------------

SEED_PHONE_PREFIX = "+19905550"
DEMO_CUSTOMER_PHONE = "+19905550100"
ADMIN_PHONE = "+19905550200"

NOW = datetime.now(UTC).replace(microsecond=0)


# ---- Static seed data -------------------------------------------------------

VENDOR_OWNERS = [
    ("+19905550001", "Lotus Spa Owner"),
    ("+19905550002", "Glow Studio Owner"),
    ("+19905550003", "Skin & Co Owner"),
    ("+19905550004", "N99° Aesthetic Owner"),
    ("+19905550005", "Asana Yoga Owner"),
    ("+19905550006", "Iron Forge Owner"),
    ("+19905550007", "Bliss Nail Bar Owner"),
    ("+19905550008", "Calm Wellness Owner"),
    ("+19905550009", "The Aesthetics Clinic Owner"),
    ("+19905550010", "Movement Fitness Owner"),
]

REVIEWER_PERSONAS = [
    ("+19905550101", "Alice"),
    ("+19905550102", "Bao"),
    ("+19905550103", "Carla"),
    ("+19905550104", "Devi"),
    ("+19905550105", "Emil"),
]

# Cover photography per seed vendor (Unsplash CDN, public photos by ID).
# 1600w landscape suits both web card grids and mobile heroes.
_UNSPLASH = "https://images.unsplash.com/photo-{id}?w=1600&q=80&auto=format&fit=crop"
COVER_IMAGES = {
    "lotus-spa-sf":              _UNSPLASH.format(id="1544161515-4ab6ce6db874"),  # massage candles
    "glow-studio-sf":            _UNSPLASH.format(id="1522337360788-8b13dee7a37e"),  # salon
    "skin-and-co-sf":            _UNSPLASH.format(id="1556228720-195a672e8a03"),  # derm clinic
    "n99-aesthetic-sf":          _UNSPLASH.format(id="1604654894610-df63bc536371"),  # manicure
    "asana-yoga-berkeley":       _UNSPLASH.format(id="1506126613408-eca07ce68773"),  # yoga
    "iron-forge-sf":             _UNSPLASH.format(id="1534438327276-14e5300c3a48"),  # dumbbells
    "bliss-nail-bar-sf":         _UNSPLASH.format(id="1632345031435-8727f6897d53"),  # nails
    "calm-wellness-berkeley":    _UNSPLASH.format(id="1545389336-cf090694435e"),  # meditation
    "aesthetics-clinic-mumbai":  _UNSPLASH.format(id="1570172619644-dfd03ed5d881"),  # facial
    "movement-fitness-bengaluru": _UNSPLASH.format(id="1576678927484-cc907957088c"),  # fitness
}


def vendor_blueprints() -> list[dict]:
    """Returns the full vendor catalogue. Locations are real lat/lng so the geo
    filter works wherever you test from."""
    return [
        {
            "slug": "lotus-spa-sf",
            "owner_phone": "+19905550001",
            "name": "Lotus Spa",
            "category": "spa",
            "description": (
                "A quiet, candle-lit retreat in the Mission. Massages, facials, "
                "and a steam room that smells like eucalyptus and rain."
            ),
            "location": {
                "address_line1": "2890 Mission Street",
                "city": "San Francisco",
                "state": "CA",
                "country": "US",
                "postal_code": "94110",
                "lat": 37.7515,
                "lng": -122.4181,
            },
            "services": [
                ("Swedish Massage", "60 minutes of full-body relaxation.", 60, 8000, False),
                ("Deep Tissue Massage", "Focused work on tension and knots.", 90, 12000, False),
                ("Hot Stone Massage", "Warmed basalt stones along the spine.", 90, 13000, False),
                ("Signature Facial", "Custom blend for your skin type.", 45, 9000, False),
            ],
            "ratings": [5, 5, 4, 5, 5, 4, 5, 5, 5, 4, 5],
            "review_bodies": [
                "The quietest hour of my month. The therapist actually listened when I said low pressure.",
                "Steam room afterward was the cherry on top. Will absolutely return.",
                "Booking through Revibe was painless. The spa itself feels grown-up — no aggressive upsells.",
                "Deep tissue was no joke but I floated home.",
                None,
                "Honestly worth twice the price.",
                None,
                "The signature facial cleared up my skin in a way no $400 product has.",
            ],
            "promotion": {
                "title": "Launch week",
                "description": "20% off all massages this week. No code needed.",
                "discount_type": "percent",
                "discount_value": 20,
                "code": None,
                "days_active": 14,
            },
            "gift_card": {
                "denominations_cents": [5000, 10000, 20000],
                "allow_custom_amount": False,
                "validity_days": 365,
            },
        },
        {
            "slug": "glow-studio-sf",
            "owner_phone": "+19905550002",
            "name": "Glow Studio",
            "category": "salon",
            "description": (
                "Modernist salon in Hayes Valley. Lived-in color, sharp cuts, "
                "and stylists who actually consult before reaching for scissors."
            ),
            "location": {
                "address_line1": "456 Hayes Street",
                "city": "San Francisco",
                "state": "CA",
                "country": "US",
                "postal_code": "94102",
                "lat": 37.7765,
                "lng": -122.4252,
            },
            "services": [
                ("Haircut", "Consultation, wash, cut, finish.", 60, 5500, False),
                ("Single-Process Color", "Root touch-up or all-over.", 90, 12000, False),
                ("Balayage", "Hand-painted lights, lived-in tone.", 180, 22000, False),
                ("Blowout", "Smooth, full, lasts three days.", 45, 4500, False),
            ],
            "ratings": [5, 4, 5, 5, 4, 5, 4, 5, 5],
            "review_bodies": [
                "Best haircut I've had in San Francisco. Period.",
                "They redid color my last salon butchered without making me feel bad about it.",
                "Balayage looked good for months. Worth every penny.",
                None,
                "Blowout that genuinely lasted three days, not three hours.",
            ],
            "promotion": {
                "title": "First color $25 off",
                "description": "New clients: $25 off any color service with code GLOW25.",
                "discount_type": "fixed",
                "discount_value": 2500,
                "code": "GLOW25",
                "days_active": 60,
            },
            "gift_card": {
                "denominations_cents": [5000, 10000, 15000],
                "allow_custom_amount": True,
                "min_amount_cents": 2500,
                "max_amount_cents": 50000,
                "validity_days": 365,
            },
        },
        {
            "slug": "skin-and-co-sf",
            "owner_phone": "+19905550003",
            "name": "Skin & Co Dermatology",
            "category": "dermatology",
            "description": (
                "Board-certified dermatology in Pacific Heights. Acne, "
                "rosacea, anti-aging — clinical care without the clinical feel."
            ),
            "location": {
                "address_line1": "2100 Webster Street, Suite 410",
                "city": "San Francisco",
                "state": "CA",
                "country": "US",
                "postal_code": "94115",
                "lat": 37.7896,
                "lng": -122.4326,
            },
            "services": [
                ("New Patient Consultation", "30-minute consultation with a board-certified dermatologist.", 30, 15000, False),
                ("Acne Treatment", "In-office treatment after consultation.", 45, 18000, True),
                ("Chemical Peel", "Light or medium-depth chemical peel.", 45, 20000, True),
                ("Botox (per area)", "Botox injection, priced per area.", 30, 35000, True),
                ("Laser Hair Removal", "Per-session pricing for small area.", 30, 22000, True),
            ],
            "ratings": [5, 5, 5, 4, 5, 5, 5],
            "review_bodies": [
                "Took my acne seriously after two other derms shrugged. Clear in six weeks.",
                "The consult was thorough — they explained everything and didn't push me into anything.",
                "Chemical peel went well, results visible after the second visit.",
                None,
                "Great bedside manner. Will switch all my derm care here.",
            ],
            "promotion": {
                "title": "First visit 15% off",
                "description": "New patients save 15% on the initial consultation. Auto-applied.",
                "discount_type": "percent",
                "discount_value": 15,
                "code": None,
                "days_active": 90,
            },
            "gift_card": None,
        },
        {
            "slug": "n99-aesthetic-sf",
            "owner_phone": "+19905550004",
            "name": "N99° Aesthetic",
            "category": "cosmetology",
            "description": (
                "A nail and aesthetic studio with a quiet, sun-drenched palette. "
                "Custom shapes, considered colors, nothing flashy."
            ),
            "location": {
                "address_line1": "1849 Union Street",
                "city": "San Francisco",
                "state": "CA",
                "country": "US",
                "postal_code": "94123",
                "lat": 37.7976,
                "lng": -122.4317,
            },
            "services": [
                ("Manicure", "Classic shape and polish.", 45, 4000, False),
                ("Pedicure", "Soak, scrub, shape, polish.", 60, 5500, False),
                ("Gel Manicure", "Chip-free for two weeks.", 60, 6000, False),
                ("3D Nail Art", "Custom, hand-painted design.", 90, 9500, False),
                ("Eyebrow Shaping & Tint", "Tweezing + tint.", 30, 4500, False),
            ],
            "ratings": [5, 5, 4, 5, 5, 5, 5, 4],
            "review_bodies": [
                "Best almond shape I've ever gotten. Two weeks in, no chips.",
                "The studio is gorgeous. Felt like I was in a magazine.",
                None,
                "3D nail art was unreal. Asked for autumn moods and they delivered.",
                "Booked through the Concierge in like three messages.",
            ],
            "promotion": {
                "title": "Mani + pedi combo $10 off",
                "description": "Code NAILS10 for $10 off when you book mani + pedi together.",
                "discount_type": "fixed",
                "discount_value": 1000,
                "code": "NAILS10",
                "days_active": 30,
            },
            "gift_card": {
                "denominations_cents": [5000, 10000],
                "allow_custom_amount": False,
                "validity_days": 365,
            },
        },
        {
            "slug": "asana-yoga-berkeley",
            "owner_phone": "+19905550005",
            "name": "Asana Yoga",
            "category": "yoga",
            "description": (
                "A small Berkeley studio with hardwood floors and an attentive "
                "teaching staff. Beginner-friendly, but not watered down."
            ),
            "location": {
                "address_line1": "1815 Solano Avenue",
                "city": "Berkeley",
                "state": "CA",
                "country": "US",
                "postal_code": "94707",
                "lat": 37.8916,
                "lng": -122.2856,
            },
            "services": [
                ("Drop-in Class", "Any class, any level.", 60, 2500, False),
                ("Vinyasa Flow", "Mid-paced flow, 60 minutes.", 60, 3000, False),
                ("Private Session", "One-on-one with senior teacher.", 60, 9000, False),
                ("Restorative Yoga", "Gentle, prop-supported. 75 minutes.", 75, 3500, False),
            ],
            "ratings": [4, 5, 5, 4, 5, 4, 5],
            "review_bodies": [
                "Drop-in class was paced well — challenging but not overwhelming.",
                None,
                "Private session was transformative. My back hasn't felt this loose in years.",
                "Lovely teachers, well-cared-for space.",
            ],
            "promotion": None,
            "gift_card": None,
        },
        {
            "slug": "iron-forge-sf",
            "owner_phone": "+19905550006",
            "name": "Iron Forge Gym",
            "category": "gym",
            "description": (
                "Old-school strength gym in SOMA. Plenty of platforms, "
                "great chalk-on-iron energy, friendly staff."
            ),
            "location": {
                "address_line1": "501 8th Street",
                "city": "San Francisco",
                "state": "CA",
                "country": "US",
                "postal_code": "94103",
                "lat": 37.7716,
                "lng": -122.4051,
            },
            "services": [
                ("Day Pass", "Full access for the day.", 60, 3000, False),
                ("Personal Training Session", "60 minutes with a certified coach.", 60, 9000, False),
                ("Group Class", "Strength or conditioning group session.", 60, 2500, False),
            ],
            "ratings": [4, 5, 4, 4, 5, 3],
            "review_bodies": [
                "Real gym, real lifters. Great atmosphere.",
                None,
                "PT was a good fit — modified everything for my shoulder.",
            ],
            "promotion": None,
            "gift_card": None,
        },
        {
            "slug": "bliss-nail-bar-sf",
            "owner_phone": "+19905550007",
            "name": "Bliss Nail Bar",
            "category": "nail_bar",
            "description": (
                "Quick, clean, friendly. The neighborhood nail spot you can "
                "depend on for a classic mani-pedi."
            ),
            "location": {
                "address_line1": "245 Castro Street",
                "city": "San Francisco",
                "state": "CA",
                "country": "US",
                "postal_code": "94114",
                "lat": 37.7625,
                "lng": -122.4351,
            },
            "services": [
                ("Classic Manicure", "Clean, shape, polish.", 30, 3500, False),
                ("Classic Pedicure", "Soak, scrub, polish.", 45, 5000, False),
                ("Acrylic Full Set", "Standard length, square or oval.", 90, 8000, False),
            ],
            "ratings": [4, 5, 4, 5, 4],
            "review_bodies": [
                "In and out in 30 minutes, neat as can be.",
                "Always friendly, always on time.",
                None,
            ],
            "promotion": None,
            "gift_card": None,
        },
        {
            "slug": "calm-wellness-berkeley",
            "owner_phone": "+19905550008",
            "name": "Calm Wellness Center",
            "category": "wellness_center",
            "description": (
                "A wellness center that takes a broad view: massage, reiki, "
                "acupuncture, meditation, sound healing — under one roof."
            ),
            "location": {
                "address_line1": "2929 Telegraph Avenue",
                "city": "Berkeley",
                "state": "CA",
                "country": "US",
                "postal_code": "94705",
                "lat": 37.8537,
                "lng": -122.2587,
            },
            "services": [
                ("Reiki Session", "60-minute energy work.", 60, 12000, False),
                ("Group Meditation", "45-minute guided session.", 45, 4000, False),
                ("Therapeutic Massage", "60-minute therapeutic massage.", 60, 9500, False),
                ("Acupuncture", "Initial visit with a licensed acupuncturist.", 75, 14000, False),
            ],
            "ratings": [5, 5, 5, 4, 5, 5],
            "review_bodies": [
                "Genuinely calming space. The therapist for my acupuncture session was excellent.",
                "Meditation group is consistently good. Worth the membership.",
                None,
                "Came in for reiki, left feeling lighter than I have in months.",
            ],
            "promotion": None,
            "gift_card": {
                "denominations_cents": [10000, 20000, 30000],
                "allow_custom_amount": True,
                "min_amount_cents": 5000,
                "max_amount_cents": 100000,
                "validity_days": 365,
            },
        },
        {
            "slug": "aesthetics-clinic-mumbai",
            "owner_phone": "+19905550009",
            "name": "The Aesthetics Clinic",
            "category": "beauty_clinic",
            "description": (
                "Bandra-based clinic for advanced facials, hydrafacial, "
                "and aesthetic treatments. Doctor-supervised."
            ),
            "location": {
                "address_line1": "Linking Road, Bandra West",
                "city": "Mumbai",
                "state": "MH",
                "country": "IN",
                "postal_code": "400050",
                "lat": 19.0596,
                "lng": 72.8295,
            },
            "services": [
                ("Skin Consultation", "30-minute consultation with our skin expert.", 30, 5000, False),
                ("Hydrafacial", "Deep clean, hydrate, glow.", 60, 15000, False),
                ("Microneedling", "After consultation.", 60, 25000, True),
                ("Anti-Aging Facial", "Advanced facial with peptide serum.", 75, 12000, False),
            ],
            "ratings": [5, 4, 5, 5, 4],
            "review_bodies": [
                "Hydrafacial was the real deal. Skin glowing for two weeks.",
                None,
                "Doctor is direct and honest about what would and wouldn't work.",
            ],
            "promotion": None,
            "gift_card": None,
        },
        {
            "slug": "movement-fitness-bengaluru",
            "owner_phone": "+19905550010",
            "name": "Movement Fitness Studio",
            "category": "fitness_studio",
            "description": (
                "Strength, conditioning, and movement classes in Indiranagar. "
                "Small group sizes, individual coaching."
            ),
            "location": {
                "address_line1": "12th Main Road, Indiranagar",
                "city": "Bengaluru",
                "state": "KA",
                "country": "IN",
                "postal_code": "560038",
                "lat": 12.9719,
                "lng": 77.6412,
            },
            "services": [
                ("Drop-in Class", "60-minute group class.", 60, 2500, False),
                ("Open Gym Day Pass", "Use the equipment for the day.", 60, 1500, False),
                ("1-on-1 Coaching", "Personal training with a senior coach.", 60, 8000, False),
            ],
            "ratings": [4, 5, 4, 5, 4, 5, 3, 4],
            "review_bodies": [
                "Coaches actually correct your form instead of just shouting numbers.",
                "Group classes have a good mix of levels. Welcoming for beginners.",
                None,
                "Best fitness studio in Indiranagar.",
            ],
            "promotion": None,
            "gift_card": None,
        },
    ]


# ---- DB plumbing ------------------------------------------------------------


async def existing_seed_user_ids(db) -> list[UUID]:
    rows = await db.scalars(
        select(User.id).where(User.phone.like(f"{SEED_PHONE_PREFIX}%"))
    )
    return list(rows)


async def reset_seed(db) -> None:
    user_ids = await existing_seed_user_ids(db)
    if not user_ids:
        return

    vendor_ids = list(
        await db.scalars(
            select(Vendor.id).where(Vendor.owner_user_id.in_(user_ids))
        )
    )

    # Delete in FK dependency order
    if vendor_ids:
        gift_card_ids = list(
            await db.scalars(
                select(GiftCard.id).where(GiftCard.vendor_id.in_(vendor_ids))
            )
        )
        promo_ids = list(
            await db.scalars(
                select(Promotion.id).where(Promotion.vendor_id.in_(vendor_ids))
            )
        )
        booking_ids = list(
            await db.scalars(
                select(Booking.id).where(Booking.vendor_id.in_(vendor_ids))
            )
        )

        if gift_card_ids:
            await db.execute(
                delete(GiftCardRedemption).where(
                    GiftCardRedemption.gift_card_id.in_(gift_card_ids)
                )
            )
            await db.execute(delete(GiftCard).where(GiftCard.id.in_(gift_card_ids)))
        await db.execute(
            delete(GiftCardOffering).where(GiftCardOffering.vendor_id.in_(vendor_ids))
        )
        if promo_ids:
            await db.execute(
                delete(PromotionRedemption).where(
                    PromotionRedemption.promotion_id.in_(promo_ids)
                )
            )
            await db.execute(delete(Promotion).where(Promotion.id.in_(promo_ids)))
        if booking_ids:
            await db.execute(
                delete(Review).where(Review.booking_id.in_(booking_ids))
            )
            await db.execute(delete(Booking).where(Booking.id.in_(booking_ids)))
        await db.execute(
            delete(Review).where(Review.vendor_id.in_(vendor_ids))
        )
        await db.execute(
            delete(VendorDocument).where(VendorDocument.vendor_id.in_(vendor_ids))
        )
        await db.execute(
            delete(VendorLocation).where(VendorLocation.vendor_id.in_(vendor_ids))
        )
        await db.execute(delete(Service).where(Service.vendor_id.in_(vendor_ids)))
        await db.execute(delete(Vendor).where(Vendor.id.in_(vendor_ids)))

    # Customer-side records
    await db.execute(delete(Review).where(Review.customer_id.in_(user_ids)))
    await db.execute(delete(Booking).where(Booking.customer_id.in_(user_ids)))
    await db.execute(
        delete(GiftCard).where(GiftCard.purchaser_user_id.in_(user_ids))
    )
    await db.execute(delete(RefreshToken).where(RefreshToken.user_id.in_(user_ids)))

    await db.execute(delete(User).where(User.id.in_(user_ids)))
    await db.commit()
    print(f"  cleared {len(user_ids)} seed users + their data")


async def get_or_create_user(
    db, *, phone: str, role: str, name: str | None = None
) -> User:
    user = await db.scalar(select(User).where(User.phone == phone))
    if user is None:
        user = User(phone=phone, role=role, is_verified=True, full_name=name)
        db.add(user)
        await db.flush()
    return user


# ---- Main seeding -----------------------------------------------------------


async def seed(reset: bool = True) -> None:
    async with SessionLocal() as db:
        if reset:
            print("Resetting prior seed data…")
            await reset_seed(db)

        # 1. Admin + demo customer + reviewer personas + vendor owners
        print("\nCreating users…")
        admin = await get_or_create_user(
            db, phone=ADMIN_PHONE, role="admin", name="Demo Admin"
        )
        demo = await get_or_create_user(
            db, phone=DEMO_CUSTOMER_PHONE, role="customer", name="Demo Customer"
        )
        reviewers = []
        for phone, name in REVIEWER_PERSONAS:
            reviewers.append(
                await get_or_create_user(db, phone=phone, role="customer", name=name)
            )
        owners: dict[str, User] = {}
        for phone, name in VENDOR_OWNERS:
            owners[phone] = await get_or_create_user(
                db, phone=phone, role="vendor_owner", name=name
            )
        await db.commit()
        print(
            f"  admin: {ADMIN_PHONE}  |  demo customer: {DEMO_CUSTOMER_PHONE}"
            f"  |  {len(reviewers)} reviewers, {len(owners)} owners"
        )

        # 2. Vendors + services + locations + reviews + promotions + gift cards
        print("\nCreating vendors + services + reviews…")
        all_vendor_ids: list[UUID] = []
        for vb in vendor_blueprints():
            owner = owners[vb["owner_phone"]]
            vendor = Vendor(
                owner_user_id=owner.id,
                name=vb["name"],
                slug=vb["slug"],
                category=vb["category"],
                description=vb["description"],
                contact_email=None,
                contact_phone=None,
                status="approved",
                submitted_at=NOW - timedelta(days=30),
                reviewed_at=NOW - timedelta(days=28),
                reviewed_by=admin.id,
                cover_image_url=COVER_IMAGES.get(vb["slug"]),
            )
            db.add(vendor)
            await db.flush()
            all_vendor_ids.append(vendor.id)

            location = VendorLocation(
                vendor_id=vendor.id,
                label="Primary",
                address_line1=vb["location"]["address_line1"],
                address_line2=None,
                city=vb["location"]["city"],
                state=vb["location"]["state"],
                country=vb["location"]["country"],
                postal_code=vb["location"]["postal_code"],
                lat=vb["location"]["lat"],
                lng=vb["location"]["lng"],
                is_primary=True,
            )
            db.add(location)

            # KYC docs (mock — pass-through paths so submit/review machinery sees them)
            for doc_type in ("business_license", "id_proof"):
                db.add(
                    VendorDocument(
                        vendor_id=vendor.id,
                        doc_type=doc_type,
                        storage_key=f"seed/{vendor.slug}/{doc_type}.pdf",
                        file_name=f"{doc_type}.pdf",
                        mime_type="application/pdf",
                        size_bytes=12345,
                        status="uploaded",
                    )
                )

            services: list[Service] = []
            for (
                s_name,
                s_desc,
                s_dur,
                s_price_cents,
                s_consult,
            ) in vb["services"]:
                svc = Service(
                    vendor_id=vendor.id,
                    name=s_name,
                    description=s_desc,
                    duration_minutes=s_dur,
                    price_amount_cents=s_price_cents,
                    price_currency=(
                        "INR" if vb["location"]["country"] == "IN" else "USD"
                    ),
                    is_active=True,
                    requires_consultation=s_consult,
                )
                db.add(svc)
                services.append(svc)
            await db.flush()

            # Reviews require a real booking. Create N past bookings + N reviews.
            ratings = vb["ratings"]
            bodies = vb["review_bodies"]
            for i, rating in enumerate(ratings):
                reviewer = reviewers[i % len(reviewers)]
                svc = services[i % len(services)]
                days_ago = 60 - i * 3
                starts = NOW - timedelta(days=days_ago, hours=2)
                ends = starts + timedelta(minutes=svc.duration_minutes)
                booking = Booking(
                    customer_id=reviewer.id,
                    vendor_id=vendor.id,
                    service_id=svc.id,
                    location_id=location.id,
                    starts_at=starts,
                    ends_at=ends,
                    status="completed",
                    subtotal_amount_cents=svc.price_amount_cents,
                    discount_amount_cents=0,
                    total_amount_cents=svc.price_amount_cents,
                    currency=svc.price_currency,
                )
                db.add(booking)
                await db.flush()
                body = bodies[i] if i < len(bodies) else None
                db.add(
                    Review(
                        booking_id=booking.id,
                        customer_id=reviewer.id,
                        vendor_id=vendor.id,
                        rating=rating,
                        body=body,
                    )
                )

            # Compute aggregates
            avg = sum(ratings) / len(ratings)
            vendor.rating_avg = Decimal(f"{avg:.2f}")
            vendor.rating_count = len(ratings)
            prices = [s.price_amount_cents for s in services]
            vendor.min_service_price_cents = min(prices)
            vendor.max_service_price_cents = max(prices)

            # Promotion
            promo = vb.get("promotion")
            if promo:
                db.add(
                    Promotion(
                        vendor_id=vendor.id,
                        code=promo["code"],
                        title=promo["title"],
                        description=promo["description"],
                        discount_type=promo["discount_type"],
                        discount_value=Decimal(str(promo["discount_value"])),
                        service_id=None,
                        starts_at=NOW - timedelta(days=1),
                        ends_at=NOW + timedelta(days=promo["days_active"]),
                        max_redemptions=None,
                        max_per_user=1,
                        status="active",
                    )
                )

            # Gift card offering
            gc = vb.get("gift_card")
            if gc:
                db.add(
                    GiftCardOffering(
                        vendor_id=vendor.id,
                        is_active=True,
                        denominations_cents=gc["denominations_cents"],
                        allow_custom_amount=gc.get("allow_custom_amount", False),
                        min_amount_cents=gc.get("min_amount_cents"),
                        max_amount_cents=gc.get("max_amount_cents"),
                        validity_days=gc["validity_days"],
                        currency=(
                            "INR" if vb["location"]["country"] == "IN" else "USD"
                        ),
                    )
                )

            await db.flush()
            print(
                f"  ✓ {vendor.name:<32}  "
                f"({vb['category']:<18}  {len(services)} services, "
                f"{len(ratings)} reviews, avg {avg:.1f}★)"
            )

        await db.commit()

        # 3. Demo customer's own bookings (past — reviewed + reviewable, future)
        print("\nCreating demo customer bookings…")
        lotus = await db.scalar(
            select(Vendor).where(Vendor.slug == "lotus-spa-sf")
        )
        lotus_loc = await db.scalar(
            select(VendorLocation).where(VendorLocation.vendor_id == lotus.id)
        )
        lotus_swedish = await db.scalar(
            select(Service)
            .where(Service.vendor_id == lotus.id, Service.name == "Swedish Massage")
        )
        glow = await db.scalar(select(Vendor).where(Vendor.slug == "glow-studio-sf"))
        glow_loc = await db.scalar(
            select(VendorLocation).where(VendorLocation.vendor_id == glow.id)
        )
        glow_haircut = await db.scalar(
            select(Service).where(Service.vendor_id == glow.id, Service.name == "Haircut")
        )
        asana = await db.scalar(
            select(Vendor).where(Vendor.slug == "asana-yoga-berkeley")
        )
        asana_loc = await db.scalar(
            select(VendorLocation).where(VendorLocation.vendor_id == asana.id)
        )
        asana_dropin = await db.scalar(
            select(Service)
            .where(Service.vendor_id == asana.id, Service.name == "Drop-in Class")
        )

        # Past, already reviewed
        b1_start = NOW - timedelta(days=14, hours=3)
        b1 = Booking(
            customer_id=demo.id,
            vendor_id=lotus.id,
            service_id=lotus_swedish.id,
            location_id=lotus_loc.id,
            starts_at=b1_start,
            ends_at=b1_start + timedelta(minutes=lotus_swedish.duration_minutes),
            status="completed",
            subtotal_amount_cents=lotus_swedish.price_amount_cents,
            discount_amount_cents=0,
            total_amount_cents=lotus_swedish.price_amount_cents,
            currency="USD",
        )
        db.add(b1)
        await db.flush()
        db.add(
            Review(
                booking_id=b1.id,
                customer_id=demo.id,
                vendor_id=lotus.id,
                rating=5,
                body="Felt like new after this. Already booked the next one.",
            )
        )

        # Past, not yet reviewed (so the 'Leave a review' CTA shows)
        b2_start = NOW - timedelta(days=3, hours=2)
        b2 = Booking(
            customer_id=demo.id,
            vendor_id=glow.id,
            service_id=glow_haircut.id,
            location_id=glow_loc.id,
            starts_at=b2_start,
            ends_at=b2_start + timedelta(minutes=glow_haircut.duration_minutes),
            status="completed",
            subtotal_amount_cents=glow_haircut.price_amount_cents,
            discount_amount_cents=0,
            total_amount_cents=glow_haircut.price_amount_cents,
            currency="USD",
        )
        db.add(b2)

        # Upcoming
        b3_start = (NOW + timedelta(days=5)).replace(hour=18, minute=0, second=0, microsecond=0)
        b3 = Booking(
            customer_id=demo.id,
            vendor_id=asana.id,
            service_id=asana_dropin.id,
            location_id=asana_loc.id,
            starts_at=b3_start,
            ends_at=b3_start + timedelta(minutes=asana_dropin.duration_minutes),
            status="confirmed",
            subtotal_amount_cents=asana_dropin.price_amount_cents,
            discount_amount_cents=0,
            total_amount_cents=asana_dropin.price_amount_cents,
            currency="USD",
        )
        db.add(b3)
        await db.flush()
        print("  ✓ 3 bookings for demo customer (1 reviewed, 1 reviewable, 1 upcoming)")

        # 4. A sample gift card the demo customer purchased
        print("\nCreating sample gift card…")
        from app.services.gift_card import _gen_code

        code = _gen_code()
        db.add(
            GiftCard(
                vendor_id=lotus.id,
                code=code,
                purchaser_user_id=demo.id,
                recipient_name="A friend",
                recipient_email=None,
                message="A small thank-you.",
                initial_amount_cents=10000,
                current_balance_cents=10000,
                currency="USD",
                expires_at=NOW + timedelta(days=365),
                purchased_at=NOW - timedelta(days=2),
            )
        )
        print(f"  ✓ Lotus Spa gift card: {code} ($100, in demo customer's wallet)")

        await db.commit()

        # 5. Reindex search
        print("\nReindexing search…")
        try:
            backend = search_svc.get_search_backend()
            await backend.ensure_ready()
            for vid in all_vendor_ids:
                await vendor_svc.reindex(db, vid)
            print(f"  ✓ {len(all_vendor_ids)} vendors indexed")
        except Exception as e:
            print(f"  ⚠️  Search indexing failed: {e}")
            print("     Run scripts/reindex_vendors.py once OpenSearch is up.")

    # 6. Print the summary
    rule = "─" * 64
    print(
        f"\n{rule}\n"
        f"Seed complete.\n"
        f"{rule}\n"
        f"  Demo customer (mobile login):   {DEMO_CUSTOMER_PHONE}\n"
        f"  Admin (web /admin login):       {ADMIN_PHONE}\n"
        f"  Reviewer personas:              +19905550101 … +19905550105\n"
        f"  Vendor owners (merchant login): +19905550001 … +19905550010\n"
        f"\n"
        f"  • OTPs print in the uvicorn terminal — copy them from there.\n"
        f"  • Pre-baked content: 10 approved vendors, ~35 services, ~25 reviews,\n"
        f"    4 promotions, 4 gift card offerings, 1 sample gift card.\n"
        f"  • The demo customer has 1 past reviewed booking, 1 reviewable, 1 upcoming.\n"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--keep",
        action="store_true",
        help="Skip the reset step; rarely useful.",
    )
    args = parser.parse_args()
    asyncio.run(seed(reset=not args.keep))
    return 0


if __name__ == "__main__":
    sys.exit(main())
