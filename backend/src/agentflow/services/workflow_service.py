"""Workflow use cases: CRUD with optimistic concurrency, and validation."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from sqlalchemy.orm import Session, sessionmaker

from agentflow.core.errors import BadRequestError, ConflictError, NotFoundError
from agentflow.domain.validation import ValidationIssue, validate_workflow
from agentflow.domain.workflow import Provider, Workflow
from agentflow.persistence import repositories as repo
from agentflow.persistence.models import WorkflowRow


@dataclass(frozen=True)
class VersionedWorkflow:
    """A workflow and its version (sent as ``ETag``)."""

    workflow: Workflow
    version: int


@dataclass(frozen=True)
class WorkflowInfo:
    """Summary of a saved workflow."""

    id: str
    name: str
    version: int
    updated_at: datetime


def _versioned(row: WorkflowRow) -> VersionedWorkflow:
    return VersionedWorkflow(Workflow.model_validate(row.data), row.version)


class WorkflowService:
    """Stores workflows as JSON documents."""

    def __init__(
        self,
        sessions: sessionmaker[Session],
        workspace_dir: Path,
        providers: frozenset[Provider],
        default_provider: Provider,
        default_model: str = "",
    ) -> None:
        self._sessions = sessions
        self._workspace_dir = workspace_dir
        self._providers = providers
        self._default_provider = default_provider
        self._default_model = default_model

    def summaries(self, limit: int, cursor: str | None) -> list[WorkflowInfo]:
        """Workflows ordered by id, after ``cursor``."""
        with self._sessions() as session:
            return [
                WorkflowInfo(r.id, r.name, r.version, r.updated_at)
                for r in repo.list_workflows(session, limit, cursor)
            ]

    def create(self, wf: Workflow) -> VersionedWorkflow:
        """Save a new workflow; ``ConflictError`` if the id is taken."""
        with self._sessions.begin() as session:
            if repo.get_workflow(session, wf.id) is not None:
                raise ConflictError(f"Un workflow d'identifiant « {wf.id} » existe déjà.")
            row = repo.add_workflow(session, wf.id, wf.name, wf.model_dump(mode="json"))
            return _versioned(row)

    def get(self, workflow_id: str) -> VersionedWorkflow:
        """Load a workflow; ``NotFoundError`` if absent."""
        with self._sessions() as session:
            return _versioned(self._row(session, workflow_id))

    def replace(self, workflow_id: str, wf: Workflow, if_match: int | None) -> VersionedWorkflow:
        """Replace a workflow (idempotent PUT); ``ConflictError`` on a stale version."""
        if wf.id != workflow_id:
            raise BadRequestError(
                f"L'identifiant du corps ({wf.id}) diffère de celui de l'URL ({workflow_id})."
            )
        with self._sessions.begin() as session:
            row = self._row(session, workflow_id)
            if if_match is not None and if_match != row.version:
                raise ConflictError(
                    f"Version obsolète : {if_match} envoyée, {row.version} enregistrée. "
                    "Rechargez le workflow avant d'enregistrer.",
                    errors=[{"expected_version": row.version}],
                )
            data = wf.model_dump(mode="json")
            if data != row.data or wf.name != row.name:
                repo.replace_workflow(session, row, wf.name, data)
            return _versioned(row)

    def validate(self, workflow_id: str) -> list[ValidationIssue]:
        """Semantic validation of a saved workflow."""
        wf = self.get(workflow_id).workflow
        return validate_workflow(
            wf, self._workspace_dir, self._providers, self._default_provider, self._default_model
        )

    @staticmethod
    def _row(session: Session, workflow_id: str) -> WorkflowRow:
        row = repo.get_workflow(session, workflow_id)
        if row is None:
            raise NotFoundError(f"Workflow introuvable : {workflow_id}")
        return row
