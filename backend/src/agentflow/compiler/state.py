"""Graph state (CLAUDE.md §8).

No ``from __future__ import annotations`` here: LangGraph reads these annotations at
runtime to build the channels (``add_messages`` reducer).
"""

from typing import Annotated, TypedDict

from langchain_core.messages import AnyMessage
from langgraph.graph.message import add_messages


class AgentState(TypedDict):
    """Conversation messages and the number of model calls of the current run."""

    messages: Annotated[list[AnyMessage], add_messages]
    iterations: int
