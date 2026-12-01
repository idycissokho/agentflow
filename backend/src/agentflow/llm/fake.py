"""A scripted chat model: the whole engine is testable without network (NF4)."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

from langchain_core.callbacks import CallbackManagerForLLMRun
from langchain_core.language_models import BaseChatModel, LanguageModelInput
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langchain_core.runnables import Runnable
from langchain_core.tools import BaseTool
from pydantic import Field, PrivateAttr

FINAL_FALLBACK = "Script terminé."


def tool_call(name: str, args: dict[str, Any], call_id: str) -> dict[str, Any]:
    """Build a tool call for a scripted ``AIMessage``."""
    return {"name": name, "args": args, "id": call_id, "type": "tool_call"}


class FakeToolCallingModel(BaseChatModel):
    """Replays a list of ``AIMessage`` (with or without ``tool_calls``), one per call.

    Once the script is exhausted it answers ``FINAL_FALLBACK`` without tool calls, so a
    graph always terminates. ``calls`` records the messages received at each call, and
    ``bound_tools`` the names given to ``bind_tools``.
    """

    responses: list[AIMessage] = Field(default_factory=list)
    _index: int = PrivateAttr(default=0)
    _calls: list[list[BaseMessage]] = PrivateAttr(default_factory=list)
    _bound: list[str] = PrivateAttr(default_factory=list)

    @property
    def _llm_type(self) -> str:
        return "fake-tool-calling"

    @property
    def calls(self) -> list[list[BaseMessage]]:
        """Messages received by the model, one list per call."""
        return self._calls

    @property
    def bound_tools(self) -> list[str]:
        """Names of the tools bound with ``bind_tools``."""
        return self._bound

    def bind_tools(
        self,
        tools: Sequence[dict[str, Any] | type | Callable[..., Any] | BaseTool],
        *,
        tool_choice: str | None = None,
        **kwargs: Any,
    ) -> Runnable[LanguageModelInput, AIMessage]:
        """Record the tool names and return the model itself (scripts ignore schemas)."""
        self._bound = [t.name if isinstance(t, BaseTool) else str(t) for t in tools]
        return self

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: CallbackManagerForLLMRun | None = None,
        **kwargs: Any,
    ) -> ChatResult:
        self._calls.append(list(messages))
        if self._index < len(self.responses):
            message = self.responses[self._index].model_copy(deep=True)
            self._index += 1
        else:
            message = AIMessage(content=FINAL_FALLBACK)
        return ChatResult(generations=[ChatGeneration(message=message)])
