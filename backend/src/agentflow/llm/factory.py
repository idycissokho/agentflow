"""Chat-model factory: the provider is chosen per agent block or by ``LLM_PROVIDER``."""

from __future__ import annotations

from collections.abc import Callable

from langchain_core.language_models import BaseChatModel

from agentflow.core.config import Settings
from agentflow.domain.workflow import AgentConfig, Provider

LlmFactory = Callable[[AgentConfig], BaseChatModel]


class LlmConfigurationError(Exception):
    """The server cannot build the requested model (missing key, unknown provider)."""


def available_providers(settings: Settings) -> frozenset[Provider]:
    """Providers usable with the server credentials (Ollama needs no key)."""
    providers: set[Provider] = {"ollama"}
    if settings.google_api_key and settings.google_api_key.get_secret_value():
        providers.add("google")
    if settings.groq_api_key and settings.groq_api_key.get_secret_value():
        providers.add("groq")
    if settings.openrouter_api_key and settings.openrouter_api_key.get_secret_value():
        providers.add("openrouter")
    return frozenset(providers)


def create_chat_model(cfg: AgentConfig, settings: Settings) -> BaseChatModel:
    """Instantiate the chat model of an agent block (no network call at construction).

    Raises:
        LlmConfigurationError: if the provider's key is not configured.
    """
    model = cfg.model.strip() or settings.llm_model.strip()
    if not model:
        raise LlmConfigurationError(
            "Aucun modèle : renseignez-le dans le bloc Agent "
            "ou définissez LLM_MODEL sur le serveur."
        )
    cfg = cfg.model_copy(update={"model": model})
    provider = cfg.resolved_provider(settings.llm_provider)
    if provider == "ollama":
        from langchain_ollama import ChatOllama

        return ChatOllama(
            model=cfg.model,
            temperature=cfg.temperature,
            base_url=settings.ollama_base_url,
            num_predict=settings.llm_max_tokens,
        )
    keys = {
        "google": ("GOOGLE_API_KEY", settings.google_api_key),
        "groq": ("GROQ_API_KEY", settings.groq_api_key),
        "openrouter": ("OPENROUTER_API_KEY", settings.openrouter_api_key),
    }
    variable, key = keys[provider]
    if key is None or not key.get_secret_value():
        raise LlmConfigurationError(
            f"Aucune clé configurée pour le fournisseur « {provider} » ({variable})."
        )
    if provider == "google":
        from langchain_google_genai import ChatGoogleGenerativeAI

        return ChatGoogleGenerativeAI(
            model=cfg.model,
            temperature=cfg.temperature,
            google_api_key=key,
            max_output_tokens=settings.llm_max_tokens,
        )
    if provider == "openrouter":
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model_name=cfg.model,
            temperature=cfg.temperature,
            openai_api_key=key,
            openai_api_base=settings.openrouter_base_url,
            max_tokens=settings.llm_max_tokens,
            default_headers={"X-Title": "AgentFlow"},
        )
    from langchain_groq import ChatGroq

    return ChatGroq(
        model_name=cfg.model,
        temperature=cfg.temperature,
        groq_api_key=key,
        max_tokens=settings.llm_max_tokens,
    )


def make_llm_factory(settings: Settings) -> LlmFactory:
    """Bind the factory to the server settings (replaced by the fake model in tests)."""

    def factory(cfg: AgentConfig) -> BaseChatModel:
        return create_chat_model(cfg, settings)

    return factory
