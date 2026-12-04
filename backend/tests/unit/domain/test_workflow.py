"""Workflow model: discriminated union, declarative constraints, JSON round trip."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from agentflow.domain.workflow import (
    AgentConfig,
    AgentNode,
    ExcelConfig,
    ExcelToolNode,
    FsConfig,
    FsToolNode,
    InputNode,
    OutputNode,
    Workflow,
)

EXAMPLE = Path(__file__).resolve().parents[4] / "examples" / "wf-notes.json"


def _example() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    return data


def test_example_parses_into_typed_nodes() -> None:
    wf = Workflow.model_validate(_example())

    assert [type(n) for n in wf.nodes] == [
        InputNode,
        AgentNode,
        ExcelToolNode,
        FsToolNode,
        OutputNode,
    ]
    agent = wf.node("agent")
    assert isinstance(agent, AgentNode)
    assert agent.data.model == ""  # automatic: the server's LLM_MODEL applies
    assert agent.data.provider is None
    assert wf.node("nope") is None


def test_round_trip_keeps_react_flow_handle_names() -> None:
    wf = Workflow.model_validate(_example())
    dumped = wf.model_dump(mode="json", exclude_none=True)

    assert dumped["edges"][1] == {
        "id": "e2",
        "source": "excel",
        "target": "agent",
        "targetHandle": "tools",
    }
    assert Workflow.model_validate(dumped) == wf


def test_react_flow_extra_fields_are_ignored_on_nodes_and_edges() -> None:
    data = _example()
    data["nodes"][0].update({"measured": {"width": 10, "height": 5}, "selected": True})
    data["edges"][0].update({"animated": True, "type": "default"})
    data["viewport"] = {"x": 1, "y": 2, "zoom": 1.5}

    wf = Workflow.model_validate(data)

    assert wf.viewport is not None
    assert wf.viewport.zoom == 1.5


def test_unknown_node_type_is_refused() -> None:
    data = _example()
    data["nodes"][0]["type"] = "python_tool"

    with pytest.raises(ValidationError):
        Workflow.model_validate(data)


def test_unknown_config_field_is_refused() -> None:
    data = _example()
    data["nodes"][2]["data"]["api_key"] = "secret"

    with pytest.raises(ValidationError, match="api_key"):
        Workflow.model_validate(data)


def test_unknown_workflow_field_is_refused() -> None:
    with pytest.raises(ValidationError):
        Workflow.model_validate({**_example(), "owner": "x"})


@pytest.mark.parametrize(
    "mutate",
    [
        lambda d: d["nodes"][1]["data"].update(temperature=2.5),
        lambda d: d["nodes"][1]["data"].update(temperature=-0.1),
        lambda d: d["nodes"][1]["data"].update(max_iterations=0),
        lambda d: d["nodes"][1]["data"].update(max_iterations=51),
        lambda d: d["nodes"][1]["data"].update(provider="openai"),
        lambda d: d["nodes"][3]["data"].update(extensions=["xlsx"]),
        lambda d: d["nodes"][3]["data"].update(extensions=[".XLSX"]),
        lambda d: d["nodes"][4]["data"].update(format="html"),
        lambda d: d.update(schema_version=2),
        lambda d: d.update(id="bad id!"),
        lambda d: d.update(name=""),
        lambda d: d["nodes"][0].update(id=""),
    ],
)
def test_declarative_constraints(mutate: Any) -> None:
    data = _example()
    mutate(data)

    with pytest.raises(ValidationError):
        Workflow.model_validate(data)


def test_duplicate_node_ids_are_refused() -> None:
    data = _example()
    data["nodes"][4]["id"] = "in"

    with pytest.raises(ValidationError, match="nœud en double : in"):
        Workflow.model_validate(data)


def test_duplicate_edge_ids_are_refused() -> None:
    data = _example()
    data["edges"][1]["id"] = "e1"

    with pytest.raises(ValidationError, match="arête en double : e1"):
        Workflow.model_validate(data)


@pytest.mark.parametrize(
    "root",
    [
        "/etc",
        "../x",
        "data/../..",
        "..",
        "C:\\data",
        "c:/x",
        "\\\\srv\\share",
        "a\\..\\..",
        "a\x00",
    ],
)
def test_absolute_or_parent_roots_are_refused(root: str) -> None:
    with pytest.raises(ValidationError, match="relatif"):
        ExcelConfig(root=root)


@pytest.mark.parametrize(("root", "expected"), [("data", "data"), (" ", "."), ("./a/b", "./a/b")])
def test_relative_roots_are_accepted(root: str, expected: str) -> None:
    assert FsConfig(root=root).root == expected


def test_defaults_are_safe() -> None:
    excel, fs = ExcelConfig(), FsConfig()

    assert (excel.allow_read, excel.allow_write, excel.human_review) == (True, False, True)
    assert (fs.allow_write, fs.allow_delete, fs.human_review) == (False, False, True)
    assert fs.extensions == [".xlsx", ".csv", ".txt"]


def test_tool_permissions() -> None:
    assert ExcelConfig(allow_read=False, allow_write=True).has_operation()
    assert not ExcelConfig(allow_read=False, allow_write=False).has_operation()
    assert FsConfig().has_operation()


@pytest.mark.parametrize(
    ("config", "expected"),
    [
        (AgentConfig(provider="groq", model="gemini-x"), "groq"),
        (AgentConfig(model="gemini-3.5-flash-lite"), "google"),
        (AgentConfig(model="Gemini-Pro"), "google"),
        (AgentConfig(model="llama3.2:3b"), "ollama"),
        (AgentConfig(model="llama-3.3-70b-versatile"), "groq"),
        (AgentConfig(model=""), "groq"),
    ],
)
def test_provider_inference(config: AgentConfig, expected: str) -> None:
    assert config.resolved_provider("groq") == expected


def test_minimal_nodes_get_default_data() -> None:
    wf = Workflow.model_validate(
        {"id": "w", "name": "W", "nodes": [{"id": "a", "type": "agent"}], "edges": []}
    )

    agent = wf.nodes[0]
    assert isinstance(agent, AgentNode)
    assert agent.data == AgentConfig()
    assert (agent.position.x, agent.position.y) == (0, 0)
