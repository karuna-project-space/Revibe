from uuid import UUID

from sqlalchemy import ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class SupportTicket(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A support thread raised by a vendor owner. Admins reply in-thread."""

    __tablename__ = "support_tickets"

    # The user who raised the ticket — typically a vendor_owner, but the
    # schema doesn't constrain it so admins/customers could use the same flow.
    raised_by_user_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    # Optional pointer to the vendor this ticket relates to (helps admin triage).
    vendor_id: Mapped[UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("vendors.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )

    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    # open | awaiting_customer | resolved | closed
    status: Mapped[str] = mapped_column(
        String(32), default="open", server_default="open", index=True, nullable=False
    )


class SupportTicketMessage(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "support_ticket_messages"

    ticket_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("support_tickets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    author_user_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    # "vendor" | "admin" — denormalized for fast rendering in the thread view.
    author_role: Mapped[str] = mapped_column(String(32), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
