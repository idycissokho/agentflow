"""Tool01 (Excel) tests on a copy of notes_M2GL.xlsx."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from langchain_core.tools import BaseTool
from openpyxl import Workbook, load_workbook
from openpyxl.worksheet.worksheet import Worksheet

from agentflow.domain.workflow import ExcelConfig
from agentflow.tools.common import ToolInputError
from agentflow.tools.excel import MAX_ROWS, _sheet, fabrique_excel
from agentflow.tools.sandbox import SandboxError
from tests.unit.tools.helpers import by_name, error, ok, ok_json

NOTES = "notes_M2GL.xlsx"
READ_TOOLS = {"excel_lister_feuilles", "excel_lire_plage"}
WRITE_TOOLS = {"excel_ecrire_cellules", "excel_ajouter_feuille", "excel_creer_classeur"}


def _tools(workspace: Path, **config: Any) -> dict[str, BaseTool]:
    cfg = ExcelConfig(**{"root": "data", "allow_write": True, **config})
    return by_name(fabrique_excel("excel", cfg, workspace))


@pytest.fixture
def tools(workspace: Path) -> dict[str, BaseTool]:
    return _tools(workspace)


@pytest.fixture
def data(workspace: Path) -> Path:
    return workspace / "data"


# ------------------------------------------------------------------ factory


def test_all_tools_exposed_with_read_and_write(tools: dict[str, BaseTool]) -> None:
    assert set(tools) == READ_TOOLS | WRITE_TOOLS


def test_write_tools_absent_without_allow_write(workspace: Path) -> None:
    assert set(_tools(workspace, allow_write=False)) == READ_TOOLS


def test_read_tools_absent_without_allow_read(workspace: Path) -> None:
    assert set(_tools(workspace, allow_read=False)) == WRITE_TOOLS


def test_no_tool_without_any_permission(workspace: Path) -> None:
    assert _tools(workspace, allow_read=False, allow_write=False) == {}


def test_metadata_tags_node_and_writes(tools: dict[str, BaseTool]) -> None:
    for name, tool in tools.items():
        assert tool.metadata == {
            "node_id": "excel",
            "writes": name in WRITE_TOOLS,
            "human_review": True,
        }


def test_human_review_flag_is_propagated(workspace: Path) -> None:
    tools = _tools(workspace, human_review=False)

    assert all(t.metadata and t.metadata["human_review"] is False for t in tools.values())


def test_args_are_described_in_french(tools: dict[str, BaseTool]) -> None:
    schema = tools["excel_lire_plage"].args
    assert set(schema) == {"fichier", "feuille", "plage"}
    assert all(field.get("description") for field in schema.values())
    assert tools["excel_lire_plage"].description


def test_invalid_root_fails_at_factory_time(workspace: Path) -> None:
    # Pydantic already refuses this root; the sandbox is the second line of defence.
    with pytest.raises(SandboxError):
        fabrique_excel("excel", ExcelConfig.model_construct(root="../.."), workspace)


# ------------------------------------------------------------------ excel_lister_feuilles


def test_list_sheets(tools: dict[str, BaseTool]) -> None:
    sheets = ok_json(tools["excel_lister_feuilles"], fichier=NOTES)["feuilles"]

    assert [s["nom"] for s in sheets] == [
        "Infos",
        "Agents IA",
        "Génie logiciel avancé",
        "Architecture logicielle",
        "Bases de données avancées",
        "Gestion de projet",
    ]
    agents = sheets[1]
    assert agents["dimensions"] == "A1:E26"
    assert (agents["lignes"], agents["colonnes"]) == (26, 5)
    assert agents["en_tetes"] == {
        "ligne": 1,
        "valeurs": ["Matricule", "Prénom", "Nom", "CC (/20)", "Examen (/20)"],
    }
    # Infos starts with a title: the header row is the first one with several cells.
    assert sheets[0]["en_tetes"] == {"ligne": 4, "valeurs": ["Matière", "Coefficient", "Feuille"]}


def test_list_sheets_without_header_row(tools: dict[str, BaseTool], data: Path) -> None:
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "Seule"
    ws["A1"] = "une seule cellule"
    wb.save(data / "single.xlsx")

    sheets = ok_json(tools["excel_lister_feuilles"], fichier="single.xlsx")["feuilles"]

    assert sheets[0]["en_tetes"] is None


@pytest.mark.parametrize(
    ("fichier", "message"),
    [
        ("absent.xlsx", "Fichier introuvable"),
        ("../secret.xlsx", "hors du dossier autorisé"),
        ("/etc/passwd", "absolu interdit"),
        ("notes.csv", "Extension non autorisée"),
    ],
)
def test_list_sheets_errors(tools: dict[str, BaseTool], fichier: str, message: str) -> None:
    assert message in error(tools["excel_lister_feuilles"], fichier=fichier)


def test_corrupted_workbook_is_reported(tools: dict[str, BaseTool], data: Path) -> None:
    (data / "broken.xlsx").write_bytes(b"not a zip")

    assert "pas un classeur Excel valide" in error(
        tools["excel_lister_feuilles"], fichier="broken.xlsx"
    )


def test_too_big_workbook_is_refused(workspace: Path, data: Path) -> None:
    tools = by_name(
        fabrique_excel("excel", ExcelConfig(root="data"), workspace, max_file_bytes=1000)
    )

    assert "trop volumineux" in error(tools["excel_lister_feuilles"], fichier=NOTES)


# ------------------------------------------------------------------ excel_lire_plage


def test_read_range(tools: dict[str, BaseTool]) -> None:
    result = ok_json(tools["excel_lire_plage"], fichier=NOTES, feuille="Agents IA", plage="A1:E3")

    assert result["valeurs"] == [
        ["Matricule", "Prénom", "Nom", "CC (/20)", "Examen (/20)"],
        ["ISI-M2GL-001", "Awa", "Diop", 13, 14.5],
        ["ISI-M2GL-002", "Moussa", "Ndiaye", 9.5, 10],
    ]
    assert result["lignes"] == 3
    assert result["tronque"] is False
    assert "data_only" in result["note"]


def test_read_full_sheet_keeps_abs_marker(tools: dict[str, BaseTool]) -> None:
    rows = ok_json(tools["excel_lire_plage"], fichier=NOTES, feuille="Agents IA", plage="A1:E26")[
        "valeurs"
    ]

    assert len(rows) == 26
    assert rows[23][4] == "ABS"


def test_read_single_cell_and_lowercase(tools: dict[str, BaseTool]) -> None:
    result = ok_json(tools["excel_lire_plage"], fichier=NOTES, feuille="Infos", plage="b5")

    assert result["valeurs"] == [[3]]
    assert result["plage"] == "B5"


def test_read_is_truncated_to_max_rows(tools: dict[str, BaseTool], data: Path) -> None:
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "Big"
    for i in range(1, MAX_ROWS + 51):
        ws.cell(row=i, column=1, value=i)
    wb.save(data / "big.xlsx")

    result = ok_json(tools["excel_lire_plage"], fichier="big.xlsx", feuille="Big", plage="A1:A600")

    assert result["lignes"] == MAX_ROWS
    assert result["tronque"] is True
    assert "500" in result["note"]


def test_read_formulas_are_not_computed(tools: dict[str, BaseTool], data: Path) -> None:
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "F"
    ws["A1"], ws["A2"] = 2, "=A1*2"
    wb.save(data / "formula.xlsx")

    result = ok_json(tools["excel_lire_plage"], fichier="formula.xlsx", feuille="F", plage="A1:A2")

    assert result["valeurs"] == [[2], [None]]


def test_read_dates_are_serialized(tools: dict[str, BaseTool], data: Path) -> None:
    import datetime as dt

    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "D"
    ws["A1"] = dt.datetime(2026, 12, 5, 10, 0)
    wb.save(data / "dates.xlsx")

    result = ok_json(tools["excel_lire_plage"], fichier="dates.xlsx", feuille="D", plage="A1")

    assert result["valeurs"] == [["2026-12-05T10:00:00"]]


def test_unknown_sheet_lists_available_ones(tools: dict[str, BaseTool]) -> None:
    message = error(tools["excel_lire_plage"], fichier=NOTES, feuille="Maths2", plage="A1:B2")

    assert "Feuille inconnue : Maths2" in message
    assert "Agents IA" in message


@pytest.mark.parametrize(
    "plage", ["", "A", "1:2", "A1:", "A0:B2", "AAAA1", "A1;B2", "B2:A1", "A1:B2:C3"]
)
def test_invalid_range_is_refused(tools: dict[str, BaseTool], plage: str) -> None:
    assert "Plage invalide" in error(
        tools["excel_lire_plage"], fichier=NOTES, feuille="Infos", plage=plage
    )


# ------------------------------------------------------------------ excel_ecrire_cellules


def test_write_cells(tools: dict[str, BaseTool], data: Path) -> None:
    message = ok(
        tools["excel_ecrire_cellules"],
        fichier=NOTES,
        feuille="Agents IA",
        cellules={"F1": "Moyenne", "F2": 13.9, "f3": 10, "G2": None},
    )

    assert "4 cellule(s) écrite(s)" in message
    ws = load_workbook(data / NOTES)["Agents IA"]
    assert (ws["F1"].value, ws["F2"].value, ws["F3"].value, ws["G2"].value) == (
        "Moyenne",
        13.9,
        10,
        None,
    )


def test_write_preserves_existing_formulas(tools: dict[str, BaseTool], data: Path) -> None:
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "F"
    ws["A1"], ws["A2"] = 2, "=A1*2"
    wb.save(data / "formula.xlsx")

    ok(tools["excel_ecrire_cellules"], fichier="formula.xlsx", feuille="F", cellules={"B1": 1})

    assert load_workbook(data / "formula.xlsx")["F"]["A2"].value == "=A1*2"


def test_write_refuses_formulas(tools: dict[str, BaseTool]) -> None:
    message = error(
        tools["excel_ecrire_cellules"], fichier=NOTES, feuille="Infos", cellules={"A1": "=1+1"}
    )

    assert "Formule refusée" in message


@pytest.mark.parametrize(
    ("cellules", "message"),
    [
        ({}, "Aucune cellule"),
        ({"A1:B2": 1}, "Cellule invalide"),
        ({"ZZZZ1": 1}, "Cellule invalide"),
    ],
)
def test_write_invalid_cells(
    tools: dict[str, BaseTool], cellules: dict[str, Any], message: str
) -> None:
    assert message in error(
        tools["excel_ecrire_cellules"], fichier=NOTES, feuille="Infos", cellules=cellules
    )


def test_write_too_many_cells_is_refused(workspace: Path) -> None:
    tools = by_name(
        fabrique_excel("excel", ExcelConfig(root="data", allow_write=True), workspace, max_cells=2)
    )
    cells = {"A1": 1, "A2": 2, "A3": 3}

    assert "Trop de cellules" in error(
        tools["excel_ecrire_cellules"], fichier=NOTES, feuille="Infos", cellules=cells
    )


def test_write_unknown_sheet(tools: dict[str, BaseTool], data: Path) -> None:
    before = (data / NOTES).read_bytes()

    message = error(
        tools["excel_ecrire_cellules"], fichier=NOTES, feuille="Nope", cellules={"A1": 1}
    )

    assert "Feuille inconnue : Nope" in message
    assert (data / NOTES).read_bytes() == before


# ------------------------------------------------------------------ excel_ajouter_feuille


def test_add_sheet(tools: dict[str, BaseTool], data: Path) -> None:
    message = ok(
        tools["excel_ajouter_feuille"],
        fichier=NOTES,
        nom="Moyennes",
        en_tetes=["Matricule", "Moyenne"],
    )

    assert "Moyennes" in message
    wb = load_workbook(data / NOTES)
    assert wb.sheetnames[-1] == "Moyennes"
    assert [c.value for c in wb["Moyennes"][1]] == ["Matricule", "Moyenne"]
    assert wb["Agents IA"]["A2"].value == "ISI-M2GL-001"


def test_add_sheet_without_headers(tools: dict[str, BaseTool], data: Path) -> None:
    ok(tools["excel_ajouter_feuille"], fichier=NOTES, nom="Vide", en_tetes=[])

    assert load_workbook(data / NOTES)["Vide"].max_row == 1


@pytest.mark.parametrize(
    ("nom", "message"),
    [
        ("Infos", "existe déjà"),
        ("", "Nom de feuille invalide"),
        ("a" * 32, "Nom de feuille invalide"),
        ("a/b", "Nom de feuille invalide"),
        ("x[1]", "Nom de feuille invalide"),
    ],
)
def test_add_sheet_errors(tools: dict[str, BaseTool], nom: str, message: str) -> None:
    assert message in error(tools["excel_ajouter_feuille"], fichier=NOTES, nom=nom, en_tetes=["A"])


# ------------------------------------------------------------------ excel_creer_classeur


def test_create_workbook(tools: dict[str, BaseTool], data: Path) -> None:
    message = ok(
        tools["excel_creer_classeur"],
        fichier="resultats.xlsx",
        feuilles={"Classement": ["Rang", "Matricule", "Moyenne"], "Notes": []},
    )

    assert "resultats.xlsx" in message
    wb = load_workbook(data / "resultats.xlsx")
    assert wb.sheetnames == ["Classement", "Notes"]
    assert [c.value for c in wb["Classement"][1]] == ["Rang", "Matricule", "Moyenne"]


def test_create_workbook_in_subfolder(tools: dict[str, BaseTool], data: Path) -> None:
    (data / "out").mkdir()

    ok(tools["excel_creer_classeur"], fichier="out/r.xlsx", feuilles={"S": ["A"]})

    assert (data / "out" / "r.xlsx").is_file()


@pytest.mark.parametrize(
    ("fichier", "feuilles", "message"),
    [
        (NOTES, {"S": []}, "existe déjà"),
        ("r.xlsx", {}, "Au moins une feuille"),
        ("r.csv", {"S": []}, "Extension non autorisée"),
        ("missing/r.xlsx", {"S": []}, "Dossier parent introuvable"),
        ("../r.xlsx", {"S": []}, "hors du dossier autorisé"),
        ("r.xlsx", {"a:b": []}, "Nom de feuille invalide"),
    ],
)
def test_create_workbook_errors(
    tools: dict[str, BaseTool], fichier: str, feuilles: dict[str, list[str]], message: str
) -> None:
    assert message in error(tools["excel_creer_classeur"], fichier=fichier, feuilles=feuilles)


# ------------------------------------------------------------------ robustness


def test_unexpected_error_becomes_message(
    tools: dict[str, BaseTool], monkeypatch: pytest.MonkeyPatch
) -> None:
    import agentflow.tools.excel as excel_module

    def boom(*_: object, **__: object) -> None:
        raise RuntimeError("/abs/path/leak")

    monkeypatch.setattr(excel_module, "load_workbook", boom)

    message = error(tools["excel_lister_feuilles"], fichier=NOTES)

    assert "Erreur inattendue (RuntimeError)" in message
    assert "/abs/path/leak" not in message


def test_atomic_write_leaves_no_temp_file(tools: dict[str, BaseTool], data: Path) -> None:
    ok(tools["excel_ecrire_cellules"], fichier=NOTES, feuille="Infos", cellules={"D1": "x"})

    assert sorted(p.name for p in data.iterdir()) == [NOTES]


def test_chartsheet_is_not_a_data_sheet() -> None:
    wb = Workbook()
    wb.create_chartsheet("Graphique")

    with pytest.raises(ToolInputError, match="pas une feuille de données"):
        _sheet(wb, "Graphique", Worksheet)


def test_concurrent_writes_on_same_workbook_are_serialized(
    tools: dict[str, BaseTool], data: Path
) -> None:
    from concurrent.futures import ThreadPoolExecutor

    write = tools["excel_ecrire_cellules"]

    def put(i: int) -> str:
        return ok(write, fichier=NOTES, feuille="Infos", cellules={f"E{i}": i})

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(put, range(1, 17)))

    ws = load_workbook(data / NOTES)["Infos"]
    assert [ws[f"E{i}"].value for i in range(1, 17)] == list(range(1, 17))


def test_excel_context_names_the_workbooks(workspace: Path, data: Path) -> None:
    from agentflow.tools.excel import excel_context, list_workbooks

    (data / "sub").mkdir()
    (data / "sub" / "b.xlsx").write_bytes(b"x")
    (data / ".hidden").mkdir()
    (data / ".hidden" / "c.xlsx").write_bytes(b"x")
    outside = workspace.parent / "outside.xlsx"
    outside.write_bytes(b"x")
    (data / "link.xlsx").symlink_to(outside)  # points outside the sandbox: never listed

    assert [w["nom"] for w in list_workbooks("data", workspace)] == [
        "notes_M2GL.xlsx",
        "sub/b.xlsx",
    ]
    assert excel_context("excel", ExcelConfig(root="data"), workspace) == (
        "Classeurs disponibles pour l'outil Excel « excel » (dossier « data ») : "
        "notes_M2GL.xlsx, sub/b.xlsx."
    )
    (data / "notes_M2GL.xlsx").unlink()
    (data / "sub" / "b.xlsx").unlink()
    empty = excel_context("excel", ExcelConfig(root="data"), workspace)
    assert empty is not None
    assert empty.endswith("aucun pour l'instant.")
    assert excel_context("excel", ExcelConfig.model_construct(root="absent"), workspace) is None


def test_workbook_listing_is_capped(
    workspace: Path, data: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import agentflow.tools.excel as excel_module

    for name in ("a.xlsx", "b.xlsx"):
        (data / name).write_bytes(b"x")
    monkeypatch.setattr(excel_module, "MAX_LISTED_WORKBOOKS", 2)

    assert [w["nom"] for w in excel_module.list_workbooks("data", workspace)] == [
        "a.xlsx",
        "b.xlsx",
    ]
