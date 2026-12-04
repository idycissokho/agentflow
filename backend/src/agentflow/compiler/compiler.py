"""``compile_workflow``: workflow JSON -> executable LangGraph (CLAUDE.md §8)."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from langchain_core.tools import BaseTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.prebuilt import ToolNode

from agentflow.compiler.nodes import make_call_model, make_human_review, make_run_tools
from agentflow.compiler.routing import (
    CALL_MODEL,
    HUMAN_REVIEW,
    TOOLS,
    route_after_model,
    route_after_review,
)
from agentflow.compiler.state import AgentState
from agentflow.domain.validation import WorkflowInvalidError, is_valid, validate_workflow
from agentflow.domain.workflow import AgentNode, OutputNode, ToolConfig, Workflow
from agentflow.llm.factory import LlmFactory
from agentflow.tools.registry import CONTEXTS, FABRIQUES

AgentGraph = CompiledStateGraph[AgentState, Any, AgentState, AgentState]


@dataclass(frozen=True)
class CompiledAgent:
    """The executable graph and what the event translator needs to light up blocks."""

    graph: AgentGraph
    agent_node_id: str
    output_node_id: str
    output_format: str
    memory: bool
    tool_index: dict[str, str] = field(default_factory=dict)
    """Tool name -> id of the canvas block that built it."""


def _build_tools(wf: Workflow, workspace_dir: Path) -> tuple[list[BaseTool], dict[str, str]]:
    tools: list[BaseTool] = []
    index: dict[str, str] = {}
    for node in wf.nodes:
        if isinstance(node.data, ToolConfig):
            for tool in FABRIQUES[node.type](node.id, node.data, workspace_dir):
                tools.append(tool)
                index[tool.name] = node.id
    return tools, index


def _tool_contexts(wf: Workflow, workspace_dir: Path) -> str:
    """Lines that tool blocks add to the system prompt (e.g. the workbooks they can reach)."""
    lines = [
        CONTEXTS[node.type](node.id, node.data, workspace_dir)
        for node in wf.nodes
        if node.type in CONTEXTS and isinstance(node.data, ToolConfig)
    ]
    return "\n".join(line for line in lines if line)


def compile_workflow(
    wf: Workflow,
    checkpointer: BaseCheckpointSaver[Any],
    llm_factory: LlmFactory,
    workspace_dir: Path,
    default_model: str = "",
) -> CompiledAgent:
    """Validate ``wf``, build its tools and model, and compile the agent graph.

    Raises:
        WorkflowInvalidError: if validation reports at least one error.
    """
    issues = validate_workflow(
        wf, workspace_dir, ("google", "groq", "ollama"), "google", default_model
    )
    if not is_valid(issues):
        raise WorkflowInvalidError(issues)
    agent = next(n for n in wf.nodes if isinstance(n, AgentNode))
    output = next(
        n
        for e in wf.edges
        if e.source == agent.id
        for n in [wf.node(e.target)]
        if isinstance(n, OutputNode)
    )

    tools, tool_index = _build_tools(wf, workspace_dir)
    llm = llm_factory(agent.data)
    model = llm.bind_tools(tools) if tools else llm

    builder = StateGraph(AgentState)
    builder.add_node(
        CALL_MODEL,
        make_call_model(
            model,
            "\n\n".join(
                part
                for part in (agent.data.system_prompt, _tool_contexts(wf, workspace_dir))
                if part.strip()
            ),
            agent.data.max_iterations,
            agent.id,
        ),
    )
    builder.add_node(HUMAN_REVIEW, make_human_review({t.name: t for t in tools}))
    builder.add_node(
        TOOLS, make_run_tools(ToolNode(tools, handle_tool_errors=True), tool_index, agent.id)
    )
    builder.add_edge(START, CALL_MODEL)
    builder.add_conditional_edges(CALL_MODEL, route_after_model)
    builder.add_conditional_edges(HUMAN_REVIEW, route_after_review)
    builder.add_edge(TOOLS, CALL_MODEL)

    return CompiledAgent(
        graph=builder.compile(checkpointer=checkpointer),
        agent_node_id=agent.id,
        output_node_id=output.id,
        output_format=output.data.format,
        memory=agent.data.memory,
        tool_index=tool_index,
    )
