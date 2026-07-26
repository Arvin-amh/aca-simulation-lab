"""
Sample benchmark trace generator
================================
Creates several ``.trace`` files under ``../samples`` for demos and grading.
"""

from __future__ import annotations

from pathlib import Path

from trace_loader import (
    generate_loop,
    generate_random_walk,
    generate_sequential,
    generate_strided,
    write_trace_file,
)


def main() -> None:
    root = Path(__file__).resolve().parent.parent / "samples"
    root.mkdir(parents=True, exist_ok=True)

    traces = {
        "sequential_1k.trace": generate_sequential(
            base=0x0000_1000, length=1024, step=4
        ),
        "loop_ws32.trace": generate_loop(
            base=0x0002_0000, working_set=32, stride=64, iterations=40
        ),
        "random_2k.trace": generate_random_walk(
            count=2000, addr_bits=14, seed=7, write_ratio=0.15
        ),
        "matrix_row_major.trace": generate_strided(
            base=0x0010_0000, rows=32, cols=32, element_size=4, row_major=True
        ),
        "matrix_col_major.trace": generate_strided(
            base=0x0010_0000, rows=32, cols=32, element_size=4, row_major=False
        ),
    }

    for name, accesses in traces.items():
        path = root / name
        write_trace_file(path, accesses)
        print(f"Wrote {path} ({len(accesses)} accesses)")


if __name__ == "__main__":
    main()
