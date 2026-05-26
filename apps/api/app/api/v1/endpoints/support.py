from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from app.api.deps import CurrentAdmin, CurrentUser, DbSession
from app.schemas.support import (
    SupportStatus,
    SupportTicketCreateIn,
    SupportTicketDetailOut,
    SupportTicketMessageOut,
    SupportTicketOut,
    SupportTicketReplyIn,
    SupportTicketStatusIn,
)
from app.services import support as support_svc
from app.services import vendor as vendor_svc

router = APIRouter()


def _author_role(user_role: str) -> str:
    """Role label written into a support message — admin vs everyone-else."""
    return "admin" if user_role == "admin" else "vendor"


# ---------- vendor-side ---------------------------------------------------


@router.post(
    "/me/tickets",
    response_model=SupportTicketOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_my_ticket(
    payload: SupportTicketCreateIn, user: CurrentUser, db: DbSession
) -> SupportTicketOut:
    vendor = await vendor_svc.get_owner_vendor(db, user.id)
    ticket = await support_svc.create_ticket(
        db,
        raised_by_user_id=user.id,
        vendor_id=vendor.id if vendor else None,
        subject=payload.subject,
        category=payload.category,
        body=payload.body,
        author_role=_author_role(user.role),
    )
    await db.commit()
    await db.refresh(ticket)
    return SupportTicketOut.model_validate(ticket)


@router.get("/me/tickets", response_model=list[SupportTicketOut])
async def list_my_tickets(
    user: CurrentUser, db: DbSession
) -> list[SupportTicketOut]:
    tickets = await support_svc.list_my_tickets(db, user.id)
    return [SupportTicketOut.model_validate(t) for t in tickets]


@router.get("/me/tickets/{ticket_id}", response_model=SupportTicketDetailOut)
async def get_my_ticket(
    ticket_id: UUID, user: CurrentUser, db: DbSession
) -> SupportTicketDetailOut:
    try:
        ticket, messages = await support_svc.get_ticket(db, ticket_id)
    except support_svc.TicketNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    if ticket.raised_by_user_id != user.id and user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your ticket")
    return SupportTicketDetailOut(
        **SupportTicketOut.model_validate(ticket).model_dump(),
        messages=[SupportTicketMessageOut.model_validate(m) for m in messages],
    )


@router.post(
    "/me/tickets/{ticket_id}/messages",
    response_model=SupportTicketMessageOut,
    status_code=status.HTTP_201_CREATED,
)
async def reply_to_my_ticket(
    ticket_id: UUID,
    payload: SupportTicketReplyIn,
    user: CurrentUser,
    db: DbSession,
) -> SupportTicketMessageOut:
    try:
        ticket, _ = await support_svc.get_ticket(db, ticket_id)
    except support_svc.TicketNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    if ticket.raised_by_user_id != user.id and user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not your ticket")
    msg = await support_svc.post_reply(
        db,
        ticket=ticket,
        author_user_id=user.id,
        author_role=_author_role(user.role),
        body=payload.body,
    )
    await db.commit()
    await db.refresh(msg)
    return SupportTicketMessageOut.model_validate(msg)


# ---------- admin-side ----------------------------------------------------


@router.get("/admin/tickets", response_model=list[SupportTicketOut])
async def admin_list_tickets(
    admin: CurrentAdmin,
    db: DbSession,
    status_filter: Annotated[SupportStatus | None, Query(alias="status")] = None,
) -> list[SupportTicketOut]:
    tickets = await support_svc.list_all_tickets(db, status_filter)
    return [SupportTicketOut.model_validate(t) for t in tickets]


@router.patch(
    "/admin/tickets/{ticket_id}/status", response_model=SupportTicketOut
)
async def admin_update_status(
    ticket_id: UUID,
    payload: SupportTicketStatusIn,
    admin: CurrentAdmin,
    db: DbSession,
) -> SupportTicketOut:
    try:
        ticket, _ = await support_svc.get_ticket(db, ticket_id)
    except support_svc.TicketNotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(e)) from None
    ticket = await support_svc.set_status(db, ticket, payload.status)
    await db.commit()
    return SupportTicketOut.model_validate(ticket)
