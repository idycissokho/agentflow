"""Tool02 (file system) tests."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import pytest
from langchain_core.tools import BaseTool

from agentflow.domain.workflow import FsConfig
from agentflow.tools.filesystem import MAX_ENTRIES, fabrique_fs
from agentflow.tools.sandbox import SandboxError
from tests.unit.tools.helpers import by_name, error, ok, ok_json

READ_TOOLS = {"fs_lister", "fs_lire_texte"}
WRITE_TOOLS = {"fs_ecrire_texte", "fs_creer_dossier", "fs_deplacer"}


def _tools(workspace: Path, **config: Any) -> dict[str, BaseTool]:
    cfg = FsConfig(**{"allow_write": True, **config})
    return by_name(fabrique_fs("fs", cfg, workspace))


@pytest.fixture
def ws(workspace: Path) -> Path:
    """Workspace with a few extra files: allowed text, forbidden script, sub-folder."""
    (workspace / "data" / "notes.txt").write_text("Bonjour M2GL", encoding="utf-8")
    (workspace / "data" / "run.sh").write_text("echo hi", encoding="utf-8")
    (workspace / "old").mkdir()
    (workspace / "old" / "a.csv").write_text("x,y", encoding="utf-8")
    return workspace


@pytest.fixture
def tools(ws: Path) -> dict[str, BaseTool]:
    return _tools(ws)


# ------------------------------------------------------------------ factory


def test_read_and_write_tools_exposed(tools: dict[str, BaseTool]) -> None:
    assert set(tools) == READ_TOOLS | WRITE_TOOLS


def test_read_only_without_allow_write(ws: Path) -> None:
    assert set(_tools(ws, allow_write=False)) == READ_TOOLS


def test_delete_is_not_exposed_by_default(tools: dict[str, BaseTool]) -> None:
    assert "fs_supprimer" not in tools


def test_delete_exposed_with_allow_delete(ws: Path) -> None:
    assert "fs_supprimer" in _tools(ws, allow_delete=True)


def test_metadata(ws: Path) -> None:
    tools = _tools(ws, allow_delete=True, human_review=False)

    for name, tool in tools.items():
        assert tool.metadata == {
            "node_id": "fs",
            "writes": name in WRITE_TOOLS | {"fs_supprimer"},
            "human_review": False,
        }


def test_args_are_described(tools: dict[str, BaseTool]) -> None:
    for tool in tools.values():
        assert tool.description
        assert all(field.get("description") for field in tool.args.values())


def test_invalid_root_fails_at_factory_time(ws: Path) -> None:
    with pytest.raises(SandboxError):
        fabrique_fs("fs", FsConfig.model_construct(root="/etc"), ws)  # bypass Pydantic


# ------------------------------------------------------------------ fs_lister


def test_list_root(tools: dict[str, BaseTool]) -> None:
    result = ok_json(tools["fs_lister"])

    assert [(e["nom"], e["type"]) for e in result["entrees"]] == [
        ("data", "dossier"),
        ("old", "dossier"),
    ]
    assert result["dossier"] == "."


def test_list_folder_hides_forbidden_extensions(tools: dict[str, BaseTool]) -> None:
    entries = ok_json(tools["fs_lister"], dossier="data")["entrees"]

    assert [e["nom"] for e in entries] == ["notes.txt", "notes_M2GL.xlsx"]
    notes = entries[0]
    assert notes["type"] == "fichier"
    assert notes["taille"] == len("Bonjour M2GL")
    assert notes["modifie"].endswith("+00:00")


def test_list_with_pattern(tools: dict[str, BaseTool]) -> None:
    entries = ok_json(tools["fs_lister"], dossier="data", motif="*.xlsx")["entrees"]

    assert [e["nom"] for e in entries] == ["notes_M2GL.xlsx"]


def test_list_skips_symlinks_pointing_outside(
    tools: dict[str, BaseTool], ws: Path, tmp_path: Path
) -> None:
    (tmp_path / "secret.txt").write_text("s", encoding="utf-8")
    (ws / "data" / "leak.txt").symlink_to(tmp_path / "secret.txt")

    names = [e["nom"] for e in ok_json(tools["fs_lister"], dossier="data")["entrees"]]

    assert "leak.txt" not in names


def test_list_is_truncated(tools: dict[str, BaseTool], ws: Path) -> None:
    many = ws / "many"
    many.mkdir()
    for i in range(MAX_ENTRIES + 5):
        (many / f"f{i:04}.txt").touch()

    result = ok_json(tools["fs_lister"], dossier="many")

    assert len(result["entrees"]) == MAX_ENTRIES
    assert result["tronque"] is True


@pytest.mark.parametrize(
    ("args", "message"),
    [
        ({"dossier": "../.."}, "hors du dossier autorisé"),
        ({"dossier": "absent"}, "Dossier introuvable"),
        ({"dossier": "data/notes.txt"}, "n'est pas un dossier"),
        ({"motif": "../*"}, "Motif invalide"),
        ({"motif": "a/b"}, "Motif invalide"),
        ({"motif": ""}, "Motif invalide"),
    ],
)
def test_list_errors(tools: dict[str, BaseTool], args: dict[str, str], message: str) -> None:
    assert message in error(tools["fs_lister"], **args)


# ------------------------------------------------------------------ fs_lire_texte


def test_read_text(tools: dict[str, BaseTool]) -> None:
    result = ok_json(tools["fs_lire_texte"], fichier="data/notes.txt")

    assert result == {"fichier": "data/notes.txt", "contenu": "Bonjour M2GL", "tronque": False}


def test_read_text_is_truncated_and_signalled(ws: Path) -> None:
    tools = by_name(fabrique_fs("fs", FsConfig(), ws, max_read_bytes=5))

    result = ok_json(tools["fs_lire_texte"], fichier="data/notes.txt")

    assert result["contenu"] == "Bonjo"
    assert result["tronque"] is True
    assert "tronqué" in result["note"]


@pytest.mark.parametrize(
    ("fichier", "message"),
    [
        ("data/run.sh", "Extension non autorisée"),
        ("data/absent.txt", "Fichier introuvable"),
        ("data", "est un dossier"),
        ("../../etc/passwd", "hors du dossier autorisé"),
        ("/etc/passwd", "absolu interdit"),
        ("data/notes_M2GL.xlsx", "pas un texte UTF-8"),
    ],
)
def test_read_text_errors(tools: dict[str, BaseTool], fichier: str, message: str) -> None:
    assert message in error(tools["fs_lire_texte"], fichier=fichier)


# ------------------------------------------------------------------ fs_ecrire_texte


def test_write_text_creates_file(tools: dict[str, BaseTool], ws: Path) -> None:
    message = ok(tools["fs_ecrire_texte"], fichier="data/rapport.txt", contenu="Résumé")

    assert "créé" in message
    assert (ws / "data" / "rapport.txt").read_text(encoding="utf-8") == "Résumé"


def test_write_text_replaces_file(tools: dict[str, BaseTool], ws: Path) -> None:
    message = ok(tools["fs_ecrire_texte"], fichier="data/notes.txt", contenu="nouveau")

    assert "remplacé" in message
    assert (ws / "data" / "notes.txt").read_text(encoding="utf-8") == "nouveau"


def test_write_text_too_big_is_refused(ws: Path) -> None:
    tools = by_name(fabrique_fs("fs", FsConfig(allow_write=True), ws, max_write_bytes=3))

    assert "trop volumineux" in error(tools["fs_ecrire_texte"], fichier="a.txt", contenu="abcd")


@pytest.mark.parametrize(
    ("fichier", "message"),
    [
        ("evil.sh", "Extension non autorisée"),
        ("missing/a.txt", "Dossier parent introuvable"),
        ("data", "est un dossier"),
        ("../x.txt", "hors du dossier autorisé"),
    ],
)
def test_write_text_errors(tools: dict[str, BaseTool], fichier: str, message: str) -> None:
    assert message in error(tools["fs_ecrire_texte"], fichier=fichier, contenu="x")


# ------------------------------------------------------------------ fs_creer_dossier


def test_create_folder(tools: dict[str, BaseTool], ws: Path) -> None:
    assert "créé" in ok(tools["fs_creer_dossier"], dossier="archives/2026")
    assert (ws / "archives" / "2026").is_dir()


def test_create_folder_is_idempotent(tools: dict[str, BaseTool]) -> None:
    ok(tools["fs_creer_dossier"], dossier="archives")

    assert "existe déjà" in ok(tools["fs_creer_dossier"], dossier="archives")


@pytest.mark.parametrize(
    ("dossier", "message"),
    [("data/notes.txt", "est un fichier"), ("../out", "hors du dossier autorisé")],
)
def test_create_folder_errors(tools: dict[str, BaseTool], dossier: str, message: str) -> None:
    assert message in error(tools["fs_creer_dossier"], dossier=dossier)


# ------------------------------------------------------------------ fs_deplacer


def test_move_file(tools: dict[str, BaseTool], ws: Path) -> None:
    message = ok(tools["fs_deplacer"], source="data/notes.txt", destination="old/notes.txt")

    assert "data/notes.txt" in message
    assert not (ws / "data" / "notes.txt").exists()
    assert (ws / "old" / "notes.txt").read_text(encoding="utf-8") == "Bonjour M2GL"


def test_move_into_existing_folder(tools: dict[str, BaseTool], ws: Path) -> None:
    message = ok(tools["fs_deplacer"], source="data/notes_M2GL.xlsx", destination="old")

    assert "old/notes_M2GL.xlsx" in message
    assert (ws / "old" / "notes_M2GL.xlsx").is_file()


def test_move_folder(tools: dict[str, BaseTool], ws: Path) -> None:
    ok(tools["fs_creer_dossier"], dossier="archives")

    ok(tools["fs_deplacer"], source="old", destination="archives/old")

    assert (ws / "archives" / "old" / "a.csv").is_file()


@pytest.mark.parametrize(
    ("source", "destination", "message"),
    [
        ("data/notes.txt", "old/a.csv", "existe déjà"),
        ("data/absent.txt", "old/x.txt", "Introuvable"),
        ("data/notes.txt", "missing/x.txt", "Dossier parent introuvable"),
        ("data/run.sh", "old/run.sh", "Extension non autorisée"),
        ("data/notes.txt", "old/notes.sh", "Extension non autorisée"),
        ("data/notes.txt", "../notes.txt", "hors du dossier autorisé"),
        (".", "old/root", "dossier racine"),
        ("old", "old/sub", "dans lui-même"),
    ],
)
def test_move_errors(
    tools: dict[str, BaseTool], source: str, destination: str, message: str
) -> None:
    assert message in error(tools["fs_deplacer"], source=source, destination=destination)


# ------------------------------------------------------------------ fs_supprimer


@pytest.fixture
def delete(ws: Path) -> BaseTool:
    return _tools(ws, allow_delete=True)["fs_supprimer"]


def test_delete_file(delete: BaseTool, ws: Path) -> None:
    assert "supprimé" in ok(delete, fichier="data/notes.txt")
    assert not (ws / "data" / "notes.txt").exists()


@pytest.mark.parametrize(
    ("fichier", "message"),
    [
        ("old", "est un dossier"),
        ("data/run.sh", "Extension non autorisée"),
        ("data/absent.txt", "Fichier introuvable"),
        ("../x.txt", "hors du dossier autorisé"),
    ],
)
def test_delete_errors(delete: BaseTool, fichier: str, message: str) -> None:
    assert message in error(delete, fichier=fichier)


def test_delete_refuses_symlink_target_outside(delete: BaseTool, ws: Path, tmp_path: Path) -> None:
    (tmp_path / "keep.txt").write_text("k", encoding="utf-8")
    os.symlink(tmp_path / "keep.txt", ws / "data" / "link.txt")

    assert "hors du dossier autorisé" in error(delete, fichier="data/link.txt")
    assert (tmp_path / "keep.txt").exists()
