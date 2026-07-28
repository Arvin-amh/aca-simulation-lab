"""Vercel entrypoint for the FastAPI cache API."""

from __future__ import annotations

import importlib.util
from pathlib import Path
import sys


BACKEND_DIR = (
    Path(__file__).resolve().parents[1]
    / "Cache-Replacement-Simulator"
    / "backend"
)
BACKEND_API = BACKEND_DIR / "api.py"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

spec = importlib.util.spec_from_file_location("cache_backend_api", BACKEND_API)
if spec is None or spec.loader is None:
    raise RuntimeError(f"Unable to load backend API from {BACKEND_API}")

module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
app = module.app
