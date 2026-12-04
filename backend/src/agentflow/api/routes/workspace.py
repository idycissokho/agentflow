"""Workbooks of the workspace: list and upload (from the Excel block of the canvas)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, Query, Request, Response, UploadFile, status
from pydantic import BaseModel

from agentflow.services.workspace_service import WorkspaceService

router = APIRouter(prefix="/workspace", tags=["workspace"])

Root = Annotated[str, Query(description="Dossier relatif au dossier de travail (ex. data)")]


class Workbook(BaseModel):
    """A workbook of the workspace."""

    nom: str
    taille: int
    modifie: str


class WorkbookList(BaseModel):
    """Response of ``GET /workspace/workbooks``."""

    root: str
    classeurs: list[Workbook]


class UploadedWorkbook(BaseModel):
    """Response of ``POST /workspace/workbooks``."""

    nom: str
    taille: int
    remplace: bool


def _service(request: Request) -> WorkspaceService:
    service: WorkspaceService = request.app.state.workspace_service
    return service


@router.get("/workbooks")
def list_workbooks(request: Request, root: Root = "data") -> WorkbookList:
    """List the .xlsx workbooks of a folder of the workspace."""
    files = _service(request).workbooks(root)
    return WorkbookList(root=root, classeurs=[Workbook(**f) for f in files])


@router.post("/workbooks", status_code=status.HTTP_201_CREATED)
async def upload_workbook(
    request: Request,
    response: Response,
    file: Annotated[UploadFile, File(description="Classeur .xlsx")],
    root: Root = "data",
    overwrite: Annotated[bool, Query()] = False,
) -> UploadedWorkbook:
    """Upload a workbook from the user's computer (``409`` if it exists, unless overwrite)."""
    content = await file.read()
    saved = _service(request).upload(root, file.filename or "", content, overwrite=overwrite)
    response.headers["Location"] = f"/workspace/workbooks?root={root}"
    return UploadedWorkbook(**saved)
