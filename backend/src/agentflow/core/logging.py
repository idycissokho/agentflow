"""Structured JSON logging with secret masking."""

from __future__ import annotations

import json
import logging
import re
import sys
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Any

MASK = "***"

# Well-known key shapes (Google AI, Groq) and "key=value" style secrets.
_SECRET_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"AIza[0-9A-Za-z_\-]{20,}"),
    re.compile(r"gsk_[0-9A-Za-z]{20,}"),
    re.compile(r"(?i)((?:api[_-]?key|token|secret|password)[\"']?\s*[:=]\s*[\"']?)[^\s\"',}]+"),
)

_STANDARD_ATTRS = frozenset(
    logging.LogRecord("", 0, "", 0, "", None, None).__dict__.keys() | {"message", "asctime"}
)


def mask_secrets(text: str, extra_secrets: Iterable[str] = ()) -> str:
    """Replace every known secret in ``text`` by ``***``."""
    for secret in extra_secrets:
        if secret:
            text = text.replace(secret, MASK)
    for pattern in _SECRET_PATTERNS:
        text = pattern.sub(lambda m: (m.group(1) if m.groups() else "") + MASK, text)
    return text


class JsonFormatter(logging.Formatter):
    """Render each record as one JSON line, secrets masked."""

    def __init__(self, extra_secrets: Iterable[str] = ()) -> None:
        super().__init__()
        self._secrets = tuple(extra_secrets)

    def format(self, record: logging.LogRecord) -> str:
        """Serialize the record (message, level, logger, extras, exception)."""
        payload: dict[str, Any] = {
            "ts": datetime.fromtimestamp(record.created, tz=UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for key, value in record.__dict__.items():
            if key not in _STANDARD_ATTRS and not key.startswith("_"):
                payload[key] = value
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return mask_secrets(json.dumps(payload, default=str, ensure_ascii=False), self._secrets)


def configure_logging(level: str = "INFO", extra_secrets: Iterable[str] = ()) -> None:
    """Install the JSON formatter on the root logger (idempotent)."""
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter(extra_secrets))
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level)
