"""FastAPI dependencies: services built once per application in the lifespan."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Request

from agentflow.services.run_service import RunManager
from agentflow.services.workflow_service import WorkflowService


def workflow_service(request: Request) -> WorkflowService:
    """The workflow service of the running application."""
    service: WorkflowService = request.app.state.workflow_service
    return service


def run_manager(request: Request) -> RunManager:
    """The run manager of the running application."""
    manager: RunManager = request.app.state.run_manager
    return manager


WorkflowServiceDep = Annotated[WorkflowService, Depends(workflow_service)]
RunManagerDep = Annotated[RunManager, Depends(run_manager)]
