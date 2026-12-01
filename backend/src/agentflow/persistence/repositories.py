"""Data access. Every function takes an open ``Session``; callers own the transaction."""

from __future__ import annotations

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from agentflow.domain.events import RunEvent
from agentflow.persistence.models import RunEventRow, RunRow, ToolCallRow, WorkflowRow, utcnow

MAX_JOURNAL_RESULT = 2000


# ---------------------------------------------------------------------------- workflows


def get_workflow(session: Session, workflow_id: str) -> WorkflowRow | None:
    """Return the workflow row, if any."""
    return session.get(WorkflowRow, workflow_id)


def list_workflows(session: Session, limit: int, cursor: str | None) -> list[WorkflowRow]:
    """Workflows ordered by id, starting after ``cursor``."""
    query = select(WorkflowRow).order_by(WorkflowRow.id).limit(limit)
    if cursor:
        query = query.where(WorkflowRow.id > cursor)
    return list(session.scalars(query))


def add_workflow(
    session: Session, workflow_id: str, name: str, data: dict[str, Any]
) -> WorkflowRow:
    """Insert a new workflow at version 1."""
    row = WorkflowRow(id=workflow_id, name=name, version=1, data=data)
    session.add(row)
    session.flush()
    return row


def replace_workflow(session: Session, row: WorkflowRow, name: str, data: dict[str, Any]) -> None:
    """Replace the content and bump the version."""
    row.name, row.data = name, data
    row.version += 1
    row.updated_at = utcnow()


# ---------------------------------------------------------------------------- runs


def add_run(
    session: Session, run_id: str, workflow_id: str, thread_id: str, message: str
) -> RunRow:
    """Insert a pending run."""
    row = RunRow(
        id=run_id, workflow_id=workflow_id, thread_id=thread_id, status="pending", message=message
    )
    session.add(row)
    session.flush()
    return row


def get_run(session: Session, run_id: str) -> RunRow | None:
    """Return the run row, if any."""
    return session.get(RunRow, run_id)


def list_runs(session: Session, workflow_id: str, limit: int, cursor: str | None) -> list[RunRow]:
    """Runs of a workflow, most recent first; ``cursor`` is the id of the last run seen."""
    query = (
        select(RunRow)
        .where(RunRow.workflow_id == workflow_id)
        .order_by(RunRow.created_at.desc(), RunRow.id.desc())
        .limit(limit)
    )
    if cursor and (last := session.get(RunRow, cursor)) is not None:
        query = query.where(
            (RunRow.created_at < last.created_at)
            | ((RunRow.created_at == last.created_at) & (RunRow.id < last.id))
        )
    return list(session.scalars(query))


def set_run_status(session: Session, run_id: str, status: str, summary: str | None = None) -> None:
    """Update the status (and optionally the summary) of a run."""
    row = session.get(RunRow, run_id)
    if row is not None:
        row.status = status
        row.updated_at = utcnow()
        if summary is not None:
            row.summary = summary


def active_run_on_thread(session: Session, thread_id: str) -> RunRow | None:
    """A run of this thread that is not finished, if any."""
    query = select(RunRow).where(
        RunRow.thread_id == thread_id,
        RunRow.status.in_(("pending", "running", "awaiting_decision")),
    )
    return session.scalars(query).first()


def mark_unfinished_runs(session: Session, status: str) -> int:
    """Close the runs left open by a previous process (single-process limit)."""
    rows = session.scalars(
        select(RunRow).where(RunRow.status.in_(("pending", "running", "awaiting_decision")))
    ).all()
    for row in rows:
        row.status, row.updated_at = status, utcnow()
    return len(rows)


# ---------------------------------------------------------------------------- events


def add_event(session: Session, event: RunEvent) -> None:
    """Persist an event."""
    session.add(
        RunEventRow(
            run_id=event.run_id,
            seq=event.seq,
            ts=event.ts,
            event=event.event,
            node_id=event.node_id,
            payload=event.payload,
        )
    )


def list_events(session: Session, run_id: str, after_seq: int = 0) -> list[RunEvent]:
    """Events of a run with ``seq > after_seq``, in order."""
    rows = session.scalars(
        select(RunEventRow)
        .where(RunEventRow.run_id == run_id, RunEventRow.seq > after_seq)
        .order_by(RunEventRow.seq)
    )
    return [
        RunEvent.model_validate(
            {
                "run_id": r.run_id,
                "seq": r.seq,
                "ts": r.ts,
                "event": r.event,
                "node_id": r.node_id,
                "payload": r.payload,
            }
        )
        for r in rows
    ]


def last_seq(session: Session, run_id: str) -> int:
    """Highest ``seq`` of a run (0 if none)."""
    value = session.scalar(select(func.max(RunEventRow.seq)).where(RunEventRow.run_id == run_id))
    return value or 0


# ---------------------------------------------------------------------------- journal


def add_tool_call(
    session: Session,
    *,
    workflow_id: str,
    run_id: str,
    tool_call_id: str,
    tool: str,
    args: dict[str, Any],
    duration_ms: int,
    result: str,
    is_error: bool,
) -> None:
    """Journal one tool call (result truncated)."""
    session.add(
        ToolCallRow(
            workflow_id=workflow_id,
            run_id=run_id,
            tool_call_id=tool_call_id,
            tool=tool,
            args=args,
            duration_ms=duration_ms,
            result=result[:MAX_JOURNAL_RESULT],
            is_error=is_error,
        )
    )


def list_tool_calls(session: Session, run_id: str) -> list[ToolCallRow]:
    """Journal entries of a run, in order."""
    return list(
        session.scalars(
            select(ToolCallRow).where(ToolCallRow.run_id == run_id).order_by(ToolCallRow.id)
        )
    )
