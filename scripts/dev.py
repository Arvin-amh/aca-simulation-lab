#!/usr/bin/env python3
"""Run the cache API and unified Vite interface as one development app."""

from __future__ import annotations

import signal
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "Cache-Replacement-Simulator" / "backend"
FRONTEND = ROOT / "Cache-Replacement-Simulator" / "frontend"
VENV_PYTHON = ROOT / ".venv" / "bin" / "python"


def main() -> int:
    processes: list[subprocess.Popen[bytes]] = []

    def stop_all(*_: object) -> None:
        for process in processes:
            if process.poll() is None:
                process.terminate()

    signal.signal(signal.SIGINT, stop_all)
    signal.signal(signal.SIGTERM, stop_all)

    try:
        backend_python = VENV_PYTHON if VENV_PYTHON.exists() else Path(sys.executable)
        processes.append(
            subprocess.Popen(
                [
                    str(backend_python),
                    "-m",
                    "uvicorn",
                    "api:app",
                    "--reload",
                    "--port",
                    "8000",
                    "--host",
                    "127.0.0.1",
                ],
                cwd=BACKEND,
            )
        )
        processes.append(
            subprocess.Popen(
                ["npm", "run", "dev"],
                cwd=FRONTEND,
            )
        )

        while all(process.poll() is None for process in processes):
            for process in processes:
                try:
                    process.wait(timeout=0.25)
                except subprocess.TimeoutExpired:
                    pass
    except KeyboardInterrupt:
        pass
    except FileNotFoundError as exc:
        print(f"Missing runtime: {exc.filename}", file=sys.stderr)
        return 1
    finally:
        stop_all()
        for process in processes:
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()

    failed = [process.returncode for process in processes if process.returncode not in (0, -15)]
    return failed[0] if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
