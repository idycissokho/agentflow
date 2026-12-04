"""Command-line demo: run a workflow JSON with the real LLM, validations in the terminal."""

from __future__ import annotations

import json
import shutil
from collections.abc import Awaitable, Callable
from decimal import Decimal
from pathlib import Path
from typing import Any

from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from openpyxl import load_workbook

from agentflow.core.config import Settings
from agentflow.demo.reference import StudentResult
from agentflow.domain.events import RunEvent
from agentflow.domain.validation import WorkflowInvalidError
from agentflow.domain.workflow import Workflow
from agentflow.llm.factory import LlmFactory
from agentflow.persistence import repositories as repo
from agentflow.persistence.db import create_schema, make_engine, make_session_factory
from agentflow.services.run_service import RunManager

DEFAULT_MESSAGE = (
    "Calcule la moyenne de chaque étudiant, ajoute une colonne Moyenne, crée resultats.xlsx "
    "avec le classement, puis range les anciens fichiers dans un dossier archives."
)
NOTES = "notes_M2GL.xlsx"
PREVIEW = 300

Ask = Callable[[dict[str, Any]], Awaitable[tuple[bool, str | None]]]
Write = Callable[[str], None]


def prepare_workspace(source: Path, workspace: Path, *, reset: bool) -> None:
    """Create the demo workspace from a copy of the workbook (never the tracked file)."""
    if reset and workspace.exists():
        shutil.rmtree(workspace)
    target = workspace / "data" / NOTES
    if not target.exists() and not (workspace / "archives").exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(source, target)


def _short(value: object) -> str:
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    return text if len(text) <= PREVIEW else text[:PREVIEW] + " …"


def describe(event: RunEvent) -> str | None:
    """One readable line per meaningful event (block lighting is not shown)."""
    p = event.payload
    match event.event:
        case "run_start":
            return f"▶ Exécution démarrée (conversation {p['thread_id']})"
        case "tool_call":
            return f"→ [{event.node_id}] {p['tool']} {_short(p['args'])}"
        case "tool_result":
            mark = "✗" if p["is_error"] else "✓"
            return f"  {mark} {p['tool']} ({p['duration_ms']} ms) : {_short(p['result'])}"
        case "interrupt":
            return f"⏸ Validation requise pour {len(p['actions'])} action(s)"
        case "message":
            return f"\n💬 Réponse de l'agent :\n{p['content']}\n"
        case "error":
            return f"✗ Erreur : {p['message']}"
        case "end":
            return f"■ Fin : {p['status']} — {p['summary']}"
        case _:
            return None


def verify(results_path: Path, reference: list[StudentResult]) -> list[str]:
    """Compare the ``Matricule`` / ``Moyenne`` columns of ``resultats.xlsx`` to the reference.

    Returns the list of differences (empty when every average is right).
    """
    if not results_path.exists():
        return [f"{results_path.name} n'a pas été créé."]
    expected = {r.matricule: r.moyenne for r in reference}
    found: dict[str, Decimal] = {}
    wb = load_workbook(results_path, read_only=True, data_only=True)
    try:
        for ws in wb.worksheets:
            rows = list(ws.iter_rows(values_only=True))
            if not rows:
                continue
            header = [str(h).strip().lower() if h is not None else "" for h in rows[0]]
            if "matricule" in header and "moyenne" in header:
                col_m, col_avg = header.index("matricule"), header.index("moyenne")
                for row in rows[1:]:
                    if row[col_m] and isinstance(row[col_avg], int | float):
                        found[str(row[col_m])] = Decimal(str(row[col_avg])).quantize(
                            Decimal("0.01")
                        )
                break
    finally:
        wb.close()
    problems = [
        f"{m} : attendu {avg}, trouvé {found.get(m, 'rien')}"
        for m, avg in expected.items()
        if found.get(m) != avg
    ]
    return problems


async def run_demo(
    workflow_path: Path,
    message: str,
    settings: Settings,
    llm_factory: LlmFactory,
    ask: Ask,
    write: Write,
) -> str:
    """Run the workflow in-process and return the final status.

    ``settings.workspace_dir`` must already hold the data (see ``prepare_workspace``).
    """
    wf = Workflow.model_validate_json(workflow_path.read_text(encoding="utf-8"))
    engine = make_engine(settings.database_url)
    create_schema(engine)
    sessions = make_session_factory(engine)
    with sessions.begin() as session:
        row = repo.get_workflow(session, wf.id)
        data = wf.model_dump(mode="json")
        if row is None:
            repo.add_workflow(session, wf.id, wf.name, data)
        else:
            repo.replace_workflow(session, row, wf.name, data)

    status = "failed"
    async with AsyncSqliteSaver.from_conn_string(str(settings.checkpoint_db)) as checkpointer:
        manager = RunManager(
            sessions,
            checkpointer,
            llm_factory,
            settings.workspace_dir,
            ping_seconds=settings.sse_ping_seconds,
            secrets=settings.secret_values(),
            default_model=settings.llm_model,
        )
        try:
            run = await manager.start(wf.id, wf, message, None)
        except WorkflowInvalidError as exc:
            write("Workflow invalide :")
            for issue in exc.issues:
                write(
                    f"  - [{issue.node_id or issue.edge_id or '-'}] {issue.code} : {issue.message}"
                )
            engine.dispose()
            return "invalid"
        async for event in manager.follow(run.id):
            if event is None:
                continue
            line = describe(event)
            if line:
                write(line)
            if event.event == "interrupt":
                decisions = []
                for action in event.payload["actions"]:
                    approve, comment = await ask(action)
                    decisions.append(
                        {
                            "tool_call_id": action["tool_call_id"],
                            "approve": approve,
                            "comment": comment,
                        }
                    )
                await manager.decide(run.id, decisions)
            elif event.event == "end":
                status = str(event.payload["status"])
        await manager.shutdown()
    engine.dispose()
    return status
