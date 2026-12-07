"""Bug sources: prepared bug folders, bug JSON (eval only), and new bugs from the UI composer."""
import json
import re
import shutil
import time
from pathlib import Path

from . import detect, guards


def load_bug_dir(bug_dir, project_dir=None):
    d = Path(bug_dir).resolve()
    rp = detect.find_report(d)
    report = rp.read_text(encoding="utf-8", errors="replace") if rp else ""
    meta = {}
    if (d / "bug.json").is_file():
        try:
            meta = json.loads((d / "bug.json").read_text(encoding="utf-8"))
        except Exception:
            meta = {}
    if (d / "project").is_dir():  # a bug folder's own project always wins
        proj = d / "project"
    elif project_dir:
        proj = Path(project_dir)
    elif meta.get("project_dir"):
        proj = Path(meta["project_dir"])
    else:
        proj = detect.project_root(d)
    m = re.search(r"Bug ID:\s*(\S+)", report)
    bid = meta.get("id") or (m.group(1) if m else d.name)
    return {"id": bid, "title": detect.report_title(report, d.name), "report": report, "project_dir": str(proj.resolve()),
            "dir": str(d)}


def from_report(report, project_dir, bug_id="adhoc"):
    return {"id": bug_id, "title": detect.report_title(report, bug_id), "report": report,
            "project_dir": str(Path(project_dir).resolve()), "dir": str(project_dir)}


def discover(root):
    """Find bugs under an opened folder."""
    root = Path(root).resolve()
    out, seen = [], set()

    def add(d):
        d = d.resolve()
        if d in seen:
            return
        seen.add(d)
        try:
            b = load_bug_dir(d)
            out.append({"id": b["id"], "title": b["title"], "dir": str(d), "report": b["report"]})
        except Exception:
            pass

    for rp in sorted(root.glob("prepared/*/BUG_REPORT.md")) + sorted(root.glob("*/prepared/*/BUG_REPORT.md")):
        add(rp.parent)
    if detect.find_report(root):
        add(root)
    for d in sorted(root.glob(".untouched/bugs/*")):
        if d.is_dir():
            add(d)
    if root.name == "project" and (root.parent / "BUG_REPORT.md").is_file():
        add(root.parent)
    return out


def create_bug(root, title, report, test_code=None):
    """POST /api/bugs: write .untouched/bugs/<id>/BUG_REPORT.md (+ a project copy with the test if given)."""
    root = Path(root).resolve()
    proj = detect.project_root(root)
    bid = "U" + time.strftime("%H%M%S")
    d = root / ".untouched" / "bugs" / bid
    d.mkdir(parents=True, exist_ok=True)
    text = report if report.lstrip().startswith("#") else "# Bug report %s: %s\n\nBug ID: %s\n\n%s\n" % (bid, title, bid, report)
    meta = {"id": bid, "title": title, "project_dir": str(proj)}
    if test_code:
        dest = d / "project"
        shutil.copytree(proj, dest, ignore=lambda _d, names: [n for n in names if n in guards.SKIP_DIRS or n.endswith(".pyc")])
        tdir = dest / "tests"
        tdir.mkdir(exist_ok=True)
        (tdir / ("test_bug_%s.py" % bid)).write_text(test_code, encoding="utf-8")
        meta["project_dir"] = str(dest)
        meta["original_project"] = str(proj)
        text += "\n\nA failing test shows the problem: `tests/test_bug_%s.py`.\n" % bid
    (d / "BUG_REPORT.md").write_text(text, encoding="utf-8")
    (d / "bug.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return {"id": bid, "dir": str(d)}


def load_bug_json(json_path, clean_project, dest):
    """Eval harness only: apply a bug JSON's patch + visible test to a clean project copy. The agent never sees the JSON."""
    spec = json.loads(Path(json_path).read_text(encoding="utf-8"))
    dest = Path(dest)
    if dest.exists():
        shutil.rmtree(dest)
    proj = dest / "project"
    shutil.copytree(clean_project, proj, ignore=lambda _d, names: [n for n in names if n in guards.SKIP_DIRS])
    for p in spec.get("patch", []):
        f = proj / p["file"]
        t = f.read_text(encoding="utf-8")
        assert t.count(p["find"]) == 1, "patch find not unique in %s" % p["file"]
        f.write_text(t.replace(p["find"], p["replace"], 1), encoding="utf-8")
    vt = spec.get("visible_test")
    if vt:
        (proj / vt["file"]).write_text(vt["code"], encoding="utf-8")
    rep = "# Bug report %s: %s\n\nBug ID: %s\n\n%s\n\n## For the developer\n\nRun the tests from the project folder with:\n\n" \
          "    python -m unittest discover -s tests -t .\n\nFix the code, not the tests.\n" % (
              spec["id"], spec.get("title", ""), spec["id"], spec.get("report", ""))
    (dest / "BUG_REPORT.md").write_text(rep, encoding="utf-8")
    return dest
