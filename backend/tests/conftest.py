"""Shared fixtures: isolated settings and an in-process async API client."""

from __future__ import annotations

import shutil
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage

from agentflow.core.config import Settings
from agentflow.domain.workflow import AgentConfig
from agentflow.llm.fake import FakeToolCallingModel
from agentflow.main import create_app

SERVER_MODEL = "test-model"
"""Server default model (LLM_MODEL): the demo workflow leaves the agent's model empty."""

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
        openrouter_api_key=None,
        sse_ping_seconds=0.05,
        llm_model=SERVER_MODEL,
    )


class Script:
    """Scripted answers of the fake model used by the application under test."""

    def __init__(self) -> None:
        self.responses: list[AIMessage] = []
        self.model: BaseChatModel | None = None
        self.error: Exception | None = None

    def factory(self, _cfg: AgentConfig) -> BaseChatModel:
        """LLM factory injected into ``create_app``: a fresh fake on each compilation."""
        if self.error is not None:
            raise self.error
        return self.model or FakeToolCallingModel(responses=list(self.responses))


@pytest.fixture
def script() -> Script:
    """Set ``script.responses`` (or ``script.model``) before starting a run."""
    return Script()


@pytest.fixture
def app(settings: Settings, script: Script) -> FastAPI:
    """A fresh application bound to the test settings and the scripted model."""
    return create_app(settings, llm_factory=script.factory)


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    """Async HTTP client talking to the app in-process (no network), lifespan included."""
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://test") as c,
    ):
        yield c
