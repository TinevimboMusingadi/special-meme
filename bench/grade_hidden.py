"""Grade the agent's latest fixes against hidden tests.

Usage: python -I bench/grade_hidden.py [bench/rehearsal | bench/codebase2 | any bench with hidden/]
For each <bench>/hidden/test_hidden_<ID>.py, finds the latest runs/*-<ID>/verify (the patched project the
eval re-checked) whose run belongs to this bench, adds the hidden test, and runs the full suite.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
bench = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "bench" / "rehearsal").resolve()
runs = ROOT / "runs"


def belongs(run_dir):
    """True if the run's project lives under this bench (bug IDs may repeat across benches)."""
    try:
        proj = json.loads((run_dir / "result.json").read_text(encoding="utf-8")).get("project", "")
        return Path(proj).resolve().is_relative_to(bench)
    except Exception:
        return True  # older runs without result.json: fall back to the ID match


ok_all = 0
hidden = sorted((bench / "hidden").glob("test_hidden_*.py"))
if not hidden:
    sys.exit("no hidden tests in %s" % (bench / "hidden"))
for h in hidden:
    bid = h.stem.replace("test_hidden_", "")
    cands = sorted(c for c in runs.glob("*-%s" % bid) if belongs(c))
    verify = next((c / "verify" / "work" for c in reversed(cands) if (c / "verify" / "work").is_dir()), None)
    if not verify:
        print("%-4s NOT FIXED (no verified patch)" % bid)
        continue
    shutil.copy(h, verify / "tests" / h.name)
    try:
        r = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-t", "."], cwd=verify,
                           capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
    finally:
        (verify / "tests" / h.name).unlink()
    passed = r.returncode == 0
    ok_all += passed
    last = (r.stderr.strip().splitlines() or [""])[-1]
    print("%-4s %s  %s  (%s)" % (bid, "HIDDEN PASS" if passed else "HIDDEN FAIL", last, verify.parent.parent.name))
print("\n%d/%d pass hidden tests" % (ok_all, len(hidden)))
