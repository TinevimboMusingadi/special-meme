"""Detect the bug report, project root, test command and protected paths."""
import os
import re
import shlex
import sys
from pathlib import Path

REPORT_NAMES = ("BUG_REPORT.md", "BUG_REPORT.txt", "BUG.md", "ISSUE.md")
ALLOWED_EXE = {"python", "python3", "py", "pytest", "python.exe"}
DEFAULT_CMD = "python -m unittest discover -s tests -t ."


def find_report(d):
    d = Path(d)
    for n in REPORT_NAMES:
        if (d / n).is_file():
            return d / n
    for p in sorted(d.glob("ISSUE*.md")) + sorted(d.glob("*BUG*.md")):
        if p.is_file():
            return p
    return None


def report_title(text, fallback="Bug"):
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("#"):
            s = s.lstrip("#").strip()
            s = re.sub(r"^bug report\s*[A-Za-z0-9_-]*\s*:\s*", "", s, flags=re.I)
            return s or fallback
        if s.lower().startswith("**subject:**"):
            return s.split("**", 2)[-1].strip() or fallback
    return fallback


def looks_like_project(d):
    d = Path(d)
    if (d / "tests").is_dir() or (d / "test").is_dir():
        return True
    for n in ("pyproject.toml", "setup.py", "setup.cfg", "pytest.ini", "tox.ini", "package.json"):
        if (d / n).is_file():
            return True
    return False


def project_root(bug_dir):
    d = Path(bug_dir).resolve()
    if (d / "project").is_dir():
        return d / "project"
    if looks_like_project(d):
        return d
    for sub in sorted(d.iterdir()) if d.is_dir() else []:
        if sub.is_dir() and looks_like_project(sub) and sub.name not in (".git", "venv", "node_modules"):
            return sub
    return d


def command_from_report(text):
    if not text:
        return None
    m = re.search(r"(?:run|execute)[^\n]*?(?:with|using)\s*:?\s*\n+((?:[ \t]{2,}|```[a-z]*\n)\s*[^\n]+)", text, re.I)
    cands = []
    if m:
        cands.append(m.group(1))
    cands += re.findall(r"`([^`\n]*(?:unittest|pytest)[^`\n]*)`", text)
    for c in cands:
        c = c.replace("```", "").strip().strip("$ ").strip()
        try:
            toks = shlex.split(c, posix=True)
        except ValueError:
            continue
        if toks and os.path.basename(toks[0]).lower() in ALLOWED_EXE and not re.search(r"[;&|<>]", c):
            return c
    return None


def command_from_config(root):
    root = Path(root)
    if (root / "pytest.ini").is_file() or (root / "conftest.py").is_file():
        return "python -m pytest -q"
    pp = root / "pyproject.toml"
    if pp.is_file() and "[tool.pytest" in pp.read_text(encoding="utf-8", errors="replace"):
        return "python -m pytest -q"
    sc = root / "setup.cfg"
    if sc.is_file() and "[tool:pytest]" in sc.read_text(encoding="utf-8", errors="replace"):
        return "python -m pytest -q"
    if (root / "tests").is_dir():
        return "python -m unittest discover -s tests -t ."
    if (root / "test").is_dir():
        return "python -m unittest discover -s test -t ."
    return "python -m unittest discover"


def test_command(report_text, root):
    return command_from_report(report_text) or command_from_config(root)


def to_argv(cmd):
    toks = shlex.split(cmd, posix=True)
    exe = os.path.basename(toks[0]).lower()
    if exe in ("python", "python3", "py", "python.exe"):
        return [sys.executable] + toks[1:]
    if exe == "pytest":
        return [sys.executable, "-m", "pytest"] + toks[1:]
    raise ValueError("test command not allowed: %s" % cmd)
