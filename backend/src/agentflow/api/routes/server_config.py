"""Server-side LLM defaults and the free models the canvas can offer on the agent block."""

from __future__ import annotations

from fastapi import APIRouter, Request
from pydantic import BaseModel

from agentflow.core.config import Settings
from agentflow.domain.workflow import Provider
from agentflow.llm.catalog import ModelCatalog, ModelInfo
from agentflow.llm.factory import available_providers

router = APIRouter(tags=["config"])


class ServerConfig(BaseModel):
    """Defaults applied when an agent block leaves provider or model empty (never any key)."""

    llm_provider: Provider
    llm_model: str
    available_providers: list[Provider]
    models: list[ModelInfo]


@router.get("/config")
async def server_config(request: Request) -> ServerConfig:
    """Return ``LLM_PROVIDER``, ``LLM_MODEL``, providers with credentials and free models."""
    settings: Settings = request.app.state.settings
    catalog: ModelCatalog = request.app.state.model_catalog
    return ServerConfig(
        llm_provider=settings.llm_provider,
        llm_model=settings.llm_model,
        available_providers=sorted(available_providers(settings)),
        models=await catalog.models(),
    )
