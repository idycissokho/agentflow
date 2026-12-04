"""Runs over HTTP: start, interrupt, decision, history, journal, failures."""

from __future__ import annotations

from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from langchain_core.callbacks import CallbackManagerForLLMRun
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatResult
from openpyxl import load_workbook

from agentflow.llm.factory import LlmConfigurationError
from agentflow.llm.fake import FakeToolCallingModel, tool_call
from agentflow.persistence import repositories as repo
from tests.conftest import Script
from tests.integration.helpers import create, example, manager, set_node

NOTES = "notes_M2GL.xlsx"
WRITE = tool_call(
    "excel_ecrire_cellules",
    {"fichier": NOTES, "feuille": "Agents IA", "cellules": {"F1": "Moyenne"}},
    "w1",
)


async def _start(
    client: httpx.AsyncClient, message: str = "Bonjour", **extra: Any
) -> dict[str, Any]:
    response = await client.post("/workflows/wf-notes/runs", json={"message": message, **extra})
    assert response.status_code == 202, response.text
    body: dict[str, Any] = response.json()
    assert response.headers["Location"] == f"/runs/{body['run_id']}"
    return body


async def _settle(app: FastAPI, run_id: str) -> None:
    await manager(app).task_of(run_id)


async def _detail(client: httpx.AsyncClient, run_id: str) -> dict[str, Any]:
    response = await client.get(f"/runs/{run_id}")
    assert response.status_code == 200
    detail: dict[str, Any] = response.json()
    return detail


# ------------------------------------------------------------------ start


async def test_run_completes_with_ordered_events(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    script.responses = [AIMessage(content="Bonjour !")]
    await create(client)

    created = await _start(client)
    await _settle(app, created["run_id"])
    detail = await _detail(client, created["run_id"])

    assert created["events_url"] == f"/runs/{created['run_id']}/events"
    assert detail["status"] == "completed"
    assert detail["summary"] == "Bonjour !"
    events = detail["events"]
    assert [e["seq"] for e in events] == list(range(1, len(events) + 1))
    assert [e["event"] for e in events] == [
        "run_start",
        "node_start",
        "node_end",
        "node_start",
        "message",
        "node_end",
        "end",
    ]
    assert events[0]["payload"] == {"thread_id": created["thread_id"]}
    assert events[-1]["payload"] == {"status": "completed", "summary": "Bonjour !"}


async def test_run_of_unknown_workflow_is_404(client: httpx.AsyncClient) -> None:
    response = await client.post("/workflows/nope/runs", json={"message": "x"})

    assert response.status_code == 404


async def test_empty_message_is_422(client: httpx.AsyncClient) -> None:
    await create(client)

    response = await client.post("/workflows/wf-notes/runs", json={"message": "   "})

    assert response.status_code == 422


async def test_invalid_workflow_run_is_422_with_issues(client: httpx.AsyncClient) -> None:
    await create(client, set_node(example(), "excel", root="inexistant"))

    response = await client.post("/workflows/wf-notes/runs", json={"message": "x"})

    assert response.status_code == 422
    body = response.json()
    assert body["type"].endswith("workflow-invalid")
    assert [(e["node_id"], e["code"]) for e in body["errors"]] == [("excel", "ROOT_NOT_FOUND")]


async def test_missing_provider_key_is_422(client: httpx.AsyncClient, script: Script) -> None:
    script.error = LlmConfigurationError("Aucune clé pour « google » (GOOGLE_API_KEY).")
    await create(client)

    response = await client.post("/workflows/wf-notes/runs", json={"message": "x"})

    assert response.status_code == 422
    assert "GOOGLE_API_KEY" in response.json()["detail"]


# ------------------------------------------------------------------ decisions


async def test_write_waits_for_approval_then_completes(
    client: httpx.AsyncClient, app: FastAPI, script: Script, workspace: Any
) -> None:
    script.responses = [AIMessage(content="", tool_calls=[WRITE]), AIMessage(content="Fait.")]
    await create(client)
    run_id = (await _start(client))["run_id"]
    await _settle(app, run_id)

    paused = await _detail(client, run_id)
    assert paused["status"] == "awaiting_decision"
    assert paused["events"][-1]["event"] == "interrupt"
    assert paused["events"][-1]["payload"]["actions"][0]["tool_call_id"] == "w1"

    response = await client.post(
        f"/runs/{run_id}/decision", json={"decisions": [{"tool_call_id": "w1", "approve": True}]}
    )
    await _settle(app, run_id)

    assert response.status_code == 202
    done = await _detail(client, run_id)
    assert done["status"] == "completed"
    wb = load_workbook(workspace / "data" / NOTES)
    assert wb["Agents IA"]["F1"].value == "Moyenne"
    with manager(app)._sessions() as session:
        journal = repo.list_tool_calls(session, run_id)
    assert [(j.tool, j.args["cellules"], j.is_error) for j in journal] == [
        ("excel_ecrire_cellules", {"F1": "Moyenne"}, False)
    ]
    assert journal[0].workflow_id == "wf-notes"


async def test_refusal_is_journaled(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    script.responses = [AIMessage(content="", tool_calls=[WRITE]), AIMessage(content="ok")]
    await create(client)
    run_id = (await _start(client))["run_id"]
    await _settle(app, run_id)

    await client.post(
        f"/runs/{run_id}/decision",
        json={"decisions": [{"tool_call_id": "w1", "approve": False, "comment": "Non"}]},
    )
    await _settle(app, run_id)

    with manager(app)._sessions() as session:
        (entry,) = repo.list_tool_calls(session, run_id)
    assert entry.is_error is True
    assert "Non" in entry.result


async def test_decision_when_not_waiting_is_409(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    script.responses = [AIMessage(content="fin")]
    await create(client)
    run_id = (await _start(client))["run_id"]
    await _settle(app, run_id)

    response = await client.post(
        f"/runs/{run_id}/decision", json={"decisions": [{"tool_call_id": "x", "approve": True}]}
    )

    assert response.status_code == 409
    assert "n'attend aucune décision" in response.json()["detail"]


async def test_decision_on_unknown_run_is_404(client: httpx.AsyncClient) -> None:
    response = await client.post(
        "/runs/nope/decision", json={"decisions": [{"tool_call_id": "x", "approve": True}]}
    )

    assert response.status_code == 404


async def test_empty_decision_list_is_422(client: httpx.AsyncClient) -> None:
    response = await client.post("/runs/nope/decision", json={"decisions": []})

    assert response.status_code == 422


# ------------------------------------------------------------------ threads and memory


async def test_memory_reuses_thread_and_blocks_concurrent_runs(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    script.responses = [AIMessage(content="", tool_calls=[WRITE])]
    await create(client)
    first = await _start(client)
    await _settle(app, first["run_id"])

    response = await client.post(
        "/workflows/wf-notes/runs", json={"message": "encore", "thread_id": first["thread_id"]}
    )

    assert response.status_code == 409


async def test_memory_keeps_the_conversation(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    fake = FakeToolCallingModel(responses=[AIMessage(content="un"), AIMessage(content="deux")])
    script.model = fake
    await create(client)
    first = await _start(client, "1")
    await _settle(app, first["run_id"])

    second = await _start(client, "2", thread_id=first["thread_id"])
    await _settle(app, second["run_id"])

    assert second["thread_id"] == first["thread_id"]
    assert [m.content for m in fake.calls[1][1:]] == ["1", "un", "2"]


async def test_without_memory_each_run_gets_a_new_thread(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    script.responses = [AIMessage(content="ok")]
    await create(client, set_node(example(), "agent", memory=False))
    first = await _start(client)
    await _settle(app, first["run_id"])

    second = await _start(client, thread_id=first["thread_id"])

    assert second["thread_id"] != first["thread_id"]


# ------------------------------------------------------------------ failures and history


class _Exploding(FakeToolCallingModel):
    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: CallbackManagerForLLMRun | None = None,
        **kwargs: Any,
    ) -> ChatResult:
        raise RuntimeError("quota dépassé, key=AIzaSyA1234567890abcdefghijklmn")


async def test_llm_failure_ends_run_without_leaking_secrets(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    script.model = _Exploding()
    await create(client)
    run_id = (await _start(client))["run_id"]
    await _settle(app, run_id)

    detail = await _detail(client, run_id)

    assert detail["status"] == "failed"
    error = next(e for e in detail["events"] if e["event"] == "error")
    assert error["payload"]["code"] == "run_failed"
    assert "quota dépassé" in error["payload"]["message"]
    assert "AIzaSy" not in error["payload"]["message"]
    assert "Traceback" not in error["payload"]["message"]
    assert detail["events"][-1]["payload"]["status"] == "failed"


async def test_history_lists_runs_most_recent_first(
    client: httpx.AsyncClient, app: FastAPI, script: Script
) -> None:
    script.responses = [AIMessage(content="ok")]
    await create(client)
    ids = []
    for text in ("a", "b", "c"):
        run_id = (await _start(client, text))["run_id"]
        await _settle(app, run_id)
        ids.append(run_id)

    page1 = await client.get("/workflows/wf-notes/runs", params={"limit": 2})
    page2 = await client.get(
        "/workflows/wf-notes/runs",
        params={"limit": 2, "cursor": page1.headers["X-Next-Cursor"]},
    )

    assert [r["message"] for r in page1.json()] == ["c", "b"]
    assert [r["message"] for r in page2.json()] == ["a"]
    assert page1.json()[0]["status"] == "completed"


async def test_history_of_unknown_workflow_is_404(client: httpx.AsyncClient) -> None:
    assert (await client.get("/workflows/nope/runs")).status_code == 404


async def test_get_unknown_run_is_404(client: httpx.AsyncClient) -> None:
    assert (await client.get("/runs/nope")).status_code == 404


@pytest.mark.parametrize("path", ["/runs/nope/events"])
async def test_events_of_unknown_run_is_404(client: httpx.AsyncClient, path: str) -> None:
    response = await client.get(path)

    assert response.status_code == 404
    assert response.headers["content-type"] == "application/problem+json"
