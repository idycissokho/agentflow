"""Workbook listing and upload, confined to the workspace."""

from __future__ import annotations

from io import BytesIO
from pathlib import Path

import httpx
import pytest
from openpyxl import Workbook

from agentflow.core.errors import PROBLEM_JSON, PayloadTooLargeError
from agentflow.services.workspace_service import WorkspaceService
from tests.conftest import NOTES_XLSX


def _xlsx(value: str = "x") -> bytes:
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws["A1"] = value
    buffer = BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


def _upload(name: str, content: bytes) -> dict[str, tuple[str, bytes, str]]:
    return {"file": (name, content, "application/octet-stream")}


async def test_lists_workbooks_of_a_folder(client: httpx.AsyncClient, workspace: Path) -> None:
    (workspace / "data" / "notes.txt").write_text("pas un classeur", encoding="utf-8")
    (workspace / "data" / "~$lock.xlsx").write_bytes(b"lock")

    body = (await client.get("/workspace/workbooks", params={"root": "data"})).json()

    assert body["root"] == "data"
    assert [w["nom"] for w in body["classeurs"]] == ["notes_M2GL.xlsx"]
    assert body["classeurs"][0]["taille"] == NOTES_XLSX.stat().st_size


async def test_upload_then_list(client: httpx.AsyncClient, workspace: Path) -> None:
    response = await client.post(
        "/workspace/workbooks", params={"root": "data"}, files=_upload("budget.xlsx", _xlsx())
    )

    assert response.status_code == 201
    assert response.json() == {"nom": "budget.xlsx", "taille": len(_xlsx()), "remplace": False}
    assert (workspace / "data" / "budget.xlsx").is_file()
    names = [w["nom"] for w in (await client.get("/workspace/workbooks")).json()["classeurs"]]
    assert names == ["budget.xlsx", "notes_M2GL.xlsx"]


async def test_existing_workbook_needs_overwrite(
    client: httpx.AsyncClient, workspace: Path
) -> None:
    files = _upload("notes_M2GL.xlsx", _xlsx("nouveau"))

    conflict = await client.post("/workspace/workbooks", files=files)
    replaced = await client.post("/workspace/workbooks", params={"overwrite": True}, files=files)

    assert conflict.status_code == 409
    assert conflict.headers["content-type"] == PROBLEM_JSON
    assert replaced.status_code == 201
    assert replaced.json()["remplace"] is True


async def test_directory_parts_of_the_name_are_dropped(
    client: httpx.AsyncClient, workspace: Path, tmp_path: Path
) -> None:
    response = await client.post("/workspace/workbooks", files=_upload("../../evil.xlsx", _xlsx()))

    assert response.status_code == 201
    assert (workspace / "data" / "evil.xlsx").is_file()
    assert not (tmp_path / "evil.xlsx").exists()


async def test_rejections(client: httpx.AsyncClient) -> None:
    cases = [
        ({"root": "../.."}, _upload("a.xlsx", _xlsx()), 400),
        ({"root": "absent"}, _upload("a.xlsx", _xlsx()), 400),
        ({}, _upload("script.sh", b"rm -rf /"), 422),
        ({}, _upload("fake.xlsx", b"not a zip"), 422),
        ({}, _upload(".xlsx", _xlsx()), 400),
    ]
    for params, files, expected in cases:
        response = await client.post("/workspace/workbooks", params=params, files=files)
        assert response.status_code == expected, (params, response.text)


async def test_list_with_invalid_root_is_400(client: httpx.AsyncClient) -> None:
    assert (await client.get("/workspace/workbooks", params={"root": "/etc"})).status_code == 400


def test_too_big_upload_is_413(workspace: Path) -> None:
    service = WorkspaceService(workspace, max_bytes=10)

    with pytest.raises(PayloadTooLargeError):
        service.upload("data", "a.xlsx", _xlsx(), overwrite=False)
