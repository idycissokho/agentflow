"""Tool factories by block type (Registry pattern).

Adding a tool block = a ``ToolConfig`` subclass + a node model + a factory registered
here + a front-end node component. The compiler does not change.
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

from langchain_core.tools import BaseTool

from agentflow.tools.excel import fabrique_excel
from agentflow.tools.filesystem import fabrique_fs

ToolFactory = Callable[[str, Any, Path], list[BaseTool]]

FABRIQUES: dict[str, ToolFactory] = {
    "excel_tool": fabrique_excel,
    "fs_tool": fabrique_fs,
}
