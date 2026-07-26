"""
Trace Loaders & Synthetic Generators
====================================
Produce memory-access streams for the cache simulator:

1. Synthetic patterns (spatial / temporal / random / strided)
2. File parsers for ``.trace`` / ``.txt``
3. Helpers for manual interactive input
"""

from __future__ import annotations

import random
import re
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from typing import Iterable, List, Optional, Sequence, Tuple, Union


class AccessKind(str, Enum):
    READ = "R"
    WRITE = "W"


@dataclass(frozen=True)
class MemAccess:
    address: int
    kind: AccessKind = AccessKind.READ

    def to_dict(self) -> dict:
        return {
            "address": self.address,
            "address_hex": f"0x{self.address:X}",
            "kind": self.kind.value,
        }


# Match: 0xADDR [R|W]   or   ADDR [R|W]   (kind optional → READ)
_LINE_RE = re.compile(
    r"^\s*(0x)?([0-9a-fA-F]+)\s*([RWrw])?\s*(?:#.*)?$"
)


def parse_address_token(token: str, base: int = 0) -> int:
    """Parse a single hex/decimal address string."""
    t = token.strip().lower()
    if t.startswith("0x"):
        return int(t, 16)
    if any(c in t for c in "abcdef"):
        return int(t, 16)
    # Prefer hex if user typed hex digits without prefix when base hints hex
    try:
        return int(t, 16 if base == 16 else 10)
    except ValueError:
        return int(t, 16)


def parse_trace_line(line: str) -> Optional[MemAccess]:
    """Parse one line; return None for blanks/comments."""
    raw = line.strip()
    if not raw or raw.startswith("#") or raw.startswith("//"):
        return None
    m = _LINE_RE.match(raw)
    if not m:
        raise ValueError(f"Unrecognised trace line: {line!r}")
    addr = int(m.group(2), 16)
    kind = AccessKind(m.group(3).upper()) if m.group(3) else AccessKind.READ
    return MemAccess(address=addr, kind=kind)


def load_trace_file(path: Union[str, Path]) -> List[MemAccess]:
    """Load a ``.trace`` / ``.txt`` memory access file."""
    p = Path(path)
    accesses: List[MemAccess] = []
    with p.open("r", encoding="utf-8") as fh:
        for lineno, line in enumerate(fh, start=1):
            try:
                acc = parse_trace_line(line)
            except ValueError as exc:
                raise ValueError(f"{p}:{lineno}: {exc}") from exc
            if acc is not None:
                accesses.append(acc)
    return accesses


def load_trace_text(text: str) -> List[MemAccess]:
    """Parse an uploaded file's raw text contents."""
    accesses: List[MemAccess] = []
    for lineno, line in enumerate(text.splitlines(), start=1):
        try:
            acc = parse_trace_line(line)
        except ValueError as exc:
            raise ValueError(f"line {lineno}: {exc}") from exc
        if acc is not None:
            accesses.append(acc)
    return accesses


def accesses_to_addresses(accesses: Sequence[MemAccess]) -> Tuple[List[int], List[str]]:
    return (
        [a.address for a in accesses],
        [a.kind.value for a in accesses],
    )


# ---------------------------------------------------------------------------
# Synthetic generators
# ---------------------------------------------------------------------------


class SyntheticPattern(str, Enum):
    SEQUENTIAL = "sequential"
    LOOP = "loop"
    RANDOM = "random"
    STRIDED = "strided"


def generate_sequential(
    base: int = 0x1000,
    length: int = 256,
    step: int = 4,
    reads: bool = True,
) -> List[MemAccess]:
    """Spatial locality: contiguous array traversal."""
    kind = AccessKind.READ if reads else AccessKind.WRITE
    return [MemAccess(base + i * step, kind) for i in range(length)]


def generate_loop(
    base: int = 0x2000,
    working_set: int = 32,
    stride: int = 64,
    iterations: int = 20,
) -> List[MemAccess]:
    """Temporal locality: repeatedly scan a small working set."""
    block = [base + i * stride for i in range(working_set)]
    out: List[MemAccess] = []
    for _ in range(iterations):
        for addr in block:
            out.append(MemAccess(addr, AccessKind.READ))
    return out


def generate_random_walk(
    count: int = 1000,
    addr_bits: int = 16,
    seed: int = 0,
    write_ratio: float = 0.1,
) -> List[MemAccess]:
    """Uniform random addresses (poor locality)."""
    rng = random.Random(seed)
    mask = (1 << addr_bits) - 1
    # Align to 4-byte words for realism
    out: List[MemAccess] = []
    for _ in range(count):
        addr = (rng.randrange(0, mask + 1) & ~0x3) & mask
        kind = AccessKind.WRITE if rng.random() < write_ratio else AccessKind.READ
        out.append(MemAccess(addr, kind))
    return out


def generate_strided(
    base: int = 0x4000,
    rows: int = 64,
    cols: int = 64,
    element_size: int = 4,
    row_major: bool = True,
) -> List[MemAccess]:
    """
    Matrix-like strided access.

    row_major=True  → A[i][j] contiguous in j (spatial)
    row_major=False → column traversal (large stride = cols * element_size)
    """
    out: List[MemAccess] = []
    if row_major:
        for i in range(rows):
            for j in range(cols):
                addr = base + (i * cols + j) * element_size
                out.append(MemAccess(addr, AccessKind.READ))
    else:
        for j in range(cols):
            for i in range(rows):
                addr = base + (i * cols + j) * element_size
                out.append(MemAccess(addr, AccessKind.READ))
    return out


def generate_synthetic(
    pattern: SyntheticPattern | str,
    **kwargs,
) -> List[MemAccess]:
    key = SyntheticPattern(pattern) if isinstance(pattern, str) else pattern
    if key == SyntheticPattern.SEQUENTIAL:
        return generate_sequential(**kwargs)
    if key == SyntheticPattern.LOOP:
        return generate_loop(**kwargs)
    if key == SyntheticPattern.RANDOM:
        return generate_random_walk(**kwargs)
    if key == SyntheticPattern.STRIDED:
        return generate_strided(**kwargs)
    raise ValueError(f"Unknown pattern: {pattern}")


def write_trace_file(path: Union[str, Path], accesses: Iterable[MemAccess]) -> None:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    with p.open("w", encoding="utf-8") as fh:
        fh.write("# address  R/W\n")
        for acc in accesses:
            fh.write(f"0x{acc.address:08X} {acc.kind.value}\n")
