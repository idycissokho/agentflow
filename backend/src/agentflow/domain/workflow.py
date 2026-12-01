"""Workflow model (CLAUDE.md §5): per-block configurations."""

from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Extension = Annotated[str, StringConstraints(pattern=r"^\.[a-z0-9]+$")]


class _Config(BaseModel):
    """Base of every block configuration: unknown fields are refused."""

    model_config = ConfigDict(extra="forbid")


class ExcelConfig(_Config):
    """Configuration of the Tool01 (Excel) block."""

    root: str = Field(default=".", description="Dossier racine, relatif à WORKSPACE_DIR")
    allow_read: bool = True
    allow_write: bool = False
    human_review: bool = True


class FsConfig(_Config):
    """Configuration of the Tool02 (file system) block."""

    root: str = Field(default=".", description="Dossier racine, relatif à WORKSPACE_DIR")
    extensions: list[Extension] = Field(default_factory=lambda: [".xlsx", ".csv", ".txt"])
    allow_write: bool = False
    allow_delete: bool = False
    human_review: bool = True
