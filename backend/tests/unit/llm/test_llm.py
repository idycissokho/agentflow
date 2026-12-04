"""LLM factory (no network: constructors only) and the fake model."""

from __future__ import annotations

import pytest
from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.tools import tool
from pydantic import SecretStr

from agentflow.core.config import Settings
from agentflow.domain.workflow import AgentConfig
from agentflow.llm.factory import (
    LlmConfigurationError,
    available_providers,
    create_chat_model,
    make_llm_factory,
)
from agentflow.llm.fake import FINAL_FALLBACK, FakeToolCallingModel, tool_call


def _settings(**values: object) -> Settings:
    defaults: dict[str, object] = {
        "google_api_key": None,
        "groq_api_key": None,
        "openrouter_api_key": None,
    }
    return Settings(_env_file=None, **{**defaults, **values})  # type: ignore[arg-type]


def test_available_providers() -> None:
    assert available_providers(_settings()) == {"ollama"}
    assert available_providers(
        _settings(google_api_key=SecretStr("g"), groq_api_key=SecretStr("q"))
    ) == {"ollama", "google", "groq"}
    assert available_providers(_settings(google_api_key=SecretStr(""))) == {"ollama"}


def test_google_model() -> None:
    model = create_chat_model(
        AgentConfig(model="gemini-3.5-flash-lite", temperature=0.2),
        _settings(google_api_key=SecretStr("fake-google")),
    )

    assert type(model).__name__ == "ChatGoogleGenerativeAI"
    assert model.temperature == 0.2  # type: ignore[attr-defined]


def test_groq_model() -> None:
    model = create_chat_model(
        AgentConfig(provider="groq", model="llama-3.3-70b-versatile"),
        _settings(groq_api_key=SecretStr("fake-groq")),
    )

    assert type(model).__name__ == "ChatGroq"
    assert model.max_tokens == 4096  # type: ignore[attr-defined]


def test_ollama_model_needs_no_key() -> None:
    model = create_chat_model(
        AgentConfig(model="llama3.2:3b"), _settings(ollama_base_url="http://ollama:11434")
    )

    assert type(model).__name__ == "ChatOllama"
    assert model.base_url == "http://ollama:11434"  # type: ignore[attr-defined]


def test_default_provider_applies() -> None:
    model = create_chat_model(AgentConfig(model="mixtral"), _settings(llm_provider="ollama"))

    assert type(model).__name__ == "ChatOllama"


@pytest.mark.parametrize(
    ("cfg", "variable"),
    [
        (AgentConfig(model="gemini-x"), "GOOGLE_API_KEY"),
        (AgentConfig(provider="groq", model="m"), "GROQ_API_KEY"),
    ],
)
def test_missing_key_is_explicit(cfg: AgentConfig, variable: str) -> None:
    with pytest.raises(LlmConfigurationError, match=variable):
        create_chat_model(cfg, _settings())


def test_make_llm_factory_binds_settings() -> None:
    factory = make_llm_factory(_settings())

    assert type(factory(AgentConfig(model="qwen:7b"))).__name__ == "ChatOllama"


# ------------------------------------------------------------------ fake model


@tool
def ping(text: str) -> str:
    """Echo."""
    return text


def test_fake_replays_script_then_falls_back() -> None:
    fake = FakeToolCallingModel(
        responses=[AIMessage(content="", tool_calls=[tool_call("ping", {"text": "a"}, "1")])]
    )
    bound = fake.bind_tools([ping])

    first = bound.invoke([HumanMessage("x")])
    second = bound.invoke([HumanMessage("y")])

    assert fake.bound_tools == ["ping"]
    assert isinstance(first, AIMessage)
    assert first.tool_calls[0]["name"] == "ping"
    assert second.content == FINAL_FALLBACK
    assert [m[0].content for m in fake.calls] == ["x", "y"]


def test_fake_returns_copies() -> None:
    script = AIMessage(content="same")
    fake = FakeToolCallingModel(responses=[script, script])

    a, b = fake.invoke("1"), fake.invoke("2")

    assert a is not b
    assert a.content == b.content == "same"


def test_fake_records_non_tool_bindings() -> None:
    fake = FakeToolCallingModel()

    fake.bind_tools([{"name": "x"}])

    assert fake.bound_tools == ["{'name': 'x'}"]


def test_empty_model_uses_server_default() -> None:
    model = create_chat_model(
        AgentConfig(model=""),
        _settings(
            llm_provider="groq", llm_model="openai/gpt-oss-120b", groq_api_key=SecretStr("k")
        ),
    )

    assert type(model).__name__ == "ChatGroq"
    assert model.model_name == "openai/gpt-oss-120b"  # type: ignore[attr-defined]


def test_no_model_anywhere_is_explicit() -> None:
    with pytest.raises(LlmConfigurationError, match="LLM_MODEL"):
        create_chat_model(AgentConfig(model=""), _settings())


def test_openrouter_model_and_inference() -> None:
    settings = _settings(openrouter_api_key=SecretStr("or-key"))
    model = create_chat_model(AgentConfig(model="google/gemma-4-31b-it:free"), settings)

    assert type(model).__name__ == "ChatOpenAI"
    assert model.model_name == "google/gemma-4-31b-it:free"  # type: ignore[attr-defined]
    assert model.openai_api_base == "https://openrouter.ai/api/v1"  # type: ignore[attr-defined]
    assert "openrouter" in available_providers(settings)


def test_openrouter_without_key_is_explicit() -> None:
    with pytest.raises(LlmConfigurationError, match="OPENROUTER_API_KEY"):
        create_chat_model(AgentConfig(provider="openrouter", model="x:free"), _settings())
