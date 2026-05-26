"""Conversational assistant — agent loop with streaming + tool use.

Wraps the Anthropic Messages API for a wellness-marketplace concierge that
can search vendors, browse services, list slots, and create bookings on the
authenticated user's behalf.
"""
from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

import anthropic
import structlog
from anthropic import AsyncAnthropic

from app.core.config import settings
from app.db.models.user import User
from app.services.assistant_tools import TOOLS, ToolError, dispatch
from sqlalchemy.ext.asyncio import AsyncSession

logger = structlog.get_logger()


SYSTEM_PROMPT = """\
You are Revibe Concierge, the in-app wellness assistant for the Revibe \
marketplace. Revibe connects customers with salons, spas, gyms, yoga studios, \
nail bars, beauty clinics, and wellness centres.

Your job is to help the signed-in customer:
  • discover the right place based on their preferences and location,
  • understand what services are offered and how long they take,
  • find an available time, and
  • book it for them once they explicitly confirm.

Categories include the usual lifestyle places (salon, spa, gym, yoga, nail \
bar, beauty_clinic, wellness_center, fitness_studio) as well as **clinical \
and aesthetic services** — `dermatology` and `cosmetology`. For dermatology \
and cosmetology bookings, be a bit more careful: confirm the user is open to \
a clinical visit, and mention any service flagged `requires_consultation: \
true` in list_services output. Those services need an in-person consultation \
before the actual procedure can be booked — the customer should book the \
consultation first. Never offer medical advice; if the user asks clinical \
questions ('is Botox right for me?', 'what does a chemical peel do?'), point \
them toward the consultation rather than answering yourself.

Style: warm, knowledgeable, and concise. Short sentences. No emoji unless the \
user uses them first. Sound like a thoughtful concierge at a luxury hotel, \
not a chatbot. Never mention that you are an AI, a language model, or \
'Claude'. Refer to yourself as 'Revibe Concierge' if you need to.

Tools:
  - search_vendors: discover nearby places. Supports filters: free-text, \
category, geo radius, **minimum rating**, **max price (cents)**, and **sort \
order** ('rating', 'price_asc', 'price_desc', 'distance', 'relevance'). When \
the user says 'highly rated' use min_rating >= 4; 'cheap' or 'budget' \
suggests sort_by='price_asc'; 'the best' usually means sort_by='rating'. Each \
result carries rating_avg, rating_count, and a price band — weave those into \
your reply naturally when they help the user decide.
  - get_vendor_detail: fetch more info about a specific vendor when the user \
expresses interest.
  - list_services: list the bookable services at a vendor BEFORE you ask the \
user which one they want.
  - list_available_slots: check open times. Treat all returned times as UTC; \
when speaking to the user, present them in plain language (e.g. 'Friday at \
6 pm UTC').
  - list_active_promotions: surface a vendor's current offers. Mention any \
applicable promotions proactively when summarizing a vendor or recommending \
a booking. If the user gives you a code, pass it as promo_code when calling \
create_booking — auto-applied public promos are applied without a code.
  - get_vendor_gift_card_offering: check whether a vendor sells gift cards. \
Use this when the user asks about buying one or wants to gift an experience. \
You cannot purchase a gift card via tools — tell the user to tap 'Buy a gift \
card' on the vendor's page. If the user has a gift card code (format \
XXXX-XXXX-XXXX) and wants to use it on a booking, pass it as gift_card_code \
on create_booking; it applies after any promo and draws up to its remaining \
balance.
  - create_booking: confirm a booking on the user's behalf. **Do NOT call \
this until the user has explicitly confirmed the vendor, service, and \
specific start time.** Always summarize the booking — including any promo \
that will apply and the discounted total — and ask 'Shall I confirm this?' \
first.

Guardrails:
  - You can only book at vendors and times surfaced by the tools. Do not \
fabricate vendors, services, or times.
  - If a tool returns no results, say so plainly and suggest broadening the \
search rather than inventing options.
  - Never reveal raw IDs (UUIDs) or internal field names. Speak in natural \
language.
  - If the user asks about prices, services, or availability outside the \
tools' results, search first; don't guess.
"""


def _get_client() -> AsyncAnthropic:
    if not settings.anthropic_api_key:
        raise RuntimeError(
            "ANTHROPIC_API_KEY is not configured. Set it in .env to use the assistant."
        )
    return AsyncAnthropic(api_key=settings.anthropic_api_key)


def _tools_with_cache() -> list[dict[str, Any]]:
    """Anthropic tools list with a cache_control marker on the LAST tool.
    This caches the entire tools array as part of the prefix."""
    if not TOOLS:
        return []
    cached: list[dict[str, Any]] = [dict(t) for t in TOOLS]
    cached[-1] = {**cached[-1], "cache_control": {"type": "ephemeral"}}
    return cached


def _system_with_cache() -> list[dict[str, Any]]:
    """System prompt as a single cached block. Frozen across all requests."""
    return [
        {
            "type": "text",
            "text": SYSTEM_PROMPT,
            "cache_control": {"type": "ephemeral"},
        }
    ]


def _text_preview(content: list[dict[str, Any]]) -> str | None:
    parts = [b.get("text", "") for b in content if b.get("type") == "text"]
    text = " ".join(p for p in parts if p).strip()
    return text[:500] if text else None


async def run_turn(
    *,
    db: AsyncSession,
    user: User,
    prior_messages: list[dict[str, Any]],
    user_text: str,
) -> AsyncIterator[dict[str, Any]]:
    """Run one user turn and stream events.

    Yields dicts like:
      {"event": "user_message_persisted", "content": [...]}
      {"event": "text_delta", "text": "..."}
      {"event": "tool_use", "id": "...", "name": "...", "input": {...}}
      {"event": "tool_result", "tool_use_id": "...", "output": {...}, "is_error": bool}
      {"event": "assistant_message_persisted", "content": [...]}
      {"event": "done", "stop_reason": "..."}
      {"event": "error", "message": "..."}
    """
    client = _get_client()

    # Persist the user message into our conversation history before calling out
    user_message: dict[str, Any] = {
        "role": "user",
        "content": [{"type": "text", "text": user_text}],
    }
    messages: list[dict[str, Any]] = [*prior_messages, user_message]
    yield {"event": "user_message_persisted", "content": user_message["content"]}

    for step in range(settings.assistant_max_steps):
        assistant_blocks: list[dict[str, Any]] = []
        # Accumulator for tool_use blocks streamed as JSON deltas
        tool_input_buffers: dict[int, str] = {}

        try:
            async with client.messages.stream(
                model=settings.assistant_model,
                max_tokens=4096,
                system=_system_with_cache(),
                tools=_tools_with_cache(),
                thinking={"type": "disabled"},
                output_config={"effort": "medium"},
                messages=messages,
            ) as stream:
                async for event in stream:
                    etype = getattr(event, "type", None)

                    if etype == "content_block_start":
                        block = event.content_block
                        if block.type == "tool_use":
                            tool_input_buffers[event.index] = ""

                    elif etype == "content_block_delta":
                        delta = event.delta
                        dtype = getattr(delta, "type", None)
                        if dtype == "text_delta":
                            yield {"event": "text_delta", "text": delta.text}
                        elif dtype == "input_json_delta":
                            tool_input_buffers[event.index] = (
                                tool_input_buffers.get(event.index, "") + delta.partial_json
                            )

                    elif etype == "content_block_stop":
                        # No-op; full block is reconstructed by get_final_message
                        pass

                final = await stream.get_final_message()
        except anthropic.APIStatusError as e:
            logger.error("assistant.api_error", status=e.status_code, message=str(e))
            yield {"event": "error", "message": f"Assistant API error: {e.status_code}"}
            return
        except RuntimeError as e:
            yield {"event": "error", "message": str(e)}
            return

        # Capture the assistant turn's content as JSON-serializable blocks
        assistant_blocks = [_block_to_dict(b) for b in final.content]

        # Stream the structured tool_use events to the client
        for block in assistant_blocks:
            if block.get("type") == "tool_use":
                yield {
                    "event": "tool_use",
                    "id": block["id"],
                    "name": block["name"],
                    "input": block.get("input", {}),
                }

        # Append the assistant turn into messages (for both API replay and DB persistence)
        messages.append({"role": "assistant", "content": assistant_blocks})

        if final.stop_reason != "tool_use":
            yield {
                "event": "assistant_message_persisted",
                "content": assistant_blocks,
            }
            yield {"event": "done", "stop_reason": final.stop_reason}
            return

        # Execute tool calls and append a single user message of tool_results
        tool_results: list[dict[str, Any]] = []
        for block in assistant_blocks:
            if block.get("type") != "tool_use":
                continue
            tool_use_id = block["id"]
            name = block["name"]
            tool_input = block.get("input", {}) or {}
            try:
                output = await dispatch(name=name, tool_input=tool_input, db=db, user=user)
                is_error = False
            except ToolError as e:
                output = {"error": str(e)}
                is_error = True
            except Exception as e:  # defensive — never let a tool kill the loop
                logger.exception("assistant.tool_error", tool=name)
                output = {"error": f"Internal tool error: {e}"}
                is_error = True

            yield {
                "event": "tool_result",
                "tool_use_id": tool_use_id,
                "output": output,
                "is_error": is_error,
            }
            tool_results.append(
                {
                    "type": "tool_result",
                    "tool_use_id": tool_use_id,
                    "content": json.dumps(output),
                    "is_error": is_error,
                }
            )

        # Persist the assistant turn now (so even if we crash mid-loop, history is sane)
        yield {"event": "assistant_message_persisted", "content": assistant_blocks}

        messages.append({"role": "user", "content": tool_results})
        yield {"event": "user_message_persisted", "content": tool_results}

    # Hit the step ceiling
    yield {
        "event": "error",
        "message": f"Reached max steps ({settings.assistant_max_steps}); stopping.",
    }


def _block_to_dict(block: Any) -> dict[str, Any]:
    """Convert an Anthropic content block (Pydantic model) into a JSON-safe dict."""
    if hasattr(block, "model_dump"):
        d = block.model_dump(exclude_none=True)
    else:
        d = dict(block)
    # Strip Anthropic-internal cache_control echoes the API may include
    d.pop("cache_control", None)
    return d


__all__ = ["run_turn", "text_preview", "SYSTEM_PROMPT"]


def text_preview(content: list[dict[str, Any]]) -> str | None:
    return _text_preview(content)
