"""Semantic validation: one test (at least) per issue code of CLAUDE.md §5."""

from __future__ import annotations

import json
from collections.abc import Callable, Collection
from pathlib import Path
from typing import Any

import pytest

from agentflow.domain.validation import ValidationIssue, is_valid, validate_workflow
from agentflow.domain.workflow import Provider, Workflow

EXAMPLE = Path(__file__).resolve().parents[4] / "examples" / "wf-notes.json"
ALL_PROVIDERS: tuple[Provider, ...] = ("google", "groq", "ollama")

Mutation = Callable[[dict[str, Any]], None]


def _example() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    return data


@pytest.fixture
def check(workspace: Path) -> Callable[..., list[ValidationIssue]]:
    """Validate the example after applying ``mutate`` to its JSON."""

    def run(
        mutate: Mutation | None = None,
        providers: Collection[Provider] = ALL_PROVIDERS,
        default_model: str = "server-model",
    ) -> list[ValidationIssue]:
        data = _example()
        if mutate:
            mutate(data)
        return validate_workflow(
            Workflow.model_validate(data), workspace, providers, "google", default_model
        )

    return run


def _codes(issues: list[ValidationIssue]) -> list[tuple[str | None, str]]:
    return [(i.node_id or i.edge_id, i.code) for i in issues]


def _node(data: dict[str, Any], node_id: str) -> dict[str, Any]:
    node: dict[str, Any] = next(n for n in data["nodes"] if n["id"] == node_id)
    return node


def _drop_node(node_id: str) -> Mutation:
    def mutate(d: dict[str, Any]) -> None:
        d["nodes"] = [n for n in d["nodes"] if n["id"] != node_id]
        d["edges"] = [e for e in d["edges"] if node_id not in (e["source"], e["target"])]

    return mutate


def _add_edge(**edge: str) -> Mutation:
    return lambda d: d["edges"].append({"id": "ex", **edge})


# ------------------------------------------------------------------ nominal


def test_example_is_valid(check: Callable[..., list[ValidationIssue]]) -> None:
    issues = check()

    assert issues == []
    assert is_valid(issues)


def test_warnings_do_not_invalidate() -> None:
    assert is_valid([ValidationIssue(code="X", message="m", severity="warning")])
    assert not is_valid([ValidationIssue(code="X", message="m")])


# ------------------------------------------------------------------ AGENT_COUNT


def test_agent_missing(check: Callable[..., list[ValidationIssue]]) -> None:
    issues = check(_drop_node("agent"))

    agent_count = [i for i in issues if i.code == "AGENT_COUNT"]
    assert len(agent_count) == 1
    assert agent_count[0].node_id is None
    assert "doit contenir" in agent_count[0].message


def test_two_agents(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        d["nodes"].append({"id": "agent2", "type": "agent", "data": {"model": "m"}})

    issues = check(mutate)

    agent_count = [i for i in issues if i.code == "AGENT_COUNT"]
    assert len(agent_count) == 1
    assert "2 trouvés" in agent_count[0].message


# ------------------------------------------------------------------ INPUT / OUTPUT


def test_input_missing(check: Callable[..., list[ValidationIssue]]) -> None:
    assert _codes(check(_drop_node("in"))) == [("agent", "INPUT_MISSING")]


def test_output_missing(check: Callable[..., list[ValidationIssue]]) -> None:
    assert _codes(check(_drop_node("out"))) == [("agent", "OUTPUT_MISSING")]


def test_input_present_but_not_connected(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        d["edges"] = [e for e in d["edges"] if e["id"] != "e1"]

    assert _codes(check(mutate)) == [("agent", "INPUT_MISSING")]


# ------------------------------------------------------------------ MODEL_MISSING


@pytest.mark.parametrize("model", ["", "   "])
def test_model_missing(check: Callable[..., list[ValidationIssue]], model: str) -> None:
    def mutate(d: dict[str, Any]) -> None:
        _node(d, "agent")["data"]["model"] = model

    assert ("agent", "MODEL_MISSING") in _codes(check(mutate, default_model=""))


# ------------------------------------------------------------------ TOOL_NOT_CONNECTED


def test_tool_not_connected(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        d["edges"] = [e for e in d["edges"] if e["id"] != "e3"]

    assert _codes(check(mutate)) == [("fs", "TOOL_NOT_CONNECTED")]


def test_tool_connected_to_wrong_handle(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        next(e for e in d["edges"] if e["id"] == "e3")["targetHandle"] = "in"

    assert _codes(check(mutate)) == [("e3", "INVALID_EDGE"), ("fs", "TOOL_NOT_CONNECTED")]


# ------------------------------------------------------------------ INVALID_EDGE


@pytest.mark.parametrize(
    ("mutate", "fragment"),
    [
        (_add_edge(source="ghost", target="agent"), "bloc inexistant : ghost"),
        (_add_edge(source="in", target="ghost"), "bloc inexistant : ghost"),
        (_add_edge(source="in", target="out"), "input (in) → output (out)"),
        (_add_edge(source="excel", target="out"), "poignée « tools »"),
        (_add_edge(source="in", target="agent", targetHandle="tools"), "Connexion interdite"),
        (_add_edge(source="in", target="agent", targetHandle="unknown"), "Connexion interdite"),
        (_add_edge(source="agent", target="out", sourceHandle="tools"), "Connexion interdite"),
        (_add_edge(source="agent", target="agent"), "agent (agent) → agent (agent)"),
        (_add_edge(source="agent", target="in"), "Connexion interdite"),  # would close a cycle
        (_add_edge(source="out", target="agent"), "Connexion interdite"),
        (_add_edge(source="in", target="agent"), "en double"),
    ],
)
def test_invalid_edges(
    check: Callable[..., list[ValidationIssue]], mutate: Mutation, fragment: str
) -> None:
    issues = check(mutate)

    assert _codes(issues) == [("ex", "INVALID_EDGE")]
    assert fragment in issues[0].message


def test_explicit_default_handles_are_accepted(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        d["edges"][0]["targetHandle"] = "in"
        d["edges"][3].update(sourceHandle="out", targetHandle="in")

    assert check(mutate) == []


# ------------------------------------------------------------------ ROOT_*


def test_root_not_found(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        _node(d, "excel")["data"]["root"] = "inexistant"

    issues = check(mutate)

    assert _codes(issues) == [("excel", "ROOT_NOT_FOUND")]
    assert "inexistant" in issues[0].message


def test_root_that_is_a_file(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        _node(d, "excel")["data"]["root"] = "data/notes_M2GL.xlsx"

    assert _codes(check(mutate)) == [("excel", "ROOT_NOT_FOUND")]


def test_root_outside_workspace_through_symlink(
    check: Callable[..., list[ValidationIssue]], workspace: Path, tmp_path: Path
) -> None:
    outside = tmp_path / "outside"
    outside.mkdir()
    (workspace / "escape").symlink_to(outside, target_is_directory=True)

    def mutate(d: dict[str, Any]) -> None:
        _node(d, "fs")["data"]["root"] = "escape"

    assert _codes(check(mutate)) == [("fs", "ROOT_OUTSIDE_WORKSPACE")]


# ------------------------------------------------------------------ NO_PERMISSION


def test_no_permission(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        _node(d, "excel")["data"].update(allow_read=False, allow_write=False)

    assert _codes(check(mutate)) == [("excel", "NO_PERMISSION")]


# ------------------------------------------------------------------ PROVIDER_UNAVAILABLE


def test_provider_unavailable_is_a_warning(check: Callable[..., list[ValidationIssue]]) -> None:
    issues = check(providers=("ollama",))

    assert _codes(issues) == [("agent", "PROVIDER_UNAVAILABLE")]
    assert issues[0].severity == "warning"
    assert is_valid(issues)


def test_provider_inferred_from_model(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        data = _node(d, "agent")["data"]
        data.pop("provider", None)
        data["model"] = "llama3.2:3b"

    assert check(mutate, providers=("ollama",)) == []


# ------------------------------------------------------------------ several issues at once


def test_every_issue_is_reported_at_once(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        _node(d, "agent")["data"]["model"] = ""
        _node(d, "excel")["data"]["root"] = "nope"
        d["edges"] = [e for e in d["edges"] if e["id"] not in ("e1", "e3")]

    assert sorted(i.code for i in check(mutate, default_model="")) == [
        "INPUT_MISSING",
        "MODEL_MISSING",
        "ROOT_NOT_FOUND",
        "TOOL_NOT_CONNECTED",
    ]


# ------------------------------------------------------------------ TOOL_DUPLICATE


def test_tool_duplicate(check: Callable[..., list[ValidationIssue]]) -> None:
    def mutate(d: dict[str, Any]) -> None:
        d["nodes"].append({"id": "fs2", "type": "fs_tool", "data": {}})
        d["edges"].append({"id": "e9", "source": "fs2", "target": "agent", "targetHandle": "tools"})

    assert _codes(check(mutate)) == [("fs2", "TOOL_DUPLICATE")]


def test_server_default_model_satisfies_empty_agent_model(workspace: Path) -> None:
    data = _example()
    _node(data, "agent")["data"]["model"] = ""
    wf = Workflow.model_validate(data)

    without = validate_workflow(wf, workspace, ALL_PROVIDERS, "google")
    with_default = validate_workflow(wf, workspace, ALL_PROVIDERS, "google", "openai/gpt-oss-120b")

    assert "MODEL_MISSING" in [i.code for i in without]
    assert with_default == []
