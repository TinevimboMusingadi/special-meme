"""Grade the agent's latest fixes against hidden tests.

Usage: python -I bench/grade_hidden.py [bench/rehearsal]
For each bench/<set>/hidden/test_hidden_<ID>.py, finds the latest runs/*-<ID>/verify (the patched
project the eval re-checked), adds the hidden test, and runs the full suite.
"""
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
bench = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "bench" / "rehearsal").resolve()
runs = ROOT / "runs"
ok_all = 0
hidden = sorted((bench / "hidden").glob("test_hidden_*.py"))
for h in hidden:
    bid = h.stem.replace("test_hidden_", "")
    cands = sorted(runs.glob("*-%s" % bid))
    verify = next((c / "verify" / "work" for c in reversed(cands) if (c / "verify" / "work").is_dir()), None)
    if not verify:
        print("%-4s NOT FIXED (no verified patch)" % bid)
        continue
    shutil.copy(h, verify / "tests" / h.name)
    r = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-t", "."], cwd=verify,
                       capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
    (verify / "tests" / h.name).unlink()
    passed = r.returncode == 0
    ok_all += passed
    last = (r.stderr.strip().splitlines() or [""])[-1]
    print("%-4s %s  %s" % (bid, "HIDDEN PASS" if passed else "HIDDEN FAIL", last))
print("\n%d/%d pass hidden tests" % (ok_all, len(hidden)))
