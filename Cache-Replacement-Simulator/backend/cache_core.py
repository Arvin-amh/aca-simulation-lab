"""
Set-Associative Cache Core
==========================
Address bit parsing, cache lines/sets, and the main memory controller.

Bit layout follows Patterson & Hennessy (Computer Organization and Design /
Computer Architecture: A Quantitative Approach):

    address = [ tag | set_index | block_offset ]

    offset_bits = log2(block_size)
    index_bits  = log2(num_sets)          # 0 for fully associative
    tag_bits    = address_bits - index_bits - offset_bits
    num_sets    = cache_size_bytes / (block_size * associativity)
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field, asdict
from enum import Enum
from typing import Any, Dict, List, Optional, Sequence, Tuple

from policies import (
    OPTPolicy,
    ReplacementPolicy,
    create_policy,
)


# ---------------------------------------------------------------------------
# Enums / configuration
# ---------------------------------------------------------------------------


class WritePolicy(str, Enum):
    WRITE_THROUGH = "write_through"
    WRITE_BACK = "write_back"


class WriteAllocatePolicy(str, Enum):
    WRITE_ALLOCATE = "write_allocate"
    NO_WRITE_ALLOCATE = "no_write_allocate"


class AccessType(str, Enum):
    READ = "R"
    WRITE = "W"


@dataclass
class CacheConfig:
    """User-facing cache geometry and policy knobs."""

    cache_size_bytes: int = 16 * 1024
    block_size: int = 64
    associativity: int = 4  # 1 = direct-mapped; num_sets == 1 → fully assoc
    address_bits: int = 32
    replacement: str = "lru"
    write_policy: WritePolicy = WritePolicy.WRITE_BACK
    write_allocate: WriteAllocatePolicy = WriteAllocatePolicy.WRITE_ALLOCATE
    srrip_bits: int = 2
    random_seed: Optional[int] = 42
    fully_associative: bool = False

    def __post_init__(self) -> None:
        if isinstance(self.write_policy, str):
            self.write_policy = WritePolicy(self.write_policy)
        if isinstance(self.write_allocate, str):
            self.write_allocate = WriteAllocatePolicy(self.write_allocate)

        if self.cache_size_bytes <= 0:
            raise ValueError("cache_size_bytes must be > 0")
        if self.block_size <= 0 or (self.block_size & (self.block_size - 1)):
            raise ValueError("block_size must be a power of two > 0")
        if self.associativity < 1:
            raise ValueError("associativity must be >= 1")
        if self.address_bits < 8:
            raise ValueError("address_bits must be >= 8")

        line_bytes = self.block_size * self.associativity
        if self.fully_associative:
            # One set spanning the entire cache
            if self.cache_size_bytes % self.block_size != 0:
                raise ValueError(
                    "Fully associative: cache_size must be divisible by block_size"
                )
            self.associativity = self.cache_size_bytes // self.block_size
            self.num_sets = 1
        else:
            if self.cache_size_bytes % line_bytes != 0:
                raise ValueError(
                    "cache_size must be divisible by (block_size × associativity)"
                )
            self.num_sets = self.cache_size_bytes // line_bytes

        self.offset_bits = int(math.log2(self.block_size))
        self.index_bits = (
            0 if self.num_sets == 1 else int(math.log2(self.num_sets))
        )
        if self.num_sets > 1 and (self.num_sets & (self.num_sets - 1)):
            raise ValueError("num_sets must be a power of two")

        self.tag_bits = self.address_bits - self.index_bits - self.offset_bits
        if self.tag_bits <= 0:
            raise ValueError(
                f"Invalid geometry: tag_bits={self.tag_bits} "
                f"(address_bits={self.address_bits}, "
                f"index={self.index_bits}, offset={self.offset_bits})"
            )

        self.num_lines = self.num_sets * self.associativity

    def to_dict(self) -> Dict[str, Any]:
        return {
            "cache_size_bytes": self.cache_size_bytes,
            "block_size": self.block_size,
            "associativity": self.associativity,
            "num_sets": self.num_sets,
            "num_lines": self.num_lines,
            "address_bits": self.address_bits,
            "tag_bits": self.tag_bits,
            "index_bits": self.index_bits,
            "offset_bits": self.offset_bits,
            "replacement": self.replacement,
            "write_policy": self.write_policy.value,
            "write_allocate": self.write_allocate.value,
            "srrip_bits": self.srrip_bits,
            "fully_associative": self.fully_associative,
        }


# ---------------------------------------------------------------------------
# Address decoder
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class AddressFields:
    address: int
    tag: int
    index: int
    offset: int
    tag_bits: int
    index_bits: int
    offset_bits: int
    address_bits: int

    def to_dict(self) -> Dict[str, Any]:
        return {
            "address": self.address,
            "address_hex": f"0x{self.address:0{(self.address_bits + 3) // 4}X}",
            "tag": self.tag,
            "tag_hex": f"0x{self.tag:X}",
            "tag_bin": format(self.tag, f"0{self.tag_bits}b") if self.tag_bits else "",
            "index": self.index,
            "index_bin": (
                format(self.index, f"0{self.index_bits}b") if self.index_bits else "—"
            ),
            "offset": self.offset,
            "offset_bin": format(self.offset, f"0{self.offset_bits}b"),
            "breakdown": (
                f"[ Tag:{self.tag_bits}b | Index:{self.index_bits}b | "
                f"Offset:{self.offset_bits}b ]"
            ),
        }


class AddressDecoder:
    """Split a physical/virtual address into tag, set index, and offset."""

    def __init__(self, config: CacheConfig) -> None:
        self.config = config
        self._offset_mask = (1 << config.offset_bits) - 1
        self._index_mask = (1 << config.index_bits) - 1 if config.index_bits else 0
        self._addr_mask = (1 << config.address_bits) - 1

    def decode(self, address: int) -> AddressFields:
        addr = address & self._addr_mask
        offset = addr & self._offset_mask
        index = (
            (addr >> self.config.offset_bits) & self._index_mask
            if self.config.index_bits
            else 0
        )
        tag = addr >> (self.config.offset_bits + self.config.index_bits)
        return AddressFields(
            address=addr,
            tag=tag,
            index=index,
            offset=offset,
            tag_bits=self.config.tag_bits,
            index_bits=self.config.index_bits,
            offset_bits=self.config.offset_bits,
            address_bits=self.config.address_bits,
        )


# ---------------------------------------------------------------------------
# Cache line / set
# ---------------------------------------------------------------------------


@dataclass
class CacheLine:
    valid: bool = False
    dirty: bool = False
    tag: int = 0
    # Optional payload for educational display (not a real memory model)
    data_label: str = ""

    def clear(self) -> None:
        self.valid = False
        self.dirty = False
        self.tag = 0
        self.data_label = ""

    def to_dict(self) -> Dict[str, Any]:
        return {
            "valid": self.valid,
            "dirty": self.dirty,
            "tag": self.tag if self.valid else None,
            "tag_hex": f"0x{self.tag:X}" if self.valid else None,
            "data_label": self.data_label if self.valid else "",
        }


@dataclass
class AccessResult:
    hit: bool
    miss: bool
    eviction: bool
    write_to_memory: bool
    allocated: bool
    access_type: str
    address: AddressFields
    set_index: int
    way: Optional[int]
    victim_way: Optional[int]
    victim_tag: Optional[int]
    explanation: str
    policy_meta: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "hit": self.hit,
            "miss": self.miss,
            "eviction": self.eviction,
            "write_to_memory": self.write_to_memory,
            "allocated": self.allocated,
            "access_type": self.access_type,
            "address": self.address.to_dict(),
            "set_index": self.set_index,
            "way": self.way,
            "victim_way": self.victim_way,
            "victim_tag": self.victim_tag,
            "victim_tag_hex": (
                f"0x{self.victim_tag:X}" if self.victim_tag is not None else None
            ),
            "explanation": self.explanation,
            "policy_meta": self.policy_meta,
        }


class CacheSet:
    """One set of N ways plus its private replacement-policy instance."""

    def __init__(self, associativity: int, policy: ReplacementPolicy) -> None:
        self.associativity = associativity
        self.lines: List[CacheLine] = [CacheLine() for _ in range(associativity)]
        self.policy = policy
        self.policy.reset()

    def find_tag(self, tag: int) -> Optional[int]:
        for i, line in enumerate(self.lines):
            if line.valid and line.tag == tag:
                return i
        return None

    def valid_mask(self) -> List[bool]:
        return [line.valid for line in self.lines]

    def snapshot(self) -> Dict[str, Any]:
        return {
            "ways": [line.to_dict() for line in self.lines],
            "policy": self.policy.metadata_snapshot(),
        }


# ---------------------------------------------------------------------------
# Main cache controller
# ---------------------------------------------------------------------------


class Cache:
    """
    Configurable set-associative cache with write policies and
    pluggable replacement algorithms.
    """

    def __init__(self, config: CacheConfig) -> None:
        self.config = config
        self.decoder = AddressDecoder(config)
        self.sets: List[CacheSet] = [
            CacheSet(
                config.associativity,
                create_policy(
                    config.replacement,
                    config.associativity,
                    srrip_bits=config.srrip_bits,
                    random_seed=(
                        None
                        if config.random_seed is None
                        else config.random_seed + s
                    ),
                ),
            )
            for s in range(config.num_sets)
        ]

        # Stats
        self.hits = 0
        self.misses = 0
        self.reads = 0
        self.writes = 0
        self.evictions = 0
        self.writebacks = 0
        self.memory_writes = 0  # includes write-through + writebacks + NWA stores
        self.accesses = 0
        self.history: List[AccessResult] = []

        # For OPT: precomputed per-set future tag streams
        self._opt_futures: Optional[List[List[int]]] = None
        self._opt_cursors: Optional[List[int]] = None

    # -- public API ---------------------------------------------------------

    def reset(self) -> None:
        for s in self.sets:
            for line in s.lines:
                line.clear()
            s.policy.reset()
        self.hits = 0
        self.misses = 0
        self.reads = 0
        self.writes = 0
        self.evictions = 0
        self.writebacks = 0
        self.memory_writes = 0
        self.accesses = 0
        self.history.clear()
        self._opt_futures = None
        self._opt_cursors = None

    def prime_opt(self, addresses: Sequence[int]) -> None:
        """
        Precompute future tags per set for Belady OPT.

        Call once with the full remaining trace (including the next access)
        before stepping, or with the entire trace before a full run.
        """
        futures: List[List[int]] = [[] for _ in range(self.config.num_sets)]
        for addr in addresses:
            fields = self.decoder.decode(addr)
            futures[fields.index].append(fields.tag)
        self._opt_futures = futures
        self._opt_cursors = [0] * self.config.num_sets
        self._sync_opt_policies()

    def _sync_opt_policies(self) -> None:
        if self._opt_futures is None or self._opt_cursors is None:
            return
        for si, cache_set in enumerate(self.sets):
            if not isinstance(cache_set.policy, OPTPolicy):
                continue
            for way, line in enumerate(cache_set.lines):
                cache_set.policy.set_way_tag(way, line.tag if line.valid else None)
            cursor = self._opt_cursors[si]
            # Future excludes the current head (consumed on access)
            remaining = self._opt_futures[si][cursor:]
            cache_set.policy.prime_future(remaining)

    def access(self, address: int, access_type: AccessType | str = AccessType.READ) -> AccessResult:
        if isinstance(access_type, str):
            access_type = AccessType(access_type.upper())

        fields = self.decoder.decode(address)
        cache_set = self.sets[fields.index]
        self.accesses += 1
        if access_type == AccessType.READ:
            self.reads += 1
        else:
            self.writes += 1

        # Keep OPT futures aligned
        if isinstance(cache_set.policy, OPTPolicy) and self._opt_cursors is not None:
            self._sync_opt_policies()

        hit_way = cache_set.find_tag(fields.tag)

        if hit_way is not None:
            result = self._handle_hit(cache_set, fields, hit_way, access_type)
        else:
            result = self._handle_miss(cache_set, fields, access_type)

        # Advance OPT cursor past this access's tag
        if self._opt_cursors is not None and self._opt_futures is not None:
            si = fields.index
            cur = self._opt_cursors[si]
            fut = self._opt_futures[si]
            if cur < len(fut) and fut[cur] == fields.tag:
                self._opt_cursors[si] = cur + 1

        self.history.append(result)
        return result

    def run_trace(
        self,
        addresses: Sequence[int],
        access_types: Optional[Sequence[AccessType | str]] = None,
    ) -> List[AccessResult]:
        if self.config.replacement.lower() in ("opt", "belady", "min"):
            self.prime_opt(addresses)
        results: List[AccessResult] = []
        for i, addr in enumerate(addresses):
            atype = (
                access_types[i]
                if access_types is not None
                else AccessType.READ
            )
            results.append(self.access(addr, atype))
        return results

    # -- hit / miss handlers ------------------------------------------------

    def _handle_hit(
        self,
        cache_set: CacheSet,
        fields: AddressFields,
        way: int,
        access_type: AccessType,
    ) -> AccessResult:
        self.hits += 1
        line = cache_set.lines[way]
        write_mem = False
        explanation = (
            f"HIT on set {fields.index}, way {way} "
            f"(tag 0x{fields.tag:X})."
        )

        if access_type == AccessType.WRITE:
            if self.config.write_policy == WritePolicy.WRITE_THROUGH:
                write_mem = True
                self.memory_writes += 1
                line.dirty = False
                explanation += " Write-Through: store propagated to memory."
            else:
                line.dirty = True
                explanation += " Write-Back: line marked dirty."

        cache_set.policy.on_hit(way)

        return AccessResult(
            hit=True,
            miss=False,
            eviction=False,
            write_to_memory=write_mem,
            allocated=False,
            access_type=access_type.value,
            address=fields,
            set_index=fields.index,
            way=way,
            victim_way=None,
            victim_tag=None,
            explanation=explanation,
            policy_meta=cache_set.policy.metadata_snapshot(),
        )

    def _handle_miss(
        self,
        cache_set: CacheSet,
        fields: AddressFields,
        access_type: AccessType,
    ) -> AccessResult:
        self.misses += 1
        write_mem = False
        allocated = False
        eviction = False
        victim_way: Optional[int] = None
        victim_tag: Optional[int] = None
        way: Optional[int] = None

        # No-write-allocate store miss: update memory only, leave cache alone
        if (
            access_type == AccessType.WRITE
            and self.config.write_allocate == WriteAllocatePolicy.NO_WRITE_ALLOCATE
        ):
            write_mem = True
            self.memory_writes += 1
            explanation = (
                f"WRITE MISS on set {fields.index} (tag 0x{fields.tag:X}). "
                "No-Write-Allocate: store sent to memory; cache unchanged."
            )
            return AccessResult(
                hit=False,
                miss=True,
                eviction=False,
                write_to_memory=write_mem,
                allocated=False,
                access_type=access_type.value,
                address=fields,
                set_index=fields.index,
                way=None,
                victim_way=None,
                victim_tag=None,
                explanation=explanation,
                policy_meta=cache_set.policy.metadata_snapshot(),
            )

        # Allocate on miss (reads always; writes if write-allocate)
        if isinstance(cache_set.policy, OPTPolicy):
            for w, ln in enumerate(cache_set.lines):
                cache_set.policy.set_way_tag(w, ln.tag if ln.valid else None)

        victim_way = cache_set.policy.select_victim(cache_set.valid_mask())
        way = victim_way
        victim_line = cache_set.lines[victim_way]

        if victim_line.valid:
            eviction = True
            self.evictions += 1
            victim_tag = victim_line.tag
            if (
                self.config.write_policy == WritePolicy.WRITE_BACK
                and victim_line.dirty
            ):
                write_mem = True
                self.writebacks += 1
                self.memory_writes += 1

        # Install new line
        victim_line.valid = True
        victim_line.tag = fields.tag
        victim_line.data_label = f"0x{fields.address:X}"
        victim_line.dirty = False
        allocated = True

        if access_type == AccessType.WRITE:
            if self.config.write_policy == WritePolicy.WRITE_THROUGH:
                write_mem = True
                self.memory_writes += 1
                victim_line.dirty = False
            else:
                victim_line.dirty = True

        if isinstance(cache_set.policy, OPTPolicy):
            cache_set.policy.set_way_tag(way, fields.tag)

        cache_set.policy.on_insert(way)

        explain_victim = ""
        if eviction:
            explain_victim = " " + cache_set.policy.explain_last_victim(victim_way)
            if victim_tag is not None:
                explain_victim += f" Evicted tag 0x{victim_tag:X}."
            if write_mem and self.config.write_policy == WritePolicy.WRITE_BACK:
                explain_victim += " Dirty write-back to memory."

        explanation = (
            f"MISS on set {fields.index} (tag 0x{fields.tag:X}). "
            f"Allocated into way {way}.{explain_victim}"
        )

        return AccessResult(
            hit=False,
            miss=True,
            eviction=eviction,
            write_to_memory=write_mem,
            allocated=allocated,
            access_type=access_type.value,
            address=fields,
            set_index=fields.index,
            way=way,
            victim_way=victim_way if eviction else None,
            victim_tag=victim_tag,
            explanation=explanation,
            policy_meta=cache_set.policy.metadata_snapshot(),
        )

    # -- snapshots / stats --------------------------------------------------

    def snapshot(self) -> Dict[str, Any]:
        return {
            "config": self.config.to_dict(),
            "sets": [s.snapshot() for s in self.sets],
            "stats": self.stats(),
        }

    def stats(self) -> Dict[str, Any]:
        total = self.accesses
        miss_rate = (self.misses / total) if total else 0.0
        hit_rate = (self.hits / total) if total else 0.0
        return {
            "accesses": total,
            "hits": self.hits,
            "misses": self.misses,
            "hit_rate": hit_rate,
            "miss_rate": miss_rate,
            "reads": self.reads,
            "writes": self.writes,
            "evictions": self.evictions,
            "writebacks": self.writebacks,
            "memory_writes": self.memory_writes,
        }


def parse_size_to_bytes(size_str: str) -> int:
    """Parse strings like '16KB', '1MB', '512' into byte counts."""
    s = size_str.strip().upper().replace(" ", "")
    multipliers = {
        "B": 1,
        "KB": 1024,
        "K": 1024,
        "MB": 1024 ** 2,
        "M": 1024 ** 2,
        "GB": 1024 ** 3,
        "G": 1024 ** 3,
    }
    for suffix, mult in sorted(multipliers.items(), key=lambda x: -len(x[0])):
        if s.endswith(suffix):
            return int(float(s[: -len(suffix)]) * mult)
    return int(s)
