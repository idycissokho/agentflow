"""Tests of the liveness probe and the OpenAPI exposure."""

from __future__ import annotations

import httpx


async def test_health_returns_ok(client: httpx.AsyncClient) -> None:
    response = await client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_openapi_is_exposed(client: httpx.AsyncClient) -> None:
    response = await client.get("/openapi.json")

    assert response.status_code == 200
    assert "/health" in response.json()["paths"]


async def test_docs_page_is_served(client: httpx.AsyncClient) -> None:
    response = await client.get("/docs")

    assert response.status_code == 200


async def test_server_config_exposes_defaults_but_no_key(client: httpx.AsyncClient) -> None:
    response = await client.get("/config")

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"llm_provider", "llm_model", "available_providers", "models"}
    assert body["available_providers"] == ["ollama"]
    assert body["models"] == []  # no key in tests: no provider is queried (no network)
