"""Workbooks of the workspace: list them and receive uploads from the user's computer.

Uploads go through the same sandbox as the tools: the file lands under
``WORKSPACE_DIR / root`` (never outside), must be a real .xlsx, and is written atomically.
"""

from __future__ import annotations

import zipfile
from io import BytesIO
from pathlib import Path, PurePath
from typing import Any

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException

from agentflow.core.errors import (
    BadRequestError,
    ConflictError,
    PayloadTooLargeError,
    UnprocessableError,
)
from agentflow.tools.excel import EXTENSIONS, list_workbooks
from agentflow.tools.sandbox import MAX_FILE_BYTES, Sandbox, SandboxError, atomic_write


class WorkspaceService:
    """Workbook listing and upload, confined to the workspace."""

    def __init__(self, workspace_dir: Path, max_bytes: int = MAX_FILE_BYTES) -> None:
        self._base = workspace_dir
        self._max_bytes = max_bytes

    def workbooks(self, root: str) -> list[dict[str, Any]]:
        """Workbooks under ``root`` (relative to the workspace)."""
        try:
            return list_workbooks(root, self._base)
        except SandboxError as exc:
            raise BadRequestError(str(exc)) from exc

    def upload(
        self, root: str, filename: str, content: bytes, *, overwrite: bool
    ) -> dict[str, Any]:
        """Store an uploaded workbook in ``root``.

        Raises:
            BadRequestError: invalid root or file name.
            PayloadTooLargeError: file larger than the limit.
            UnprocessableError: not an .xlsx, or not a readable workbook.
            ConflictError: a workbook with this name exists and ``overwrite`` is false.
        """
        name = PurePath(filename.replace("\\", "/")).name.strip()
        if not name or name.startswith("."):
            raise BadRequestError("Nom de fichier invalide.")
        if len(content) > self._max_bytes:
            raise PayloadTooLargeError(
                f"Fichier trop volumineux : {len(content)} octets (maximum {self._max_bytes})."
            )
        try:
            sandbox = Sandbox(self._base, root, EXTENSIONS, max_file_bytes=self._max_bytes)
            target = sandbox.resolve(name)
            sandbox.check_extension(target)
        except SandboxError as exc:
            if "Extension" in str(exc):
                raise UnprocessableError(
                    f"Seuls les classeurs Excel .xlsx sont acceptés ({name})."
                ) from exc
            raise BadRequestError(str(exc)) from exc
        self._check_workbook(name, content)
        if target.exists() and not overwrite:
            raise ConflictError(
                f"Un classeur « {name} » existe déjà dans « {root} ». Confirmez pour le remplacer."
            )
        atomic_write(target, lambda tmp: tmp.write_bytes(content))
        return {"nom": sandbox.display(target), "taille": len(content), "remplace": overwrite}

    @staticmethod
    def _check_workbook(name: str, content: bytes) -> None:
        try:
            wb = load_workbook(BytesIO(content), read_only=True)
        except (InvalidFileException, zipfile.BadZipFile, KeyError, OSError) as exc:
            raise UnprocessableError(f"« {name} » n'est pas un classeur Excel valide.") from exc
        wb.close()
