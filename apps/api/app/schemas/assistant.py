from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class AssistantSendIn(BaseModel):
    conversation_id: UUID | None = None
    text: Annotated[str, Field(min_length=1, max_length=4000)]


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str | None
    created_at: datetime
    updated_at: datetime


class ConversationMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    role: str
    seq: int
    content: list[dict[str, Any]]
    text_preview: str | None
    created_at: datetime
