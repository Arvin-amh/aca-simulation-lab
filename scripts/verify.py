#!/usr/bin/env python3
"""Run the backend unit tests and a production frontend build."""

from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "Cache-Replacement-Simulator" / "backend"
FRONTEND = ROOT / "Cache-Replacement-Simulator" / "frontend"


def run(command: list[str], cwd: Path) -> None:
    subprocess.run(command, cwd=cwd, check=True)


def main() -> None:
    run(["python3", "-m", "unittest", "discover", "-s", "tests", "-v"], BACKEND)
    run(["npm", "run", "test:coherence"], FRONTEND)
    run(["npm", "run", "build"], FRONTEND)


if __name__ == "__main__":
    main()
