"""Tool02 — file system (CLAUDE.md §9), bound to a sandbox with an extension whitelist."""

from __future__ import annotations

import fnmatch
import json
import os
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from agentflow.domain.workflow import FsConfig
from agentflow.tools.common import ToolInputError, build_tool
from agentflow.tools.sandbox import MAX_READ_BYTES, Sandbox, atomic_write

MAX_ENTRIES = 500
"""Maximum number of entries returned by one listing."""

MAX_WRITE_BYTES = 1024 * 1024
"""Maximum size of a text written by ``fs_ecrire_texte``."""


# ---------------------------------------------------------------------------- schemas


class ListArgs(BaseModel):
    """Arguments of ``fs_lister``."""

    dossier: str = Field(default=".", description="Dossier à lister, relatif à la racine.")
    motif: str = Field(default="*", description="Filtre sur le nom, ex. « *.xlsx ».")


class FileArgs(BaseModel):
    """Arguments of ``fs_lire_texte`` and ``fs_supprimer``."""

    fichier: str = Field(description="Chemin du fichier, relatif à la racine.")


class WriteTextArgs(FileArgs):
    """Arguments of ``fs_ecrire_texte``."""

    contenu: str = Field(description="Texte complet à écrire (remplace le fichier s'il existe).")


class FolderArgs(BaseModel):
    """Arguments of ``fs_creer_dossier``."""

    dossier: str = Field(description="Dossier à créer (les dossiers parents sont créés).")


class MoveArgs(BaseModel):
    """Arguments of ``fs_deplacer``."""

    source: str = Field(description="Fichier ou dossier à déplacer.")
    destination: str = Field(
        description="Nouveau chemin, ou dossier existant dans lequel déplacer la source."
    )


# ---------------------------------------------------------------------------- helpers


def _json(payload: dict[str, Any]) -> str:
    return json.dumps(payload, ensure_ascii=False)


def _check_pattern(motif: str) -> None:
    if not motif or "/" in motif or "\\" in motif or ".." in motif:
        raise ToolInputError(f"Motif invalide : « {motif} ». Exemple : *.xlsx (sans « / »).")


def _entry(path: Path) -> dict[str, Any]:
    stat = path.stat()
    is_dir = path.is_dir()
    return {
        "nom": path.name,
        "type": "dossier" if is_dir else "fichier",
        "taille": None if is_dir else stat.st_size,
        "modifie": datetime.fromtimestamp(stat.st_mtime, tz=UTC).isoformat(timespec="seconds"),
    }


# ---------------------------------------------------------------------------- factory


def fabrique_fs(
    node_id: str,
    config: FsConfig,
    base: Path,
    *,
    max_read_bytes: int = MAX_READ_BYTES,
    max_write_bytes: int = MAX_WRITE_BYTES,
) -> list[BaseTool]:
    """Build the file-system tools of one canvas block, bound to ``base / config.root``.

    Write tools are exposed only if ``allow_write``; ``fs_supprimer`` only if ``allow_delete``.
    """
    sandbox = Sandbox(
        base, config.root, frozenset(config.extensions), max_read_bytes=max_read_bytes
    )

    def fs_lister(dossier: str = ".", motif: str = "*") -> str:
        _check_pattern(motif)
        folder = sandbox.resolve_dir(dossier)
        entries: list[dict[str, Any]] = []
        truncated = False
        for child in sorted(folder.iterdir()):
            if child.name.startswith(".") or not fnmatch.fnmatch(child.name, motif):
                continue
            if not child.resolve().is_relative_to(sandbox.root):
                continue  # symlink pointing outside the sandbox
            if not child.is_dir() and not sandbox.is_allowed(child):
                continue
            if len(entries) == MAX_ENTRIES:
                truncated = True
                break
            entries.append(_entry(child))
        return _json({"dossier": sandbox.display(folder), "entrees": entries, "tronque": truncated})

    def fs_lire_texte(fichier: str) -> str:
        path = sandbox.resolve_file(fichier)
        content, truncated = sandbox.read_text(path)
        payload: dict[str, Any] = {
            "fichier": sandbox.display(path),
            "contenu": content,
            "tronque": truncated,
        }
        if truncated:
            payload["note"] = f"Contenu tronqué aux {sandbox.max_read_bytes} premiers octets."
        return _json(payload)

    def fs_ecrire_texte(fichier: str, contenu: str) -> str:
        data = contenu.encode("utf-8")
        if len(data) > max_write_bytes:
            raise ToolInputError(
                f"Contenu trop volumineux ({len(data)} octets, maximum {max_write_bytes})."
            )
        path = sandbox.resolve(fichier)
        if path.is_dir():
            raise ToolInputError(f"« {fichier.strip()} » est un dossier, pas un fichier.")
        sandbox.check_extension(path)
        if not path.parent.is_dir():
            raise ToolInputError(f"Dossier parent introuvable pour {fichier.strip()}.")
        existed = path.exists()
        atomic_write(path, lambda tmp: tmp.write_bytes(data))
        verb = "remplacé" if existed else "créé"
        return f"Fichier {verb} : {sandbox.display(path)} ({len(data)} octets)."

    def fs_creer_dossier(dossier: str) -> str:
        path = sandbox.resolve(dossier)
        if path.is_file():
            raise ToolInputError(f"« {dossier.strip()} » est un fichier, pas un dossier.")
        if path.is_dir():
            return f"Le dossier {sandbox.display(path)} existe déjà."
        path.mkdir(parents=True)
        return f"Dossier créé : {sandbox.display(path)}."

    def fs_deplacer(source: str, destination: str) -> str:
        src = sandbox.resolve(source)
        if src == sandbox.root:
            raise ToolInputError("Impossible de déplacer le dossier racine de l'outil.")
        if not src.exists():
            raise ToolInputError(f"Introuvable : {source.strip()}")
        if src.is_file():
            sandbox.check_extension(src)
        dst = sandbox.resolve(destination)
        if dst.is_dir():
            dst = dst / src.name
        if dst.exists() or dst.is_symlink():
            raise ToolInputError(f"La destination {sandbox.display(dst)} existe déjà.")
        if src.is_file():
            sandbox.check_extension(dst)
        if not dst.parent.is_dir():
            raise ToolInputError(f"Dossier parent introuvable pour {destination.strip()}.")
        if src.is_dir() and dst.is_relative_to(src):
            raise ToolInputError("Impossible de déplacer un dossier dans lui-même.")
        os.rename(src, dst)
        return f"Déplacé : {sandbox.display(src)} → {sandbox.display(dst)}."

    def fs_supprimer(fichier: str) -> str:
        path = sandbox.resolve_file(fichier)
        path.unlink()
        return f"Fichier supprimé : {sandbox.display(path)}."

    def tool(func: Callable[..., str], schema: type[BaseModel], description: str) -> BaseTool:
        writes = func not in (fs_lister, fs_lire_texte)
        return build_tool(
            func,
            name=func.__name__,
            description=description,
            args_schema=schema,
            node_id=node_id,
            writes=writes,
            human_review=config.human_review,
        )

    tools = [
        tool(fs_lister, ListArgs, "Liste les fichiers et dossiers (nom, taille, date)."),
        tool(
            fs_lire_texte,
            FileArgs,
            f"Lit un fichier texte (≤ {sandbox.max_read_bytes // 1024} Ko, tronqué au-delà).",
        ),
    ]
    if config.allow_write:
        tools += [
            tool(fs_ecrire_texte, WriteTextArgs, "Crée ou remplace un fichier texte."),
            tool(fs_creer_dossier, FolderArgs, "Crée un dossier (sans erreur s'il existe)."),
            tool(fs_deplacer, MoveArgs, "Déplace ou renomme un fichier ou un dossier."),
        ]
    if config.allow_delete:
        tools.append(tool(fs_supprimer, FileArgs, "Supprime définitivement un fichier."))
    return tools
