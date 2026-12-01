"""Shared fixtures: isolated settings and an in-process async API client."""

from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI

from agentflow.core.config import Settings
from agentflow.main import create_app


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    """Settings pointing to a temporary workspace and database, without any API key."""
    workspace = tmp_path / "workspace"
    workspace.mkdir()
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
