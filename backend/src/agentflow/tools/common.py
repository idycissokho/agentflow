"""Helpers shared by the tool factories: error conversion and tool construction."""

from __future__ import annotations

import functools
import logging
import threading
from collections.abc import Callable
from typing import ParamSpec

from langchain_core.tools import BaseTool, StructuredTool, ToolException
from pydantic import BaseModel

from agentflow.tools.sandbox import SandboxError

logger = logging.getLogger(__name__)

P = ParamSpec("P")

_TOOL_LOCK = threading.Lock()
"""Serializes tool executions process-wide: two writes on one workbook never interleave."""


class ToolInputError(Exception):
    """An invalid argument given by the model; the message tells it what to fix."""


def guarded(func: Callable[P, str]) -> Callable[P, str]:
    """Turn every failure into a ``ToolException`` carrying a French message.

    With ``handle_tool_error=True`` LangChain returns that message to the model as a
    ``ToolMessage`` with ``status="error"``: a tool error never stops the agent (NF2).
    """

    @functools.wraps(func)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> str:
        try:
            with _TOOL_LOCK:
                return func(*args, **kwargs)
        except (SandboxError, ToolInputError) as exc:
            raise ToolException(str(exc)) from exc
        except Exception as exc:
            logger.exception("tool failure", extra={"tool": func.__name__})
            raise ToolException(
                f"Erreur inattendue ({type(exc).__name__}) pendant l'exécution de l'outil."
            ) from exc

    return wrapper


def build_tool(
    func: Callable[..., str],
    *,
    name: str,
    description: str,
    args_schema: type[BaseModel],
    node_id: str,
    writes: bool,
    human_review: bool,
) -> BaseTool:
    """Wrap ``func`` as a LangChain tool tagged with the canvas block that owns it."""
    return StructuredTool.from_function(
        func=guarded(func),
        name=name,
        description=description,
        args_schema=args_schema,
        metadata={"node_id": node_id, "writes": writes, "human_review": human_review},
        handle_tool_error=True,
    )
