"""Compiler tests with the scripted fake model (no network)."""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.types import Command
from openpyxl import load_workbook

from agentflow.compiler.compiler import CompiledAgent, compile_workflow
from agentflow.compiler.nodes import METHOD_PROMPT, REFUSAL_PREFIX, SAFETY_PROMPT
from agentflow.compiler.translator import EventTranslator
from agentflow.domain.events import EventDraft
from agentflow.domain.validation import WorkflowInvalidError
from agentflow.domain.workflow import Workflow
from agentflow.llm.fake import FINAL_FALLBACK, FakeToolCallingModel, tool_call

EXAMPLE = Path(__file__).resolve().parents[4] / "examples" / "wf-notes.json"
NOTES = "notes_M2GL.xlsx"

Mutation = Callable[[dict[str, Any]], None]


def _workflow(mutate: Mutation | None = None) -> Workflow:
    data: dict[str, Any] = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    if mutate:
        mutate(data)
    return Workflow.model_validate(data)


def _set(node_id: str, **values: Any) -> Mutation:
    def mutate(d: dict[str, Any]) -> None:
        next(n for n in d["nodes"] if n["id"] == node_id)["data"].update(values)

    return mutate


class Harness:
    """Compiles the example with a fake model and streams it like the run manager will."""

    def __init__(self, workspace: Path) -> None:
        self.workspace = workspace
        self.fake = FakeToolCallingModel()

    def compile(
        self,
        responses: list[AIMessage],
        mutate: Mutation | None = None,
        checkpointer: Any = None,
    ) -> CompiledAgent:
        self.fake = FakeToolCallingModel(responses=responses)
        return compile_workflow(
            _workflow(mutate),
            checkpointer or InMemorySaver(),
            lambda _cfg: self.fake,
            self.workspace,
            "server-model",
        )

    @staticmethod
    async def stream(agent: CompiledAgent, payload: Any, thread: str = "t1") -> list[EventDraft]:
        translator = EventTranslator(agent)
        events: list[EventDraft] = []
        async for mode, chunk in agent.graph.astream(
            payload, {"configurable": {"thread_id": thread}}, stream_mode=["updates", "custom"]
        ):
            events += translator.translate(mode, chunk)
        return events

    async def start(self, agent: CompiledAgent, text: str = "Bonjour") -> list[EventDraft]:
        return await self.stream(agent, {"messages": [HumanMessage(text)], "iterations": 0})

    async def resume(self, agent: CompiledAgent, *decisions: dict[str, Any]) -> list[EventDraft]:
        return await self.stream(agent, Command(resume={"decisions": list(decisions)}))


def _kinds(events: list[EventDraft]) -> list[tuple[str, str | None]]:
    return [(e.event, e.node_id) for e in events]


def _ai(content: str = "", *calls: dict[str, Any]) -> AIMessage:
    return AIMessage(content=content, tool_calls=list(calls))


WRITE_F1 = tool_call(
    "excel_ecrire_cellules",
    {"fichier": NOTES, "feuille": "Agents IA", "cellules": {"F1": "Moyenne"}},
    "w1",
)
READ_INFOS = tool_call(
    "excel_lire_plage", {"fichier": NOTES, "feuille": "Infos", "plage": "A4:C9"}, "r1"
)


@pytest.fixture
def h(workspace: Path) -> Harness:
    return Harness(workspace)


def _cell(workspace: Path, ref: str, sheet: str = "Agents IA") -> object:
    return load_workbook(workspace / "data" / NOTES)[sheet][ref].value


# ------------------------------------------------------------------ graph shape and tools


def test_graph_has_expected_nodes_and_edges(h: Harness) -> None:
    graph = h.compile([]).graph.get_graph()

    assert set(graph.nodes) == {"__start__", "call_model", "human_review", "tools", "__end__"}
    edges = {(e.source, e.target) for e in graph.edges}
    assert {
        ("__start__", "call_model"),
        ("call_model", "human_review"),
        ("call_model", "__end__"),
        ("human_review", "tools"),
        ("human_review", "call_model"),
        ("tools", "call_model"),
    } <= edges


def test_tools_are_bound_and_indexed_by_block(h: Harness) -> None:
    agent = h.compile([])

    assert set(h.fake.bound_tools) == {
        "excel_lister_feuilles",
        "excel_lire_plage",
        "excel_ecrire_cellules",
        "excel_ajouter_feuille",
        "excel_creer_classeur",
        "fs_lister",
        "fs_lire_texte",
        "fs_ecrire_texte",
        "fs_creer_dossier",
        "fs_deplacer",
    }
    assert agent.tool_index["excel_lire_plage"] == "excel"
    assert agent.tool_index["fs_deplacer"] == "fs"
    assert (agent.agent_node_id, agent.output_node_id, agent.output_format) == (
        "agent",
        "out",
        "markdown",
    )
    assert agent.memory is True


def test_exposed_tools_follow_permissions(h: Harness) -> None:
    def mutate(d: dict[str, Any]) -> None:
        _set("excel", allow_write=False)(d)
        _set("fs", allow_write=False, allow_delete=True)(d)

    h.compile([], mutate)

    assert set(h.fake.bound_tools) == {
        "excel_lister_feuilles",
        "excel_lire_plage",
        "fs_lister",
        "fs_lire_texte",
        "fs_supprimer",
    }


def test_agent_without_tools_is_not_bound(h: Harness) -> None:
    def mutate(d: dict[str, Any]) -> None:
        d["nodes"] = [n for n in d["nodes"] if n["type"] not in ("excel_tool", "fs_tool")]
        d["edges"] = [e for e in d["edges"] if e.get("targetHandle") != "tools"]

    agent = h.compile([], mutate)

    assert h.fake.bound_tools == []
    assert agent.tool_index == {}


def test_invalid_workflow_is_refused(h: Harness) -> None:
    with pytest.raises(WorkflowInvalidError) as excinfo:
        h.compile([], _set("excel", root="inexistant"))

    assert [i.code for i in excinfo.value.issues] == ["ROOT_NOT_FOUND"]


def test_duplicate_tool_type_is_refused(h: Harness) -> None:
    def mutate(d: dict[str, Any]) -> None:
        d["nodes"].append({"id": "excel2", "type": "excel_tool", "data": {"root": "data"}})
        d["edges"].append(
            {"id": "e5", "source": "excel2", "target": "agent", "targetHandle": "tools"}
        )

    with pytest.raises(WorkflowInvalidError) as excinfo:
        h.compile([], mutate)

    assert [(i.node_id, i.code) for i in excinfo.value.issues] == [("excel2", "TOOL_DUPLICATE")]


# ------------------------------------------------------------------ plain answer


async def test_plain_answer_lights_agent_then_output(h: Harness) -> None:
    agent = h.compile([_ai("Bonjour, je suis prêt.")])

    events = await h.start(agent)

    assert _kinds(events) == [
        ("node_start", "agent"),
        ("node_end", "agent"),
        ("node_start", "out"),
        ("message", "out"),
        ("node_end", "out"),
    ]
    assert events[3].payload == {"content": "Bonjour, je suis prêt.", "format": "markdown"}


async def test_system_prompt_and_safety_rules_are_sent_first(h: Harness) -> None:
    agent = h.compile([_ai("ok")], _set("agent", system_prompt="Tu es un assistant."))

    await h.start(agent, "Salut")

    first = h.fake.calls[0]
    assert isinstance(first[0], SystemMessage)
    system = first[0].text
    assert system.startswith("Tu es un assistant.\n\nClasseurs disponibles")
    assert system.endswith(f"\n\n{METHOD_PROMPT}\n\n{SAFETY_PROMPT}")
    assert isinstance(first[1], HumanMessage)


async def test_list_content_is_flattened(h: Harness) -> None:
    agent = h.compile([AIMessage(content=[{"type": "text", "text": "Bon"}, "jour"])])

    events = await h.start(agent)

    assert events[3].payload["content"] == "Bonjour"


# ------------------------------------------------------------------ read tools (no review)


async def test_read_tool_runs_without_review(h: Harness) -> None:
    agent = h.compile([_ai("", READ_INFOS), _ai("Lu.")])

    events = await h.start(agent)

    assert _kinds(events) == [
        ("node_start", "agent"),
        ("node_end", "agent"),
        ("tool_call", "excel"),
        ("node_start", "excel"),
        ("node_end", "excel"),
        ("tool_result", "excel"),
        ("node_start", "agent"),
        ("node_end", "agent"),
        ("node_start", "out"),
        ("message", "out"),
        ("node_end", "out"),
    ]
    assert events[2].payload == {
        "tool_call_id": "r1",
        "tool": "excel_lire_plage",
        "args": READ_INFOS["args"],
    }
    result = events[5].payload
    assert result["is_error"] is False
    assert "Agents IA" in result["result"]
    assert isinstance(result["duration_ms"], int)
    tool_message = h.fake.calls[1][-1]
    assert isinstance(tool_message, ToolMessage)
    assert tool_message.tool_call_id == "r1"


async def test_tool_error_becomes_message_and_agent_continues(h: Harness) -> None:
    bad = tool_call("excel_lire_plage", {"fichier": NOTES, "feuille": "Maths2", "plage": "A1"}, "x")
    agent = h.compile([_ai("", bad), _ai("Je corrige.")])

    events = await h.start(agent)

    result = next(e for e in events if e.event == "tool_result")
    assert result.payload["is_error"] is True
    assert "Feuille inconnue : Maths2" in result.payload["result"]
    assert events[-2].payload["content"] == "Je corrige."


async def test_invalid_arguments_become_error_message(h: Harness) -> None:
    bad = tool_call("excel_lire_plage", {"fichier": NOTES}, "x")
    agent = h.compile([_ai("", bad), _ai("ok")])

    events = await h.start(agent)

    result = next(e for e in events if e.event == "tool_result")
    assert result.payload["is_error"] is True


async def test_unknown_tool_is_reported_on_agent_block(h: Harness) -> None:
    agent = h.compile([_ai("", tool_call("python_exec", {"code": "1"}, "u1")), _ai("ok")])

    events = await h.start(agent)

    call = next(e for e in events if e.event == "tool_call")
    result = next(e for e in events if e.event == "tool_result")
    assert call.node_id == "agent"
    assert result.node_id == "agent"
    assert result.payload["is_error"] is True


# ------------------------------------------------------------------ human review


async def test_write_interrupts_before_execution(h: Harness, workspace: Path) -> None:
    agent = h.compile([_ai("J'ajoute la colonne.", WRITE_F1), _ai("Fait.")])

    events = await h.start(agent)

    assert _kinds(events)[-2:] == [("tool_call", "excel"), ("interrupt", "agent")]
    actions = events[-1].payload["actions"]
    assert actions == [
        {
            "tool_call_id": "w1",
            "tool": "excel_ecrire_cellules",
            "args": WRITE_F1["args"],
            "description": (
                "Écrit des valeurs dans des cellules d'une feuille existante. "
                f"(fichier = {NOTES}, feuille = Agents IA)"
            ),
        }
    ]
    assert _cell(workspace, "F1") is None
    snapshot = await agent.graph.aget_state({"configurable": {"thread_id": "t1"}})
    assert snapshot.next == ("human_review",)


async def test_approved_write_is_executed(h: Harness, workspace: Path) -> None:
    agent = h.compile([_ai("", WRITE_F1), _ai("Colonne ajoutée.")])
    await h.start(agent)

    events = await h.resume(agent, {"tool_call_id": "w1", "approve": True})

    assert _cell(workspace, "F1") == "Moyenne"
    result = next(e for e in events if e.event == "tool_result")
    assert result.payload["is_error"] is False
    assert "1 cellule(s) écrite(s)" in result.payload["result"]
    assert events[-2].payload["content"] == "Colonne ajoutée."


async def test_refused_write_is_not_executed_and_model_is_told(h: Harness, workspace: Path) -> None:
    agent = h.compile([_ai("", WRITE_F1), _ai("D'accord, je n'écris pas.")])
    await h.start(agent)

    events = await h.resume(agent, {"tool_call_id": "w1", "approve": False, "comment": "Pas ici"})

    assert _cell(workspace, "F1") is None
    result = next(e for e in events if e.event == "tool_result")
    assert result.node_id == "excel"
    assert result.payload["is_error"] is True
    assert result.payload["result"] == f"{REFUSAL_PREFIX} : Pas ici."
    told = h.fake.calls[1][-1]
    assert isinstance(told, ToolMessage)
    assert told.content == f"{REFUSAL_PREFIX} : Pas ici."
    assert ("node_start", "excel") not in _kinds(events)


async def test_missing_decision_counts_as_refusal(h: Harness, workspace: Path) -> None:
    agent = h.compile([_ai("", WRITE_F1), _ai("ok")])
    await h.start(agent)

    events = await h.stream(agent, Command(resume={"unexpected": True}))

    assert _cell(workspace, "F1") is None
    result = next(e for e in events if e.event == "tool_result")
    assert result.payload["result"] == f"{REFUSAL_PREFIX} : aucun motif donné."


async def test_batch_is_reviewed_once_and_partially_approved(h: Harness, workspace: Path) -> None:
    write_f2 = tool_call(
        "excel_ecrire_cellules",
        {"fichier": NOTES, "feuille": "Agents IA", "cellules": {"F2": 13.9}},
        "w2",
    )
    agent = h.compile([_ai("", READ_INFOS, WRITE_F1, write_f2), _ai("ok")])

    events = await h.start(agent)

    interrupts = [e for e in events if e.event == "interrupt"]
    assert len(interrupts) == 1
    assert [a["tool_call_id"] for a in interrupts[0].payload["actions"]] == ["w1", "w2"]

    events = await h.resume(
        agent,
        {"tool_call_id": "w1", "approve": True},
        {"tool_call_id": "w2", "approve": False, "comment": "   "},
    )

    assert (_cell(workspace, "F1"), _cell(workspace, "F2")) == ("Moyenne", None)
    results = {e.payload["tool_call_id"]: e.payload for e in events if e.event == "tool_result"}
    assert set(results) == {"r1", "w1", "w2"}
    assert results["w2"]["is_error"] is True
    assert results["r1"]["is_error"] is False
    order = [m.tool_call_id for m in h.fake.calls[1] if isinstance(m, ToolMessage)]
    assert order == ["w2", "r1", "w1"]  # refusal first, then execution in the model's order


async def test_no_interrupt_when_human_review_is_off(h: Harness, workspace: Path) -> None:
    agent = h.compile([_ai("", WRITE_F1), _ai("ok")], _set("excel", human_review=False))

    events = await h.start(agent)

    assert "interrupt" not in [e.event for e in events]
    assert _cell(workspace, "F1") == "Moyenne"


# ------------------------------------------------------------------ iteration limit


async def test_max_iterations_stops_the_loop(h: Harness) -> None:
    looping = [_ai("", {**READ_INFOS, "id": f"r{i}"}) for i in range(10)]
    agent = h.compile(looping, _set("agent", max_iterations=2))

    events = await h.start(agent)

    assert len(h.fake.calls) == 2
    message = next(e for e in events if e.event == "message")
    assert "limite de 2 itérations" in message.payload["content"]


async def test_iterations_reset_on_each_run(h: Harness) -> None:
    agent = h.compile([_ai("un"), _ai("deux")], _set("agent", max_iterations=1))

    first = await h.start(agent, "1")
    second = await h.start(agent, "2")

    assert next(e for e in first if e.event == "message").payload["content"] == "un"
    assert next(e for e in second if e.event == "message").payload["content"] == "deux"
    assert len(h.fake.calls[1]) == 4  # system + human + ai + human: memory kept


async def test_script_exhaustion_terminates(h: Harness) -> None:
    agent = h.compile([])

    events = await h.start(agent)

    assert events[-2].payload["content"] == FINAL_FALLBACK


# ------------------------------------------------------------------ SQLite persistence


async def test_resume_survives_recompilation_with_sqlite(
    h: Harness, workspace: Path, tmp_path: Path
) -> None:
    db = str(tmp_path / "checkpoints.db")
    script = [_ai("", WRITE_F1), _ai("Fait.")]

    async with AsyncSqliteSaver.from_conn_string(db) as saver:
        first = h.compile(script, checkpointer=saver)
        await h.start(first)

    async with AsyncSqliteSaver.from_conn_string(db) as saver:
        second = h.compile(script[1:], checkpointer=saver)  # fresh process, same thread
        events = await h.resume(second, {"tool_call_id": "w1", "approve": True})

    assert _cell(workspace, "F1") == "Moyenne"
    assert events[-2].payload["content"] == "Fait."


async def test_empty_truncated_answer_is_explained(h: Harness) -> None:
    truncated = AIMessage(content="", response_metadata={"finish_reason": "length"})
    agent = h.compile([truncated])

    events = await h.start(agent)

    message = next(e for e in events if e.event == "message")
    assert "coupée par la limite de longueur" in message.payload["content"]


async def test_empty_answer_without_reason_is_explained(h: Harness) -> None:
    agent = h.compile([AIMessage(content="")])

    events = await h.start(agent)

    message = next(e for e in events if e.event == "message")
    assert "raison : inconnue" in message.payload["content"]


async def test_agent_is_told_which_workbooks_exist(h: Harness) -> None:
    agent = h.compile([AIMessage(content="ok")])

    await h.start(agent)

    system = h.fake.calls[0][0].content
    assert (
        "Classeurs disponibles pour l'outil Excel « excel » (dossier « data ») : notes_M2GL.xlsx."
        in system
    )
