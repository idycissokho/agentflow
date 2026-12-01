"""Sandbox tests: every path attack listed in CLAUDE.md §11 must be refused."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from agentflow.tools.sandbox import (
    MAX_READ_BYTES,
    Sandbox,
    SandboxError,
    atomic_write,
    validate_root,
)


@pytest.fixture
def base(tmp_path: Path) -> Path:
    """A workspace with a ``data`` folder, a few files and a secret file outside it."""
    workspace = tmp_path / "workspace"
    (workspace / "data" / "sub").mkdir(parents=True)
    (workspace / "data" / "notes.xlsx").write_bytes(b"xlsx")
    (workspace / "data" / "readme.txt").write_text("bonjour", encoding="utf-8")
    (workspace / "data" / "sub" / "deep.csv").write_text("a,b", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("top secret", encoding="utf-8")
    return workspace


@pytest.fixture
def sandbox(base: Path) -> Sandbox:
    return Sandbox(base, "data", frozenset({".xlsx", ".txt", ".csv"}))


# ------------------------------------------------------------------ root validation


@pytest.mark.parametrize("root", [".", "data", "data/sub", "./data", "data/"])
def test_valid_roots_are_accepted(root: str) -> None:
    validate_root(root)


@pytest.mark.parametrize(
    "root",
    [
        "",
        "   ",
        "/etc",
        "..",
        "../x",
        "data/..",
        "data/../..",
        "data/../../x",
        "C:\\",
        "c:/x",
        "a\x00b",
        "\\\\srv",
        "%2e%2e",
    ],
)
def test_invalid_roots_are_refused(root: str) -> None:
    with pytest.raises(SandboxError):
        validate_root(root)


def test_root_is_resolved_under_base(base: Path, sandbox: Sandbox) -> None:
    assert sandbox.root == (base / "data").resolve()
    assert sandbox.base == base.resolve()


def test_dot_root_is_the_base(base: Path) -> None:
    assert Sandbox(base, ".", None).root == base.resolve()


def test_missing_root_is_refused(base: Path) -> None:
    with pytest.raises(SandboxError, match="inexistant"):
        Sandbox(base, "nope", None)


def test_root_that_is_a_file_is_refused(base: Path) -> None:
    with pytest.raises(SandboxError, match="n'est pas un dossier"):
        Sandbox(base, "data/readme.txt", None)


def test_root_symlink_pointing_outside_is_refused(base: Path, tmp_path: Path) -> None:
    outside = tmp_path / "outside"
    outside.mkdir()
    (base / "escape").symlink_to(outside, target_is_directory=True)

    with pytest.raises(SandboxError, match="hors du dossier de travail"):
        Sandbox(base, "escape", None)


def test_invalid_limits_are_refused(base: Path) -> None:
    with pytest.raises(ValueError):
        Sandbox(base, "data", None, max_read_bytes=0)


# ------------------------------------------------------------------ resolve: nominal


@pytest.mark.parametrize(
    ("relative", "expected"),
    [
        ("notes.xlsx", "notes.xlsx"),
        ("./notes.xlsx", "notes.xlsx"),
        ("sub/deep.csv", "sub/deep.csv"),
        ("sub/../notes.xlsx", "notes.xlsx"),
        (".", "."),
        ("nouveau.txt", "nouveau.txt"),
    ],
)
def test_resolve_inside_root(sandbox: Sandbox, relative: str, expected: str) -> None:
    resolved = sandbox.resolve(relative)

    assert resolved == (sandbox.root / expected).resolve()
    assert resolved.is_relative_to(sandbox.root)


def test_legit_percent_in_name_is_kept_literally(sandbox: Sandbox) -> None:
    assert sandbox.resolve("mon%20fichier.txt") == sandbox.root / "mon%20fichier.txt"


def test_resolve_strips_surrounding_whitespace(sandbox: Sandbox) -> None:
    assert sandbox.resolve("  notes.xlsx ") == sandbox.root / "notes.xlsx"


def test_symlink_inside_root_is_allowed(sandbox: Sandbox) -> None:
    (sandbox.root / "alias.txt").symlink_to(sandbox.root / "readme.txt")

    assert sandbox.resolve("alias.txt") == sandbox.root / "readme.txt"


def test_relative_display(sandbox: Sandbox) -> None:
    assert sandbox.display(sandbox.root / "sub" / "deep.csv") == "sub/deep.csv"
    assert sandbox.display(sandbox.root) == "."


# ------------------------------------------------------------------ resolve: attacks


@pytest.mark.parametrize(
    "attack",
    [
        "../",
        "..",
        "../secret.txt",
        "../../etc/passwd",
        "sub/../../secret.txt",
        "sub/../../../etc/passwd",
        "/etc/passwd",
        "//etc/passwd",
        "C:\\",
        "C:\\Windows\\system32",
        "c:/Windows",
        "\\\\server\\share",
        "..\\..\\etc\\passwd",
        "%2e%2e/",
        "%2e%2e/secret.txt",
        "%2E%2E%2Fsecret.txt",
        "..%2fsecret.txt",
        "%252e%252e/secret.txt",
        "%25252e%25252e/secret.txt",
        "%2525252e%2525252e/secret.txt",
        "%2Fetc%2Fpasswd",
        "notes.xlsx%00.txt",
        "notes.xlsx\x00.txt",
        "\x00",
        "",
        "   ",
    ],
)
def test_path_attacks_are_refused(sandbox: Sandbox, attack: str) -> None:
    with pytest.raises(SandboxError) as excinfo:
        sandbox.resolve(attack)

    assert str(excinfo.value)  # always a readable message for the model


def test_outside_message_names_the_path(sandbox: Sandbox) -> None:
    with pytest.raises(SandboxError, match=r"hors du dossier autorisé : \.\./secret\.txt"):
        sandbox.resolve("../secret.txt")


def test_symlink_pointing_outside_is_refused(sandbox: Sandbox, tmp_path: Path) -> None:
    (sandbox.root / "link.txt").symlink_to(tmp_path / "secret.txt")

    with pytest.raises(SandboxError, match="hors du dossier autorisé"):
        sandbox.resolve("link.txt")


def test_symlinked_directory_pointing_outside_is_refused(sandbox: Sandbox, tmp_path: Path) -> None:
    (sandbox.root / "linkdir").symlink_to(tmp_path, target_is_directory=True)

    with pytest.raises(SandboxError, match="hors du dossier autorisé"):
        sandbox.resolve("linkdir/secret.txt")


def test_sibling_with_common_prefix_is_refused(base: Path) -> None:
    (base / "data2").mkdir()
    (base / "data2" / "x.txt").write_text("x", encoding="utf-8")
    sandbox = Sandbox(base, "data", None)

    with pytest.raises(SandboxError):
        sandbox.resolve("../data2/x.txt")


# ------------------------------------------------------------------ existence helpers


def test_resolve_file_requires_existing_file(sandbox: Sandbox) -> None:
    assert sandbox.resolve_file("readme.txt") == sandbox.root / "readme.txt"
    with pytest.raises(SandboxError, match=r"Fichier introuvable : absent\.txt"):
        sandbox.resolve_file("absent.txt")
    with pytest.raises(SandboxError, match="est un dossier"):
        sandbox.resolve_file("sub")


def test_resolve_dir_requires_existing_dir(sandbox: Sandbox) -> None:
    assert sandbox.resolve_dir("sub") == sandbox.root / "sub"
    with pytest.raises(SandboxError, match="Dossier introuvable : absent"):
        sandbox.resolve_dir("absent")
    with pytest.raises(SandboxError, match="n'est pas un dossier"):
        sandbox.resolve_dir("readme.txt")


def test_resolve_file_checks_extension(sandbox: Sandbox) -> None:
    (sandbox.root / "script.sh").write_text("rm -rf /", encoding="utf-8")

    with pytest.raises(SandboxError, match="Extension non autorisée"):
        sandbox.resolve_file("script.sh")


# ------------------------------------------------------------------ extensions


@pytest.mark.parametrize("name", ["a.xlsx", "A.XLSX", "dir/b.txt", "c.CSV"])
def test_allowed_extensions(sandbox: Sandbox, name: str) -> None:
    sandbox.check_extension(sandbox.root / name)


@pytest.mark.parametrize("name", ["evil.sh", "noext", "a.xlsx.exe", ".bashrc", "archive.tar.gz"])
def test_forbidden_extensions(sandbox: Sandbox, name: str) -> None:
    with pytest.raises(SandboxError, match=r"Extension non autorisée.*\.csv, \.txt, \.xlsx"):
        sandbox.check_extension(sandbox.root / name)


def test_no_whitelist_accepts_everything(base: Path) -> None:
    Sandbox(base, "data", None).check_extension(base / "any.bin")


def test_extensions_are_normalized(base: Path) -> None:
    sandbox = Sandbox(base, "data", frozenset({".XLSX"}))

    sandbox.check_extension(base / "data" / "x.xlsx")


# ------------------------------------------------------------------ size limits


def test_default_read_limit_is_20_kb() -> None:
    assert MAX_READ_BYTES == 20 * 1024


def test_read_text_small_file(sandbox: Sandbox) -> None:
    content, truncated = sandbox.read_text(sandbox.root / "readme.txt")

    assert content == "bonjour"
    assert truncated is False


def test_read_text_truncates_big_file(base: Path) -> None:
    sandbox = Sandbox(base, "data", None, max_read_bytes=10)
    (sandbox.root / "big.txt").write_text("x" * 50, encoding="utf-8")

    content, truncated = sandbox.read_text(sandbox.root / "big.txt")

    assert content == "x" * 10
    assert truncated is True


def test_read_text_does_not_split_multibyte_chars(base: Path) -> None:
    sandbox = Sandbox(base, "data", None, max_read_bytes=3)
    (sandbox.root / "accents.txt").write_text("éé", encoding="utf-8")  # 4 bytes

    content, truncated = sandbox.read_text(sandbox.root / "accents.txt")

    assert content == "é"
    assert truncated is True


def test_read_text_refuses_binary(sandbox: Sandbox) -> None:
    (sandbox.root / "bin.txt").write_bytes(b"\xff\xfe\x00\x81")

    with pytest.raises(SandboxError, match="pas un texte UTF-8"):
        sandbox.read_text(sandbox.root / "bin.txt")


def test_check_size_refuses_too_big_file(base: Path) -> None:
    sandbox = Sandbox(base, "data", None, max_file_bytes=5)
    (sandbox.root / "huge.xlsx").write_bytes(b"0" * 6)

    with pytest.raises(SandboxError, match="trop volumineux"):
        sandbox.check_size(sandbox.root / "huge.xlsx")
    sandbox.check_size(sandbox.root / "notes.xlsx")  # 4 bytes: fine


# ------------------------------------------------------------------ atomic writes


def test_atomic_write_creates_file(tmp_path: Path) -> None:
    target = tmp_path / "out.txt"

    atomic_write(target, lambda tmp: tmp.write_text("ok", encoding="utf-8"))

    assert target.read_text(encoding="utf-8") == "ok"
    assert list(tmp_path.iterdir()) == [target]


def test_atomic_write_replaces_existing_file(tmp_path: Path) -> None:
    target = tmp_path / "out.txt"
    target.write_text("old", encoding="utf-8")

    atomic_write(target, lambda tmp: tmp.write_text("new", encoding="utf-8"))

    assert target.read_text(encoding="utf-8") == "new"


def test_atomic_write_keeps_original_on_failure(tmp_path: Path) -> None:
    target = tmp_path / "out.txt"
    target.write_text("old", encoding="utf-8")

    def failing_writer(tmp: Path) -> None:
        tmp.write_text("partial", encoding="utf-8")
        raise OSError("disk full")

    with pytest.raises(OSError, match="disk full"):
        atomic_write(target, failing_writer)

    assert target.read_text(encoding="utf-8") == "old"
    assert list(tmp_path.iterdir()) == [target]  # temp file cleaned up


def test_atomic_write_temp_file_is_in_same_directory(tmp_path: Path) -> None:
    seen: list[Path] = []

    def writer(tmp: Path) -> None:
        seen.append(tmp)
        tmp.write_bytes(b"x")

    atomic_write(tmp_path / "f.bin", writer)

    assert seen[0].parent == tmp_path
    assert os.path.basename(seen[0]) != "f.bin"
