"""End-to-end demo scenario (CLAUDE.md §12) with the scripted fake model.

The script plays what a good model would do: read the 5 subject sheets, write the
averages, create resultats.xlsx with the ranking, archive the old workbook. Every write
must be approved first; the produced files are checked against the reference computation.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI
from langchain_core.messages import AIMessage
from openpyxl import load_workbook

from agentflow.core.config import Settings
from agentflow.demo.reference import StudentResult, compute, read_subjects
from agentflow.demo.runner import DEFAULT_MESSAGE, run_demo, verify
from agentflow.domain.workflow import AgentConfig
from agentflow.llm.fake import FakeToolCallingModel, tool_call
from agentflow.persistence import repositories as repo
from tests.conftest import NOTES_XLSX, Script
from tests.integration.helpers import EXAMPLE, create, manager

NOTES = "notes_M2GL.xlsx"
WRITE_TOOLS = {
    "excel_ecrire_cellules",
    "excel_ajouter_feuille",
    "excel_creer_classeur",
    "fs_creer_dossier",
    "fs_deplacer",
}
SUMMARY = (
    "Moyennes calculées pour 25 étudiants.\n\n"
    "Fichiers :\n- data/notes_M2GL.xlsx : feuille « Moyennes » ajoutée\n"
    "- data/resultats.xlsx : créé (classement)\n"
    "- archives/notes_M2GL.xlsx : ancien classeur déplacé"
)


def _ai(*calls: dict[str, Any], content: str = "") -> AIMessage:
    return AIMessage(content=content, tool_calls=list(calls))


def scenario(reference: list[StudentResult]) -> list[AIMessage]:
    """The model's moves, one AIMessage per turn (several tool calls per batch)."""
    sheets = [s.sheet for s in read_subjects(NOTES_XLSX)]
    by_matricule = sorted(reference, key=lambda r: r.matricule)
    averages: dict[str, Any] = {}
    for i, r in enumerate(by_matricule, start=2):
        averages |= {
            f"A{i}": r.matricule,
            f"B{i}": r.prenom,
            f"C{i}": r.nom,
            f"D{i}": float(r.moyenne),
        }
    ranking: dict[str, Any] = {}
    for i, r in enumerate(reference, start=2):
        ranking |= {
            f"A{i}": r.rang,
            f"B{i}": r.matricule,
            f"C{i}": r.prenom,
            f"D{i}": r.nom,
            f"E{i}": float(r.moyenne),
        }
    return [
        _ai(tool_call("excel_lister_feuilles", {"fichier": NOTES}, "c1")),
        _ai(
            tool_call(
                "excel_lire_plage", {"fichier": NOTES, "feuille": "Infos", "plage": "A1:C9"}, "r0"
            ),
            *[
                tool_call(
                    "excel_lire_plage", {"fichier": NOTES, "feuille": s, "plage": "A1:E26"}, f"r{i}"
                )
                for i, s in enumerate(sheets, start=1)
            ],
        ),
        _ai(
            tool_call(
                "excel_ajouter_feuille",
                {
                    "fichier": NOTES,
                    "nom": "Moyennes",
                    "en_tetes": ["Matricule", "Prénom", "Nom", "Moyenne"],
                },
                "w1",
            ),
            content="J'ajoute une feuille Moyennes.",
        ),
        _ai(
            tool_call(
                "excel_ecrire_cellules",
                {"fichier": NOTES, "feuille": "Moyennes", "cellules": averages},
                "w2",
            )
        ),
        _ai(
            tool_call(
                "excel_creer_classeur",
                {
                    "fichier": "resultats.xlsx",
                    "feuilles": {"Classement": ["Rang", "Matricule", "Prénom", "Nom", "Moyenne"]},
                },
                "w3",
            ),
            tool_call(
                "excel_ecrire_cellules",
                {"fichier": "resultats.xlsx", "feuille": "Classement", "cellules": ranking},
                "w4",
            ),
        ),
        _ai(
            tool_call("fs_creer_dossier", {"dossier": "archives"}, "w5"),
            tool_call(
                "fs_deplacer",
                {"source": "data/notes_M2GL.xlsx", "destination": "archives/notes_M2GL.xlsx"},
                "w6",
            ),
        ),
        _ai(content=SUMMARY),
    ]


async def test_demo_scenario_over_http(
    client: httpx.AsyncClient, app: FastAPI, script: Script, workspace: Path
) -> None:
    reference = compute(NOTES_XLSX)
    script.responses = scenario(reference)
    await create(client)

    started = await client.post("/workflows/wf-notes/runs", json={"message": DEFAULT_MESSAGE})
    run_id = started.json()["run_id"]
    runs = manager(app)
    approved: list[str] = []
    while True:
        await runs.task_of(run_id)
        detail = (await client.get(f"/runs/{run_id}")).json()
        if detail["status"] != "awaiting_decision":
            break
        actions = detail["events"][-1]["payload"]["actions"]
        approved += [a["tool_call_id"] for a in actions]
        response = await client.post(
            f"/runs/{run_id}/decision",
            json={
                "decisions": [{"tool_call_id": a["tool_call_id"], "approve": True} for a in actions]
            },
        )
        assert response.status_code == 202

    # The run completed with a summary listing the files.
    assert detail["status"] == "completed"
    events = detail["events"]
    final = next(e for e in events if e["event"] == "message")["payload"]["content"]
    assert "resultats.xlsx" in final
    assert "archives" in final

    # Validation was asked before EVERY write, and only for writes.
    calls = [e["payload"] for e in events if e["event"] == "tool_call"]
    writes = [c["tool_call_id"] for c in calls if c["tool"] in WRITE_TOOLS]
    assert approved == writes == ["w1", "w2", "w3", "w4", "w5", "w6"]
    assert len([e for e in events if e["event"] == "interrupt"]) == 4  # batches w3+w4, w5+w6
    for write_id in writes:
        interrupt_seq = next(
            e["seq"]
            for e in events
            if e["event"] == "interrupt"
            and write_id in [a["tool_call_id"] for a in e["payload"]["actions"]]
        )
        result_seq = next(
            e["seq"]
            for e in events
            if e["event"] == "tool_result" and e["payload"]["tool_call_id"] == write_id
        )
        assert interrupt_seq < result_seq
    assert all(not e["payload"]["is_error"] for e in events if e["event"] == "tool_result")

    # The 5 subject sheets (and Infos) were read.
    read_sheets = {c["args"]["feuille"] for c in calls if c["tool"] == "excel_lire_plage"}
    assert read_sheets == {"Infos"} | {s.sheet for s in read_subjects(NOTES_XLSX)}

    # resultats.xlsx is correct, in rank order.
    results = workspace / "data" / "resultats.xlsx"
    assert verify(results, reference) == []
    rows = list(load_workbook(results)["Classement"].iter_rows(min_row=2, values_only=True))
    assert [(r[0], r[1]) for r in rows] == [(r.rang, r.matricule) for r in reference]

    # The old workbook was archived, with its new Moyennes sheet.
    assert not (workspace / "data" / NOTES).exists()
    archived = load_workbook(workspace / "archives" / NOTES)
    assert archived.sheetnames[-1] == "Moyennes"
    assert archived["Moyennes"].max_row == 26

    # Every call is in the journal (NF3).
    with runs._sessions() as session:
        journal = repo.list_tool_calls(session, run_id)
    assert len(journal) == len(calls) == 13


async def test_cli_runner_with_auto_approval(settings: Settings, workspace: Path) -> None:
    reference = compute(NOTES_XLSX)
    responses = scenario(reference)
    lines: list[str] = []
    asked: list[str] = []

    async def approve_all(action: dict[str, Any]) -> tuple[bool, str | None]:
        asked.append(action["tool_call_id"])
        return True, None

    def fake_factory(_cfg: AgentConfig) -> FakeToolCallingModel:
        return FakeToolCallingModel(responses=responses)

    status = await run_demo(
        EXAMPLE, DEFAULT_MESSAGE, settings, fake_factory, approve_all, lines.append
    )

    assert status == "completed"
    assert asked == ["w1", "w2", "w3", "w4", "w5", "w6"]
    assert any(line.startswith("▶ Exécution démarrée") for line in lines)
    assert any("⏸ Validation requise pour 2 action(s)" in line for line in lines)
    assert any("💬 Réponse de l'agent" in line for line in lines)
    assert lines[-1].startswith("■ Fin : completed")
    assert verify(workspace / "data" / "resultats.xlsx", reference) == []
