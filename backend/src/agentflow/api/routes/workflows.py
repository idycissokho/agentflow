"""Workflow routes: CRUD, validation, runs and history."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Header, Query, Response, status

from agentflow.api.deps import RunManagerDep, WorkflowServiceDep
from agentflow.api.schemas import (
    RunCreate,
    RunCreated,
    RunSummary,
    ValidationResult,
    WorkflowSummary,
)
from agentflow.core.errors import BadRequestError
from agentflow.domain.validation import is_valid
from agentflow.domain.workflow import Workflow
from agentflow.persistence.models import RunRow
from agentflow.services.workflow_service import VersionedWorkflow

router = APIRouter(prefix="/workflows", tags=["workflows"])

Limit = Annotated[int, Query(ge=1, le=100)]


def _etag(version: int) -> str:
    return f'"{version}"'


def _parse_if_match(value: str | None) -> int | None:
    if value is None or value.strip() == "*":
        return None
    raw = value.strip().removeprefix("W/").strip('"')
    if not raw.isdigit():
        raise BadRequestError(f"En-tête If-Match invalide : {value}")
    return int(raw)


def _send(response: Response, versioned: VersionedWorkflow) -> Workflow:
    response.headers["ETag"] = _etag(versioned.version)
    return versioned.workflow


def run_summary(row: RunRow) -> RunSummary:
    """Map a run row to its DTO."""
    return RunSummary(
        run_id=row.id,
        workflow_id=row.workflow_id,
        thread_id=row.thread_id,
        status=row.status,
        message=row.message,
        summary=row.summary,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


@router.get("", response_model=list[WorkflowSummary])
def list_workflows(
    service: WorkflowServiceDep,
    response: Response,
    limit: Limit = 20,
    cursor: str | None = None,
) -> list[WorkflowSummary]:
    """List saved workflows (``X-Next-Cursor`` header when more remain)."""
    items = service.summaries(limit, cursor)
    if len(items) == limit:
        response.headers["X-Next-Cursor"] = items[-1].id
    return [WorkflowSummary(**vars(i)) for i in items]


@router.post("", status_code=status.HTTP_201_CREATED, response_model_exclude_none=True)
def create_workflow(body: Workflow, service: WorkflowServiceDep, response: Response) -> Workflow:
    """Create a workflow (``409`` if the id already exists)."""
    saved = service.create(body)
    response.headers["Location"] = f"/workflows/{saved.workflow.id}"
    return _send(response, saved)


@router.get("/{workflow_id}", response_model_exclude_none=True)
def get_workflow(workflow_id: str, service: WorkflowServiceDep, response: Response) -> Workflow:
    """Load a workflow as saved."""
    return _send(response, service.get(workflow_id))


@router.put("/{workflow_id}", response_model_exclude_none=True)
def put_workflow(
    workflow_id: str,
    body: Workflow,
    service: WorkflowServiceDep,
    response: Response,
    if_match: Annotated[str | None, Header()] = None,
) -> Workflow:
    """Replace a workflow; ``If-Match`` enables optimistic concurrency (``409``)."""
    return _send(response, service.replace(workflow_id, body, _parse_if_match(if_match)))


@router.post("/{workflow_id}/validate")
def validate(workflow_id: str, service: WorkflowServiceDep) -> ValidationResult:
    """Semantic validation, issues attached to blocks and edges."""
    issues = service.validate(workflow_id)
    return ValidationResult(valid=is_valid(issues), issues=issues)


@router.post("/{workflow_id}/runs", status_code=status.HTTP_202_ACCEPTED)
async def start_run(
    workflow_id: str,
    body: RunCreate,
    service: WorkflowServiceDep,
    manager: RunManagerDep,
    response: Response,
) -> RunCreated:
    """Start an execution; ``422`` with the issues if the workflow is invalid."""
    wf = service.get(workflow_id).workflow
    row = await manager.start(workflow_id, wf, body.message, body.thread_id)
    response.headers["Location"] = f"/runs/{row.id}"
    return RunCreated(run_id=row.id, thread_id=row.thread_id, events_url=f"/runs/{row.id}/events")


@router.get("/{workflow_id}/runs")
def list_runs(
    workflow_id: str,
    service: WorkflowServiceDep,
    manager: RunManagerDep,
    response: Response,
    limit: Limit = 20,
    cursor: str | None = None,
) -> list[RunSummary]:
    """Execution history of a workflow, most recent first."""
    service.get(workflow_id)  # 404 if unknown
    rows = manager.history(workflow_id, limit, cursor)
    if len(rows) == limit:
        response.headers["X-Next-Cursor"] = rows[-1].id
    return [run_summary(r) for r in rows]
