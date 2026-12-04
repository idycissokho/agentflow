"""Application settings loaded from the environment (12-factor)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

LlmProvider = Literal["google", "groq", "ollama", "openrouter"]
LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR"]

_REPO_ROOT = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    """Every environment-dependent value of the server.

    API keys are stored as ``SecretStr`` so they never leak through ``repr`` or logs.
    """

    model_config = SettingsConfigDict(
        env_file=(_REPO_ROOT / ".env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AgentFlow"
    environment: Literal["dev", "test", "prod"] = "dev"
    log_level: LogLevel = "INFO"

    workspace_dir: Path = Field(default=_REPO_ROOT / "workspace")
    database_url: str = f"sqlite:///{_REPO_ROOT / 'backend' / 'agentflow.db'}"
    checkpoint_db: Path = Field(default=_REPO_ROOT / "backend" / "checkpoints.db")
    cors_origins: list[str] = ["http://localhost:5173"]
    sse_ping_seconds: float = Field(default=15, gt=0)

    llm_provider: LlmProvider = "google"
    llm_model: str = ""
    """Model used by an agent block whose model field is left empty (e.g. openai/gpt-oss-120b)."""
    google_api_key: SecretStr | None = None
    groq_api_key: SecretStr | None = None
    openrouter_api_key: SecretStr | None = None
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    ollama_base_url: str = "http://localhost:11434"
    llm_max_tokens: int = Field(default=4096, ge=256)
    """Maximum tokens of one model answer (reasoning models think before answering)."""

    def secret_values(self) -> list[str]:
        """Return the raw secret values, used by the log filter to mask them."""
        secrets = (self.google_api_key, self.groq_api_key, self.openrouter_api_key)
        return [s.get_secret_value() for s in secrets if s and s.get_secret_value()]


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide settings (cached; override with ``Depends`` in tests)."""
    return Settings()
