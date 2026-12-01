"""Conditional edges of the agent graph."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Final, Literal, cast

from langchain_core.messages import AIMessage, AnyMessage, ToolCall, ToolMessage
from langgraph.graph import END

from agentflow.compiler.state import AgentState

CALL_MODEL: Final = "call_model"
HUMAN_REVIEW: Final = "human_review"
TOOLS: Final = "tools"
_END = cast(Literal["__end__"], END)


def last_ai_message(messages: Sequence[AnyMessage]) -> AIMessage | None:
    """Return the latest ``AIMessage`` of the conversation."""
    return next((m for m in reversed(messages) if isinstance(m, AIMessage)), None)


def pending_tool_calls(messages: Sequence[AnyMessage]) -> list[ToolCall]:
    """Tool calls of the latest ``AIMessage`` not yet answered by a ``ToolMessage``.

    A call refused in ``human_review`` is answered by a refusal message, so it is
    no longer pending and is never executed.
    """
    ai = last_ai_message(messages)
    if ai is None:
        return []
    position = max(i for i, m in enumerate(messages) if m is ai)
    answered = {m.tool_call_id for m in messages[position + 1 :] if isinstance(m, ToolMessage)}
    return [call for call in ai.tool_calls if call["id"] not in answered]


def route_after_model(state: AgentState) -> Literal["human_review", "__end__"]:
    """Go to review when the model asked for tools, else finish."""
    last = state["messages"][-1]
    if isinstance(last, AIMessage) and last.tool_calls:
        return HUMAN_REVIEW
    return _END


def route_after_review(state: AgentState) -> Literal["tools", "call_model"]:
    """Run the approved calls, or go back to the model if every call was refused."""
    return TOOLS if pending_tool_calls(state["messages"]) else CALL_MODEL
