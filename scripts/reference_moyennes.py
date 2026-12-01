"""Calcul de référence des moyennes du scénario de démonstration (CLAUDE.md §12).

Usage (depuis backend/) :
    uv run python ../scripts/reference_moyennes.py [chemin/vers/notes_M2GL.xlsx]
"""

from __future__ import annotations

import sys
from pathlib import Path

from agentflow.demo.reference import compute, render

DEFAULT = Path(__file__).resolve().parents[1] / "workspace" / "data" / "notes_M2GL.xlsx"


def main() -> None:
    """Afficher le classement de référence."""
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT
    sys.stdout.write(render(compute(path)) + "\n")


if __name__ == "__main__":
    main()
