"""Helpers to call LangChain tools the way ToolNode does."""

from __future__ import annotations

import json
from typing import Any

from langchain_core.messages import ToolMessage
from langchain_core.tools import BaseTool


def by_name(tools: list[BaseTool]) -> dict[str, BaseTool]:
    """Index tools by name."""
    return {t.name: t for t in tools}


def call(tool: BaseTool, **args: Any) -> ToolMessage:
    """Invoke ``tool`` with a tool call, returning the ``ToolMessage`` the model would see."""
    result = tool.invoke({"type": "tool_call", "id": "call-1", "name": tool.name, "args": args})
    assert isinstance(result, ToolMessage)
    return result


def ok(tool: BaseTool, **args: Any) -> str:
    """Invoke ``tool`` and assert success; return the text content."""
    message = call(tool, **args)
    assert message.status == "success", message.content
    assert isinstance(message.content, str)
    return message.content


def ok_json(tool: BaseTool, **args: Any) -> Any:
    """Invoke ``tool``, assert success and decode its JSON content."""
    return json.loads(ok(tool, **args))


def error(tool: BaseTool, **args: Any) -> str:
    """Invoke ``tool`` and assert it returned an error message to the model."""
    message = call(tool, **args)
    assert message.status == "error", message.content
    assert isinstance(message.content, str)
    return message.content
