"""Shared fixtures: isolated settings and an in-process async API client."""

from __future__ import annotations

import shutil
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI

from agentflow.core.config import Settings
from agentflow.main import create_app

NOTES_XLSX = Path(__file__).resolve().parents[2] / "workspace" / "data" / "notes_M2GL.xlsx"


@pytest.fixture
def workspace(tmp_path: Path) -> Path:
    """A temporary WORKSPACE_DIR holding a copy of ``data/notes_M2GL.xlsx``."""
    root = tmp_path / "workspace"
    (root / "data").mkdir(parents=True)
    shutil.copy(NOTES_XLSX, root / "data" / "notes_M2GL.xlsx")
    return root


@pytest.fixture
def settings(tmp_path: Path, workspace: Path) -> Settings:
    """Settings pointing to a temporary workspace and database, without any API key."""
    return Settings(
        _env_file=None,
        environment="test",
        workspace_dir=workspace,
        database_url=f"sqlite:///{tmp_path / 'test.db'}",
        checkpoint_db=tmp_path / "checkpoints.db",
        google_api_key=None,
        groq_api_key=None,
    )


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    """A fresh application bound to the test settings."""
    return create_app(settings)


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    """Async HTTP client talking to the app in-process (no network)."""
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
