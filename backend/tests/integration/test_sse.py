"""SSE: wire format, order, Last-Event-ID replay, ping and live following."""

from __future__ import annotations

import asyncio

import httpx
from fastapi import FastAPI
from langchain_core.messages import AIMessage

from agentflow.llm.fake import tool_call
from tests.conftest import Script
from tests.integration.helpers import create, manager, parse_sse

WRITE = tool_call(
    "excel_ecrire_cellules",
    {"fichier": "notes_M2GL.xlsx", "feuille": "Infos", "cellules": {"E1": "x"}},
    "w1",
)


async def _finished_run(client: httpx.AsyncClient, app: FastAPI, script: Script) -> str:
    script.responses = [AIMessage(content="Bonjour !")]
    await create(client)
    run_id = str(
        (await client.post("/workflows/wf-notes/runs", json={"message": "x"})).json()["run_id"]
    )
    await manager(app).task_of(run_id)
    return run_id


async def test_stream_of_finished_run(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    run_id = await _finished_run(client, app, script)

    response = await client.get(f"/runs/{run_id}/events")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["cache-control"] == "no-cache"
    events = parse_sse(response.text)
    assert [e["id"] for e in events] == list(range(1, 8))
    assert events[0]["event"] == "run_start"
    assert events[-1]["event"] == "end"
    message = next(e for e in events if e["event"] == "message")
    assert message["data"]["node_id"] == "out"
    assert message["data"]["payload"] == {"content": "Bonjour !", "format": "markdown"}
    assert set(message["data"]) == {"run_id", "seq", "ts", "node_id", "payload"}
    assert message["data"]["ts"].endswith("Z") or "+00:00" in message["data"]["ts"]


async def test_last_event_id_replays_only_missed_events(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    run_id = await _finished_run(client, app, script)

    response = await client.get(f"/runs/{run_id}/events", headers={"Last-Event-ID": "4"})

    assert [e["id"] for e in parse_sse(response.text)] == [5, 6, 7]


async def test_garbage_last_event_id_replays_everything(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    run_id = await _finished_run(client, app, script)

    response = await client.get(f"/runs/{run_id}/events", headers={"Last-Event-ID": "abc"})

    assert parse_sse(response.text)[0]["id"] == 1


async def test_live_subscription_pings_then_follows_resume(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    script.responses = [AIMessage(content="", tool_calls=[WRITE]), AIMessage(content="Fini.")]
    await create(client)
    run_id = (await client.post("/workflows/wf-notes/runs", json={"message": "x"})).json()["run_id"]
    runs = manager(app)
    await runs.task_of(run_id)

    received: list[str] = []

    async def follow() -> None:
        async for chunk in runs.subscribe(run_id):
            received.append(chunk)

    follower = asyncio.create_task(follow())
    while not any(c.startswith(": ping") for c in received):
        await asyncio.sleep(0.01)  # paused on the interrupt: only pings arrive
    assert any("event: interrupt" in c for c in received)

    await runs.decide(run_id, [{"tool_call_id": "w1", "approve": True}])
    await asyncio.wait_for(follower, timeout=5)

    events = parse_sse("".join(received))
    real = [e for e in events if e["event"] != "ping"]
    assert [e["id"] for e in real] == list(range(1, len(real) + 1))
    assert real[-1]["event"] == "end"
    assert real[-1]["data"]["payload"]["status"] == "completed"
