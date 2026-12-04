"""Demo runner details and the ``python -m agentflow.demo`` entry point."""

from __future__ import annotations

import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from openpyxl import Workbook

import agentflow.demo.__main__ as cli
from agentflow.core.config import Settings
from agentflow.demo.reference import compute, render, score
from agentflow.demo.runner import describe, prepare_workspace, run_demo, verify
from agentflow.domain.events import RunEvent
from agentflow.domain.workflow import AgentConfig
from agentflow.llm.fake import FakeToolCallingModel
from tests.conftest import NOTES_XLSX
from tests.e2e.test_demo_scenario import scenario
from tests.integration.helpers import example


def test_reference_values() -> None:
    results = compute(NOTES_XLSX)

    assert len(results) == 25
    awa = next(r for r in results if r.matricule == "ISI-M2GL-001")
    assert str(awa.moyenne) == "11.74"
    assert [r.rang for r in results[:6]] == [1, 2, 3, 4, 4, 6]  # tie shares the rank
    assert score("abs") == score(None) == 0
    assert render(results).splitlines()[1].split()[:2] == ["1", "ISI-M2GL-025"]


def test_verify_reports_missing_file_and_wrong_values(tmp_path: Path) -> None:
    reference = compute(NOTES_XLSX)
    assert verify(tmp_path / "absent.xlsx", reference) == ["absent.xlsx n'a pas été créé."]

    wb = Workbook()
    wb.create_sheet("Vide")
    ws = wb.create_sheet("Classement")
    ws.append(["Matricule", "Moyenne"])
    for r in reference:
        ws.append([r.matricule, float(r.moyenne) + (1 if r.rang == 1 else 0)])
    wb.save(tmp_path / "r.xlsx")

    assert verify(tmp_path / "r.xlsx", reference) == ["ISI-M2GL-025 : attendu 16.59, trouvé 17.59"]


def test_describe_skips_block_lighting() -> None:
    event = RunEvent(run_id="r", seq=1, ts=datetime.now(UTC), event="node_start", node_id="agent")

    assert describe(event) is None
    error = event.model_copy(update={"event": "error", "payload": {"message": "boom"}})
    assert describe(error) == "✗ Erreur : boom"


def test_prepare_workspace_resets_and_copies(tmp_path: Path) -> None:
    ws = tmp_path / "demo"
    (ws / "archives").mkdir(parents=True)

    prepare_workspace(NOTES_XLSX, ws, reset=False)
    assert not (ws / "data").exists()  # previous demo kept as is

    prepare_workspace(NOTES_XLSX, ws, reset=True)
    assert (ws / "data" / "notes_M2GL.xlsx").is_file()
    assert not (ws / "archives").exists()


async def test_invalid_workflow_is_reported(settings: Settings, tmp_path: Path) -> None:
    data = example()
    next(n for n in data["nodes"] if n["id"] == "agent")["data"]["model"] = ""
    path = tmp_path / "wf.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    lines: list[str] = []

    async def never(_a: dict[str, Any]) -> tuple[bool, str | None]:
        raise AssertionError

    no_default = settings.model_copy(update={"llm_model": ""})  # no LLM_MODEL either
    status = await run_demo(
        path, "x", no_default, lambda _c: FakeToolCallingModel(), never, lines.append
    )

    assert status == "invalid"
    assert lines == [
        "Workflow invalide :",
        "  - [agent] MODEL_MISSING : Choisissez un modèle pour l'agent "
        "(ou définissez LLM_MODEL sur le serveur).",
    ]


@pytest.fixture
def cli_env(monkeypatch: pytest.MonkeyPatch, settings: Settings, tmp_path: Path) -> Path:
    demo = tmp_path / "demo"
    monkeypatch.setattr(cli, "get_settings", lambda: settings)
    monkeypatch.setattr(sys, "argv", ["demo", "--workspace", str(demo), "--yes"])
    return demo


def test_main_without_key_exits_2(cli_env: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert cli.main() == 2
    assert "_API_KEY" in capsys.readouterr().out  # whichever provider the example uses


def test_main_runs_and_verifies(
    cli_env: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    responses = scenario(compute(NOTES_XLSX))

    def fake_factory(_settings: Settings) -> Any:
        def build(_cfg: AgentConfig) -> FakeToolCallingModel:
            return FakeToolCallingModel(responses=responses)

        return build

    monkeypatch.setattr(cli, "make_llm_factory", fake_factory)

    assert cli.main() == 0
    out = capsys.readouterr().out
    assert "toutes les moyennes de resultats.xlsx sont exactes ✓" in out
    assert (cli_env / "archives" / "notes_M2GL.xlsx").is_file()
    assert (NOTES_XLSX).is_file()  # the tracked workbook is never touched


async def test_terminal_prompt_parsing(monkeypatch: pytest.MonkeyPatch) -> None:
    action = {"tool": "fs_deplacer", "description": "Déplace", "args": {"source": "a"}}
    answers = iter(["o", "", "pas maintenant"])
    monkeypatch.setattr("builtins.input", lambda _prompt: next(answers))

    assert await cli._ask_terminal(action) == (True, None)
    assert await cli._ask_terminal(action) == (False, None)
    assert await cli._ask_terminal(action) == (False, "pas maintenant")


def test_main_reports_wrong_results(
    cli_env: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def fake_factory(_settings: Settings) -> Any:
        return lambda _cfg: FakeToolCallingModel()  # answers without doing anything

    monkeypatch.setattr(cli, "make_llm_factory", fake_factory)

    assert cli.main() == 0
    assert "1 écart(s)" in capsys.readouterr().out  # resultats.xlsx missing
