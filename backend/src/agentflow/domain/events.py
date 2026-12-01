"""Run events streamed over SSE (CLAUDE.md §7)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

EventType = Literal[
    "run_start",
    "node_start",
    "node_end",
    "tool_call",
    "tool_result",
    "interrupt",
    "message",
    "error",
    "end",
]


class EventDraft(BaseModel):
    """An event before it is numbered and timestamped by the run manager."""

    event: EventType
    node_id: str | None = None
    payload: dict[str, Any] = Field(default_factory=dict)


class RunEvent(EventDraft):
    """A persisted event: ``seq`` is strictly increasing within a run."""

    run_id: str
    seq: int
    ts: datetime
