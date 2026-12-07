"""Untouched Agent: an unattended Fix-It engine."""
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
RUNS_DIR = REPO_ROOT / "runs"
WEB_DIR = REPO_ROOT / "web"
__version__ = "0.1.0"
