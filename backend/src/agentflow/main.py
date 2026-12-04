"""FastAPI application factory."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from agentflow.api.routes import health, runs, server_config, workflows, workspace
from agentflow.core.config import Settings, get_settings
from agentflow.core.errors import problem_response, register_error_handlers
from agentflow.core.logging import configure_logging
from agentflow.domain.validation import WorkflowInvalidError
from agentflow.llm.catalog import ModelCatalog
from agentflow.llm.factory import (
    LlmConfigurationError,
    LlmFactory,
    available_providers,
    make_llm_factory,
)
from agentflow.persistence import repositories as repo
from agentflow.persistence.db import create_schema, make_engine, make_session_factory
from agentflow.services.run_service import RunManager
from agentflow.services.workflow_service import WorkflowService
from agentflow.services.workspace_service import WorkspaceService


async def _invalid_workflow(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, WorkflowInvalidError)  # noqa: S101 — guaranteed by registration
    return problem_response(
        request,
        status=422,
        code="workflow-invalid",
        title="Workflow invalide",
        detail="Corrigez les problèmes signalés sur les blocs avant de lancer l'agent.",
        errors=[issue.model_dump() for issue in exc.issues],
    )


async def _llm_unavailable(request: Request, exc: Exception) -> JSONResponse:
    return problem_response(
        request,
        status=422,
        code="provider-unavailable",
        title="Modèle indisponible",
        detail=str(exc),
    )


def create_app(settings: Settings | None = None, llm_factory: LlmFactory | None = None) -> FastAPI:
    """Build the application: logging, CORS, error handlers, routers and services.

    ``llm_factory`` replaces the real providers (the fake model in tests).
    """
    settings = settings or get_settings()
    configure_logging(settings.log_level, settings.secret_values())

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = make_engine(settings.database_url)
        create_schema(engine)
        sessions = make_session_factory(engine)
        with sessions.begin() as session:
            repo.mark_unfinished_runs(session, "cancelled")
        async with AsyncExitStack() as stack:
            settings.checkpoint_db.parent.mkdir(parents=True, exist_ok=True)
            checkpointer = await stack.enter_async_context(
                AsyncSqliteSaver.from_conn_string(str(settings.checkpoint_db))
            )
            app.state.workflow_service = WorkflowService(
                sessions,
                settings.workspace_dir,
                available_providers(settings),
                settings.llm_provider,
                settings.llm_model,
            )
            manager = RunManager(
                sessions,
                checkpointer,
                llm_factory or make_llm_factory(settings),
                settings.workspace_dir,
                ping_seconds=settings.sse_ping_seconds,
                secrets=settings.secret_values(),
                default_model=settings.llm_model,
            )
            app.state.run_manager = manager
            try:
                yield
            finally:
                await manager.shutdown()
        engine.dispose()

    app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)
    app.state.settings = settings
    app.state.model_catalog = ModelCatalog(settings)
    app.state.workspace_service = WorkspaceService(settings.workspace_dir)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Location", "ETag", "X-Next-Cursor"],
    )
    register_error_handlers(app)
    app.add_exception_handler(WorkflowInvalidError, _invalid_workflow)
    app.add_exception_handler(LlmConfigurationError, _llm_unavailable)
    app.include_router(health.router)
    app.include_router(server_config.router)
    app.include_router(workflows.router)
    app.include_router(runs.router)
    app.include_router(workspace.router)
    return app
