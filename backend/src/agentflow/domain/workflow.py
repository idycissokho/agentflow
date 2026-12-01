"""Workflow model (CLAUDE.md §5): per-block configurations."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class _Config(BaseModel):
    """Base of every block configuration: unknown fields are refused."""

    model_config = ConfigDict(extra="forbid")


class ExcelConfig(_Config):
    """Configuration of the Tool01 (Excel) block."""

    root: str = Field(default=".", description="Dossier racine, relatif à WORKSPACE_DIR")
    allow_read: bool = True
    allow_write: bool = False
    human_review: bool = True
