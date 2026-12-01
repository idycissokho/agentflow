"""Helpers shared by the API integration tests."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI

from agentflow.services.run_service import RunManager

EXAMPLE = Path(__file__).resolve().parents[3] / "examples" / "wf-notes.json"


def example(**changes: Any) -> dict[str, Any]:
    """The demo workflow JSON, with top-level fields overridden."""
    data: dict[str, Any] = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    data.update(changes)
    return data


def set_node(data: dict[str, Any], node_id: str, **values: Any) -> dict[str, Any]:
    """Update the ``data`` of one node in place and return the workflow."""
    next(n for n in data["nodes"] if n["id"] == node_id)["data"].update(values)
    return data


def manager(app: FastAPI) -> RunManager:
    """The run manager of a started application."""
    run_manager: RunManager = app.state.run_manager
    return run_manager


async def create(client: httpx.AsyncClient, data: dict[str, Any] | None = None) -> str:
    """POST a workflow (the example by default) and return its id."""
    body = data or example()
    response = await client.post("/workflows", json=body)
    assert response.status_code == 201, response.text
    return str(body["id"])


def parse_sse(text: str) -> list[dict[str, Any]]:
    """Parse an SSE body into ``{"id", "event", "data"}`` dicts (comments kept as ``ping``)."""
    events: list[dict[str, Any]] = []
    for block in text.strip().split("\n\n"):
        if block.startswith(":"):
            events.append({"event": "ping"})
            continue
        fields = dict(line.split(": ", 1) for line in block.splitlines())
        events.append(
            {"id": int(fields["id"]), "event": fields["event"], "data": json.loads(fields["data"])}
        )
    return events
