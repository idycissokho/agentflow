"""Catalog of the free models the agent block can pick from.

Providers change their free offer often, so the list is read live from their APIs (only for
providers whose key is configured), filtered to chat models able to call tools, and cached.
Network failures never break the UI: the provider is simply skipped.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import urllib.request
from collections.abc import Callable
from typing import Any

from pydantic import BaseModel

from agentflow.core.config import Settings
from agentflow.domain.workflow import Provider

logger = logging.getLogger(__name__)

CACHE_SECONDS = 600
_NOT_CHAT = ("whisper", "guard", "tts", "orpheus", "embed", "safeguard", "allam")

Fetcher = Callable[[str, dict[str, str]], Any]


class ModelInfo(BaseModel):
    """One selectable model."""

    provider: Provider
    model: str
    label: str
    free: bool = True
    context_length: int | None = None


def http_get_json(url: str, headers: dict[str, str]) -> Any:
    """GET a JSON document (blocking; called in a worker thread)."""
    request = urllib.request.Request(url, headers={"User-Agent": "agentflow", **headers})  # noqa: S310 — fixed https URLs
    with urllib.request.urlopen(request, timeout=10) as response:  # noqa: S310
        return json.load(response)


def _groq_models(data: Any) -> list[ModelInfo]:
    """Groq's free tier: every active chat model (audio, guard and TTS models excluded)."""
    models = []
    for item in data.get("data", []):
        model_id = str(item.get("id", ""))
        if not model_id or not item.get("active", True):
            continue
        if any(word in model_id.lower() for word in _NOT_CHAT):
            continue
        models.append(
            ModelInfo(
                provider="groq",
                model=model_id,
                label=model_id,
                context_length=item.get("context_window"),
            )
        )
    return models


def _openrouter_models(data: Any) -> list[ModelInfo]:
    """OpenRouter: only the ``:free`` variants that support tool calling."""
    models = []
    for item in data.get("data", []):
        model_id = str(item.get("id", ""))
        if not model_id.endswith(":free"):
            continue
        if "tools" not in (item.get("supported_parameters") or []):
            continue
        models.append(
            ModelInfo(
                provider="openrouter",
                model=model_id,
                label=str(item.get("name") or model_id),
                context_length=item.get("context_length"),
            )
        )
    return models


class ModelCatalog:
    """Lists free models per configured provider, with a small in-process cache."""

    def __init__(self, settings: Settings, fetch: Fetcher = http_get_json) -> None:
        self._settings = settings
        self._fetch = fetch
        self._cache: tuple[float, list[ModelInfo]] | None = None

    async def models(self) -> list[ModelInfo]:
        """Free models of every provider that has a key (default model first)."""
        now = time.monotonic()
        if self._cache and now - self._cache[0] < CACHE_SECONDS:
            return self._cache[1]
        models = await asyncio.gather(self._groq(), self._openrouter())
        result = sorted((m for group in models for m in group), key=lambda m: (m.provider, m.model))
        self._cache = (now, result)
        return result

    async def _groq(self) -> list[ModelInfo]:
        key = self._settings.groq_api_key
        if not key or not key.get_secret_value():
            return []
        return await self._load(
            "groq",
            "https://api.groq.com/openai/v1/models",
            {"Authorization": f"Bearer {key.get_secret_value()}"},
            _groq_models,
        )

    async def _openrouter(self) -> list[ModelInfo]:
        key = self._settings.openrouter_api_key
        if not key or not key.get_secret_value():
            return []
        url = f"{self._settings.openrouter_base_url.rstrip('/')}/models"
        return await self._load("openrouter", url, {}, _openrouter_models)

    async def _load(
        self,
        provider: str,
        url: str,
        headers: dict[str, str],
        parse: Callable[[Any], list[ModelInfo]],
    ) -> list[ModelInfo]:
        try:
            return parse(await asyncio.to_thread(self._fetch, url, headers))
        except Exception:
            logger.warning("model catalog unavailable", extra={"provider": provider})
            return []
