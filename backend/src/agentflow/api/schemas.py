"""HTTP DTOs (distinct from ORM rows). The workflow body itself is ``domain.Workflow``."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from agentflow.domain.events import RunEvent
from agentflow.domain.validation import ValidationIssue

RunStatus = str


class WorkflowSummary(BaseModel):
    """Item of ``GET /workflows``."""

    id: str
    name: str
    version: int
    updated_at: datetime


class ValidationResult(BaseModel):
    """Body of ``POST /workflows/{id}/validate``."""

    valid: bool
    issues: list[ValidationIssue]


class RunCreate(BaseModel):
    """Body of ``POST /workflows/{id}/runs``."""

    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=8000)]
    thread_id: str | None = None


class RunCreated(BaseModel):
    """Response of ``POST /workflows/{id}/runs`` (202)."""

    run_id: str
    thread_id: str
    events_url: str


class Decision(BaseModel):
    """Approval or refusal of one tool call."""

    tool_call_id: str
    approve: bool
    comment: str | None = None


class DecisionRequest(BaseModel):
    """Body of ``POST /runs/{id}/decision``."""

    decisions: list[Decision] = Field(min_length=1)


class RunSummary(BaseModel):
    """Item of ``GET /workflows/{id}/runs``."""

    run_id: str
    workflow_id: str
    thread_id: str
    status: RunStatus
    message: str
    summary: str | None
    created_at: datetime
    updated_at: datetime


class RunDetail(RunSummary):
    """Response of ``GET /runs/{id}``: status and every event, to replay a past run."""

    events: list[RunEvent]
