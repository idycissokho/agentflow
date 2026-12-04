"""Business exceptions and their mapping to Problem Details (RFC 9457)."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)

PROBLEM_JSON = "application/problem+json"
_TYPE_BASE = "https://agentflow.local/problems/"


class AppError(Exception):
    """Base class of every business error; carries its HTTP status and problem type."""

    status: int = 500
    code: str = "internal-error"
    title: str = "Erreur interne"

    def __init__(self, detail: str, errors: list[dict[str, Any]] | None = None) -> None:
        super().__init__(detail)
        self.detail = detail
        self.errors = errors or []


class NotFoundError(AppError):
    """The requested resource does not exist."""

    status = 404
    code = "not-found"
    title = "Ressource introuvable"


class ConflictError(AppError):
    """The request conflicts with the current state (version, run status…)."""

    status = 409
    code = "conflict"
    title = "Conflit d'état"


class BadRequestError(AppError):
    """The request is malformed."""

    status = 400
    code = "bad-request"
    title = "Requête invalide"


class PayloadTooLargeError(AppError):
    """The uploaded file exceeds the allowed size."""

    status = 413
    code = "payload-too-large"
    title = "Fichier trop volumineux"


class UnprocessableError(AppError):
    """The request is well-formed but semantically invalid (e.g. invalid workflow)."""

    status = 422
    code = "unprocessable"
    title = "Contenu non valide"


def problem_response(
    request: Request,
    *,
    status: int,
    code: str,
    title: str,
    detail: str,
    errors: list[dict[str, Any]] | None = None,
) -> JSONResponse:
    """Build an ``application/problem+json`` response."""
    body: dict[str, Any] = {
        "type": _TYPE_BASE + code,
        "title": title,
        "status": status,
        "detail": detail,
        "instance": request.url.path,
        "errors": errors or [],
    }
    return JSONResponse(status_code=status, content=body, media_type=PROBLEM_JSON)


async def _app_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AppError)  # noqa: S101 — guaranteed by registration
    return problem_response(
        request,
        status=exc.status,
        code=exc.code,
        title=exc.title,
        detail=exc.detail,
        errors=exc.errors,
    )


async def _validation_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)  # noqa: S101
    errors = [
        {"loc": list(err.get("loc", ())), "msg": err.get("msg", ""), "type": err.get("type", "")}
        for err in exc.errors()
    ]
    return problem_response(
        request,
        status=422,
        code="validation-error",
        title="Données invalides",
        detail="La requête ne respecte pas le schéma attendu.",
        errors=errors,
    )


async def _http_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)  # noqa: S101
    return problem_response(
        request,
        status=exc.status_code,
        code=f"http-{exc.status_code}",
        title=str(exc.detail),
        detail=str(exc.detail),
    )


async def _unhandled_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("unhandled error", extra={"path": request.url.path})
    return problem_response(
        request,
        status=500,
        code="internal-error",
        title="Erreur interne",
        detail="Une erreur inattendue est survenue.",
    )


def register_error_handlers(app: FastAPI) -> None:
    """Map every error to a Problem Details response (never a stack trace)."""
    app.add_exception_handler(AppError, _app_error_handler)
    app.add_exception_handler(RequestValidationError, _validation_handler)
    app.add_exception_handler(StarletteHTTPException, _http_handler)
    app.add_exception_handler(Exception, _unhandled_handler)
