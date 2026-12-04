"""Workflow model (CLAUDE.md §5): the JSON drawn on the canvas.

Pure domain module: depends only on Pydantic and the standard library.
"""

from __future__ import annotations

import re
from pathlib import PurePosixPath, PureWindowsPath
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

Provider = Literal["google", "groq", "ollama", "openrouter"]
Extension = Annotated[str, StringConstraints(pattern=r"^\.[a-z0-9]+$")]
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=64)]

_WORKFLOW_ID = r"^[A-Za-z0-9_-]{1,64}$"


# ---------------------------------------------------------------------------- configs


class _Config(BaseModel):
    """Base of every block configuration: unknown fields are refused."""

    model_config = ConfigDict(extra="forbid")


class InputConfig(_Config):
    """Configuration of the input block."""

    welcome_message: str = ""


class OutputConfig(_Config):
    """Configuration of the output block."""

    format: Literal["markdown", "text"] = "markdown"


class AgentConfig(_Config):
    """Configuration of the agent block.

    ``model`` may be empty so that a draft can be saved; ``validate_workflow`` then
    reports ``MODEL_MISSING`` on the block (F4).
    """

    provider: Provider | None = None
    model: str = ""
    temperature: float = Field(default=0, ge=0, le=2)
    system_prompt: str = ""
    max_iterations: int = Field(default=50, ge=1, le=50)
    memory: bool = True

    def resolved_provider(self, default: Provider) -> Provider:
        """Return the explicit provider, else infer it from the model name, else ``default``."""
        if self.provider is not None:
            return self.provider
        name = self.model.strip().lower()
        if name.startswith("gemini"):
            return "google"
        if name.endswith(":free"):  # OpenRouter's free variants
            return "openrouter"
        if ":" in name:  # Ollama tags look like "llama3.2:3b"
            return "ollama"
        return default


class ToolConfig(_Config):
    """Base of every tool block: a sandbox root and the human-review switch.

    ``root`` is relative to ``WORKSPACE_DIR``: absolute paths and ``..`` are refused here,
    existence and symlink escapes are checked by ``validate_workflow``.
    """

    root: str = Field(default=".", description="Dossier racine, relatif à WORKSPACE_DIR")
    human_review: bool = True

    @field_validator("root")
    @classmethod
    def _relative_root(cls, value: str) -> str:
        root = value.strip() or "."
        if (
            "\x00" in root
            or PurePosixPath(root).is_absolute()
            or PureWindowsPath(root).drive
            or root.startswith("\\")
            or ".." in re.split(r"[\\/]", root)
        ):
            raise ValueError("le dossier racine doit être relatif à WORKSPACE_DIR, sans « .. »")
        return root

    def has_operation(self) -> bool:
        """Tell whether at least one operation is allowed (else ``NO_PERMISSION``)."""
        return True


class ExcelConfig(ToolConfig):
    """Configuration of the Tool01 (Excel) block."""

    allow_read: bool = True
    allow_write: bool = False

    def has_operation(self) -> bool:
        """Excel needs reading or writing to be allowed."""
        return self.allow_read or self.allow_write


class FsConfig(ToolConfig):
    """Configuration of the Tool02 (file system) block (listing and reading always allowed)."""

    extensions: list[Extension] = Field(default_factory=lambda: [".xlsx", ".csv", ".txt"])
    allow_write: bool = False
    allow_delete: bool = False


# ---------------------------------------------------------------------------- nodes


class Position(BaseModel):
    """Canvas coordinates of a node."""

    x: float
    y: float


class _Node(BaseModel):
    """Common envelope; extra React Flow fields (``measured``, ``selected``…) are ignored."""

    model_config = ConfigDict(extra="ignore")

    id: Identifier
    position: Position = Field(default_factory=lambda: Position(x=0, y=0))


class InputNode(_Node):
    """Entry block: the user's message."""

    type: Literal["input"]
    data: InputConfig = Field(default_factory=InputConfig)


class AgentNode(_Node):
    """The agent: model, prompt, iteration limit."""

    type: Literal["agent"]
    data: AgentConfig = Field(default_factory=AgentConfig)


class ExcelToolNode(_Node):
    """Tool01 block."""

    type: Literal["excel_tool"]
    data: ExcelConfig = Field(default_factory=ExcelConfig)


class FsToolNode(_Node):
    """Tool02 block."""

    type: Literal["fs_tool"]
    data: FsConfig = Field(default_factory=FsConfig)


class OutputNode(_Node):
    """Exit block: the final answer."""

    type: Literal["output"]
    data: OutputConfig = Field(default_factory=OutputConfig)


Node = Annotated[
    InputNode | AgentNode | ExcelToolNode | FsToolNode | OutputNode,
    Field(discriminator="type"),
]
ToolNode = ExcelToolNode | FsToolNode


# ---------------------------------------------------------------------------- edges


class Edge(BaseModel):
    """A connection; handle names keep React Flow's camelCase on the wire."""

    model_config = ConfigDict(extra="ignore", populate_by_name=True, serialize_by_alias=True)

    id: Identifier
    source: str
    target: str
    source_handle: str | None = Field(default=None, alias="sourceHandle")
    target_handle: str | None = Field(default=None, alias="targetHandle")


class Viewport(BaseModel):
    """Canvas viewport restored on load."""

    x: float = 0
    y: float = 0
    zoom: float = Field(default=1, gt=0)


# ---------------------------------------------------------------------------- workflow


class Workflow(BaseModel):
    """A complete workflow as saved by the canvas."""

    model_config = ConfigDict(extra="forbid")

    schema_version: Literal[1] = 1
    id: Annotated[str, StringConstraints(pattern=_WORKFLOW_ID)]
    name: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    nodes: list[Node] = Field(default_factory=list)
    edges: list[Edge] = Field(default_factory=list)
    viewport: Viewport | None = None

    @model_validator(mode="after")
    def _unique_ids(self) -> Workflow:
        node_ids, edge_ids = [n.id for n in self.nodes], [e.id for e in self.edges]
        for kind, ids in (("nœud", node_ids), ("arête", edge_ids)):
            duplicates = sorted({i for i in ids if ids.count(i) > 1})
            if duplicates:
                raise ValueError(f"identifiant de {kind} en double : {', '.join(duplicates)}")
        return self

    def node(self, node_id: str) -> Node | None:
        """Return the node with this id, if any."""
        return next((n for n in self.nodes if n.id == node_id), None)
