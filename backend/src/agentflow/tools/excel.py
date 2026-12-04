"""Tool01 — Excel workbooks (CLAUDE.md §9), bound to a sandbox.

Reads use ``data_only=True`` (formulas are NOT recomputed by openpyxl, which the result
says). Writes reload with ``data_only=False`` to keep existing formulas and save atomically.
"""

from __future__ import annotations

import json
import re
import zipfile
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, date, datetime, time
from pathlib import Path
from typing import Any, TypeVar

from langchain_core.tools import BaseTool
from openpyxl import Workbook, load_workbook
from openpyxl.utils.cell import range_boundaries
from openpyxl.utils.exceptions import InvalidFileException
from openpyxl.worksheet._read_only import ReadOnlyWorksheet
from openpyxl.worksheet.worksheet import Worksheet
from pydantic import BaseModel, Field

from agentflow.domain.workflow import ExcelConfig
from agentflow.tools.common import ToolInputError, build_tool
from agentflow.tools.sandbox import MAX_FILE_BYTES, Sandbox, SandboxError, atomic_write

MAX_ROWS = 500
"""Maximum number of rows returned to the model by one read."""

MAX_COLS = 50
"""Maximum number of columns returned to the model by one read."""

MAX_CELLS = 5000
"""Maximum number of cells written by one call."""

EXTENSIONS = frozenset({".xlsx"})

_CELL = r"[A-Z]{1,3}[1-9][0-9]{0,6}"
_CELL_RE = re.compile(rf"^{_CELL}$")
_RANGE_RE = re.compile(rf"^{_CELL}(:{_CELL})?$")
_FORBIDDEN_SHEET_CHARS = frozenset("[]:*?/\\")

DATA_ONLY_NOTE = (
    "Valeurs lues avec data_only=True : les formules ne sont pas recalculées "
    "(une formule jamais calculée par Excel apparaît vide). Faites les calculs vous-même."
)
CellValue = str | int | float | None
SheetT = TypeVar("SheetT", Worksheet, ReadOnlyWorksheet)


# ---------------------------------------------------------------------------- schemas


class _FileArgs(BaseModel):
    fichier: str = Field(description="Chemin du classeur .xlsx, relatif au dossier de l'outil.")


class ListSheetsArgs(_FileArgs):
    """Arguments of ``excel_lister_feuilles``."""


class ReadRangeArgs(_FileArgs):
    """Arguments of ``excel_lire_plage``."""

    feuille: str = Field(description="Nom exact de la feuille (voir excel_lister_feuilles).")
    plage: str = Field(description="Plage au format A1:F40, ou une seule cellule (B5).")


class WriteCellsArgs(_FileArgs):
    """Arguments of ``excel_ecrire_cellules``."""

    feuille: str = Field(description="Nom exact de la feuille à modifier.")
    cellules: dict[str, CellValue] = Field(
        description=(
            'Cellules à écrire : {"F1": "Moyenne", "F2": 13.9}. Valeurs calculées uniquement, '
            "les formules (=...) sont refusées. null efface la cellule."
        )
    )


class AddSheetArgs(_FileArgs):
    """Arguments of ``excel_ajouter_feuille``."""

    nom: str = Field(description="Nom de la nouvelle feuille (31 caractères max).")
    en_tetes: list[str] = Field(description="En-têtes de colonnes écrits en ligne 1.")


class CreateWorkbookArgs(_FileArgs):
    """Arguments of ``excel_creer_classeur``."""

    feuilles: dict[str, list[str]] = Field(
        description='Feuilles à créer et leurs en-têtes : {"Classement": ["Rang", "Nom"]}.'
    )


# ---------------------------------------------------------------------------- helpers


def _json(payload: dict[str, Any]) -> str:
    return json.dumps(payload, ensure_ascii=False, default=str)


def _cell_to_json(value: object) -> object:
    if isinstance(value, datetime | date | time):
        return value.isoformat()
    return value


def _check_sheet_name(name: str) -> None:
    if (
        not name.strip()
        or len(name) > 31
        or any(ch in _FORBIDDEN_SHEET_CHARS for ch in name)
        or name.startswith("'")
        or name.endswith("'")
    ):
        raise ToolInputError(
            f"Nom de feuille invalide : « {name} ». 1 à 31 caractères, sans [ ] : * ? / \\."
        )


def _parse_range(plage: str) -> tuple[str, tuple[int, int, int, int]]:
    normalized = plage.strip().upper()
    if not _RANGE_RE.match(normalized):
        raise ToolInputError(f"Plage invalide : « {plage} ». Format attendu : A1:F40 ou B5.")
    min_col, min_row, max_col, max_row = range_boundaries(normalized)
    if min_col is None or min_row is None or max_col is None or max_row is None:
        raise ToolInputError(f"Plage invalide : « {plage} ».")  # pragma: no cover — regex guard
    if min_col > max_col or min_row > max_row:
        raise ToolInputError(
            f"Plage invalide : « {plage} ». Le coin haut-gauche doit précéder le coin bas-droit."
        )
    return normalized, (min_col, min_row, max_col, max_row)


HEADER_SCAN_ROWS = 10


def _header_row(ws: ReadOnlyWorksheet) -> dict[str, Any] | None:
    """First row (among the first 10) with at least two filled cells: the column headers."""
    rows = ws.iter_rows(min_row=1, max_row=HEADER_SCAN_ROWS, values_only=True)  # type: ignore[misc]
    for number, row in enumerate(rows, start=1):
        values = [v for v in row if v not in (None, "")]
        if len(values) >= 2:
            return {"ligne": number, "valeurs": [_cell_to_json(v) for v in values]}
    return None


def _sheet(wb: Workbook, name: str, kind: type[SheetT]) -> SheetT:
    """Return the data sheet ``name`` (``kind`` depends on the read-only mode)."""
    if name not in wb.sheetnames:
        raise ToolInputError(
            f"Feuille inconnue : {name}. Feuilles disponibles : {', '.join(wb.sheetnames)}."
        )
    ws = wb[name]
    if not isinstance(ws, kind):
        raise ToolInputError(f"« {name} » n'est pas une feuille de données.")
    return ws


class _Workbooks:
    """Opens workbooks of one sandbox, converting load failures into model messages."""

    def __init__(self, sandbox: Sandbox) -> None:
        self.sandbox = sandbox

    def _load(self, path: Path, *, read_only: bool) -> Workbook:
        self.sandbox.check_size(path)
        try:
            return load_workbook(path, read_only=read_only, data_only=read_only)
        except (InvalidFileException, zipfile.BadZipFile, KeyError, OSError) as exc:
            raise ToolInputError(
                f"Le fichier {self.sandbox.display(path)} n'est pas un classeur Excel valide."
            ) from exc

    @contextmanager
    def reading(self, fichier: str) -> Iterator[Workbook]:
        """Open for reading (``read_only``, ``data_only``) and always close."""
        wb = self._load(self.sandbox.resolve_file(fichier), read_only=True)
        try:
            yield wb
        finally:
            wb.close()

    def editing(self, fichier: str) -> tuple[Path, Workbook]:
        """Open for editing, keeping formulas (``data_only=False``)."""
        path = self.sandbox.resolve_file(fichier)
        return path, self._load(path, read_only=False)

    def new_path(self, fichier: str) -> Path:
        """Validate the path of a workbook to create."""
        path = self.sandbox.resolve(fichier)
        self.sandbox.check_extension(path)
        if path.exists():
            raise ToolInputError(
                f"Le fichier {fichier.strip()} existe déjà : choisissez un autre nom."
            )
        if not path.parent.is_dir():
            raise ToolInputError(f"Dossier parent introuvable pour {fichier.strip()}.")
        return path

    @staticmethod
    def save(wb: Workbook, path: Path) -> None:
        """Save atomically (temp file + ``os.replace``)."""
        atomic_write(path, wb.save)


# ---------------------------------------------------------------------------- factory


def fabrique_excel(
    node_id: str,
    config: ExcelConfig,
    base: Path,
    *,
    max_file_bytes: int = MAX_FILE_BYTES,
    max_cells: int = MAX_CELLS,
) -> list[BaseTool]:
    """Build the Excel tools of one canvas block, bound to ``base / config.root``.

    Read tools are exposed only if ``allow_read``, write tools only if ``allow_write``.
    """
    books = _Workbooks(Sandbox(base, config.root, EXTENSIONS, max_file_bytes=max_file_bytes))

    def excel_lister_feuilles(fichier: str) -> str:
        with books.reading(fichier) as wb:
            sheets = []
            for name in wb.sheetnames:
                ws = _sheet(wb, name, ReadOnlyWorksheet)
                dims = ws.calculate_dimension(force=True)
                _, _, max_col, max_row = range_boundaries(dims)
                sheets.append(
                    {
                        "nom": name,
                        "dimensions": dims,
                        "lignes": max_row,
                        "colonnes": max_col,
                        "en_tetes": _header_row(ws),
                    }
                )
        return _json({"fichier": fichier, "feuilles": sheets})

    def excel_lire_plage(fichier: str, feuille: str, plage: str) -> str:
        normalized, (min_col, min_row, max_col, max_row) = _parse_range(plage)
        truncated = max_row - min_row + 1 > MAX_ROWS or max_col - min_col + 1 > MAX_COLS
        with books.reading(fichier) as wb:
            ws = _sheet(wb, feuille, ReadOnlyWorksheet)
            rows = [
                [_cell_to_json(v) for v in row]
                for row in ws.iter_rows(  # type: ignore[misc]  # stub types it on Worksheet only
                    min_row=min_row,
                    max_row=min(max_row, min_row + MAX_ROWS - 1),
                    min_col=min_col,
                    max_col=min(max_col, min_col + MAX_COLS - 1),
                    values_only=True,
                )
            ]
        note = DATA_ONLY_NOTE
        if truncated:
            note += (
                f" Résultat tronqué à {MAX_ROWS} lignes et {MAX_COLS} colonnes : lisez la suite."
            )
        return _json(
            {
                "feuille": feuille,
                "plage": normalized,
                "valeurs": rows,
                "lignes": len(rows),
                "tronque": truncated,
                "note": note,
            }
        )

    def excel_ecrire_cellules(fichier: str, feuille: str, cellules: dict[str, CellValue]) -> str:
        if not cellules:
            raise ToolInputError("Aucune cellule à écrire.")
        if len(cellules) > max_cells:
            raise ToolInputError(
                f"Trop de cellules ({len(cellules)}) : maximum {max_cells} par appel."
            )
        normalized: dict[str, CellValue] = {}
        for ref, value in cellules.items():
            key = ref.strip().upper()
            if not _CELL_RE.match(key):
                raise ToolInputError(f"Cellule invalide : « {ref} ». Format attendu : F2.")
            if isinstance(value, str) and value.lstrip().startswith("="):
                raise ToolInputError(
                    f"Formule refusée en {key} : écrivez la valeur calculée, pas une formule."
                )
            normalized[key] = value
        path, wb = books.editing(fichier)
        ws = _sheet(wb, feuille, Worksheet)
        for key, value in normalized.items():
            ws[key] = value
        books.save(wb, path)
        return f"{len(normalized)} cellule(s) écrite(s) dans « {feuille} » de {fichier}."

    def excel_ajouter_feuille(fichier: str, nom: str, en_tetes: list[str]) -> str:
        _check_sheet_name(nom)
        path, wb = books.editing(fichier)
        if nom in wb.sheetnames:
            raise ToolInputError(f"La feuille « {nom} » existe déjà dans {fichier}.")
        ws = wb.create_sheet(nom)
        if en_tetes:
            ws.append(en_tetes)
        books.save(wb, path)
        return f"Feuille « {nom} » ajoutée à {fichier} avec {len(en_tetes)} en-tête(s)."

    def excel_creer_classeur(fichier: str, feuilles: dict[str, list[str]]) -> str:
        if not feuilles:
            raise ToolInputError("Au moins une feuille est nécessaire pour créer un classeur.")
        for name in feuilles:
            _check_sheet_name(name)
        path = books.new_path(fichier)
        wb = Workbook()
        wb.remove(wb.worksheets[0])
        for name, headers in feuilles.items():
            ws = wb.create_sheet(name)
            if headers:
                ws.append(headers)
        books.save(wb, path)
        return f"Classeur créé : {books.sandbox.display(path)} ({', '.join(feuilles)})."

    tools: list[BaseTool] = []
    if config.allow_read:
        tools += [
            _tool(
                excel_lister_feuilles,
                ListSheetsArgs,
                node_id,
                config,
                writes=False,
                description=(
                    "Liste les feuilles d'un classeur .xlsx avec leurs dimensions et leurs "
                    "en-têtes de colonnes. À appeler en premier pour choisir les seules "
                    "feuilles utiles à la question avant de lire."
                ),
            ),
            _tool(
                excel_lire_plage,
                ReadRangeArgs,
                node_id,
                config,
                writes=False,
                description=(
                    f"Lit une plage de cellules (≤ {MAX_ROWS} lignes) et renvoie les valeurs "
                    "en JSON, ligne par ligne."
                ),
            ),
        ]
    if config.allow_write:
        tools += [
            _tool(
                excel_ecrire_cellules,
                WriteCellsArgs,
                node_id,
                config,
                writes=True,
                description="Écrit des valeurs dans des cellules d'une feuille existante.",
            ),
            _tool(
                excel_ajouter_feuille,
                AddSheetArgs,
                node_id,
                config,
                writes=True,
                description="Ajoute une feuille (avec en-têtes) à un classeur existant.",
            ),
            _tool(
                excel_creer_classeur,
                CreateWorkbookArgs,
                node_id,
                config,
                writes=True,
                description="Crée un nouveau classeur .xlsx (refusé s'il existe déjà).",
            ),
        ]
    return tools


def _tool(
    func: Any,
    schema: type[BaseModel],
    node_id: str,
    config: ExcelConfig,
    *,
    writes: bool,
    description: str,
) -> BaseTool:
    return build_tool(
        func,
        name=func.__name__,
        description=description,
        args_schema=schema,
        node_id=node_id,
        writes=writes,
        human_review=config.human_review,
    )


MAX_LISTED_WORKBOOKS = 50


def list_workbooks(root: str, base: Path) -> list[dict[str, Any]]:
    """Workbooks (.xlsx) under ``base / root``: relative name, size and modification date.

    Raises:
        SandboxError: invalid or missing root.
    """
    sandbox = Sandbox(base, root, EXTENSIONS)
    found = []
    for path in sorted(sandbox.root.rglob("*.xlsx")):
        relative = sandbox.display(path)
        if any(part.startswith((".", "~$")) for part in Path(relative).parts):
            continue  # hidden folders, temporary and lock files
        if not path.resolve().is_relative_to(sandbox.root):
            continue  # symlink pointing outside
        stat = path.stat()
        found.append(
            {
                "nom": relative,
                "taille": stat.st_size,
                "modifie": datetime.fromtimestamp(stat.st_mtime, tz=UTC).isoformat(
                    timespec="seconds"
                ),
            }
        )
        if len(found) == MAX_LISTED_WORKBOOKS:
            break
    return found


def excel_context(node_id: str, config: ExcelConfig, base: Path) -> str | None:
    """System-prompt line naming the workbooks this Excel block can reach."""
    try:
        names = [w["nom"] for w in list_workbooks(config.root, base)]
    except SandboxError:
        return None
    listed = ", ".join(names) if names else "aucun pour l'instant"
    return (
        f"Classeurs disponibles pour l'outil Excel « {node_id} » "
        f"(dossier « {config.root} ») : {listed}."
    )
