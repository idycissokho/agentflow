"""LangGraph stream chunks -> run events (CLAUDE.md §7).

The graph is streamed with ``stream_mode=["updates", "custom"]``:
- ``custom`` chunks are the ``node_start`` / ``node_end`` signals emitted by the nodes;
- ``updates`` chunks carry the new messages and the ``__interrupt__`` key.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from langchain_core.messages import AIMessage, BaseMessage, ToolMessage
from langgraph.types import Interrupt

from agentflow.compiler.compiler import CompiledAgent
from agentflow.compiler.routing import CALL_MODEL
from agentflow.domain.events import EventDraft

MAX_RESULT_CHARS = 4000
"""Tool results are truncated in events (the model still receives the full text)."""


def _text(content: str | list[str | dict[str, Any]]) -> str:
    if isinstance(content, str):
        return content
    parts = [p if isinstance(p, str) else str(p.get("text", "")) for p in content]
    return "".join(parts)


class EventTranslator:
    """Stateless mapping from stream chunks to ``EventDraft`` for one compiled agent."""

    def __init__(self, agent: CompiledAgent) -> None:
        self.agent = agent

    def translate(self, mode: str, chunk: Any) -> list[EventDraft]:
        """Convert one ``(mode, chunk)`` pair of ``graph.astream`` into events."""
        if mode == "custom" and isinstance(chunk, Mapping):
            kind = chunk.get("kind")
            if kind in ("node_start", "node_end"):
                return [EventDraft(event=kind, node_id=chunk.get("node_id"))]
            return []
        if mode != "updates" or not isinstance(chunk, Mapping):
            return []
        events: list[EventDraft] = []
        for node_name, update in chunk.items():
            if node_name == "__interrupt__":
                events += self._interrupts(update)
            elif isinstance(update, Mapping):
                for message in update.get("messages", []):
                    events += self._message(node_name, message)
        return events

    def _interrupts(self, interrupts: Sequence[Interrupt]) -> list[EventDraft]:
        return [
            EventDraft(
                event="interrupt",
                node_id=self.agent.agent_node_id,
                payload={"actions": list(item.value.get("actions", []))},
            )
            for item in interrupts
            if isinstance(item.value, Mapping)
        ]

    def _message(self, node_name: str, message: BaseMessage) -> list[EventDraft]:
        if isinstance(message, ToolMessage):
            result = _text(message.content)
            return [
                EventDraft(
                    event="tool_result",
                    node_id=self._owner(message.name),
                    payload={
                        "tool_call_id": message.tool_call_id,
                        "tool": message.name,
                        "result": result[:MAX_RESULT_CHARS],
                        "duration_ms": message.response_metadata.get("duration_ms", 0),
                        "is_error": message.status == "error",
                    },
                )
            ]
        if not isinstance(message, AIMessage) or node_name != CALL_MODEL:
            return []
        if message.tool_calls:
            return [
                EventDraft(
                    event="tool_call",
                    node_id=self._owner(call["name"]),
                    payload={
                        "tool_call_id": call["id"],
                        "tool": call["name"],
                        "args": call["args"],
                    },
                )
                for call in message.tool_calls
            ]
        out = self.agent.output_node_id
        return [
            EventDraft(event="node_start", node_id=out),
            EventDraft(
                event="message",
                node_id=out,
                payload={"content": _text(message.content), "format": self.agent.output_format},
            ),
            EventDraft(event="node_end", node_id=out),
        ]

    def _owner(self, tool_name: str | None) -> str:
        return self.agent.tool_index.get(tool_name or "", self.agent.agent_node_id)
