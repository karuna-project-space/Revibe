"""Curated amenity catalog + lookup helpers.

Stays in sync with the merchant `AMENITY_CATALOG` constant in
`apps/merchant/src/lib/amenity.ts`. The frontend uses the same `key`s so
icons and labels render consistently.

Adding a new amenity: append to the list here and to the merchant catalog.
Existing rows in `vendor_amenities` keep working because the join is by key
string, not by enum.
"""

from typing import TypedDict


class AmenityDef(TypedDict):
    key: str
    label: str
    # Short category for grouping in the UI; doesn't affect data.
    group: str


AMENITY_CATALOG: list[AmenityDef] = [
    # Comfort / convenience
    {"key": "wifi", "label": "Free Wi-Fi", "group": "Comfort"},
    {"key": "parking_free", "label": "Free parking", "group": "Comfort"},
    {"key": "parking_paid", "label": "Paid parking", "group": "Comfort"},
    {"key": "air_conditioning", "label": "Air conditioning", "group": "Comfort"},
    {"key": "music", "label": "Curated music", "group": "Comfort"},
    {"key": "refreshments", "label": "Tea / water / refreshments", "group": "Comfort"},
    # Facilities
    {"key": "changing_rooms", "label": "Changing rooms", "group": "Facilities"},
    {"key": "lockers", "label": "Lockers", "group": "Facilities"},
    {"key": "showers", "label": "Showers", "group": "Facilities"},
    {"key": "towels_provided", "label": "Towels provided", "group": "Facilities"},
    {"key": "sauna", "label": "Sauna", "group": "Facilities"},
    {"key": "steam_room", "label": "Steam room", "group": "Facilities"},
    {"key": "pool", "label": "Pool", "group": "Facilities"},
    # Access
    {"key": "wheelchair_accessible", "label": "Wheelchair accessible", "group": "Access"},
    {"key": "child_friendly", "label": "Child friendly", "group": "Access"},
    {"key": "pet_friendly", "label": "Pet friendly", "group": "Access"},
    # Products + values
    {"key": "organic_products", "label": "Organic products", "group": "Products"},
    {"key": "vegan_options", "label": "Vegan options", "group": "Products"},
    {"key": "eco_friendly", "label": "Eco-friendly practices", "group": "Products"},
    # Payments
    {"key": "card_payment", "label": "Card payment", "group": "Payments"},
    {"key": "contactless_payment", "label": "Contactless payment", "group": "Payments"},
    {"key": "gift_cards_accepted", "label": "Gift cards accepted", "group": "Payments"},
    # Service-specific
    {"key": "free_consultation", "label": "Free consultation", "group": "Service"},
]

AMENITY_KEYS: set[str] = {a["key"] for a in AMENITY_CATALOG}


def is_known_key(key: str) -> bool:
    return key in AMENITY_KEYS
