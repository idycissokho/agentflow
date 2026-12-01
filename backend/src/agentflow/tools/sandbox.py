"""Filesystem sandbox shared by every tool (CLAUDE.md §9).

The model never chooses the root folder: a ``Sandbox`` is bound at compile time to
``WORKSPACE_DIR / <block root>`` and every path the model gives is resolved and checked
against it. All refusals raise ``SandboxError`` whose message is written in French for the
model, so it knows what to fix.
"""

from __future__ import annotations

import contextlib
import os
import re
import tempfile
from collections.abc import Callable
from pathlib import Path, PurePosixPath
from urllib.parse import unquote

MAX_READ_BYTES = 20 * 1024
"""Maximum number of bytes of text returned to the model."""

MAX_FILE_BYTES = 10 * 1024 * 1024
"""Maximum size of a file a tool accepts to open (e.g. a workbook)."""

_DRIVE = re.compile(r"^[A-Za-z]:")
_MAX_DECODE_PASSES = 3


class SandboxError(Exception):
    """A path or file was refused by the sandbox; the message is meant for the model."""


def _decode_percent(text: str) -> str:
    """Undo (possibly nested) percent-encoding, e.g. ``%252e`` -> ``%2e`` -> ``.``."""
    for _ in range(_MAX_DECODE_PASSES):
        decoded = unquote(text)
        if decoded == text:
            break
        text = decoded
    return text


def _check_syntax(path: str, *, what: str) -> str:
    """Refuse the path shapes that are never legitimate; return the stripped path."""
    path = path.strip()
    if not path:
        raise SandboxError(f"{what} vide : indiquez un chemin relatif.")
    if "\x00" in path:
        raise SandboxError(f"{what} invalide : caractère nul interdit.")
    if "\\" in path:
        raise SandboxError(f"{what} invalide : utilisez « / » comme séparateur ({path!r}).")
    if path.startswith("/") or _DRIVE.match(path):
        raise SandboxError(f"{what} absolu interdit : {path}. Indiquez un chemin relatif.")
    decoded = _decode_percent(path)
    if decoded != path:
        try:
            _check_syntax(decoded, what=what)
        except SandboxError as exc:
            raise SandboxError(f"{what} encodé interdit : {path}.") from exc
        if ".." in PurePosixPath(decoded).parts:
            raise SandboxError(f"{what} encodé interdit : {path}.")
    return path


def validate_root(root: str) -> None:
    """Check a block ``root`` (relative to ``WORKSPACE_DIR``, never absolute, no ``..``).

    Raises:
        SandboxError: if the root is empty, absolute, encoded or contains ``..``.
    """
    root = _check_syntax(root, what="Dossier racine")
    if ".." in PurePosixPath(root).parts:
        raise SandboxError(f"Dossier racine invalide : « .. » interdit ({root}).")


def atomic_write(target: Path, writer: Callable[[Path], object]) -> None:
    """Write ``target`` atomically: ``writer`` fills a temp file of the same folder,
    which then replaces ``target`` with ``os.replace``. On failure the original is kept.
    """
    fd, tmp_name = tempfile.mkstemp(dir=target.parent, prefix=f".{target.name}.", suffix=".tmp")
    os.close(fd)
    tmp = Path(tmp_name)
    try:
        writer(tmp)
        mode = target.stat().st_mode if target.exists() else 0o644
        tmp.chmod(mode & 0o777)
        os.replace(tmp, target)
    except BaseException:
        with contextlib.suppress(FileNotFoundError):
            tmp.unlink()
        raise


class Sandbox:
    """A root folder under the workspace, an extension whitelist and size limits."""

    def __init__(
        self,
        base: Path,
        root: str,
        extensions: frozenset[str] | None = None,
        max_read_bytes: int = MAX_READ_BYTES,
        max_file_bytes: int = MAX_FILE_BYTES,
    ) -> None:
        """Bind the sandbox to ``base / root``.

        Args:
            base: the server ``WORKSPACE_DIR``.
            root: the block root, relative to ``base``.
            extensions: allowed suffixes (``.xlsx``…), or ``None`` for no whitelist.
            max_read_bytes: text read limit returned to the model.
            max_file_bytes: maximum size of a file a tool opens.

        Raises:
            SandboxError: invalid, missing or escaping root.
            ValueError: non-positive limits.
        """
        if max_read_bytes <= 0 or max_file_bytes <= 0:
            raise ValueError("Sandbox limits must be positive")
        validate_root(root)
        self.base = base.resolve()
        resolved = (self.base / root.strip()).resolve()
        if not resolved.is_relative_to(self.base):
            raise SandboxError(f"Dossier racine hors du dossier de travail : {root}")
        if not resolved.exists():
            raise SandboxError(f"Dossier racine inexistant : {root}")
        if not resolved.is_dir():
            raise SandboxError(f"Dossier racine invalide : « {root} » n'est pas un dossier.")
        self.root = resolved
        self.extensions = (
            frozenset(e.lower() for e in extensions) if extensions is not None else None
        )
        self.max_read_bytes = max_read_bytes
        self.max_file_bytes = max_file_bytes

    # -------------------------------------------------------------- paths

    def resolve(self, relative: str) -> Path:
        """Resolve a model-provided path and guarantee it stays under the root.

        Symlinks are followed by ``Path.resolve``, so a link pointing outside is refused.
        """
        relative = _check_syntax(relative, what="Chemin")
        target = (self.root / relative).resolve()
        if not target.is_relative_to(self.root):
            raise SandboxError(f"Chemin hors du dossier autorisé : {relative}")
        return target

    def resolve_file(self, relative: str) -> Path:
        """Resolve an existing file whose extension is allowed."""
        target = self.resolve(relative)
        if target.is_dir():
            raise SandboxError(f"« {relative.strip()} » est un dossier, pas un fichier.")
        self.check_extension(target)
        if not target.exists():
            raise SandboxError(f"Fichier introuvable : {relative.strip()}")
        return target

    def resolve_dir(self, relative: str) -> Path:
        """Resolve an existing directory."""
        target = self.resolve(relative)
        if not target.exists():
            raise SandboxError(f"Dossier introuvable : {relative.strip()}")
        if not target.is_dir():
            raise SandboxError(f"« {relative.strip()} » n'est pas un dossier.")
        return target

    def display(self, path: Path) -> str:
        """Return ``path`` relative to the root, as shown to the model."""
        rel = path.relative_to(self.root).as_posix()
        return rel or "."

    # -------------------------------------------------------------- checks

    def is_allowed(self, path: Path) -> bool:
        """Tell whether the suffix of ``path`` is in the whitelist."""
        return self.extensions is None or path.suffix.lower() in self.extensions

    def check_extension(self, path: Path) -> None:
        """Refuse a file whose suffix is not in the whitelist."""
        if not self.is_allowed(path):
            suffix = path.suffix.lower()
            allowed = ", ".join(sorted(self.extensions or ()))
            raise SandboxError(
                f"Extension non autorisée : « {suffix or '(aucune)'} » pour {path.name}. "
                f"Extensions autorisées : {allowed}."
            )

    def check_size(self, path: Path) -> None:
        """Refuse a file larger than ``max_file_bytes``."""
        size = path.stat().st_size
        if size > self.max_file_bytes:
            raise SandboxError(
                f"Fichier trop volumineux : {path.name} ({size} octets, "
                f"maximum {self.max_file_bytes})."
            )

    def read_text(self, path: Path) -> tuple[str, bool]:
        """Read at most ``max_read_bytes`` of UTF-8 text.

        Returns:
            The text and whether it was truncated.
        """
        with path.open("rb") as handle:
            data = handle.read(self.max_read_bytes + 1)
        truncated = len(data) > self.max_read_bytes
        data = data[: self.max_read_bytes]
        # A truncation may cut a multi-byte character: drop at most 3 trailing bytes.
        for cut in range(4 if truncated else 1):
            try:
                return data[: len(data) - cut].decode("utf-8"), truncated
            except UnicodeDecodeError:
                continue
        raise SandboxError(f"Le fichier {path.name} n'est pas un texte UTF-8 lisible.")
