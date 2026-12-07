"""Private workspace copy, test runner and output parser."""
import difflib
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

from . import detect, guards

TEST_TIMEOUT = 60


def _ignore(d, names):
    return [n for n in names if n in guards.SKIP_DIRS or n.endswith((".pyc", ".pyo"))]


def child_env(work):
    env = {k: v for k, v in os.environ.items() if not any(s in k.upper() for s in ("KEY", "TOKEN", "SECRET", "PASSWORD"))}
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    env["PYTHONPATH"] = str(work)
    env["PYTHONIOENCODING"] = "utf-8"
    return env


def parse_output(out, rc):
    res = {"passed": 0, "failed": 0, "errors": 0, "total": 0, "failing": [], "tail": "", "returncode": rc}
    m = re.search(r"^Ran (\d+) tests? in", out, re.M)
    if m:  # unittest
        total = int(m.group(1))
        f = re.search(r"failures=(\d+)", out)
        e = re.search(r"errors=(\d+)", out)
        res["failed"] = int(f.group(1)) if f else 0
        res["errors"] = int(e.group(1)) if e else 0
        res["total"] = total
        res["passed"] = max(0, total - res["failed"] - res["errors"])
        for kind, name, ident in re.findall(r"^(FAIL|ERROR): (\S+) \(([^)]+)\)", out, re.M):
            fid = ident if ident.endswith(name) else ident + "." + name
            res["failing"].append(fid)
    else:  # pytest
        summ = re.findall(r"(\d+) (passed|failed|errors?|error)", out)
        for n, k in summ[-6:]:
            n = int(n)
            if k == "passed":
                res["passed"] = n
            elif k == "failed":
                res["failed"] = n
            else:
                res["errors"] = n
        res["total"] = res["passed"] + res["failed"] + res["errors"]
        res["failing"] = re.findall(r"^(?:FAILED|ERROR) (\S+)", out, re.M)
    if rc != 0 and res["failed"] + res["errors"] == 0:
        res["errors"] = 1  # crashed / collection error
    res["failing"] = list(dict.fromkeys(res["failing"]))[:50]
    res["ok"] = rc == 0 and res["failed"] == 0 and res["errors"] == 0 and res["total"] > 0
    lines = out.strip().splitlines()
    res["tail"] = "\n".join(lines[-40:])
    return res


class Workspace:
    def __init__(self, project_dir, run_dir, test_cmd):
        self.project = Path(project_dir).resolve()
        self.run_dir = Path(run_dir)
        self.root = self.run_dir / "work"
        if self.root.exists():
            shutil.rmtree(self.root, ignore_errors=True)
        shutil.copytree(self.project, self.root, ignore=_ignore)
        self.test_cmd = test_cmd
        self.orig = {}  # rel -> original text of files we touched
        self.protected_hash = guards.hash_protected(self.root)

    def run_tests(self):
        try:
            argv = detect.to_argv(self.test_cmd)
        except ValueError as e:
            return {"passed": 0, "failed": 0, "errors": 1, "total": 0, "failing": [], "tail": str(e), "ok": False}
        try:
            p = subprocess.run(argv, cwd=self.root, stdin=subprocess.DEVNULL, capture_output=True, text=True,
                               timeout=TEST_TIMEOUT, env=child_env(self.root), encoding="utf-8", errors="replace")
            out = (p.stdout or "") + "\n" + (p.stderr or "")
            return parse_output(out, p.returncode)
        except subprocess.TimeoutExpired:
            return {"passed": 0, "failed": 0, "errors": 1, "total": 0, "failing": [], "ok": False,
                    "tail": "TIMEOUT after %ss" % TEST_TIMEOUT}

    def probe(self, code, timeout=30):
        try:
            p = subprocess.run([sys.executable, "-c", code], cwd=self.root, stdin=subprocess.DEVNULL,
                               capture_output=True, text=True, timeout=timeout, env=child_env(self.root),
                               encoding="utf-8", errors="replace")
            out = ((p.stdout or "") + (p.stderr or "")).strip()
            return p.returncode == 0, out[-3000:]
        except subprocess.TimeoutExpired:
            return False, "TIMEOUT"

    def read(self, rel):
        full, relp = guards.resolve(self.root, rel)
        if not full.is_file():
            raise guards.GuardError("not a file: %s" % (relp or rel))
        return relp, full.read_text(encoding="utf-8", errors="replace")

    def edit(self, rel, find, replace):
        full, relp = guards.check_edit_path(self.root, rel)
        text = full.read_bytes().decode("utf-8", errors="replace")
        new = guards.apply_find_replace(text, find, replace)
        guards.check_compiles(relp, new)
        self.orig.setdefault(relp, text)
        before = self.changed_lines()
        full.write_bytes(new.encode("utf-8"))
        n = self.changed_lines()
        if n > guards.MAX_CHANGED_LINES:
            full.write_bytes(text.encode("utf-8"))
            raise guards.GuardError("edit refused: total diff would be %d changed lines (cap %d)" % (n, guards.MAX_CHANGED_LINES))
        # line range for UI focus
        start = new[: new.find(replace)].count("\n") + 1 if replace and replace in new else text[: text.find(find)].count("\n") + 1
        end = start + max(0, replace.count("\n"))
        return relp, start, end, n

    def restore(self):
        for relp, text in self.orig.items():
            (self.root / relp).write_bytes(text.encode("utf-8"))
        self.orig = {}

    def file_diff(self, relp):
        old = self.orig.get(relp)
        if old is None:
            return ""
        new = (self.root / relp).read_bytes().decode("utf-8", errors="replace")
        return "".join(difflib.unified_diff(old.replace("\r\n", "\n").splitlines(True), new.replace("\r\n", "\n").splitlines(True),
                                            "a/" + relp, "b/" + relp))

    def diff(self):
        return "".join(self.file_diff(r) for r in sorted(self.orig))

    def changed_lines(self):
        n = 0
        for line in self.diff().splitlines():
            if line.startswith(("+++", "---")):
                continue
            if line.startswith(("+", "-")):
                n += 1
        return n

    def changed_files(self):
        return [r for r in sorted(self.orig) if self.file_diff(r)]

    def tests_intact(self):
        return guards.hash_protected(self.root) == self.protected_hash
