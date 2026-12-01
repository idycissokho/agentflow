"""Alembic migrations match the ORM; unfinished runs are closed at startup."""

from __future__ import annotations

from pathlib import Path

import httpx
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from fastapi import FastAPI

from agentflow.core.config import Settings
from agentflow.main import create_app
from agentflow.persistence import repositories as repo
from agentflow.persistence.db import create_schema, make_engine, make_session_factory
from agentflow.persistence.models import Base

BACKEND = Path(__file__).resolve().parents[2]


def test_alembic_head_matches_models(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'migrated.db'}"
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    config.set_main_option("sqlalchemy.url", url)

    command.upgrade(config, "head")

    engine = make_engine(url)
    with engine.connect() as connection:
        diff = compare_metadata(MigrationContext.configure(connection), Base.metadata)
    assert diff == []


async def test_unfinished_runs_are_cancelled_at_startup(settings: Settings) -> None:
    engine = make_engine(settings.database_url)
    create_schema(engine)
    sessions = make_session_factory(engine)
    with sessions.begin() as session:
        repo.add_workflow(session, "w", "W", {})
        repo.add_run(session, "r1", "w", "t1", "x")
        repo.set_run_status(session, "r1", "awaiting_decision")

    app: FastAPI = create_app(settings)
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as client:
            run = (await client.get("/runs/r1")).json()
            events = await client.get("/runs/r1/events")

    assert run["status"] == "cancelled"
    assert events.text == ""  # nothing left to stream for a run of a previous process
