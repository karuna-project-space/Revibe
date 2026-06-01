from fastapi import APIRouter

from app.api.v1.endpoints import (
    admin_settings,
    admin_stats,
    admin_vendors,
    assistant,
    auth,
    bookings,
    check_in,
    classes,
    gift_cards,
    promotions,
    reviews,
    search,
    services,
    staff,
    subscription_plans,
    subscriptions,
    support,
    treatment,
    users,
    wellness_program,
    vendor_bookings,
    vendor_hours,
    vendor_location_images,
    vendor_regions,
    vendors,
)

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(users.router, prefix="/users", tags=["users"])
api_router.include_router(vendors.router, prefix="/vendors", tags=["vendors"])
api_router.include_router(vendor_hours.router, prefix="/vendors", tags=["vendor_hours"])
api_router.include_router(vendor_regions.router, prefix="/vendors", tags=["vendor_regions"])
api_router.include_router(
    vendor_location_images.router, prefix="/vendors", tags=["vendor_location_images"]
)
api_router.include_router(services.router, tags=["services"])
api_router.include_router(bookings.router, prefix="/bookings", tags=["bookings"])
api_router.include_router(
    vendor_bookings.router, prefix="/vendor-bookings", tags=["vendor_bookings"]
)
api_router.include_router(reviews.router, tags=["reviews"])
api_router.include_router(promotions.router, tags=["promotions"])
api_router.include_router(gift_cards.router, tags=["gift_cards"])
api_router.include_router(
    subscription_plans.router, prefix="/vendors", tags=["subscriptions"]
)
api_router.include_router(subscriptions.router, tags=["subscriptions"])
api_router.include_router(staff.router, tags=["staff_amenities"])
api_router.include_router(classes.router, tags=["classes"])
api_router.include_router(treatment.router, tags=["treatment"])
api_router.include_router(wellness_program.router, tags=["wellness_program"])
api_router.include_router(check_in.router, tags=["check_ins"])
api_router.include_router(search.router, prefix="/search", tags=["search"])
api_router.include_router(assistant.router, prefix="/assistant", tags=["assistant"])
api_router.include_router(admin_vendors.router, prefix="/admin", tags=["admin"])
api_router.include_router(admin_settings.router, prefix="/admin", tags=["admin"])
api_router.include_router(admin_stats.router, prefix="/admin", tags=["admin"])
api_router.include_router(support.router, prefix="/support", tags=["support"])
