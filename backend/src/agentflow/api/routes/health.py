"""Liveness probe."""

from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["health"])


class HealthStatus(BaseModel):
    """Response body of ``GET /health``."""

    status: str


@router.get("/health", response_model=HealthStatus)
async def health() -> HealthStatus:
    """Return ``{"status": "ok"}`` while the process is alive."""
    return HealthStatus(status="ok")
