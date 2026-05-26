from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.support import SupportTicket, SupportTicketMessage


class SupportError(Exception):
    pass


class TicketNotFound(SupportError):
    pass


class TicketForbidden(SupportError):
    pass


async def create_ticket(
    db: AsyncSession,
    *,
    raised_by_user_id: UUID,
    vendor_id: UUID | None,
    subject: str,
    category: str,
    body: str,
    author_role: str,
) -> SupportTicket:
    ticket = SupportTicket(
        raised_by_user_id=raised_by_user_id,
        vendor_id=vendor_id,
        subject=subject,
        category=category,
        status="open",
    )
    db.add(ticket)
    await db.flush()
    db.add(
        SupportTicketMessage(
            ticket_id=ticket.id,
            author_user_id=raised_by_user_id,
            author_role=author_role,
            body=body,
        )
    )
    await db.flush()
    return ticket


async def list_my_tickets(db: AsyncSession, user_id: UUID) -> list[SupportTicket]:
    return list(
        await db.scalars(
            select(SupportTicket)
            .where(
                SupportTicket.raised_by_user_id == user_id,
                SupportTicket.deleted_at.is_(None),
            )
            .order_by(SupportTicket.updated_at.desc())
        )
    )


async def list_all_tickets(
    db: AsyncSession, status_filter: str | None = None
) -> list[SupportTicket]:
    stmt = select(SupportTicket).where(SupportTicket.deleted_at.is_(None))
    if status_filter:
        stmt = stmt.where(SupportTicket.status == status_filter)
    stmt = stmt.order_by(SupportTicket.updated_at.desc())
    return list(await db.scalars(stmt))


async def get_ticket(
    db: AsyncSession, ticket_id: UUID
) -> tuple[SupportTicket, list[SupportTicketMessage]]:
    ticket = await db.scalar(
        select(SupportTicket).where(
            SupportTicket.id == ticket_id, SupportTicket.deleted_at.is_(None)
        )
    )
    if ticket is None:
        raise TicketNotFound("Ticket not found")
    messages = list(
        await db.scalars(
            select(SupportTicketMessage)
            .where(SupportTicketMessage.ticket_id == ticket_id)
            .order_by(SupportTicketMessage.created_at)
        )
    )
    return ticket, messages


async def post_reply(
    db: AsyncSession,
    *,
    ticket: SupportTicket,
    author_user_id: UUID,
    author_role: str,
    body: str,
) -> SupportTicketMessage:
    msg = SupportTicketMessage(
        ticket_id=ticket.id,
        author_user_id=author_user_id,
        author_role=author_role,
        body=body,
    )
    db.add(msg)
    # Author-implied state transitions: vendor reply re-opens; admin reply
    # bumps to awaiting_customer unless ticket is already resolved/closed.
    if author_role == "vendor" and ticket.status in ("awaiting_customer", "resolved"):
        ticket.status = "open"
    elif author_role == "admin" and ticket.status in ("open",):
        ticket.status = "awaiting_customer"
    ticket.updated_at = datetime.now(UTC)
    await db.flush()
    return msg


async def set_status(
    db: AsyncSession, ticket: SupportTicket, new_status: str
) -> SupportTicket:
    ticket.status = new_status
    ticket.updated_at = datetime.now(UTC)
    await db.flush()
    return ticket
