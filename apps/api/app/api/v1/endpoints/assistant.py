"""Conversational assistant endpoints.

`POST /api/v1/assistant/messages` streams the assistant's response over SSE.
Each event on the stream is a single JSON object: `data: {...}\\n\\n`.
"""
from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, DbSession
from app.db.models.conversation import Conversation, ConversationMessage
from app.db.models.user import User
from app.schemas.assistant import (
    AssistantSendIn,
    ConversationMessageOut,
    ConversationOut,
)
from app.services import assistant as assistant_svc

router = APIRouter()


@router.get("/conversations", response_model=list[ConversationOut])
async def list_conversations(user: CurrentUser, db: DbSession) -> list[ConversationOut]:
    items = await db.scalars(
        select(Conversation)
        .where(Conversation.user_id == user.id, Conversation.deleted_at.is_(None))
        .order_by(Conversation.updated_at.desc())
        .limit(50)
    )
    return [ConversationOut.model_validate(c) for c in items]


@router.get(
    "/conversations/{conversation_id}/messages",
    response_model=list[ConversationMessageOut],
)
async def get_conversation_messages(
    conversation_id: UUID, user: CurrentUser, db: DbSession
) -> list[ConversationMessageOut]:
    conv = await _load_conversation(db, conversation_id, user.id)
    if conv is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    rows = await db.scalars(
        select(ConversationMessage)
        .where(
            ConversationMessage.conversation_id == conv.id,
            ConversationMessage.deleted_at.is_(None),
        )
        .order_by(ConversationMessage.seq)
    )
    return [ConversationMessageOut.model_validate(m) for m in rows]


@router.post("/messages")
async def send_message(
    payload: AssistantSendIn, user: CurrentUser, db: DbSession
) -> StreamingResponse:
    return StreamingResponse(
        _stream_assistant_turn(payload=payload, user=user, db=db),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",  # disable proxy buffering
        },
    )


# ---- Helpers ---------------------------------------------------------------------


async def _load_conversation(
    db: AsyncSession, conversation_id: UUID, user_id: UUID
) -> Conversation | None:
    return await db.scalar(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
            Conversation.deleted_at.is_(None),
        )
    )


async def _load_history(
    db: AsyncSession, conversation_id: UUID
) -> list[dict[str, Any]]:
    rows = list(
        await db.scalars(
            select(ConversationMessage)
            .where(
                ConversationMessage.conversation_id == conversation_id,
                ConversationMessage.deleted_at.is_(None),
            )
            .order_by(ConversationMessage.seq)
        )
    )
    return [{"role": r.role, "content": r.content} for r in rows]


async def _next_seq(db: AsyncSession, conversation_id: UUID) -> int:
    current = await db.scalar(
        select(func.max(ConversationMessage.seq)).where(
            ConversationMessage.conversation_id == conversation_id
        )
    )
    return (current or 0) + 1


def _sse(event: dict[str, Any]) -> str:
    return f"data: {json.dumps(event)}\n\n"


async def _stream_assistant_turn(
    *, payload: AssistantSendIn, user: User, db: AsyncSession
) -> AsyncIterator[str]:
    # 1. Resolve or create the conversation
    if payload.conversation_id:
        conv = await _load_conversation(db, payload.conversation_id, user.id)
        if conv is None:
            yield _sse({"event": "error", "message": "Conversation not found"})
            return
        prior = await _load_history(db, conv.id)
    else:
        conv = Conversation(
            user_id=user.id, title=payload.text[:80]
        )
        db.add(conv)
        await db.flush()
        await db.commit()
        prior = []

    yield _sse({"event": "conversation", "conversation_id": str(conv.id)})

    next_seq = await _next_seq(db, conv.id)

    # 2. Drive the assistant; persist `*_persisted` events as they emit
    async for event in assistant_svc.run_turn(
        db=db, user=user, prior_messages=prior, user_text=payload.text
    ):
        kind = event["event"]

        if kind == "user_message_persisted":
            db.add(
                ConversationMessage(
                    conversation_id=conv.id,
                    role="user",
                    seq=next_seq,
                    content=event["content"],
                    text_preview=assistant_svc.text_preview(event["content"]),
                )
            )
            await db.commit()
            next_seq += 1
            continue  # internal — don't forward to client

        if kind == "assistant_message_persisted":
            db.add(
                ConversationMessage(
                    conversation_id=conv.id,
                    role="assistant",
                    seq=next_seq,
                    content=event["content"],
                    text_preview=assistant_svc.text_preview(event["content"]),
                )
            )
            await db.commit()
            next_seq += 1
            continue  # internal

        yield _sse(event)
