"""Every error must be rendered as RFC 9457 Problem Details."""

from __future__ import annotations

import httpx
import pytest
from fastapi import FastAPI
from pydantic import BaseModel

from agentflow.core.errors import (
    PROBLEM_JSON,
    AppError,
    BadRequestError,
    ConflictError,
    NotFoundError,
    UnprocessableError,
)

PROBLEM_KEYS = {"type", "title", "status", "detail", "instance", "errors"}


class _Body(BaseModel):
    name: str


@pytest.fixture
def app(app: FastAPI) -> FastAPI:
    """The base app plus a few routes that raise each kind of error."""
    errors: dict[str, AppError] = {
        "not-found": NotFoundError("Workflow introuvable : wf-x"),
        "conflict": ConflictError("Version obsolète", errors=[{"expected": 2}]),
        "bad-request": BadRequestError("Corps illisible"),
        "unprocessable": UnprocessableError("Workflow invalide"),
    }

    @app.get("/_raise/{kind}")
    async def raise_kind(kind: str) -> None:
        raise errors[kind]

    @app.get("/_crash")
    async def crash() -> None:
        raise RuntimeError("secret internal detail")

    @app.post("/_echo")
    async def echo(body: _Body) -> _Body:
        return body

    return app


@pytest.mark.parametrize(
    ("kind", "status"),
    [("not-found", 404), ("conflict", 409), ("bad-request", 400), ("unprocessable", 422)],
)
async def test_app_errors_are_problem_details(
    client: httpx.AsyncClient, kind: str, status: int
) -> None:
    response = await client.get(f"/_raise/{kind}")

    assert response.status_code == status
    assert response.headers["content-type"] == PROBLEM_JSON
    body = response.json()
    assert set(body) == PROBLEM_KEYS
    assert body["status"] == status
    assert body["type"].endswith(kind)
    assert body["instance"] == f"/_raise/{kind}"


async def test_conflict_keeps_its_errors(client: httpx.AsyncClient) -> None:
    body = (await client.get("/_raise/conflict")).json()

    assert body["errors"] == [{"expected": 2}]


async def test_unknown_route_is_problem_details(client: httpx.AsyncClient) -> None:
    response = await client.get("/does-not-exist")

    assert response.status_code == 404
    assert response.headers["content-type"] == PROBLEM_JSON
    assert set(response.json()) == PROBLEM_KEYS


async def test_request_validation_is_422_with_errors(client: httpx.AsyncClient) -> None:
    response = await client.post("/_echo", json={"wrong": 1})

    assert response.status_code == 422
    body = response.json()
    assert body["type"].endswith("validation-error")
    assert body["errors"][0]["loc"] == ["body", "name"]


async def test_unhandled_error_hides_internals(client: httpx.AsyncClient) -> None:
    response = await client.get("/_crash")

    assert response.status_code == 500
    assert response.headers["content-type"] == PROBLEM_JSON
    assert "secret internal detail" not in response.text
