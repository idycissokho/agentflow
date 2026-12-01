"""Translator edge cases (the nominal flows are covered in test_compiler.py)."""

from __future__ import annotations

from typing import Any
from unittest.mock import MagicMock

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.types import Interrupt

from agentflow.compiler.compiler import CompiledAgent
from agentflow.compiler.translator import MAX_RESULT_CHARS, EventTranslator


def _translator() -> EventTranslator:
    agent = CompiledAgent(
        graph=MagicMock(),
        agent_node_id="agent",
        output_node_id="out",
        output_format="text",
        memory=False,
        tool_index={"fs_lister": "fs"},
    )
    return EventTranslator(agent)


def test_unknown_modes_and_chunks_are_ignored() -> None:
    t = _translator()

    assert t.translate("values", {"messages": []}) == []
    assert t.translate("updates", "not a mapping") == []
    assert t.translate("custom", {"kind": "progress"}) == []
    assert t.translate("custom", "text") == []


def test_custom_signals() -> None:
    events = _translator().translate("custom", {"kind": "node_start", "node_id": "fs"})

    assert [(e.event, e.node_id) for e in events] == [("node_start", "fs")]


def test_updates_without_messages_or_from_other_nodes() -> None:
    t = _translator()
    chunk: dict[str, Any] = {
        "human_review": {},
        "call_model": None,
        "other": {"messages": [AIMessage(content="ignored")]},
        "input": {"messages": [HumanMessage("hi")]},
    }

    assert t.translate("updates", chunk) == []


def test_interrupt_with_non_mapping_value_is_ignored() -> None:
    chunk = {"__interrupt__": (Interrupt(value="raw"), Interrupt(value={"actions": [1]}))}

    events = _translator().translate("updates", chunk)

    assert [(e.event, e.payload) for e in events] == [("interrupt", {"actions": [1]})]


def test_tool_result_is_truncated_and_defaults_duration() -> None:
    message = ToolMessage(content="x" * (MAX_RESULT_CHARS + 10), tool_call_id="c", name="fs_lister")

    (event,) = _translator().translate("updates", {"tools": {"messages": [message]}})

    assert event.node_id == "fs"
    assert len(event.payload["result"]) == MAX_RESULT_CHARS
    assert event.payload["duration_ms"] == 0
    assert event.payload["is_error"] is False


def test_final_message_uses_output_format() -> None:
    events = _translator().translate(
        "updates", {"call_model": {"messages": [AIMessage(content="fin")]}}
    )

    assert events[1].payload == {"content": "fin", "format": "text"}
