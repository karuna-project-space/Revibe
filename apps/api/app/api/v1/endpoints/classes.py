"""Group-class endpoints: templates, schedules, sessions, packages, bookings.

Route order matters: every `/vendors/me/...` route is registered before the
`/vendors/{vendor_id}/...` public routes so FastAPI matches the literal `me`
instead of treating it as a UUID parameter.
"""

from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.db.models.user import User
from app.db.models.vendor import Vendor
from app.schemas.class_session import (
    ClassBookIn,
    ClassBookingOut,
    ClassPackageIn,
    ClassPackageOut,
    ClassPackageUpdateIn,
    ClassSessionOut,
    ClassTemplateIn,
    ClassTemplateOut,
    ClassTemplateUpdateIn,
    CustomerPackageOut,
    GenerateSessionsIn,
    MyClassBookingOut,
    RosterEntryOut,
    ScheduleReplaceIn,
    ScheduleRuleOut,
)
from app.services import classes as class_svc
from app.services import vendor as vendor_svc

router = APIRouter()


async def _my_vendor(db, user_id: UUID) -> Vendor:
    v = await vendor_svc.get_owner_vendor(db, user_id)
    if v is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "No vendor profile for this user"
        )
    return v


async def _serialize_template(db, template) -> ClassTemplateOut:
    rules = await class_svc.list_rules(db, template.id)
    base = ClassTemplateOut.model_validate(template).model_dump()
    base["schedule"] = [ScheduleRuleOut.model_validate(r) for r in rules]
    return ClassTemplateOut.model_validate(base)


def _enrich_sessions(sessions, templates) -> list[ClassSessionOut]:
    by_id = {t.id: t for t in templates}
    out: list[ClassSessionOut] = []
    for s in sessions:
        o = ClassSessionOut.model_validate(s)
        t = by_id.get(s.template_id)
        if t is not None:
            o.credit_cost = t.credit_cost
            o.membership_eligible = t.membership_eligible
        out.append(o)
    return out


async def _approved_vendor_or_404(db, vendor_id: UUID) -> Vendor:
    v = await db.scalar(
        select(Vendor).where(
            Vendor.id == vendor_id,
            Vendor.status == "approved",
            Vendor.deleted_at.is_(None),
        )
    )
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Vendor not found")
    return v


# ============================================================
# Merchant: class templates
# ============================================================


@router.get(
    "/vendors/me/classes/templates", response_model=list[ClassTemplateOut]
)
async def list_my_templates(
    user: CurrentUser, db: DbSession
) -> list[ClassTemplateOut]:
    v = await _my_vendor(db, user.id)
    templates = await class_svc.list_templates(db, v.id)
    return [await _serialize_template(db, t) for t in templates]


@router.post(
    "/vendors/me/classes/templates",
    response_model=ClassTemplateOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_my_template(
    payload: ClassTemplateIn, user: CurrentUser, db: DbSession
) -> ClassTemplateOut:
    v = await _my_vendor(db, user.id)
    t = await class_svc.create_template(db, vendor_id=v.id, payload=payload)
    await db.commit()
    return await _serialize_template(db, t)


@router.patch(
    "/vendors/me/classes/templates/{template_id}",
    response_model=ClassTemplateOut,
)
async def update_my_template(
    template_id: UUID,
    payload: ClassTemplateUpdateIn,
    user: CurrentUser,
    db: DbSession,
) -> ClassTemplateOut:
    v = await _my_vendor(db, user.id)
    t = await class_svc.get_template_for_vendor(db, v.id, template_id)
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Class not found")
    t = await class_svc.update_template(db, template=t, payload=payload)
    await db.commit()
    return await _serialize_template(db, t)


@router.delete(
    "/vendors/me/classes/templates/{template_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_my_template(
    template_id: UUID, user: CurrentUser, db: DbSession
) -> None:
    v = await _my_vendor(db, user.id)
    t = await class_svc.get_template_for_vendor(db, v.id, template_id)
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Class not found")
    await class_svc.delete_template(db, template=t)
    await db.commit()


@router.put(
    "/vendors/me/classes/templates/{template_id}/schedule",
    response_model=list[ScheduleRuleOut],
)
async def replace_my_schedule(
    template_id: UUID,
    payload: ScheduleReplaceIn,
    user: CurrentUser,
    db: DbSession,
) -> list[ScheduleRuleOut]:
    v = await _my_vendor(db, user.id)
    t = await class_svc.get_template_for_vendor(db, v.id, template_id)
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Class not found")
    rows = await class_svc.replace_rules(db, template=t, rules=payload.rules)
    await db.commit()
    return [ScheduleRuleOut.model_validate(r) for r in rows]


@router.post(
    "/vendors/me/classes/templates/{template_id}/generate",
    response_model=list[ClassSessionOut],
)
async def generate_my_sessions(
    template_id: UUID,
    payload: GenerateSessionsIn,
    user: CurrentUser,
    db: DbSession,
) -> list[ClassSessionOut]:
    v = await _my_vendor(db, user.id)
    t = await class_svc.get_template_for_vendor(db, v.id, template_id)
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Class not found")
    sessions = await class_svc.generate_sessions(
        db, template=t, weeks_ahead=payload.weeks_ahead
    )
    await db.commit()
    return _enrich_sessions(sessions, [t])


# ============================================================
# Merchant: sessions
# ============================================================


@router.get("/vendors/me/classes/sessions", response_model=list[ClassSessionOut])
async def list_my_sessions(
    user: CurrentUser,
    db: DbSession,
    upcoming_only: bool = True,
    template_id: UUID | None = None,
    location_id: UUID | None = None,
) -> list[ClassSessionOut]:
    v = await _my_vendor(db, user.id)
    sessions = await class_svc.list_sessions(
        db,
        v.id,
        upcoming_only=upcoming_only,
        template_id=template_id,
        location_id=location_id,
    )
    templates = await class_svc.list_templates(db, v.id)
    return _enrich_sessions(sessions, templates)


@router.post(
    "/vendors/me/classes/sessions/{session_id}/cancel",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def cancel_my_session(
    session_id: UUID, user: CurrentUser, db: DbSession
) -> None:
    v = await _my_vendor(db, user.id)
    s = await class_svc.get_session_for_vendor(db, v.id, session_id)
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found")
    await class_svc.cancel_session(db, session=s)
    await db.commit()


@router.get(
    "/vendors/me/classes/sessions/{session_id}/roster",
    response_model=list[RosterEntryOut],
)
async def my_session_roster(
    session_id: UUID, user: CurrentUser, db: DbSession
) -> list[RosterEntryOut]:
    v = await _my_vendor(db, user.id)
    s = await class_svc.get_session_for_vendor(db, v.id, session_id)
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found")
    bookings = await class_svc.session_roster(db, session_id)
    customer_ids = [b.customer_id for b in bookings]
    users = {
        u.id: u
        for u in await db.scalars(
            select(User).where(User.id.in_(customer_ids))
        )
    } if customer_ids else {}
    out: list[RosterEntryOut] = []
    for b in bookings:
        u = users.get(b.customer_id)
        out.append(
            RosterEntryOut(
                id=b.id,
                customer_id=b.customer_id,
                customer_name=getattr(u, "full_name", None),
                customer_phone=getattr(u, "phone", None),
                payment_method=b.payment_method,
                status=b.status,
            )
        )
    return out


# ============================================================
# Merchant: class packages
# ============================================================


@router.get("/vendors/me/class-packages", response_model=list[ClassPackageOut])
async def list_my_packages(
    user: CurrentUser, db: DbSession
) -> list[ClassPackageOut]:
    v = await _my_vendor(db, user.id)
    rows = await class_svc.list_packages(db, v.id)
    return [ClassPackageOut.model_validate(r) for r in rows]


@router.post(
    "/vendors/me/class-packages",
    response_model=ClassPackageOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_my_package(
    payload: ClassPackageIn, user: CurrentUser, db: DbSession
) -> ClassPackageOut:
    v = await _my_vendor(db, user.id)
    p = await class_svc.create_package(db, vendor_id=v.id, payload=payload)
    await db.commit()
    return ClassPackageOut.model_validate(p)


@router.patch(
    "/vendors/me/class-packages/{package_id}", response_model=ClassPackageOut
)
async def update_my_package(
    package_id: UUID,
    payload: ClassPackageUpdateIn,
    user: CurrentUser,
    db: DbSession,
) -> ClassPackageOut:
    v = await _my_vendor(db, user.id)
    p = await class_svc.get_package_for_vendor(db, v.id, package_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Package not found")
    p = await class_svc.update_package(db, package=p, payload=payload)
    await db.commit()
    return ClassPackageOut.model_validate(p)


@router.delete(
    "/vendors/me/class-packages/{package_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_my_package(
    package_id: UUID, user: CurrentUser, db: DbSession
) -> None:
    v = await _my_vendor(db, user.id)
    p = await class_svc.get_package_for_vendor(db, v.id, package_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Package not found")
    await class_svc.delete_package(db, package=p)
    await db.commit()


# ============================================================
# Customer: my classes + booking actions
# ============================================================


@router.get("/classes/me/bookings", response_model=list[MyClassBookingOut])
async def list_my_class_bookings(
    user: CurrentUser, db: DbSession, upcoming_only: bool = False
) -> list[MyClassBookingOut]:
    rows = await class_svc.list_my_bookings(
        db, user.id, upcoming_only=upcoming_only
    )
    return [
        MyClassBookingOut(
            booking=ClassBookingOut.model_validate(b),
            session=ClassSessionOut.model_validate(s),
        )
        for b, s in rows
    ]


@router.get("/classes/me/packages", response_model=list[CustomerPackageOut])
async def list_my_class_packages(
    user: CurrentUser,
    db: DbSession,
    vendor_id: UUID | None = None,
    active_only: bool = False,
) -> list[CustomerPackageOut]:
    rows = await class_svc.list_customer_packages(
        db, user.id, vendor_id=vendor_id, active_only=active_only
    )
    return [CustomerPackageOut.model_validate(r) for r in rows]


@router.post(
    "/classes/sessions/{session_id}/book",
    response_model=ClassBookingOut,
    status_code=status.HTTP_201_CREATED,
)
async def book_class_session(
    session_id: UUID,
    payload: ClassBookIn,
    user: CurrentUser,
    db: DbSession,
) -> ClassBookingOut:
    s = await class_svc.get_session(db, session_id)
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found")
    try:
        booking = await class_svc.book_class(
            db,
            session=s,
            customer_id=user.id,
            payment_method=payload.payment_method,
            customer_package_id=payload.customer_package_id,
        )
    except class_svc.AlreadyBooked as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    except class_svc.SessionFull as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None
    except (class_svc.NoCreditsAvailable, class_svc.NoActiveMembership) as e:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, str(e)) from None
    except class_svc.SessionNotBookable as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    await db.commit()
    return ClassBookingOut.model_validate(booking)


@router.post(
    "/classes/bookings/{booking_id}/cancel",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def cancel_my_class_booking(
    booking_id: UUID, user: CurrentUser, db: DbSession
) -> None:
    b = await class_svc.get_booking_for_customer(db, user.id, booking_id)
    if b is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    try:
        await class_svc.cancel_booking(db, booking=b)
    except class_svc.SessionNotBookable as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    await db.commit()


# ============================================================
# Public: vendor classes + packages, and package purchase
# ============================================================


@router.get(
    "/vendors/{vendor_id}/classes", response_model=list[ClassSessionOut]
)
async def public_list_classes(
    vendor_id: UUID, db: DbSession
) -> list[ClassSessionOut]:
    await _approved_vendor_or_404(db, vendor_id)
    sessions = await class_svc.list_sessions(db, vendor_id, upcoming_only=True)
    templates = await class_svc.list_templates(db, vendor_id)
    return _enrich_sessions(sessions, templates)


@router.get(
    "/vendors/{vendor_id}/class-packages",
    response_model=list[ClassPackageOut],
)
async def public_list_packages(
    vendor_id: UUID, db: DbSession
) -> list[ClassPackageOut]:
    await _approved_vendor_or_404(db, vendor_id)
    rows = await class_svc.list_packages(db, vendor_id, active_only=True)
    return [ClassPackageOut.model_validate(r) for r in rows]


@router.post(
    "/vendors/{vendor_id}/class-packages/{package_id}/purchase",
    response_model=CustomerPackageOut,
    status_code=status.HTTP_201_CREATED,
)
async def purchase_class_package(
    vendor_id: UUID,
    package_id: UUID,
    user: CurrentUser,
    db: DbSession,
) -> CustomerPackageOut:
    await _approved_vendor_or_404(db, vendor_id)
    pkg = await class_svc.get_package_for_vendor(db, vendor_id, package_id)
    if pkg is None or not pkg.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Package not found")
    cp = await class_svc.purchase_package(db, customer_id=user.id, package=pkg)
    await db.commit()
    return CustomerPackageOut.model_validate(cp)
