"""Semantic validation of a workflow (CLAUDE.md §5).

``validate_workflow`` never raises: it returns every issue, attached to the faulty block
or edge, so the canvas can show them one by one (F4). The back-end is the only authority;
the front applies the same connection rules for immediate feedback.
"""

from __future__ import annotations

from collections.abc import Collection
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from agentflow.domain.workflow import (
    AgentNode,
    Edge,
    InputNode,
    Node,
    OutputNode,
    Provider,
    ToolConfig,
    Workflow,
)

Severity = Literal["error", "warning"]

AGENT_IN = "in"
AGENT_OUT = "out"
AGENT_TOOLS = "tools"


class ValidationIssue(BaseModel):
    """One problem found in a workflow."""

    node_id: str | None = None
    edge_id: str | None = None
    code: str
    message: str
    severity: Severity = "error"


class WorkflowInvalidError(Exception):
    """Raised by the compiler when a workflow has blocking issues."""

    def __init__(self, issues: list[ValidationIssue]) -> None:
        super().__init__(f"Workflow invalide : {len(issues)} problème(s).")
        self.issues = issues


def is_valid(issues: Collection[ValidationIssue]) -> bool:
    """A workflow is runnable when no issue is an error (warnings are allowed)."""
    return all(i.severity != "error" for i in issues)


def _edge_kind(edge: Edge, source: Node, target: Node) -> str | None:
    """Classify a legal edge (``input``, ``tool`` or ``output``), or return ``None``."""
    if isinstance(target, AgentNode):
        if isinstance(source, InputNode) and edge.target_handle in (None, AGENT_IN):
            return "input"
        if isinstance(source.data, ToolConfig) and edge.target_handle == AGENT_TOOLS:
            return "tool"
        return None
    if (
        isinstance(source, AgentNode)
        and isinstance(target, OutputNode)
        and edge.source_handle in (None, AGENT_OUT)
        and edge.target_handle in (None, AGENT_IN)
    ):
        return "output"
    return None


def _check_edges(wf: Workflow, issues: list[ValidationIssue]) -> dict[str, set[str]]:
    """Report illegal edges; return, per kind, the ids of the nodes legally connected."""
    connected: dict[str, set[str]] = {"input": set(), "tool": set(), "output": set()}
    seen: set[tuple[str, str, str | None, str | None]] = set()
    for edge in wf.edges:
        source, target = wf.node(edge.source), wf.node(edge.target)
        if source is None or target is None:
            missing = edge.source if source is None else edge.target
            message = f"L'arête {edge.id} pointe vers un bloc inexistant : {missing}."
        else:
            key = (edge.source, edge.target, edge.source_handle, edge.target_handle)
            kind = _edge_kind(edge, source, target)
            if kind is not None and key not in seen:
                seen.add(key)
                connected[kind].add(source.id if kind != "output" else target.id)
                continue
            message = (
                f"Connexion en double entre {source.id} et {target.id}."
                if kind is not None
                else _illegal_message(source, target)
            )
        issues.append(ValidationIssue(edge_id=edge.id, code="INVALID_EDGE", message=message))
    return connected


def _illegal_message(source: Node, target: Node) -> str:
    if isinstance(source.data, ToolConfig):
        return f"L'outil {source.id} doit être relié à la poignée « tools » de l'agent."
    return f"Connexion interdite : {source.type} ({source.id}) → {target.type} ({target.id})."


def _check_root(node_id: str, config: ToolConfig, workspace_dir: Path) -> ValidationIssue | None:
    base = workspace_dir.resolve()
    target = (base / config.root).resolve()
    if not target.is_relative_to(base):
        return ValidationIssue(
            node_id=node_id,
            code="ROOT_OUTSIDE_WORKSPACE",
            message=f"Le dossier « {config.root} » sort du dossier de travail.",
        )
    if not target.is_dir():
        return ValidationIssue(
            node_id=node_id,
            code="ROOT_NOT_FOUND",
            message=f"Le dossier « {config.root} » n'existe pas dans le dossier de travail.",
        )
    return None


def validate_workflow(
    wf: Workflow,
    workspace_dir: Path,
    available_providers: Collection[Provider],
    default_provider: Provider,
    default_model: str = "",
) -> list[ValidationIssue]:
    """Return every issue of ``wf`` (empty list = valid).

    Args:
        wf: the workflow to check.
        workspace_dir: the server ``WORKSPACE_DIR``, under which tool roots must exist.
        available_providers: providers for which the server has credentials.
        default_provider: ``LLM_PROVIDER``, used when the agent's provider can't be inferred.
        default_model: ``LLM_MODEL``, used when the agent block leaves its model empty.
    """
    issues: list[ValidationIssue] = []
    agents = [n for n in wf.nodes if isinstance(n, AgentNode)]
    connected = _check_edges(wf, issues)

    if len(agents) != 1:
        message = (
            "Le workflow doit contenir un bloc Agent."
            if not agents
            else f"Un seul bloc Agent est autorisé ({len(agents)} trouvés)."
        )
        issues.append(ValidationIssue(code="AGENT_COUNT", message=message))
    else:
        agent = agents[0]
        if not connected["input"]:
            issues.append(
                ValidationIssue(
                    node_id=agent.id,
                    code="INPUT_MISSING",
                    message="Reliez un bloc Entrée à l'agent.",
                )
            )
        if not connected["output"]:
            issues.append(
                ValidationIssue(
                    node_id=agent.id,
                    code="OUTPUT_MISSING",
                    message="Reliez l'agent à un bloc Sortie.",
                )
            )
        if not agent.data.model.strip() and not default_model.strip():
            issues.append(
                ValidationIssue(
                    node_id=agent.id,
                    code="MODEL_MISSING",
                    message=(
                        "Choisissez un modèle pour l'agent "
                        "(ou définissez LLM_MODEL sur le serveur)."
                    ),
                )
            )
        provider = agent.data.resolved_provider(default_provider)
        if provider not in available_providers:
            issues.append(
                ValidationIssue(
                    node_id=agent.id,
                    code="PROVIDER_UNAVAILABLE",
                    message=f"Aucune clé configurée sur le serveur pour « {provider} ».",
                    severity="warning",
                )
            )

    tool_types: set[str] = set()
    for node in wf.nodes:
        if not isinstance(node.data, ToolConfig):
            continue
        if node.type in tool_types:
            issues.append(
                ValidationIssue(
                    node_id=node.id,
                    code="TOOL_DUPLICATE",
                    message="Un seul bloc de ce type d'outil peut être utilisé par l'agent.",
                )
            )
        tool_types.add(node.type)
        if node.id not in connected["tool"]:
            issues.append(
                ValidationIssue(
                    node_id=node.id,
                    code="TOOL_NOT_CONNECTED",
                    message="Reliez cet outil à la poignée « tools » de l'agent.",
                )
            )
        root_issue = _check_root(node.id, node.data, workspace_dir)
        if root_issue is not None:
            issues.append(root_issue)
        if not node.data.has_operation():
            issues.append(
                ValidationIssue(
                    node_id=node.id,
                    code="NO_PERMISSION",
                    message="Autorisez au moins une opération (lecture ou écriture).",
                )
            )
    return issues
