"""Server-side LLM defaults, shown by the canvas on the agent block."""

from __future__ import annotations

from fastapi import APIRouter, Request
from pydantic import BaseModel

from agentflow.core.config import Settings
from agentflow.domain.workflow import Provider
from agentflow.llm.factory import available_providers

router = APIRouter(tags=["config"])


class ServerConfig(BaseModel):
    """Defaults applied when an agent block leaves provider or model empty (never any key)."""

    llm_provider: Provider
    llm_model: str
    available_providers: list[Provider]


@router.get("/config")
def server_config(request: Request) -> ServerConfig:
    """Return ``LLM_PROVIDER``, ``LLM_MODEL`` and the providers that have credentials."""
    settings: Settings = request.app.state.settings
    return ServerConfig(
        llm_provider=settings.llm_provider,
        llm_model=settings.llm_model,
        available_providers=sorted(available_providers(settings)),
    )
