"""Free-model catalog: parsing, filtering, cache and network failures (no real network)."""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import SecretStr

from agentflow.core.config import Settings
from agentflow.llm.catalog import ModelCatalog

GROQ = {
    "data": [
        {"id": "openai/gpt-oss-120b", "active": True, "context_window": 131072},
        {"id": "qwen/qwen3.8-27b", "active": True},
        {"id": "whisper-large-v3", "active": True},
        {"id": "meta-llama/llama-prompt-guard-2-22m", "active": True},
        {"id": "old-model", "active": False},
    ]
}
OPENROUTER = {
    "data": [
        {
            "id": "google/gemma-4-31b-it:free",
            "name": "Gemma 4 31B (free)",
            "supported_parameters": ["tools", "temperature"],
            "context_length": 262144,
        },
        {"id": "some/model:free", "supported_parameters": ["temperature"]},
        {"id": "paid/model", "supported_parameters": ["tools"]},
    ]
}


def _settings(**keys: str) -> Settings:
    values: dict[str, Any] = {
        "google_api_key": None,
        "groq_api_key": None,
        "openrouter_api_key": None,
    }
    values |= {k: SecretStr(v) for k, v in keys.items()}
    return Settings(_env_file=None, **values)


class FakeFetch:
    def __init__(self, fail: str | None = None) -> None:
        self.calls: list[str] = []
        self.fail = fail

    def __call__(self, url: str, headers: dict[str, str]) -> Any:
        self.calls.append(url)
        if self.fail and self.fail in url:
            raise OSError("offline")
        if "groq" in url:
            assert headers["Authorization"] == "Bearer g"
            return GROQ
        assert headers == {}
        return OPENROUTER


async def test_lists_free_tool_models_of_configured_providers() -> None:
    catalog = ModelCatalog(_settings(groq_api_key="g", openrouter_api_key="o"), FakeFetch())

    models = await catalog.models()

    assert [(m.provider, m.model) for m in models] == [
        ("groq", "openai/gpt-oss-120b"),
        ("groq", "qwen/qwen3.8-27b"),
        ("openrouter", "google/gemma-4-31b-it:free"),
    ]
    gemma = models[-1]
    assert (gemma.label, gemma.context_length, gemma.free) == ("Gemma 4 31B (free)", 262144, True)


async def test_providers_without_key_are_not_queried() -> None:
    fetch = FakeFetch()

    assert await ModelCatalog(_settings(), fetch).models() == []
    assert fetch.calls == []


async def test_results_are_cached() -> None:
    fetch = FakeFetch()
    catalog = ModelCatalog(_settings(groq_api_key="g"), fetch)

    await catalog.models()
    await catalog.models()

    assert len(fetch.calls) == 1


@pytest.mark.parametrize("offline", ["groq", "openrouter"])
async def test_network_failure_skips_only_that_provider(offline: str) -> None:
    catalog = ModelCatalog(_settings(groq_api_key="g", openrouter_api_key="o"), FakeFetch(offline))

    providers = {m.provider for m in await catalog.models()}

    assert providers == {"groq", "openrouter"} - {offline}
