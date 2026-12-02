# AgentFlow API (FastAPI + LangGraph)
FROM python:3.11-slim AS base

COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Dependencies first (cached layer), then the code.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY src ./src
COPY alembic ./alembic
COPY alembic.ini ./
RUN uv sync --frozen --no-dev

RUN useradd --create-home --uid 1000 agentflow \
    && mkdir -p /data /workspace \
    && chown -R agentflow /data /workspace
USER agentflow

ENV PATH="/app/.venv/bin:$PATH" \
    WORKSPACE_DIR=/workspace \
    DATABASE_URL=sqlite:////data/agentflow.db \
    CHECKPOINT_DB=/data/checkpoints.db \
    CORS_ORIGINS='["http://localhost:8080"]'

EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')"

CMD ["uvicorn", "agentflow.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
