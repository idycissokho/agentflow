"""RunManager: starts, streams and resumes agent executions (CLAUDE.md §8).

Each run is driven by an ``asyncio`` task. Every event is persisted, then subscribers
are woken through an ``asyncio.Condition``; SSE clients replay what they missed from the
database (``Last-Event-ID``). Assumed limit: a single server process.
"""

from __future__ import annotations

import asyncio
import contextlib
import functools
import json
import logging
import uuid
from collections.abc import AsyncIterator, Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage
from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.types import Command, StreamMode
from sqlalchemy.orm import Session, sessionmaker

from agentflow.compiler.compiler import CompiledAgent, compile_workflow
from agentflow.compiler.state import AgentState
from agentflow.compiler.translator import EventTranslator
from agentflow.core.errors import ConflictError, NotFoundError
from agentflow.core.logging import mask_secrets
from agentflow.domain.events import EventDraft, EventType, RunEvent
from agentflow.domain.workflow import Workflow
from agentflow.llm.factory import LlmFactory
from agentflow.persistence import repositories as repo
from agentflow.persistence.models import RunRow, utcnow

logger = logging.getLogger(__name__)

FINISHED = frozenset({"completed", "failed", "cancelled"})
SUMMARY_CHARS = 280
STREAM_MODES: list[StreamMode] = ["updates", "custom"]


@dataclass
class _LiveRun:
    """In-memory state of a run handled by this process."""

    run_id: str
    workflow_id: str
    agent: CompiledAgent
    config: RunnableConfig
    seq: int = 0
    condition: asyncio.Condition = field(default_factory=asyncio.Condition)
    task: asyncio.Task[None] | None = None
    calls: dict[str, dict[str, Any]] = field(default_factory=dict)
    last_message: str = ""


def _has_news(live: _LiveRun, sent: int) -> bool:
    return live.seq > sent


def format_sse(event: RunEvent) -> str:
    """Render one event in the SSE wire format of §7."""
    data = event.model_dump(mode="json", exclude={"event"})
    return (
        f"id: {event.seq}\nevent: {event.event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
    )


class RunManager:
    """Owns the live runs of the process."""

    def __init__(
        self,
        sessions: sessionmaker[Session],
        checkpointer: BaseCheckpointSaver[Any],
        llm_factory: LlmFactory,
        workspace_dir: Path,
        *,
        ping_seconds: float = 15,
        secrets: Iterable[str] = (),
        default_model: str = "",
    ) -> None:
        self._sessions = sessions
        self._checkpointer = checkpointer
        self._llm_factory = llm_factory
        self._workspace_dir = workspace_dir
        self._ping_seconds = ping_seconds
        self._default_model = default_model
        self._secrets = tuple(secrets)
        self._live: dict[str, _LiveRun] = {}

    # ------------------------------------------------------------------ commands

    async def start(
        self, workflow_id: str, wf: Workflow, message: str, thread_id: str | None
    ) -> RunRow:
        """Compile ``wf`` and start a run in the background.

        Raises:
            WorkflowInvalidError: the workflow has blocking issues.
            LlmConfigurationError: the model cannot be built (missing key…).
            ConflictError: another run of this conversation is still open.
        """
        agent = compile_workflow(
            wf, self._checkpointer, self._llm_factory, self._workspace_dir, self._default_model
        )
        thread = thread_id if (agent.memory and thread_id) else str(uuid.uuid4())
        run_id = str(uuid.uuid4())
        with self._sessions.begin() as session:
            if repo.active_run_on_thread(session, thread) is not None:
                raise ConflictError(
                    "Une exécution de cette conversation est déjà en cours : "
                    "attendez sa fin ou répondez à la validation en attente."
                )
            row = repo.add_run(session, run_id, workflow_id, thread, message)
        live = _LiveRun(
            run_id=run_id,
            workflow_id=workflow_id,
            agent=agent,
            config={"configurable": {"thread_id": thread}},
        )
        self._live[run_id] = live
        await self._emit(live, EventDraft(event="run_start", payload={"thread_id": thread}))
        payload: AgentState = {"messages": [HumanMessage(message)], "iterations": 0}
        live.task = asyncio.create_task(self._drive(live, payload))
        return row

    async def decide(self, run_id: str, decisions: list[dict[str, Any]]) -> None:
        """Resume a run paused on ``interrupt`` with the user's decisions.

        Raises:
            NotFoundError: unknown run.
            ConflictError: the run is not waiting for a decision.
        """
        row = self.get(run_id)
        live = self._live.get(run_id)
        if row.status != "awaiting_decision" or live is None:
            raise ConflictError(f"L'exécution {run_id} n'attend aucune décision ({row.status}).")
        if live.task is not None and not live.task.done():
            await live.task  # the stream that produced the interrupt is finishing
        self._set_status(run_id, "running")
        live.task = asyncio.create_task(self._drive(live, Command(resume={"decisions": decisions})))

    async def shutdown(self) -> None:
        """Cancel the runs still in progress (server stop)."""
        tasks = [r.task for r in self._live.values() if r.task and not r.task.done()]
        for task in tasks:
            task.cancel()
        for task in tasks:
            with contextlib.suppress(asyncio.CancelledError):
                await task

    # ------------------------------------------------------------------ queries

    def get(self, run_id: str) -> RunRow:
        """Return a run; ``NotFoundError`` if absent."""
        with self._sessions() as session:
            row = repo.get_run(session, run_id)
        if row is None:
            raise NotFoundError(f"Exécution introuvable : {run_id}")
        return row

    def history(self, workflow_id: str, limit: int, cursor: str | None) -> list[RunRow]:
        """Runs of a workflow, most recent first."""
        with self._sessions() as session:
            return repo.list_runs(session, workflow_id, limit, cursor)

    def events(self, run_id: str, after_seq: int = 0) -> list[RunEvent]:
        """Persisted events of a run."""
        with self._sessions() as session:
            return repo.list_events(session, run_id, after_seq)

    async def task_of(self, run_id: str) -> None:
        """Wait for the current task of a live run (used by the CLI and tests)."""
        live = self._live.get(run_id)
        if live is not None and live.task is not None:
            await live.task

    async def follow(self, run_id: str, after_seq: int = 0) -> AsyncIterator[RunEvent | None]:
        """Replay events after ``after_seq``, then follow live; ``None`` marks a ping.

        Stops after the ``end`` event, or when the run is not handled by this process.
        """
        sent = after_seq
        while True:
            for event in self.events(run_id, sent):
                yield event
                sent = event.seq
                if event.event == "end":
                    return
            live = self._live.get(run_id)
            if live is None:
                return  # run handled by a previous process: nothing more will come
            async with live.condition:
                try:
                    await asyncio.wait_for(
                        live.condition.wait_for(functools.partial(_has_news, live, sent)),
                        self._ping_seconds,
                    )
                except TimeoutError:
                    yield None

    async def subscribe(self, run_id: str, last_event_id: int = 0) -> AsyncIterator[str]:
        """SSE stream: replay events after ``last_event_id``, then follow live with pings."""
        async for event in self.follow(run_id, last_event_id):
            yield format_sse(event) if event is not None else ": ping\n\n"

    # ------------------------------------------------------------------ internals

    async def _drive(self, live: _LiveRun, payload: AgentState | Command[Any]) -> None:
        translator = EventTranslator(live.agent)
        self._set_status(live.run_id, "running")
        interrupted = False
        try:
            async for mode, chunk in live.agent.graph.astream(
                payload, live.config, stream_mode=STREAM_MODES
            ):
                for draft in translator.translate(mode, chunk):
                    if draft.event == "interrupt":
                        interrupted = True
                        self._set_status(live.run_id, "awaiting_decision")
                    await self._emit(live, draft)
        except asyncio.CancelledError:
            await self._finish(live, "cancelled", "Exécution annulée (arrêt du serveur).")
            raise
        except Exception as exc:
            logger.exception("run failed", extra={"run_id": live.run_id})
            detail = mask_secrets(f"{type(exc).__name__} : {exc}", self._secrets)[:500]
            await self._emit(
                live,
                EventDraft(
                    event="error",
                    payload={"code": "run_failed", "message": f"L'exécution a échoué. {detail}"},
                ),
            )
            await self._finish(live, "failed", "L'exécution a échoué.")
            return
        if not interrupted:
            summary = live.last_message[:SUMMARY_CHARS] or "Exécution terminée."
            await self._finish(live, "completed", summary)

    async def _finish(self, live: _LiveRun, status: str, summary: str) -> None:
        self._set_status(live.run_id, status, summary)
        await self._emit(
            live, EventDraft(event="end", payload={"status": status, "summary": summary})
        )

    async def _emit(self, live: _LiveRun, draft: EventDraft) -> None:
        """Persist the event (and journal tool calls), then wake the subscribers."""
        event = RunEvent(
            run_id=live.run_id,
            seq=live.seq + 1,
            ts=utcnow(),
            event=draft.event,
            node_id=draft.node_id,
            payload=draft.payload,
        )
        with self._sessions.begin() as session:
            repo.add_event(session, event)
            self._journal(session, live, draft.event, draft.payload)
        if draft.event == "message":
            live.last_message = str(draft.payload.get("content", ""))
        async with live.condition:
            live.seq = event.seq
            live.condition.notify_all()

    @staticmethod
    def _journal(
        session: Session, live: _LiveRun, kind: EventType, payload: dict[str, Any]
    ) -> None:
        if kind == "tool_call":
            live.calls[payload["tool_call_id"]] = payload
        elif kind == "tool_result":
            call = live.calls.get(payload["tool_call_id"], {})
            repo.add_tool_call(
                session,
                workflow_id=live.workflow_id,
                run_id=live.run_id,
                tool_call_id=payload["tool_call_id"],
                tool=str(payload.get("tool")),
                args=call.get("args", {}),
                duration_ms=int(payload.get("duration_ms", 0)),
                result=str(payload.get("result", "")),
                is_error=bool(payload.get("is_error")),
            )

    def _set_status(self, run_id: str, status: str, summary: str | None = None) -> None:
        with self._sessions.begin() as session:
            repo.set_run_status(session, run_id, status, summary)
