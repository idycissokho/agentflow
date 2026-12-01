"""``make demo``: run examples/wf-notes.json with the LLM configured in .env.

Usage (from backend/): ``uv run python -m agentflow.demo [--yes] [--message "..."]``
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path
from typing import Any

from agentflow.core.config import get_settings
from agentflow.core.logging import configure_logging
from agentflow.demo.reference import compute
from agentflow.demo.runner import DEFAULT_MESSAGE, NOTES, prepare_workspace, run_demo, verify
from agentflow.llm.factory import LlmConfigurationError, make_llm_factory

REPO = Path(__file__).resolve().parents[4]


def _write(line: str) -> None:
    sys.stdout.write(line + "\n")
    sys.stdout.flush()


async def _ask_terminal(action: dict[str, Any]) -> tuple[bool, str | None]:
    _write(f"\n  Action : {action['tool']}")
    _write(f"  {action['description']}")
    _write("  Arguments : " + json.dumps(action["args"], ensure_ascii=False)[:1500])
    answer = (await asyncio.to_thread(input, "  Approuver ? [o/N/commentaire] ")).strip()
    if answer.lower() in ("o", "oui", "y", "yes"):
        return True, None
    return False, answer if answer.lower() not in ("", "n", "non", "no") else None


async def _ask_yes(action: dict[str, Any]) -> tuple[bool, str | None]:
    _write(f"  (approuvé automatiquement : {action['tool']})")
    return True, None


def main() -> int:
    """Entry point; returns the process exit code."""
    parser = argparse.ArgumentParser(description="Démo AgentFlow en ligne de commande.")
    parser.add_argument("--workflow", type=Path, default=REPO / "examples" / "wf-notes.json")
    parser.add_argument("--workspace", type=Path, default=REPO / "demo-workspace")
    parser.add_argument("--message", default=DEFAULT_MESSAGE)
    parser.add_argument("--keep", action="store_true", help="ne pas réinitialiser l'espace")
    parser.add_argument("--yes", action="store_true", help="approuver toutes les écritures")
    args = parser.parse_args()

    workspace: Path = args.workspace.resolve()
    source = REPO / "workspace" / "data" / NOTES
    prepare_workspace(source, workspace, reset=not args.keep)
    settings = get_settings().model_copy(
        update={
            "workspace_dir": workspace,
            "database_url": f"sqlite:///{workspace / '.agentflow.db'}",
            "checkpoint_db": workspace / ".checkpoints.db",
            "log_level": "WARNING",
        }
    )
    configure_logging(settings.log_level, settings.secret_values())
    _write(f"Espace de travail de la démo : {workspace}")
    _write(f"Demande : {args.message}\n")
    try:
        status = asyncio.run(
            run_demo(
                args.workflow,
                args.message,
                settings,
                make_llm_factory(settings),
                _ask_yes if args.yes else _ask_terminal,
                _write,
            )
        )
    except LlmConfigurationError as exc:
        _write(f"✗ {exc} Renseignez la clé dans le fichier .env (voir .env.example).")
        return 2

    problems = verify(workspace / "data" / "resultats.xlsx", compute(source))
    if problems:
        _write(f"\nVérification : {len(problems)} écart(s) avec le calcul de référence :")
        for problem in problems[:10]:
            _write(f"  - {problem}")
    else:
        _write("\nVérification : toutes les moyennes de resultats.xlsx sont exactes ✓")
    return 0 if status == "completed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
