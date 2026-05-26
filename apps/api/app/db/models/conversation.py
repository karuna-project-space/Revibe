from uuid import UUID

from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Conversation(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "conversations"

    user_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    title: Mapped[str | None] = mapped_column(String(255), nullable=True)


class ConversationMessage(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Single turn in a conversation. ``content`` is a list of Anthropic
    content blocks (text / tool_use / tool_result) serialized to JSONB so we
    can replay the conversation back into ``messages.create`` verbatim."""

    __tablename__ = "conversation_messages"

    conversation_id: Mapped[UUID] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("conversations.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)  # "user" | "assistant"
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[list] = mapped_column(JSONB, nullable=False)
    text_preview: Mapped[str | None] = mapped_column(Text, nullable=True)
