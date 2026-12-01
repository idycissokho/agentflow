"""Routing helpers and decision parsing."""

from __future__ import annotations

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from agentflow.compiler.nodes import _decisions
from agentflow.compiler.routing import pending_tool_calls, route_after_model


def _call(call_id: str) -> dict[str, object]:
    return {"name": "t", "args": {}, "id": call_id, "type": "tool_call"}


def test_no_ai_message_means_nothing_pending() -> None:
    assert pending_tool_calls([HumanMessage("hi")]) == []


def test_answered_calls_are_not_pending() -> None:
    ai = AIMessage(content="", tool_calls=[_call("a"), _call("b")])
    answered = ToolMessage(content="done", tool_call_id="a")

    assert [c["id"] for c in pending_tool_calls([HumanMessage("x"), ai, answered])] == ["b"]


def test_route_after_model_ends_on_plain_answer() -> None:
    assert route_after_model({"messages": [AIMessage(content="fin")], "iterations": 1}) == "__end__"


def test_malformed_decisions_are_ignored() -> None:
    resume = {
        "decisions": [
            "garbage",
            {"approve": True},
            {"tool_call_id": 3, "approve": True},
            {"tool_call_id": "ok", "approve": "yes", "comment": 5},
            {"tool_call_id": "good", "approve": True, "comment": " fine "},
        ]
    }

    assert _decisions(resume) == {"ok": (False, None), "good": (True, " fine ")}
    assert _decisions({"decisions": "nope"}) == {}
    assert _decisions(None) == {}
