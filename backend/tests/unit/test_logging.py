"""Structured logging must emit JSON and never leak secrets."""

from __future__ import annotations

import json
import logging
import sys

import pytest
from pydantic import SecretStr

from agentflow.core.config import Settings
from agentflow.core.logging import MASK, JsonFormatter, configure_logging, mask_secrets


def _record(msg: str, **extra: object) -> logging.LogRecord:
    record = logging.LogRecord("agentflow.test", logging.INFO, __file__, 1, msg, None, None)
    for key, value in extra.items():
        setattr(record, key, value)
    return record


@pytest.mark.parametrize(
    "text",
    [
        "key AIzaSyA1234567890abcdefghijklmnop used",
        "groq gsk_abcdefghijklmnopqrstuvwxyz0123 used",
        "api_key=supersecretvalue",
        'token: "abc.def.ghi"',
    ],
)
def test_known_secret_shapes_are_masked(text: str) -> None:
    masked = mask_secrets(text)

    assert MASK in masked
    for leaked in ("AIzaSyA123", "gsk_abc", "supersecretvalue", "abc.def.ghi"):
        assert leaked not in masked


def test_configured_secret_is_masked() -> None:
    assert mask_secrets("value=plainkey42", ["plainkey42"]) == f"value={MASK}"


def test_text_without_secret_is_unchanged() -> None:
    assert mask_secrets("Lecture de la feuille Infos") == "Lecture de la feuille Infos"


def test_formatter_outputs_json_with_extras() -> None:
    line = JsonFormatter().format(_record("tool call", run_id="r1", duration_ms=12))
    payload = json.loads(line)

    assert payload["message"] == "tool call"
    assert payload["level"] == "INFO"
    assert payload["logger"] == "agentflow.test"
    assert payload["run_id"] == "r1"
    assert payload["duration_ms"] == 12


def test_formatter_masks_secrets_in_extras_and_exceptions() -> None:
    formatter = JsonFormatter(["my-private-key"])
    try:
        raise ValueError("boom my-private-key")
    except ValueError:
        record = _record("failed", header="my-private-key")
        record.exc_info = sys.exc_info()
    line = formatter.format(record)

    assert "my-private-key" not in line
    assert "exception" in json.loads(line)


def test_configure_logging_installs_single_json_handler() -> None:
    configure_logging("DEBUG")
    configure_logging("WARNING")
    root = logging.getLogger()

    assert len(root.handlers) == 1
    assert isinstance(root.handlers[0].formatter, JsonFormatter)
    assert root.level == logging.WARNING


def test_settings_expose_only_non_empty_secrets() -> None:
    settings = Settings(_env_file=None, google_api_key=SecretStr("g-key"), groq_api_key=None)

    assert settings.secret_values() == ["g-key"]
    assert "g-key" not in repr(settings)
