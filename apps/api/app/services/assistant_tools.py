"""Tool implementations for the conversational assistant.

Each tool is a function that takes (db, user, **input) and returns a JSON-
serializable dict that will be fed back to Claude as a `tool_result`. Keep
results compact — the model pays input tokens for everything you return.
"""
from __future__ import annotations

from datetime import date as date_type, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.service import Service
from app.db.models.user import User
from app.db.models.vendor import Vendor, VendorLocation
from app.services import booking as booking_svc
from app.services import search as search_svc


# ---- Tool schemas (Anthropic JSON schema format) ---------------------------------

VENDOR_CATEGORY_ENUM = [
    "salon",
    "spa",
    "gym",
    "fitness_studio",
    "yoga",
    "nail_bar",
    "beauty_clinic",
    "wellness_center",
    "dermatology",
    "cosmetology",
]


TOOLS: list[dict[str, Any]] = [
    {
        "name": "search_vendors",
        "description": (
            "Search approved vendors on Revibe. Returns nearby wellness "
            "businesses matching the given filters. Supports free-text, "
            "category, geo radius, minimum rating, max price (in cents), and "
            "sort order. Use this first when the user is looking for somewhere "
            "to go. Each result includes rating_avg, rating_count, and a "
            "price band (min/max price cents); reference those naturally in "
            "your reply."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "q": {"type": "string", "description": "Free-text query, e.g. 'deep tissue massage'"},
                "category": {"type": "string", "enum": VENDOR_CATEGORY_ENUM},
                "country": {
                    "type": "string",
                    "description": "ISO-3166-1 alpha-2 country code (e.g. 'US', 'IN', 'GB'). Filters results to vendors in that country.",
                    "pattern": "^[A-Za-z]{2}$",
                },
                "lat": {"type": "number", "minimum": -90, "maximum": 90},
                "lng": {"type": "number", "minimum": -180, "maximum": 180},
                "radius_km": {"type": "number", "minimum": 0.5, "maximum": 200},
                "min_rating": {
                    "type": "number",
                    "minimum": 0,
                    "maximum": 5,
                    "description": "Minimum average rating (0-5). Use 4 or higher for 'highly rated'.",
                },
                "max_price_cents": {
                    "type": "integer",
                    "minimum": 0,
                    "description": "Filter to vendors with at least one service at or below this price (in cents).",
                },
                "sort_by": {
                    "type": "string",
                    "enum": [
                        "relevance",
                        "distance",
                        "rating",
                        "price_asc",
                        "price_desc",
                    ],
                    "default": "relevance",
                    "description": "How to order results. 'distance' requires lat/lng.",
                },
                "limit": {"type": "integer", "minimum": 1, "maximum": 10, "default": 5},
            },
        },
    },
    {
        "name": "get_vendor_detail",
        "description": "Fetch detailed information about a specific approved vendor by id.",
        "input_schema": {
            "type": "object",
            "properties": {"vendor_id": {"type": "string", "format": "uuid"}},
            "required": ["vendor_id"],
        },
    },
    {
        "name": "list_services",
        "description": (
            "List the bookable services for a vendor (name, duration, price). "
            "Call this once you know which vendor the user is interested in."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"vendor_id": {"type": "string", "format": "uuid"}},
            "required": ["vendor_id"],
        },
    },
    {
        "name": "list_available_slots",
        "description": (
            "List available start times for a service at a vendor on a given date "
            "(UTC). Use this to show the user when they can book."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "vendor_id": {"type": "string", "format": "uuid"},
                "service_id": {"type": "string", "format": "uuid"},
                "date": {"type": "string", "format": "date", "description": "YYYY-MM-DD"},
            },
            "required": ["vendor_id", "service_id", "date"],
        },
    },
    {
        "name": "list_active_promotions",
        "description": (
            "List currently active, customer-visible promotions for a vendor. "
            "Use this when the user asks about deals, or proactively after "
            "fetching vendor details so you can mention any active offers."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"vendor_id": {"type": "string", "format": "uuid"}},
            "required": ["vendor_id"],
        },
    },
    {
        "name": "get_vendor_gift_card_offering",
        "description": (
            "Check whether a vendor sells gift cards and, if so, return the "
            "available denominations, custom-amount limits, validity period, "
            "and currency. Use this when the user asks about gift cards or "
            "buying one for someone else. Do NOT attempt to purchase a gift "
            "card via tools — direct the user to tap 'Buy a gift card' on the "
            "vendor's page."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"vendor_id": {"type": "string", "format": "uuid"}},
            "required": ["vendor_id"],
        },
    },
    {
        "name": "create_booking",
        "description": (
            "Create a confirmed booking for the current user. ONLY call this "
            "after the user has explicitly confirmed the vendor, service, and "
            "time. starts_at must be an ISO 8601 UTC datetime returned by "
            "list_available_slots. Pass promo_code if the user provided one — "
            "any auto-applied public promo is applied automatically without a "
            "code. Pass gift_card_code (formatted XXXX-XXXX-XXXX) if the user "
            "wants to redeem a gift card; it is applied after any promo and "
            "draws up to its remaining balance."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "vendor_id": {"type": "string", "format": "uuid"},
                "service_id": {"type": "string", "format": "uuid"},
                "starts_at": {"type": "string", "format": "date-time"},
                "notes": {"type": "string", "maxLength": 1000},
                "promo_code": {
                    "type": "string",
                    "description": "Optional promo code the user wants to apply.",
                },
                "gift_card_code": {
                    "type": "string",
                    "description": "Optional gift card code to redeem (format XXXX-XXXX-XXXX).",
                },
            },
            "required": ["vendor_id", "service_id", "starts_at"],
        },
    },
]


# ---- Tool dispatch ---------------------------------------------------------------


class ToolError(Exception):
    """Tool execution error — surfaced back to the model as is_error=True."""


async def dispatch(
    *, name: str, tool_input: dict, db: AsyncSession, user: User
) -> dict[str, Any]:
    handler = _HANDLERS.get(name)
    if handler is None:
        raise ToolError(f"Unknown tool: {name}")
    return await handler(tool_input, db, user)


async def _search_vendors(args: dict, db: AsyncSession, user: User) -> dict[str, Any]:
    backend = search_svc.get_search_backend()
    result = await backend.search(
        q=args.get("q"),
        category=args.get("category"),
        country=(args.get("country") or "").upper() or None,
        lat=args.get("lat"),
        lng=args.get("lng"),
        radius_km=args.get("radius_km"),
        min_rating=args.get("min_rating"),
        max_price_cents=args.get("max_price_cents"),
        sort_by=args.get("sort_by") or "relevance",
        limit=int(args.get("limit") or 5),
        offset=0,
    )
    return {
        "total": result.total,
        "results": [
            {
                "vendor_id": h.vendor_id,
                "name": h.name,
                "category": h.category,
                "description": (h.description or "")[:200],
                "city": h.primary_city,
                "country": h.primary_country,
                "distance_km": h.distance_km,
                "rating_avg": h.rating_avg,
                "rating_count": h.rating_count,
                "price_from": (
                    _format_price(h.min_price_cents, "USD")
                    if h.min_price_cents is not None
                    else None
                ),
                "price_to": (
                    _format_price(h.max_price_cents, "USD")
                    if h.max_price_cents is not None
                    else None
                ),
            }
            for h in result.hits
        ],
    }


async def _get_vendor_detail(args: dict, db: AsyncSession, user: User) -> dict[str, Any]:
    try:
        vid = UUID(args["vendor_id"])
    except (KeyError, ValueError) as e:
        raise ToolError("vendor_id must be a UUID") from e
    vendor = await db.scalar(
        select(Vendor).where(
            Vendor.id == vid, Vendor.status == "approved", Vendor.deleted_at.is_(None)
        )
    )
    if vendor is None:
        raise ToolError("Vendor not found or not approved")
    primary = await db.scalar(
        select(VendorLocation).where(
            VendorLocation.vendor_id == vid,
            VendorLocation.is_primary.is_(True),
            VendorLocation.deleted_at.is_(None),
        )
    )
    return {
        "vendor_id": str(vendor.id),
        "name": vendor.name,
        "category": vendor.category,
        "description": vendor.description,
        "primary_location": (
            {
                "address": primary.address_line1,
                "city": primary.city,
                "country": primary.country,
            }
            if primary
            else None
        ),
    }


async def _list_services(args: dict, db: AsyncSession, user: User) -> dict[str, Any]:
    try:
        vid = UUID(args["vendor_id"])
    except (KeyError, ValueError) as e:
        raise ToolError("vendor_id must be a UUID") from e
    services = list(
        await db.scalars(
            select(Service)
            .where(
                Service.vendor_id == vid,
                Service.is_active.is_(True),
                Service.deleted_at.is_(None),
            )
            .order_by(Service.created_at)
        )
    )
    return {
        "vendor_id": str(vid),
        "services": [
            {
                "service_id": str(s.id),
                "name": s.name,
                "description": s.description,
                "duration_minutes": s.duration_minutes,
                "requires_consultation": s.requires_consultation,
                "price": {
                    "amount_cents": s.price_amount_cents,
                    "currency": s.price_currency,
                    "display": _format_price(s.price_amount_cents, s.price_currency),
                },
            }
            for s in services
        ],
    }


async def _list_available_slots(
    args: dict, db: AsyncSession, user: User
) -> dict[str, Any]:
    try:
        vid = UUID(args["vendor_id"])
        sid = UUID(args["service_id"])
        d = date_type.fromisoformat(args["date"])
    except (KeyError, ValueError) as e:
        raise ToolError(f"Invalid argument: {e}") from e
    try:
        slots = await booking_svc.available_slots(db, vendor_id=vid, service_id=sid, d=d)
    except booking_svc.ServiceNotFound as e:
        raise ToolError(str(e)) from None
    return {
        "vendor_id": str(vid),
        "service_id": str(sid),
        "date": d.isoformat(),
        "slots": [
            {"starts_at": s.isoformat(), "ends_at": e.isoformat()} for s, e in slots
        ],
    }


async def _create_booking(args: dict, db: AsyncSession, user: User) -> dict[str, Any]:
    from app.services import promotion as promo_svc  # local to avoid cycle

    try:
        vid = UUID(args["vendor_id"])
        sid = UUID(args["service_id"])
        starts = datetime.fromisoformat(args["starts_at"].replace("Z", "+00:00"))
    except (KeyError, ValueError) as e:
        raise ToolError(f"Invalid argument: {e}") from e
    try:
        booking = await booking_svc.create_booking(
            db,
            customer_id=user.id,
            vendor_id=vid,
            service_id=sid,
            starts_at=starts,
            notes=args.get("notes"),
            promo_code=args.get("promo_code"),
            gift_card_code=args.get("gift_card_code"),
        )
    except booking_svc.VendorNotApproved as e:
        raise ToolError(str(e)) from None
    except booking_svc.ServiceNotFound as e:
        raise ToolError(str(e)) from None
    except booking_svc.SlotUnavailable as e:
        raise ToolError(str(e)) from None
    except promo_svc.PromotionError as e:
        raise ToolError(f"Promo could not be applied: {e}") from None
    except Exception as e:  # gift card errors surface here too
        from app.services import gift_card as gc_svc

        if isinstance(e, gc_svc.GiftCardError):
            raise ToolError(f"Gift card could not be applied: {e}") from None
        raise
    await db.commit()
    await db.refresh(booking)
    payable = booking.total_amount_cents - booking.gift_card_redeemed_cents
    return {
        "booking_id": str(booking.id),
        "vendor_id": str(booking.vendor_id),
        "service_id": str(booking.service_id),
        "starts_at": booking.starts_at.isoformat(),
        "ends_at": booking.ends_at.isoformat(),
        "status": booking.status,
        "subtotal": (
            {
                "amount_cents": booking.subtotal_amount_cents,
                "display": _format_price(
                    booking.subtotal_amount_cents or booking.total_amount_cents,
                    booking.currency,
                ),
            }
        ),
        "discount": {
            "amount_cents": booking.discount_amount_cents,
            "display": _format_price(booking.discount_amount_cents, booking.currency),
            "promotion_id": (
                str(booking.promotion_id) if booking.promotion_id else None
            ),
        },
        "gift_card": {
            "redeemed_cents": booking.gift_card_redeemed_cents,
            "display": _format_price(
                booking.gift_card_redeemed_cents, booking.currency
            ),
            "gift_card_id": (
                str(booking.gift_card_id) if booking.gift_card_id else None
            ),
        },
        "total_value": {
            "amount_cents": booking.total_amount_cents,
            "currency": booking.currency,
            "display": _format_price(booking.total_amount_cents, booking.currency),
        },
        "payable_out_of_pocket": {
            "amount_cents": max(payable, 0),
            "currency": booking.currency,
            "display": _format_price(max(payable, 0), booking.currency),
        },
    }


async def _list_active_promotions(
    args: dict, db: AsyncSession, user: User
) -> dict[str, Any]:
    from app.services import promotion as promo_svc  # local to avoid cycle

    try:
        vid = UUID(args["vendor_id"])
    except (KeyError, ValueError) as e:
        raise ToolError("vendor_id must be a UUID") from e
    promos = await promo_svc.list_active_for_vendor_public(db, vendor_id=vid)
    return {
        "vendor_id": str(vid),
        "promotions": [
            {
                "promotion_id": str(p.id),
                "title": p.title,
                "description": p.description,
                "discount_type": p.discount_type,
                "discount_value": float(p.discount_value),
                "requires_code": p.code is not None,
                "ends_at": p.ends_at.isoformat(),
                "applies_to_service_id": (
                    str(p.service_id) if p.service_id else None
                ),
            }
            for p in promos
        ],
    }


def _format_price(amount_cents: int, currency: str) -> str:
    symbol = {"USD": "$", "EUR": "€", "GBP": "£", "INR": "₹"}.get(currency, "")
    return f"{symbol}{amount_cents / 100:.2f}"


async def _get_vendor_gift_card_offering(
    args: dict, db: AsyncSession, user: User
) -> dict[str, Any]:
    from app.services import gift_card as gc_svc  # local to avoid cycle

    try:
        vid = UUID(args["vendor_id"])
    except (KeyError, ValueError) as e:
        raise ToolError("vendor_id must be a UUID") from e
    offering = await gc_svc.get_offering(db, vid)
    if offering is None or not offering.is_active:
        return {"vendor_id": str(vid), "available": False}
    return {
        "vendor_id": str(vid),
        "available": True,
        "currency": offering.currency,
        "denominations": [
            {
                "amount_cents": d,
                "display": _format_price(d, offering.currency),
            }
            for d in (offering.denominations_cents or [])
        ],
        "allow_custom_amount": offering.allow_custom_amount,
        "min_amount_cents": offering.min_amount_cents,
        "max_amount_cents": offering.max_amount_cents,
        "validity_days": offering.validity_days,
    }


_HANDLERS = {
    "search_vendors": _search_vendors,
    "get_vendor_detail": _get_vendor_detail,
    "list_services": _list_services,
    "list_available_slots": _list_available_slots,
    "list_active_promotions": _list_active_promotions,
    "get_vendor_gift_card_offering": _get_vendor_gift_card_offering,
    "create_booking": _create_booking,
}
