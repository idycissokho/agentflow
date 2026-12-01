"""Run routes: SSE stream, decisions, detail."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Header, Response, status
from fastapi.responses import StreamingResponse

from agentflow.api.deps import RunManagerDep
from agentflow.api.routes.workflows import run_summary
from agentflow.api.schemas import DecisionRequest, RunDetail

router = APIRouter(prefix="/runs", tags=["runs"])


@router.get(
    "/{run_id}/events",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/event-stream": {}}}},
)
async def stream_events(
    run_id: str,
    manager: RunManagerDep,
    last_event_id: Annotated[str | None, Header()] = None,
) -> StreamingResponse:
    """Server-Sent Events; ``Last-Event-ID`` replays the missed events first."""
    manager.get(run_id)  # 404 before opening the stream
    after = int(last_event_id) if last_event_id and last_event_id.isdigit() else 0
    return StreamingResponse(
        manager.subscribe(run_id, after),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/{run_id}/decision", status_code=status.HTTP_202_ACCEPTED)
async def decide(run_id: str, body: DecisionRequest, manager: RunManagerDep) -> Response:
    """Approve or refuse the pending writes; ``409`` if nothing is awaited."""
    await manager.decide(run_id, [d.model_dump() for d in body.decisions])
    return Response(status_code=status.HTTP_202_ACCEPTED)


@router.get("/{run_id}")
def get_run(run_id: str, manager: RunManagerDep) -> RunDetail:
    """Status and full event list of a run (replay of a past execution)."""
    row = manager.get(run_id)
    return RunDetail(**run_summary(row).model_dump(), events=manager.events(run_id))
