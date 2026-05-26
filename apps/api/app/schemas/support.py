from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

SupportCategory = Literal[
    "bookings",
    "payments",
    "profile",
    "promotions",
    "gift_cards",
    "technical",
    "other",
]
SupportStatus = Literal["open", "awaiting_customer", "resolved", "closed"]


class SupportTicketCreateIn(BaseModel):
    subject: Annotated[str, Field(min_length=2, max_length=255)]
    category: SupportCategory
    body: Annotated[str, Field(min_length=2, max_length=4000)]


class SupportTicketReplyIn(BaseModel):
    body: Annotated[str, Field(min_length=2, max_length=4000)]


class SupportTicketStatusIn(BaseModel):
    status: SupportStatus


class SupportTicketMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    ticket_id: UUID
    author_user_id: UUID
    author_role: str
    body: str
    created_at: datetime


class SupportTicketOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    raised_by_user_id: UUID
    vendor_id: UUID | None
    subject: str
    category: str
    status: str
    created_at: datetime
    updated_at: datetime


class SupportTicketDetailOut(SupportTicketOut):
    messages: list[SupportTicketMessageOut]
