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
from datetime import UTC, datetime, time, timedelta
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
from app.db.models.subscription import (
    Subscription,
    SubscriptionPlan,
    SubscriptionTransaction,
)
from app.db.models.cancellation_fee import CancellationFee
from app.db.models.check_in import GymCheckIn
from app.db.models.staff import (
    VendorAmenity,
    VendorStaff,
    VendorStaffCredential,
)
from app.db.models.support import SupportTicket, SupportTicketMessage
from app.db.models.user import User
from app.db.models.vendor import Vendor, VendorDocument, VendorLocation
from app.db.models.treatment import (
    CustomerTreatmentPackage,
    VendorTreatmentPackage,
)
from app.db.models.wellness_program import (
    CustomerWellnessProgram,
    CustomerWellnessProgramCredit,
    VendorWellnessProgram,
    VendorWellnessProgramItem,
)
from app.db.models.vendor_class import (
    CustomerClassPackage,
    VendorClassBooking,
    VendorClassPackage,
    VendorClassScheduleRule,
    VendorClassSession,
    VendorClassTemplate,
)
from app.db.session import SessionLocal
from app.services import classes as class_svc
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
    # Additional approved vendors — gives the discover/search surfaces more
    # variety (multiple spas, multiple fitness studios).
    ("+19905550011", "Tranquil Touch Owner"),
    ("+19905550012", "Pure Fitness Owner"),
    ("+19905550013", "Glow Aesthetics Owner"),
    ("+19905550014", "Mindful Yoga Owner"),
]

# Vendors that completed onboarding and are waiting in the admin approval
# queue — exercises the admin /vendors flow (status='pending_review').
PENDING_VENDOR_OWNERS = [
    ("+19905550016", "Sapphire Wellness Owner"),
    ("+19905550017", "Bay Area Derm Owner"),
    ("+19905550018", "CrossFit District Owner"),
    ("+19905550019", "Beauty Bar Owner"),
    ("+19905550020", "Sanctuary Spa Owner"),
]

REVIEWER_PERSONAS = [
    ("+19905550101", "Alice"),
    ("+19905550102", "Bao"),
    ("+19905550103", "Carla"),
    ("+19905550104", "Devi"),
    ("+19905550105", "Emil"),
]

# Extra demo customers — 12 to bring the total to 18+ and give every flow
# (memberships, bookings, packages, programs, empty state) a body.
EXTRA_CUSTOMERS = [
    ("+19905550110", "Jenna Park"),
    ("+19905550111", "Marcus Lee"),
    ("+19905550112", "Sofia Reyes"),
    ("+19905550113", "Daniel Chen"),
    ("+19905550114", "Aisha Williams"),
    ("+19905550115", "Tom Becker"),
    ("+19905550116", "Lena Ivanov"),
    ("+19905550117", "Ravi Patel"),
    ("+19905550118", "Yuki Tanaka"),
    ("+19905550119", "Marco Bianchi"),
    ("+19905550120", "Fatima Al-Hassan"),
    ("+19905550121", "Diego Morales"),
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
    "tranquil-touch-nyc":         _UNSPLASH.format(id="1540555700478-4be289fbecef"),  # spa
    "pure-fitness-la":            _UNSPLASH.format(id="1571019613454-1cb2f99b2d8b"),  # gym
    "glow-aesthetics-miami":      _UNSPLASH.format(id="1487412947147-5cebf100ffc2"),  # aesthetic
    "mindful-yoga-austin":        _UNSPLASH.format(id="1599447421416-3414500d18a5"),  # yoga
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
        # ---- Additional approved vendors (variety across categories) ----
        {
            "slug": "tranquil-touch-nyc",
            "owner_phone": "+19905550011",
            "name": "Tranquil Touch Spa",
            "category": "spa",
            "description": (
                "A boutique day spa in SoHo — quiet rooms, organic oils, and "
                "a tea ritual after every treatment."
            ),
            "location": {
                "address_line1": "112 Mercer St",
                "city": "New York",
                "state": "NY",
                "country": "US",
                "postal_code": "10012",
                "lat": 40.7237,
                "lng": -74.0014,
            },
            "services": [
                ("Aromatherapy Massage", "Calming oils, slow strokes.", 60, 11000, False),
                ("Reflexology", "Pressure points for deep reset.", 45, 8500, False),
                ("Detox Body Wrap", "Mineral wrap + steam finish.", 75, 14000, False),
            ],
            "ratings": [5, 4, 5, 5, 4],
            "review_bodies": [
                "Best 60 minutes of my month. Quiet and considered.",
                "Reflexology session left me lighter on my feet.",
                "Lovely staff, calming space.",
                None,
                "Detox wrap is a winter treat.",
            ],
            "promotion": {
                "title": "First-visit reset",
                "description": "15% off your first treatment.",
                "discount_type": "percent",
                "discount_value": 15,
                "code": "TRANQUIL15",
                "days_active": 30,
            },
            "gift_card": {
                "denominations_cents": [5000, 10000, 20000, 50000],
                "allow_custom_amount": False,
                "validity_days": 365,
            },
        },
        {
            "slug": "pure-fitness-la",
            "owner_phone": "+19905550012",
            "name": "Pure Fitness",
            "category": "fitness_studio",
            "description": (
                "HIIT, strength, and recovery in one west-side studio. Group "
                "classes daily; PT by appointment."
            ),
            "location": {
                "address_line1": "8501 Santa Monica Blvd",
                "city": "Los Angeles",
                "state": "CA",
                "country": "US",
                "postal_code": "90069",
                "lat": 34.0900,
                "lng": -118.3768,
            },
            "services": [
                ("Personal Training (1hr)", "1:1 coaching session.", 60, 12000, False),
                ("Group HIIT Class", "45-minute high-intensity circuit.", 45, 3000, False),
                ("Fitness Assessment", "Movement screen + goal-setting consult.", 60, 7500, True),
            ],
            "ratings": [5, 5, 4, 5, 4, 5, 5],
            "review_bodies": [
                "Coaches actually correct your form. No phone-it-in vibes.",
                "Classes are tough but the playlist gets me through.",
                "Assessment was thorough — I knew exactly what to work on.",
                None,
                "Equipment is fresh, place is clean.",
                "Pricing on PT is fair for west side.",
                None,
            ],
            "promotion": {
                "title": "New member trial",
                "description": "Two free intro classes.",
                "discount_type": "percent",
                "discount_value": 100,
                "code": None,
                "days_active": 21,
            },
            "gift_card": None,
        },
        {
            "slug": "glow-aesthetics-miami",
            "owner_phone": "+19905550013",
            "name": "Glow Aesthetics",
            "category": "cosmetology",
            "description": (
                "Cosmetic skincare for sun-kissed skin — facials, peels, and "
                "non-invasive treatments in Wynwood."
            ),
            "location": {
                "address_line1": "2400 NW 2nd Ave",
                "city": "Miami",
                "state": "FL",
                "country": "US",
                "postal_code": "33127",
                "lat": 25.7986,
                "lng": -80.1979,
            },
            "services": [
                ("Hydrafacial", "Cleanse, exfoliate, infuse.", 60, 18000, False),
                ("Chemical Peel", "Light peel + post-care kit.", 45, 14000, True),
                ("LED Light Therapy", "Add-on or standalone session.", 30, 6500, False),
            ],
            "ratings": [5, 5, 5, 4, 5, 5],
            "review_bodies": [
                "My skin looked photo-ready for a week.",
                "Honest about which treatments my skin actually needed.",
                None,
                "The peel was gentler than I expected.",
                "Loved the post-care guidance.",
                "Booking was easy and I got in same day.",
            ],
            "promotion": None,
            "gift_card": {
                "denominations_cents": [10000, 20000, 30000],
                "allow_custom_amount": True,
                "min_amount_cents": 5000,
                "max_amount_cents": 50000,
                "validity_days": 365,
            },
        },
        {
            "slug": "mindful-yoga-austin",
            "owner_phone": "+19905550014",
            "name": "Mindful Yoga Co",
            "category": "yoga",
            "description": (
                "Slow flow + mindfulness in East Austin. Memberships, drop-in "
                "classes, and quarterly retreats."
            ),
            "location": {
                "address_line1": "1109 E 6th St",
                "city": "Austin",
                "state": "TX",
                "country": "US",
                "postal_code": "78702",
                "lat": 30.2641,
                "lng": -97.7335,
            },
            "services": [
                ("Drop-in Class", "One class, single payment.", 60, 2500, False),
                ("Private Lesson", "One-on-one with a senior teacher.", 60, 9000, True),
            ],
            "ratings": [5, 5, 4, 5, 5],
            "review_bodies": [
                "Best slow-flow class I've found in Austin.",
                "Teacher remembered my name and my injury.",
                None,
                "Cozy space, smells like sandalwood.",
                "Membership pays for itself in a month.",
            ],
            "promotion": None,
            "gift_card": {
                "denominations_cents": [2500, 5000, 10000],
                "allow_custom_amount": False,
                "validity_days": 365,
            },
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
        # Class artifacts: bookings reference sessions + customer packages +
        # subscriptions, so they come down first; templates cascade their
        # schedule rules. Drop everything keyed off the seeded vendors.
        await db.execute(
            delete(VendorClassBooking).where(
                VendorClassBooking.vendor_id.in_(vendor_ids)
            )
        )
        await db.execute(
            delete(CustomerClassPackage).where(
                CustomerClassPackage.vendor_id.in_(vendor_ids)
            )
        )
        await db.execute(
            delete(VendorClassSession).where(
                VendorClassSession.vendor_id.in_(vendor_ids)
            )
        )
        await db.execute(
            delete(VendorClassPackage).where(
                VendorClassPackage.vendor_id.in_(vendor_ids)
            )
        )
        await db.execute(
            delete(VendorClassTemplate).where(
                VendorClassTemplate.vendor_id.in_(vendor_ids)
            )
        )
        # Treatment courses: customer wallets reference offerings (RESTRICT)
        # and bookings reference wallets (SET NULL), so wallets come down
        # before the offerings.
        await db.execute(
            delete(CustomerTreatmentPackage).where(
                CustomerTreatmentPackage.vendor_id.in_(vendor_ids)
            )
        )
        await db.execute(
            delete(VendorTreatmentPackage).where(
                VendorTreatmentPackage.vendor_id.in_(vendor_ids)
            )
        )
        # Wellness programs: credits cascade with the customer program; the
        # customer programs RESTRICT-reference the offering, so wallets first.
        await db.execute(
            delete(CustomerWellnessProgram).where(
                CustomerWellnessProgram.vendor_id.in_(vendor_ids)
            )
        )
        await db.execute(
            delete(VendorWellnessProgram).where(
                VendorWellnessProgram.vendor_id.in_(vendor_ids)
            )
        )
        # Gym check-ins reference subscriptions (SET NULL on sub delete) and
        # cascade with the vendor — clear them up-front so the wipe is clean.
        await db.execute(
            delete(GymCheckIn).where(GymCheckIn.vendor_id.in_(vendor_ids))
        )
        # Subscription artifacts come down before bookings because nothing
        # else FKs into them (cascade handles transactions automatically).
        sub_ids = list(
            await db.scalars(
                select(Subscription.id).where(Subscription.vendor_id.in_(vendor_ids))
            )
        )
        if sub_ids:
            await db.execute(
                delete(SubscriptionTransaction).where(
                    SubscriptionTransaction.subscription_id.in_(sub_ids)
                )
            )
            await db.execute(delete(Subscription).where(Subscription.id.in_(sub_ids)))
        await db.execute(
            delete(SubscriptionPlan).where(SubscriptionPlan.vendor_id.in_(vendor_ids))
        )
        if booking_ids:
            await db.execute(
                delete(Review).where(Review.booking_id.in_(booking_ids))
            )
            await db.execute(delete(Booking).where(Booking.id.in_(booking_ids)))
        await db.execute(
            delete(Review).where(Review.vendor_id.in_(vendor_ids))
        )
        await db.execute(
            delete(VendorAmenity).where(VendorAmenity.vendor_id.in_(vendor_ids))
        )
        # Staff credentials cascade-delete with staff (ondelete=CASCADE FK),
        # so we only have to drop the staff rows here.
        await db.execute(
            delete(VendorStaff).where(VendorStaff.vendor_id.in_(vendor_ids))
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
    # Support tickets/messages may reference any of these users (vendor owners,
    # customers, or the admin who replies). Tear them down first so the user
    # delete cascade doesn't trip a FK violation.
    ticket_ids = list(
        await db.scalars(
            select(SupportTicket.id).where(
                SupportTicket.raised_by_user_id.in_(user_ids)
            )
        )
    )
    if ticket_ids:
        await db.execute(
            delete(SupportTicketMessage).where(
                SupportTicketMessage.ticket_id.in_(ticket_ids)
            )
        )
        await db.execute(
            delete(SupportTicket).where(SupportTicket.id.in_(ticket_ids))
        )
    # Catch any orphan messages where the author is one of these users.
    await db.execute(
        delete(SupportTicketMessage).where(
            SupportTicketMessage.author_user_id.in_(user_ids)
        )
    )

    # Cancellation fees accrued from prior test runs reference these users.
    await db.execute(
        delete(CancellationFee).where(CancellationFee.user_id.in_(user_ids))
    )

    await db.execute(delete(Review).where(Review.customer_id.in_(user_ids)))
    await db.execute(delete(Booking).where(Booking.customer_id.in_(user_ids)))
    # Class bookings + purchased packages RESTRICT the user delete; clear any
    # not already removed by the per-vendor wipe above.
    await db.execute(
        delete(VendorClassBooking).where(
            VendorClassBooking.customer_id.in_(user_ids)
        )
    )
    await db.execute(
        delete(CustomerClassPackage).where(
            CustomerClassPackage.customer_id.in_(user_ids)
        )
    )
    await db.execute(
        delete(CustomerTreatmentPackage).where(
            CustomerTreatmentPackage.customer_id.in_(user_ids)
        )
    )
    await db.execute(
        delete(CustomerWellnessProgram).where(
            CustomerWellnessProgram.customer_id.in_(user_ids)
        )
    )
    # Gym check-ins RESTRICT the user delete (customer_id).
    await db.execute(
        delete(GymCheckIn).where(GymCheckIn.customer_id.in_(user_ids))
    )
    cust_sub_ids = list(
        await db.scalars(
            select(Subscription.id).where(Subscription.customer_id.in_(user_ids))
        )
    )
    if cust_sub_ids:
        await db.execute(
            delete(SubscriptionTransaction).where(
                SubscriptionTransaction.subscription_id.in_(cust_sub_ids)
            )
        )
        await db.execute(
            delete(Subscription).where(Subscription.id.in_(cust_sub_ids))
        )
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
        # Pending-approval vendor owners (used by the admin queue block below).
        pending_owners: dict[str, User] = {}
        for phone, name in PENDING_VENDOR_OWNERS:
            pending_owners[phone] = await get_or_create_user(
                db, phone=phone, role="vendor_owner", name=name
            )
        # Extra demo customers — variety of personas for testing the flows.
        extra_customers: list[User] = []
        for phone, name in EXTRA_CUSTOMERS:
            extra_customers.append(
                await get_or_create_user(
                    db, phone=phone, role="customer", name=name
                )
            )
        await db.commit()
        print(
            f"  admin: {ADMIN_PHONE}  |  demo customer: {DEMO_CUSTOMER_PHONE}"
            f"  |  {len(reviewers)} reviewers, {len(owners)} approved owners, "
            f"{len(pending_owners)} pending owners, "
            f"{len(extra_customers)} extra customers"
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

        # 4b. Pending-approval vendors — full onboarding (region + shop +
        # KYC docs) but waiting on the admin queue. Validates the admin
        # /vendors approval flow.
        print("\nCreating pending-approval vendors…")
        PENDING_VENDORS_DATA = [
            {
                "slug": "sapphire-wellness-seattle",
                "owner_phone": "+19905550016",
                "name": "Sapphire Wellness Center",
                "category": "wellness_center",
                "description": "Sound baths, herbal consults, breathwork.",
                "country": "US",
                "currency": "USD",
                "location": {
                    "address_line1": "1500 Western Ave",
                    "city": "Seattle",
                    "state": "WA",
                    "country": "US",
                    "postal_code": "98101",
                    "lat": 47.6082,
                    "lng": -122.3411,
                },
            },
            {
                "slug": "bay-area-dermatology",
                "owner_phone": "+19905550017",
                "name": "Bay Area Dermatology",
                "category": "dermatology",
                "description": "Board-certified derm clinic — medical + cosmetic.",
                "country": "US",
                "currency": "USD",
                "location": {
                    "address_line1": "525 University Ave",
                    "city": "Palo Alto",
                    "state": "CA",
                    "country": "US",
                    "postal_code": "94301",
                    "lat": 37.4467,
                    "lng": -122.1631,
                },
            },
            {
                "slug": "crossfit-district-denver",
                "owner_phone": "+19905550018",
                "name": "CrossFit District",
                "category": "fitness_studio",
                "description": "Strength + conditioning for everyday athletes.",
                "country": "US",
                "currency": "USD",
                "location": {
                    "address_line1": "3401 Larimer St",
                    "city": "Denver",
                    "state": "CO",
                    "country": "US",
                    "postal_code": "80205",
                    "lat": 39.7592,
                    "lng": -104.9778,
                },
            },
            {
                "slug": "beauty-bar-boston",
                "owner_phone": "+19905550019",
                "name": "Beauty Bar Studio",
                "category": "beauty_clinic",
                "description": "Brows, lashes, and facials in Back Bay.",
                "country": "US",
                "currency": "USD",
                "location": {
                    "address_line1": "150 Newbury St",
                    "city": "Boston",
                    "state": "MA",
                    "country": "US",
                    "postal_code": "02116",
                    "lat": 42.3504,
                    "lng": -71.0772,
                },
            },
            {
                "slug": "sanctuary-spa-portland",
                "owner_phone": "+19905550020",
                "name": "Sanctuary Spa",
                "category": "spa",
                "description": "Pacific-Northwest stillness, cedar steam.",
                "country": "US",
                "currency": "USD",
                "location": {
                    "address_line1": "2000 NW Glisan St",
                    "city": "Portland",
                    "state": "OR",
                    "country": "US",
                    "postal_code": "97209",
                    "lat": 45.5267,
                    "lng": -122.6890,
                },
            },
        ]
        pending_count = 0
        for pv in PENDING_VENDORS_DATA:
            owner = pending_owners[pv["owner_phone"]]
            vendor = Vendor(
                owner_user_id=owner.id,
                name=pv["name"],
                slug=pv["slug"],
                category=pv["category"],
                description=pv["description"],
                contact_email=None,
                contact_phone=None,
                status="pending_review",
                submitted_at=NOW - timedelta(hours=12),
                reviewed_at=None,
                reviewed_by=None,
            )
            db.add(vendor)
            await db.flush()
            # Region (US/USD primary).
            from app.db.models.vendor_region import VendorRegion
            region = VendorRegion(
                vendor_id=vendor.id,
                country=pv["country"],
                currency=pv["currency"],
                is_primary=True,
            )
            db.add(region)
            await db.flush()
            # Shop with cover image (so the submit gate would have passed).
            db.add(
                VendorLocation(
                    vendor_id=vendor.id,
                    region_id=region.id,
                    label="Primary",
                    address_line1=pv["location"]["address_line1"],
                    city=pv["location"]["city"],
                    state=pv["location"]["state"],
                    country=pv["location"]["country"],
                    postal_code=pv["location"]["postal_code"],
                    lat=pv["location"]["lat"],
                    lng=pv["location"]["lng"],
                    is_primary=True,
                    cover_image_url=_UNSPLASH.format(id="1540555700478-4be289fbecef"),
                )
            )
            # All 4 KYC docs uploaded (what the submit gate requires).
            for doc_type in (
                "company_registration",
                "gst_certificate",
                "pan",
                "tax_certificate",
            ):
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
            pending_count += 1
        await db.commit()
        print(
            f"  ✓ {pending_count} pending vendors — visit admin → Vendors "
            f"to approve / reject"
        )

        # 5. Subscription plans + customer subscriptions for the three
        # subscription-flow vendors (gym, fitness_studio, yoga). This is what
        # lights up the merchant subscription dashboard.
        print("\nCreating subscription plans + subscribers…")

        SUB_PLAN_BLUEPRINTS = {
            "asana-yoga-berkeley": [
                ("Drop-in pack", "monthly", 4900, "4 classes / month\nMat included", True),
                ("Unlimited", "monthly", 12900, "Unlimited classes\nGuest pass / month\nApp access", False),
                ("Annual", "yearly", 119900, "Unlimited classes\n2 free workshops / year", False),
            ],
            "iron-forge-sf": [
                ("Basic", "monthly", 4900, "Floor access\nLocker", True),
                ("Plus", "monthly", 7900, "Floor + group classes + sauna", False),
                ("Annual", "yearly", 59900, "Everything + 2 free PT sessions", False),
            ],
            "movement-fitness-bengaluru": [
                ("Monthly", "monthly", 200000, "All classes\nNutrition consult", True),
                ("Annual", "yearly", 1900000, "All classes\nNutrition consult\n4 PT sessions / year", False),
            ],
        }

        plans_by_vendor: dict[UUID, list[SubscriptionPlan]] = {}
        for slug, plans in SUB_PLAN_BLUEPRINTS.items():
            v = await db.scalar(select(Vendor).where(Vendor.slug == slug))
            if v is None:
                continue
            # Movement Fitness Studio is the Bengaluru vendor — price in INR.
            currency = "INR" if "bengaluru" in slug else "USD"
            v_plans: list[SubscriptionPlan] = []
            for name, period, price_cents, perks, _is_default in plans:
                p = SubscriptionPlan(
                    vendor_id=v.id,
                    name=name,
                    billing_period=period,
                    price_amount_cents=price_cents,
                    price_currency=currency,
                    perks=perks,
                    is_active=True,
                )
                db.add(p)
                v_plans.append(p)
            await db.flush()
            plans_by_vendor[v.id] = v_plans
            print(
                f"  ✓ {v.name:30s} {len(v_plans)} plans ({currency})"
            )

        # Subscribe a few reviewer personas to those plans so the merchant
        # dashboard has real numbers + a few "cancel at period end" rows to
        # demonstrate the lifecycle.
        sub_personas_by_phone = {
            phone: reviewer
            for (phone, _name), reviewer in zip(REVIEWER_PERSONAS, reviewers)
        }
        # Pattern: persona 101 → Iron Forge Basic (active)
        #          persona 102 → Iron Forge Plus (cancel at period end)
        #          persona 103 → Asana Unlimited (active)
        #          persona 104 → Movement Monthly (active, INR)
        SUB_PLAN_ASSIGNMENTS = [
            ("+19905550101", "iron-forge-sf",            "Basic",       False),
            ("+19905550102", "iron-forge-sf",            "Plus",        True),
            ("+19905550103", "asana-yoga-berkeley",      "Unlimited",   False),
            ("+19905550104", "movement-fitness-bengaluru", "Monthly",   False),
        ]
        sub_count = 0
        for phone, slug, plan_name, will_cancel in SUB_PLAN_ASSIGNMENTS:
            persona = sub_personas_by_phone.get(phone)
            if persona is None:
                continue
            v = await db.scalar(select(Vendor).where(Vendor.slug == slug))
            if v is None:
                continue
            plan = await db.scalar(
                select(SubscriptionPlan).where(
                    SubscriptionPlan.vendor_id == v.id,
                    SubscriptionPlan.name == plan_name,
                )
            )
            if plan is None:
                continue
            started = NOW - timedelta(days=20)
            period_start = NOW - timedelta(days=20)
            period_end = (
                period_start + timedelta(days=365)
                if plan.billing_period == "yearly"
                else period_start + timedelta(days=30)
            )
            sub = Subscription(
                customer_id=persona.id,
                vendor_id=v.id,
                plan_id=plan.id,
                started_at=started,
                current_period_start=period_start,
                current_period_end=period_end,
                status="active",
                auto_renew=not will_cancel,
                cancel_at_period_end=will_cancel,
                cancelled_at=NOW - timedelta(days=2) if will_cancel else None,
            )
            db.add(sub)
            await db.flush()
            db.add(
                SubscriptionTransaction(
                    subscription_id=sub.id,
                    amount_cents=plan.price_amount_cents,
                    currency=plan.price_currency,
                    status="succeeded",
                    period_start=period_start,
                    period_end=period_end,
                )
            )
            sub_count += 1
        print(f"  ✓ {sub_count} active subscriptions across the 3 subscription vendors")

        # 5b. Gym/fitness check-ins — backfill the last 7 days for each
        # subscriber so the merchant Members tab + check-in log have data.
        print("\nCreating gym check-ins…")
        import random as _random
        ci_count = 0
        gym_subs = list(
            await db.scalars(
                select(Subscription).where(
                    Subscription.vendor_id.in_(
                        await db.scalars(
                            select(Vendor.id).where(
                                Vendor.slug.in_(
                                    ("iron-forge-sf", "movement-fitness-bengaluru")
                                )
                            )
                        )
                    ),
                    Subscription.status == "active",
                )
            )
        )
        for sub in gym_subs:
            primary_loc = await db.scalar(
                select(VendorLocation.id).where(
                    VendorLocation.vendor_id == sub.vendor_id,
                    VendorLocation.is_primary.is_(True),
                )
            )
            visits = _random.randint(6, 14)
            for i in range(visits):
                # Spread visits across last 7 days at typical gym hours.
                day_offset = _random.randint(0, 6)
                hour = _random.choice([6, 7, 12, 17, 18, 19, 20])
                minute = _random.choice([0, 15, 30, 45])
                ci_time = (NOW - timedelta(days=day_offset)).replace(
                    hour=hour, minute=minute, second=0, microsecond=0
                )
                db.add(
                    GymCheckIn(
                        customer_id=sub.customer_id,
                        vendor_id=sub.vendor_id,
                        location_id=primary_loc,
                        subscription_id=sub.id,
                        checked_in_at=ci_time,
                        source=_random.choice(("self", "merchant")),
                    )
                )
                ci_count += 1
        await db.flush()
        print(f"  ✓ {ci_count} check-ins across {len(gym_subs)} gym/fitness members")

        # 6. Staff + amenities — concentrate on a handful of vendors so the
        # public profile renders the "premium" sections richly.
        print("\nCreating staff + amenities…")

        STAFF_BLUEPRINTS: dict[str, list[dict]] = {
            "lotus-spa-sf": [
                {
                    "name": "Maya Iyer",
                    "title": "Lead Massage Therapist",
                    "bio": "12 years across Thai, Swedish, and deep tissue. Trained in Bangkok and SF.",
                    "years": 12,
                    "languages": "English, Hindi, Thai",
                    "photo": "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=400&q=80&auto=format&fit=crop",
                    "creds": [
                        ("Certified Massage Therapist", "ABMP"),
                        ("Thai Massage Diploma", "Wat Pho Massage School"),
                    ],
                },
                {
                    "name": "James Chen",
                    "title": "Hot Stone Specialist",
                    "bio": "Brings calm to every session. Former physical therapist who pivoted to wellness.",
                    "years": 8,
                    "languages": "English, Mandarin",
                    "photo": "https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?w=400&q=80&auto=format&fit=crop",
                    "creds": [
                        ("Licensed Massage Therapist", "California Massage Therapy Council"),
                    ],
                },
            ],
            "glow-studio-sf": [
                {
                    "name": "Priya Shah",
                    "title": "Senior Stylist",
                    "bio": "Specializes in precision cuts and balayage. Trained with Vidal Sassoon.",
                    "years": 10,
                    "languages": "English, Gujarati",
                    "photo": "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&q=80&auto=format&fit=crop",
                    "creds": [
                        ("Cosmetology License", "CA Board of Barbering and Cosmetology"),
                        ("Sassoon Advanced Cut", "Vidal Sassoon Academy"),
                    ],
                },
            ],
            "skin-and-co-sf": [
                {
                    "name": "Dr. Anjali Rao",
                    "title": "Board-Certified Dermatologist",
                    "bio": "Focus on adult acne, pigmentation, and non-surgical aesthetics. Published in 4 peer-reviewed journals.",
                    "years": 15,
                    "languages": "English, Hindi, Telugu",
                    "photo": "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=400&q=80&auto=format&fit=crop",
                    "creds": [
                        ("MD Dermatology", "AIIMS Delhi"),
                        ("American Board of Dermatology", "ABD"),
                    ],
                },
            ],
            "iron-forge-sf": [
                {
                    "name": "Marco Alvarez",
                    "title": "Head Coach",
                    "bio": "Strength + conditioning for runners and former athletes. 200+ clients trained.",
                    "years": 9,
                    "languages": "English, Spanish",
                    "photo": "https://images.unsplash.com/photo-1568602471122-7832951cc4c5?w=400&q=80&auto=format&fit=crop",
                    "creds": [
                        ("Certified Personal Trainer", "NASM"),
                        ("CPR + First Aid", "Red Cross"),
                    ],
                },
            ],
            "asana-yoga-berkeley": [
                {
                    "name": "Leela Krishnan",
                    "title": "Founder & Lead Teacher",
                    "bio": "Trained in Mysore Ashtanga, teaching since 2011. Workshops on breath and asana.",
                    "years": 13,
                    "languages": "English, Tamil",
                    "photo": "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&q=80&auto=format&fit=crop",
                    "creds": [
                        ("E-RYT 500", "Yoga Alliance"),
                    ],
                },
            ],
        }

        AMENITIES_BLUEPRINTS: dict[str, list[str]] = {
            "lotus-spa-sf": [
                "wifi", "parking_free", "changing_rooms", "lockers", "showers",
                "towels_provided", "refreshments", "music", "air_conditioning",
                "wheelchair_accessible", "organic_products", "contactless_payment",
                "gift_cards_accepted",
            ],
            "glow-studio-sf": [
                "wifi", "parking_paid", "air_conditioning", "refreshments",
                "music", "contactless_payment", "card_payment", "gift_cards_accepted",
            ],
            "skin-and-co-sf": [
                "wifi", "parking_paid", "air_conditioning", "wheelchair_accessible",
                "free_consultation", "contactless_payment", "card_payment",
            ],
            "iron-forge-sf": [
                "wifi", "parking_free", "changing_rooms", "lockers", "showers",
                "towels_provided", "air_conditioning", "music",
                "contactless_payment", "card_payment",
            ],
            "asana-yoga-berkeley": [
                "wifi", "parking_free", "changing_rooms", "lockers", "showers",
                "towels_provided", "child_friendly", "eco_friendly",
                "contactless_payment", "card_payment",
            ],
            "n99-aesthetic-sf": [
                "wifi", "parking_paid", "air_conditioning",
                "free_consultation", "contactless_payment", "card_payment",
            ],
            "bliss-nail-bar-sf": [
                "wifi", "air_conditioning", "music", "refreshments",
                "wheelchair_accessible", "vegan_options",
                "contactless_payment", "card_payment", "gift_cards_accepted",
            ],
            "movement-fitness-bengaluru": [
                "wifi", "parking_free", "changing_rooms", "lockers", "showers",
                "air_conditioning", "music", "contactless_payment", "card_payment",
            ],
        }

        staff_count = 0
        for slug, members in STAFF_BLUEPRINTS.items():
            v = await db.scalar(select(Vendor).where(Vendor.slug == slug))
            if v is None:
                continue
            for idx, m in enumerate(members):
                s = VendorStaff(
                    vendor_id=v.id,
                    name=m["name"],
                    title=m["title"],
                    bio=m["bio"],
                    photo_url=m["photo"],
                    years_experience=m["years"],
                    languages=m["languages"],
                    display_order=idx,
                    is_active=True,
                )
                db.add(s)
                await db.flush()
                staff_count += 1
                for cred_name, cred_issuer in m["creds"]:
                    db.add(
                        VendorStaffCredential(
                            staff_id=s.id,
                            name=cred_name,
                            issuer=cred_issuer,
                        )
                    )
        await db.flush()

        amen_count = 0
        for slug, keys in AMENITIES_BLUEPRINTS.items():
            v = await db.scalar(select(Vendor).where(Vendor.slug == slug))
            if v is None:
                continue
            for k in keys:
                db.add(VendorAmenity(vendor_id=v.id, amenity_key=k))
                amen_count += 1
        await db.flush()
        print(
            f"  ✓ {staff_count} staff members + {amen_count} amenities seeded"
        )

        # 7. Group classes + credit packages — the yoga/mindfulness flow.
        # Covers all four class types (yoga_class, meditation, retreat,
        # corporate) on the yoga vendor so the customer surfaces have variety.
        print("\nCreating yoga classes + packages…")

        CLASS_TEMPLATES = [
            {
                "title": "Vinyasa Flow",
                "type": "yoga_class",
                "desc": "Breath-linked flow for all levels. Mats provided.",
                "cap": 20,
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
                "cap": 15,
                "dur": 75,
                "cost": 1,
                "schedule": [(5, time(9, 0))],
            },
            {
                "title": "Mindful Living Retreat",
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
            {
                "name": "Intro 5-Pack",
                "credits": 5,
                "price": 9000,
                "validity": 60,
                "desc": "Five classes to find your rhythm.",
            },
            {
                "name": "Class Pack 10",
                "credits": 10,
                "price": 16000,
                "validity": 90,
                "desc": "Ten classes — best value for regulars.",
            },
        ]

        asana_v = await db.scalar(
            select(Vendor).where(Vendor.slug == "asana-yoga-berkeley")
        )
        class_session_count = 0
        if asana_v is not None:
            asana_primary_loc = await db.scalar(
                select(VendorLocation)
                .where(VendorLocation.vendor_id == asana_v.id)
                .limit(1)
            )
            leela = await db.scalar(
                select(VendorStaff).where(
                    VendorStaff.vendor_id == asana_v.id,
                    VendorStaff.name == "Leela Krishnan",
                )
            )
            for spec in CLASS_TEMPLATES:
                tmpl = VendorClassTemplate(
                    vendor_id=asana_v.id,
                    location_id=asana_primary_loc.id if asana_primary_loc else None,
                    instructor_staff_id=leela.id if leela else None,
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
                            template_id=tmpl.id,
                            day_of_week=dow,
                            start_time=start,
                        )
                    )
                await db.flush()
                created = await class_svc.generate_sessions(
                    db, template=tmpl, weeks_ahead=4
                )
                class_session_count += len(created)

            for spec in CLASS_PACKAGES:
                db.add(
                    VendorClassPackage(
                        vendor_id=asana_v.id,
                        name=spec["name"],
                        description=spec["desc"],
                        credit_count=spec["credits"],
                        price_amount_cents=spec["price"],
                        price_currency="USD",
                        validity_days=spec["validity"],
                        is_active=True,
                    )
                )
            await db.flush()
            print(
                f"  ✓ {len(CLASS_TEMPLATES)} class templates, "
                f"{class_session_count} sessions, "
                f"{len(CLASS_PACKAGES)} credit packages (Asana Yoga)"
            )

        # 8. Treatment packages — prepaid courses for dermatology/skin vendors.
        # Each package is N sessions of one specific service.
        print("\nCreating treatment packages…")
        TREATMENT_PACKAGES = {
            # slug -> list of (service_name, package_name, sessions, price_cents, validity)
            "skin-and-co-sf": [
                ("Acne Treatment", "Acne Clear — 6 sessions", 6, 90000, 180),
                ("Laser Hair Removal", "Laser Course — 8 sessions", 8, 150000, 365),
            ],
            "aesthetics-clinic-mumbai": [
                ("Anti-Aging Facial", "Glow Course — 5 facials", 5, 50000, 180),
            ],
        }
        tpkg_count = 0
        for slug, specs in TREATMENT_PACKAGES.items():
            v = await db.scalar(select(Vendor).where(Vendor.slug == slug))
            if v is None:
                continue
            for svc_name, pkg_name, sessions, price, validity in specs:
                svc = await db.scalar(
                    select(Service).where(
                        Service.vendor_id == v.id, Service.name == svc_name
                    )
                )
                if svc is None:
                    continue
                db.add(
                    VendorTreatmentPackage(
                        vendor_id=v.id,
                        service_id=svc.id,
                        name=pkg_name,
                        description=f"Prepaid course of {sessions} {svc_name} sessions.",
                        session_count=sessions,
                        price_amount_cents=price,
                        price_currency=svc.price_currency,
                        validity_days=validity,
                        is_active=True,
                    )
                )
                tpkg_count += 1
        await db.flush()
        print(f"  ✓ {tpkg_count} treatment packages (Skin & Co + Mumbai clinic)")

        # 9. Wellness programs — multi-service bundles for spa vendors.
        # Each program lists (service_name, quantity) tuples.
        print("\nCreating wellness programs…")
        WELLNESS_PROGRAMS = {
            "lotus-spa-sf": [
                {
                    "name": "Reset & Restore",
                    "desc": "A month-long unwind: massages + a custom facial.",
                    "price": 35000,
                    "validity": 60,
                    "items": [
                        ("Swedish Massage", 2),
                        ("Deep Tissue Massage", 1),
                        ("Signature Facial", 1),
                    ],
                },
                {
                    "name": "Holistic Detox",
                    "desc": "Intensive deep-tissue work plus a hot-stone finisher.",
                    "price": 45000,
                    "validity": 90,
                    "items": [
                        ("Deep Tissue Massage", 3),
                        ("Hot Stone Massage", 1),
                    ],
                },
            ],
        }
        wprog_count = 0
        witem_count = 0
        for slug, programs in WELLNESS_PROGRAMS.items():
            v = await db.scalar(select(Vendor).where(Vendor.slug == slug))
            if v is None:
                continue
            services_by_name = {
                s.name: s
                for s in await db.scalars(
                    select(Service).where(Service.vendor_id == v.id)
                )
            }
            for spec in programs:
                prog = VendorWellnessProgram(
                    vendor_id=v.id,
                    name=spec["name"],
                    description=spec["desc"],
                    price_amount_cents=spec["price"],
                    price_currency="USD",
                    validity_days=spec["validity"],
                    is_active=True,
                )
                db.add(prog)
                await db.flush()
                wprog_count += 1
                for pos, (svc_name, qty) in enumerate(spec["items"]):
                    svc = services_by_name.get(svc_name)
                    if svc is None:
                        continue
                    db.add(
                        VendorWellnessProgramItem(
                            program_id=prog.id,
                            service_id=svc.id,
                            quantity=qty,
                            position=pos,
                        )
                    )
                    witem_count += 1
        await db.flush()
        print(
            f"  ✓ {wprog_count} wellness programs across {witem_count} services "
            f"(Lotus Spa)"
        )

        # 10. Extra customer activity — sprinkle subscriptions, packages,
        # programs, and bookings across the extra customers so each flow has
        # a body to validate against. Most stay empty (good for empty-state
        # testing).
        print("\nSpreading extra-customer activity…")
        from app.services import subscription as sub_svc_inline
        from app.services import treatment as treatment_svc_inline
        from app.services import wellness_program as wp_svc_inline

        extra_activity_count = 0

        # Helper to get a vendor by slug.
        async def _vendor_by_slug(slug):
            return await db.scalar(
                select(Vendor).where(Vendor.slug == slug)
            )

        # 3 customers subscribe (one each to the three subscription vendors).
        sub_assignments = [
            ("Jenna Park", "asana-yoga-berkeley", "Unlimited"),
            ("Marcus Lee", "iron-forge-sf", "Plus"),
            ("Lena Ivanov", "movement-fitness-bengaluru", "Monthly"),
        ]
        for cust_name, slug, plan_name in sub_assignments:
            cust = next(
                (c for c in extra_customers if c.full_name == cust_name), None
            )
            v = await _vendor_by_slug(slug)
            if not cust or not v:
                continue
            plan = await db.scalar(
                select(SubscriptionPlan).where(
                    SubscriptionPlan.vendor_id == v.id,
                    SubscriptionPlan.name == plan_name,
                )
            )
            if plan:
                try:
                    await sub_svc_inline.subscribe(
                        db, customer_id=cust.id, plan_id=plan.id
                    )
                    extra_activity_count += 1
                except sub_svc_inline.SubscriptionError:
                    pass

        # 2 customers buy a treatment course at Skin & Co.
        skin = await _vendor_by_slug("skin-and-co-sf")
        if skin:
            acne_pkg = await db.scalar(
                select(VendorTreatmentPackage).where(
                    VendorTreatmentPackage.vendor_id == skin.id,
                    VendorTreatmentPackage.name.like("Acne Clear%"),
                )
            )
            if acne_pkg:
                for cust_name in ("Sofia Reyes", "Ravi Patel"):
                    cust = next(
                        (c for c in extra_customers if c.full_name == cust_name),
                        None,
                    )
                    if cust:
                        await treatment_svc_inline.purchase_package(
                            db, customer_id=cust.id, package=acne_pkg
                        )
                        extra_activity_count += 1

        # 1 customer buys a wellness program at Lotus Spa.
        lotus = await _vendor_by_slug("lotus-spa-sf")
        if lotus:
            reset_prog = await db.scalar(
                select(VendorWellnessProgram).where(
                    VendorWellnessProgram.vendor_id == lotus.id,
                    VendorWellnessProgram.name == "Reset & Restore",
                )
            )
            cust = next(
                (c for c in extra_customers if c.full_name == "Marco Bianchi"),
                None,
            )
            if reset_prog and cust:
                await wp_svc_inline.purchase_program(
                    db, customer_id=cust.id, program=reset_prog
                )
                extra_activity_count += 1

        # 2 past completed bookings at booking-flow vendors so the "Past
        # bookings" view + ratings_avg both have data for these customers.
        booking_assignments = [
            ("Yuki Tanaka", "glow-studio-sf", 28),
            ("Diego Morales", "bliss-nail-bar-sf", 14),
        ]
        for cust_name, slug, days_ago in booking_assignments:
            cust = next(
                (c for c in extra_customers if c.full_name == cust_name), None
            )
            v = await _vendor_by_slug(slug)
            if not cust or not v:
                continue
            svc = await db.scalar(
                select(Service).where(Service.vendor_id == v.id).limit(1)
            )
            loc = await db.scalar(
                select(VendorLocation).where(
                    VendorLocation.vendor_id == v.id,
                    VendorLocation.is_primary.is_(True),
                )
            )
            if svc and loc:
                starts = NOW - timedelta(days=days_ago, hours=3)
                db.add(
                    Booking(
                        customer_id=cust.id,
                        vendor_id=v.id,
                        service_id=svc.id,
                        location_id=loc.id,
                        starts_at=starts,
                        ends_at=starts + timedelta(minutes=svc.duration_minutes),
                        status="completed",
                        subtotal_amount_cents=svc.price_amount_cents,
                        discount_amount_cents=0,
                        total_amount_cents=svc.price_amount_cents,
                        currency=svc.price_currency,
                    )
                )
                extra_activity_count += 1

        await db.flush()
        print(
            f"  ✓ {extra_activity_count} activity rows across {len(extra_customers)} "
            f"extra customers (rest left empty for empty-state testing)"
        )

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
        f"  Extra customers (variety):      +19905550110 … +19905550121\n"
        f"  Approved vendor owners:         +19905550001 … +19905550014\n"
        f"  Pending-approval vendor owners: +19905550016 … +19905550020\n"
        f"\n"
        f"  • OTPs print in the uvicorn terminal — copy them from there.\n"
        f"  • Pre-baked content: 14 approved + 5 pending vendors (19 total),\n"
        f"    ~50 services, ~35 reviews, ~10 promotions, ~5 gift card\n"
        f"    offerings, 1 sample gift card, 8 subscription plans, 7 active\n"
        f"    subscriptions, treatment courses, wellness programs, etc.\n"
        f"  • Pending vendors: sign in as admin → /vendors to approve/reject.\n"
        f"  • The demo customer has 1 past reviewed booking, 1 reviewable, 1 upcoming.\n"
        f"  • Subscription-flow vendors (sign in as merchant for /plans + /dashboard):\n"
        f"      Asana Yoga (yoga)              owner +19905550005\n"
        f"      Iron Forge Gym (gym)           owner +19905550006\n"
        f"      Movement Fitness Studio        owner +19905550010 (INR)\n"
        f"  • Asana Yoga also has group classes (yoga/meditation/retreat/\n"
        f"    corporate) with auto-generated sessions + 2 credit packages.\n"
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
