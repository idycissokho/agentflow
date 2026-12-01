"""FastAPI application factory."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from agentflow.api.routes import health
from agentflow.core.config import Settings, get_settings
from agentflow.core.errors import register_error_handlers
from agentflow.core.logging import configure_logging


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the application: logging, CORS, error handlers and routers."""
    settings = settings or get_settings()
    configure_logging(settings.log_level, settings.secret_values())

    app = FastAPI(title=settings.app_name, version="0.1.0")
    app.state.settings = settings
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Location", "ETag"],
    )
    register_error_handlers(app)
    app.include_router(health.router)
    return app
