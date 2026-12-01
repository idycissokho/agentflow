"""Deterministic computation of the demo averages (CLAUDE.md §12).

LLMs make arithmetic mistakes: this module gives the exact values used to check the
agent's output and to script the end-to-end test.

Rules (``Infos`` sheet): module mark = 40 % CC + 60 % exam; ``ABS`` = 0; general average =
coefficient-weighted mean of the module marks, rounded half-up to 2 decimals.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from openpyxl import load_workbook

CC_WEIGHT = Decimal("0.4")
EXAM_WEIGHT = Decimal("0.6")
CENT = Decimal("0.01")


@dataclass(frozen=True)
class Subject:
    """A subject, its coefficient and its sheet."""

    name: str
    coefficient: int
    sheet: str


@dataclass(frozen=True)
class StudentResult:
    """Module marks, general average and rank of one student."""

    matricule: str
    prenom: str
    nom: str
    notes: dict[str, Decimal]
    moyenne: Decimal
    rang: int


def score(value: object) -> Decimal:
    """A mark as ``Decimal``; ``ABS`` or empty counts as 0."""
    if value is None or str(value).strip().upper() in ("", "ABS"):
        return Decimal(0)
    return Decimal(str(value))


def module_note(cc: object, exam: object) -> Decimal:
    """Module mark = 0.4 x CC + 0.6 x exam (unrounded)."""
    return CC_WEIGHT * score(cc) + EXAM_WEIGHT * score(exam)


def read_subjects(path: Path) -> list[Subject]:
    """Read the subject table of the ``Infos`` sheet (header ``Matière``)."""
    wb = load_workbook(path, read_only=True, data_only=True)
    try:
        rows = list(wb["Infos"].iter_rows(values_only=True))
    finally:
        wb.close()
    start = next(i for i, row in enumerate(rows) if row and row[0] == "Matière") + 1
    subjects = []
    for name, coefficient, sheet, *_ in rows[start:]:
        if not name:
            break
        subjects.append(Subject(str(name), int(str(coefficient)), str(sheet)))
    return subjects


def compute(path: Path) -> list[StudentResult]:
    """Compute every student's results, ordered by rank (ties share a rank)."""
    subjects = read_subjects(path)
    wb = load_workbook(path, read_only=True, data_only=True)
    identity: dict[str, tuple[str, str]] = {}
    notes: dict[str, dict[str, Decimal]] = {}
    try:
        for subject in subjects:
            for row in wb[subject.sheet].iter_rows(min_row=2, values_only=True):
                matricule, prenom, nom, cc, exam = row[:5]
                if not matricule:
                    continue
                identity[str(matricule)] = (str(prenom), str(nom))
                notes.setdefault(str(matricule), {})[subject.name] = module_note(cc, exam)
    finally:
        wb.close()

    total = sum(s.coefficient for s in subjects)
    averages = {
        m: (
            sum((per[s.name] * s.coefficient for s in subjects if s.name in per), Decimal(0))
            / Decimal(total)
        ).quantize(CENT, rounding=ROUND_HALF_UP)
        for m, per in notes.items()
    }
    ordered = sorted(averages, key=lambda m: (-averages[m], m))
    results: list[StudentResult] = []
    for position, matricule in enumerate(ordered, start=1):
        rank = position
        if results and results[-1].moyenne == averages[matricule]:
            rank = results[-1].rang
        prenom, nom = identity[matricule]
        results.append(
            StudentResult(matricule, prenom, nom, notes[matricule], averages[matricule], rank)
        )
    return results


def render(results: list[StudentResult]) -> str:
    """Plain-text ranking table."""
    lines = [f"{'Rang':>4}  {'Matricule':<14} {'Prénom':<12} {'Nom':<12} {'Moyenne':>7}"]
    lines += [
        f"{r.rang:>4}  {r.matricule:<14} {r.prenom:<12} {r.nom:<12} {r.moyenne:>7}" for r in results
    ]
    return "\n".join(lines)
