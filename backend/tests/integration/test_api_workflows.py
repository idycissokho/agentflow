"""Workflow CRUD, optimistic concurrency, validation and Problem Details."""

from __future__ import annotations

import httpx

from agentflow.core.errors import PROBLEM_JSON
from tests.integration.helpers import create, example, set_node


async def test_create_returns_201_location_and_etag(client: httpx.AsyncClient) -> None:
    body = example()

    response = await client.post("/workflows", json=body)

    assert response.status_code == 201
    assert response.headers["Location"] == "/workflows/wf-notes"
    assert response.headers["ETag"] == '"1"'
    assert response.json()["edges"][1]["targetHandle"] == "tools"


async def test_saved_workflow_reloads_identically(client: httpx.AsyncClient) -> None:
    body = example(viewport={"x": 10, "y": -5, "zoom": 0.8})
    await create(client, body)

    loaded = (await client.get("/workflows/wf-notes")).json()

    assert loaded == {**body, "schema_version": 1}


async def test_create_duplicate_is_409(client: httpx.AsyncClient) -> None:
    await create(client)

    response = await client.post("/workflows", json=example())

    assert response.status_code == 409
    assert response.headers["content-type"] == PROBLEM_JSON


async def test_create_invalid_body_is_422_problem(client: httpx.AsyncClient) -> None:
    body = set_node(example(), "agent", temperature=9)

    response = await client.post("/workflows", json=body)

    assert response.status_code == 422
    assert response.headers["content-type"] == PROBLEM_JSON
    assert any("temperature" in e["loc"] for e in response.json()["errors"])


async def test_get_unknown_is_404(client: httpx.AsyncClient) -> None:
    response = await client.get("/workflows/nope")

    assert response.status_code == 404
    assert response.json()["detail"] == "Workflow introuvable : nope"


async def test_list_is_paginated(client: httpx.AsyncClient) -> None:
    for wf_id in ("a", "b", "c"):
        await create(client, example(id=wf_id, name=wf_id.upper()))

    first = await client.get("/workflows", params={"limit": 2})
    second = await client.get(
        "/workflows", params={"limit": 2, "cursor": first.headers["X-Next-Cursor"]}
    )

    assert [w["id"] for w in first.json()] == ["a", "b"]
    assert [w["id"] for w in second.json()] == ["c"]
    assert "X-Next-Cursor" not in second.headers
    assert set(first.json()[0]) == {"id", "name", "version", "updated_at"}


async def test_put_replaces_and_bumps_version(client: httpx.AsyncClient) -> None:
    await create(client)

    response = await client.put(
        "/workflows/wf-notes", json=example(name="Renommé"), headers={"If-Match": '"1"'}
    )

    assert response.status_code == 200
    assert response.headers["ETag"] == '"2"'
    assert (await client.get("/workflows/wf-notes")).json()["name"] == "Renommé"


async def test_put_is_idempotent(client: httpx.AsyncClient) -> None:
    await create(client)

    first = await client.put("/workflows/wf-notes", json=example(name="X"))
    second = await client.put("/workflows/wf-notes", json=example(name="X"))

    assert first.headers["ETag"] == second.headers["ETag"] == '"2"'


async def test_put_with_stale_version_is_409(client: httpx.AsyncClient) -> None:
    await create(client)
    await client.put("/workflows/wf-notes", json=example(name="v2"))

    response = await client.put(
        "/workflows/wf-notes", json=example(name="v3"), headers={"If-Match": 'W/"1"'}
    )

    assert response.status_code == 409
    assert response.json()["errors"] == [{"expected_version": 2}]


async def test_put_with_wildcard_if_match_is_accepted(client: httpx.AsyncClient) -> None:
    await create(client)

    response = await client.put("/workflows/wf-notes", json=example(), headers={"If-Match": "*"})

    assert response.status_code == 200


async def test_put_bad_if_match_is_400(client: httpx.AsyncClient) -> None:
    await create(client)

    response = await client.put("/workflows/wf-notes", json=example(), headers={"If-Match": "abc"})

    assert response.status_code == 400


async def test_put_id_mismatch_is_400(client: httpx.AsyncClient) -> None:
    await create(client)

    response = await client.put("/workflows/wf-notes", json=example(id="other"))

    assert response.status_code == 400


async def test_put_unknown_is_404(client: httpx.AsyncClient) -> None:
    response = await client.put("/workflows/wf-notes", json=example())

    assert response.status_code == 404


async def test_validate_valid_workflow_reports_missing_key_warning(
    client: httpx.AsyncClient,
) -> None:
    await create(client)

    body = (await client.post("/workflows/wf-notes/validate")).json()

    assert body["valid"] is True
    assert [(i["node_id"], i["code"], i["severity"]) for i in body["issues"]] == [
        ("agent", "PROVIDER_UNAVAILABLE", "warning")
    ]


async def test_validate_reports_issues_per_block(client: httpx.AsyncClient) -> None:
    data = set_node(example(), "fs", root="inexistant")
    set_node(data, "excel", allow_read=False, allow_write=False)
    await create(client, data)

    body = (await client.post("/workflows/wf-notes/validate")).json()

    assert body["valid"] is False
    codes = {(i["node_id"], i["code"]) for i in body["issues"]}
    assert {("fs", "ROOT_NOT_FOUND"), ("excel", "NO_PERMISSION")} <= codes


async def test_validate_unknown_is_404(client: httpx.AsyncClient) -> None:
    assert (await client.post("/workflows/nope/validate")).status_code == 404
