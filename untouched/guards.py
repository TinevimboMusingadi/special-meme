"""Guards enforced in code (never only in a prompt)."""
import fnmatch
import hashlib
import os
from pathlib import Path, PurePosixPath

SKIP_DIRS = {".git", "venv", ".venv", "env", "node_modules", "__pycache__", ".untouched", "runs",
             ".mypy_cache", ".pytest_cache", ".tox", "dist", "build", ".idea", ".vscode"}
TEST_DIRS = {"tests", "test", "testing", "__tests__"}
MAX_CHANGED_LINES = 30


class GuardError(Exception):
    pass


def norm(rel):
    s = str(PurePosixPath(str(rel).replace("\\", "/")))
    while s.startswith("./"):
        s = s[2:]
    return "" if s in (".", "") else s.lstrip("/")


def is_protected(rel):
    p = PurePosixPath(norm(rel))
    name = p.name.lower()
    if any(part.lower() in TEST_DIRS for part in p.parts[:-1]):
        return True
    if fnmatch.fnmatch(name, "test_*.py") or fnmatch.fnmatch(name, "*_test.py") or name == "conftest.py":
        return True
    if fnmatch.fnmatch(name, "*.test.*") or fnmatch.fnmatch(name, "*.spec.*"):
        return True
    if name in ("bug_report.md",) or fnmatch.fnmatch(name, "issue*.md"):
        return True
    return False


def is_forbidden(rel):
    """Paths the agent may never read: answer keys and secrets."""
    p = PurePosixPath(norm(rel))
    parts = [x.lower() for x in p.parts]
    if "bugs" in parts[:-1] and p.suffix.lower() == ".json":
        return True
    if p.name.lower().startswith(".env") or p.name.lower() in ("credentials.json", "secrets.json"):
        return True
    if any(x in (".git",) for x in parts):
        return True
    return False


def resolve(root, rel):
    """Resolve rel inside root; refuse traversal and forbidden files."""
    root = Path(root).resolve()
    rel = str(rel or "").replace("\\", "/")
    if os.path.isabs(rel) or rel.startswith("/"):
        raise GuardError("absolute paths are not allowed: %s" % rel)
    full = (root / rel).resolve()
    if full != root and root not in full.parents:
        raise GuardError("path outside project root refused: %s" % rel)
    relp = full.relative_to(root).as_posix() if full != root else ""
    if is_forbidden(relp):
        raise GuardError("reading this path is forbidden (answer key / secret): %s" % relp)
    return full, relp


def check_edit_path(root, rel):
    full, relp = resolve(root, rel)
    if is_protected(relp):
        raise GuardError("edit refused: %s is a protected test/report file" % relp)
    if not full.is_file():
        raise GuardError("edit refused: %s does not exist (only existing source files may be edited)" % relp)
    return full, relp


def apply_find_replace(text, find, replace):
    if not find:
        raise GuardError("find must be non-empty")
    n = text.count(find)
    if n == 0:
        # tolerate CRLF differences
        if "\r\n" in text and text.replace("\r\n", "\n").count(find.replace("\r\n", "\n")) == 1:
            t = text.replace("\r\n", "\n")
            return t.replace(find.replace("\r\n", "\n"), replace.replace("\r\n", "\n"), 1).replace("\n", "\r\n")
        raise GuardError("find text not found (copy it exactly from read_file, without line-number prefixes)")
    if n > 1:
        raise GuardError("find text occurs %d times; include more context so it is unique" % n)
    return text.replace(find, replace, 1)


def check_compiles(relp, text):
    if relp.endswith(".py"):
        try:
            compile(text, relp, "exec")
        except SyntaxError as e:
            raise GuardError("edit refused: result does not compile: %s (line %s)" % (e.msg, e.lineno))


def hash_protected(root):
    root = Path(root)
    h = hashlib.sha256()
    count = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
        for fn in sorted(filenames):
            if fn.endswith((".pyc", ".pyo")):
                continue
            full = Path(dirpath) / fn
            rel = full.relative_to(root).as_posix()
            if is_protected(rel):
                h.update(rel.encode())
                h.update(b"\0")
                h.update(full.read_bytes())
                count += 1
    return h.hexdigest(), count
