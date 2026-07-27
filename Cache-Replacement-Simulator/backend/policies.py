"""
Cache Replacement Policies
==========================
Modular implementations of classic and modern replacement algorithms
for N-way set-associative caches (Patterson/Hennessy + ISCA literature).

Each policy exposes a uniform ``ReplacementPolicy`` ABC so the cache
controller can swap algorithms without changing access logic.
"""

from __future__ import annotations

import random
from abc import ABC, abstractmethod
from collections import deque
from typing import Any, Dict, List, Optional, Sequence


class ReplacementPolicy(ABC):
    """Abstract base class for per-set replacement state machines."""

    def __init__(self, associativity: int) -> None:
        if associativity < 1:
            raise ValueError("associativity must be >= 1")
        self.associativity = associativity

    @abstractmethod
    def reset(self) -> None:
        """Clear all policy metadata for this set."""

    @abstractmethod
    def on_hit(self, way: int) -> None:
        """Update metadata after a hit on ``way``."""

    @abstractmethod
    def on_insert(self, way: int) -> None:
        """Update metadata after inserting a new line into ``way``."""

    @abstractmethod
    def select_victim(self, valid_mask: Sequence[bool]) -> int:
        """
        Choose a way to evict.

        ``valid_mask[i]`` is True if way ``i`` currently holds a valid line.
        Prefer invalid (free) ways when available; otherwise apply the
        policy-specific eviction rule among valid ways.
        """

    def metadata_snapshot(self) -> Dict[str, Any]:
        """Return a JSON-serialisable view of policy state (for the UI)."""
        return {}

    def explain_last_victim(self, way: int) -> str:
        """Human-readable reason why ``way`` was chosen as victim."""
        return f"Way {way} selected by {self.__class__.__name__}."


# ---------------------------------------------------------------------------
# Random
# ---------------------------------------------------------------------------


class RandomPolicy(ReplacementPolicy):
    """Uniform random victim among valid ways (or first free way)."""

    def __init__(self, associativity: int, seed: Optional[int] = None) -> None:
        super().__init__(associativity)
        self._rng = random.Random(seed)

    def reset(self) -> None:
        pass

    def on_hit(self, way: int) -> None:
        pass

    def on_insert(self, way: int) -> None:
        pass

    def select_victim(self, valid_mask: Sequence[bool]) -> int:
        free = [i for i, v in enumerate(valid_mask) if not v]
        if free:
            return free[0]
        return self._rng.randrange(self.associativity)

    def explain_last_victim(self, way: int) -> str:
        return f"Way {way} chosen uniformly at random among occupied ways."


# ---------------------------------------------------------------------------
# FIFO
# ---------------------------------------------------------------------------


class FIFOPolicy(ReplacementPolicy):
    """First-In, First-Out: oldest insertion is evicted first."""

    def __init__(self, associativity: int) -> None:
        super().__init__(associativity)
        self._queue: deque[int] = deque()

    def reset(self) -> None:
        self._queue.clear()

    def on_hit(self, way: int) -> None:
        pass  # FIFO ignores reuse

    def on_insert(self, way: int) -> None:
        if way in self._queue:
            self._queue = deque(w for w in self._queue if w != way)
        self._queue.append(way)

    def select_victim(self, valid_mask: Sequence[bool]) -> int:
        free = [i for i, v in enumerate(valid_mask) if not v]
        if free:
            return free[0]
        if not self._queue:
            return 0
        return self._queue.popleft()

    def metadata_snapshot(self) -> Dict[str, Any]:
        return {"fifo_order": list(self._queue)}

    def explain_last_victim(self, way: int) -> str:
        return (
            f"Way {way} evicted: it was the oldest insertion (FIFO head). "
            f"Queue after eviction: {list(self._queue)}."
        )


# ---------------------------------------------------------------------------
# LRU
# ---------------------------------------------------------------------------


class LRUPolicy(ReplacementPolicy):
    """Exact Least-Recently-Used via a recency stack (MRU at the end)."""

    def __init__(self, associativity: int) -> None:
        super().__init__(associativity)
        # Index 0 = LRU, last index = MRU
        self._stack: List[int] = list(range(associativity))

    def reset(self) -> None:
        self._stack = list(range(self.associativity))

    def _touch(self, way: int) -> None:
        if way in self._stack:
            self._stack.remove(way)
        self._stack.append(way)

    def on_hit(self, way: int) -> None:
        self._touch(way)

    def on_insert(self, way: int) -> None:
        self._touch(way)

    def select_victim(self, valid_mask: Sequence[bool]) -> int:
        free = [i for i, v in enumerate(valid_mask) if not v]
        if free:
            return free[0]
        for way in self._stack:
            if valid_mask[way]:
                return way
        return 0

    def metadata_snapshot(self) -> Dict[str, Any]:
        return {
            "lru_stack": list(self._stack),
            "lru": self._stack[0] if self._stack else None,
            "mru": self._stack[-1] if self._stack else None,
        }

    def explain_last_victim(self, way: int) -> str:
        return (
            f"Way {way} evicted: it was the Least Recently Used. "
            f"Recency stack (LRU→MRU): {self._stack}."
        )


# ---------------------------------------------------------------------------
# LFU
# ---------------------------------------------------------------------------


class LFUPolicy(ReplacementPolicy):
    """Least-Frequently-Used with age tie-break (prefer older on equal freq)."""

    def __init__(self, associativity: int) -> None:
        super().__init__(associativity)
        self._freq: List[int] = [0] * associativity
        self._age: List[int] = [0] * associativity
        self._clock = 0

    def reset(self) -> None:
        self._freq = [0] * self.associativity
        self._age = [0] * self.associativity
        self._clock = 0

    def on_hit(self, way: int) -> None:
        self._freq[way] += 1

    def on_insert(self, way: int) -> None:
        self._freq[way] = 1
        self._clock += 1
        self._age[way] = self._clock

    def select_victim(self, valid_mask: Sequence[bool]) -> int:
        free = [i for i, v in enumerate(valid_mask) if not v]
        if free:
            return free[0]
        candidates = [i for i, v in enumerate(valid_mask) if v]
        # Lowest frequency; break ties with oldest age (smallest age stamp)
        return min(candidates, key=lambda i: (self._freq[i], self._age[i]))

    def metadata_snapshot(self) -> Dict[str, Any]:
        return {"frequency": list(self._freq), "age": list(self._age)}

    def explain_last_victim(self, way: int) -> str:
        return (
            f"Way {way} evicted: lowest access frequency "
            f"(freq={self._freq[way]}, age={self._age[way]})."
        )


# ---------------------------------------------------------------------------
# Tree-based Pseudo-LRU
# ---------------------------------------------------------------------------


class TreePLRUPolicy(ReplacementPolicy):
    """
    Binary-tree Pseudo-LRU with ``N - 1`` direction bits for an N-way set.

    Internal node bit semantics (course specification):
      bit = 0 → points to LEFT  (MRU side)  ⇒ LRU resides in RIGHT subtree
      bit = 1 → points to RIGHT (MRU side)  ⇒ LRU resides in LEFT subtree

    Eviction walk (follow toward LRU / opposite of the pointer):
      bit == 0 → go RIGHT
      bit == 1 → go LEFT

    Update on hit/insert (point at the accessed / MRU leaf):
      Node Bit = 0 if target way is in LEFT subtree
      Node Bit = 1 if target way is in RIGHT subtree
    """

    def __init__(self, associativity: int) -> None:
        if associativity < 1 or (associativity & (associativity - 1)) != 0:
            raise ValueError(
                "Tree-PLRU requires power-of-two associativity "
                f"(got {associativity})"
            )
        super().__init__(associativity)
        # N-1 internal nodes stored in level order: index 0 = root
        self._bits: List[int] = [0] * (associativity - 1)

    def reset(self) -> None:
        self._bits = [0] * (self.associativity - 1)

    def _leaf_path_nodes(self, way: int) -> List[tuple[int, bool]]:
        """
        Return list of (node_index, is_left_child) from root to ``way``.
        """
        path: List[tuple[int, bool]] = []
        node = 0
        lo, hi = 0, self.associativity - 1
        while lo != hi:
            mid = (lo + hi) // 2
            is_left = way <= mid
            path.append((node, is_left))
            if is_left:
                hi = mid
                node = 2 * node + 1
            else:
                lo = mid + 1
                node = 2 * node + 2
        return path

    def on_hit(self, way: int) -> None:
        self._update_point_at_mru(way)

    def on_insert(self, way: int) -> None:
        self._update_point_at_mru(way)

    def _update_point_at_mru(self, way: int) -> None:
        for node, is_left in self._leaf_path_nodes(way):
            # Point at the accessed (MRU) side
            self._bits[node] = 0 if is_left else 1

    def select_victim(self, valid_mask: Sequence[bool]) -> int:
        free = [i for i, v in enumerate(valid_mask) if not v]
        if free:
            return free[0]

        # Walk toward LRU (opposite of MRU pointer)
        node = 0
        lo, hi = 0, self.associativity - 1
        while lo != hi:
            mid = (lo + hi) // 2
            bit = self._bits[node]
            if bit == 0:
                # MRU on left → LRU on right
                lo = mid + 1
                node = 2 * node + 2
            else:
                # MRU on right → LRU on left
                hi = mid
                node = 2 * node + 1
        return lo

    def metadata_snapshot(self) -> Dict[str, Any]:
        victim = self.select_victim([True] * self.associativity)
        return {
            "tree_bits": list(self._bits),
            "tree_ascii": self._format_tree(),
            "lru_victim": victim,
            "num_nodes": len(self._bits),
        }

    def _format_tree(self) -> str:
        if self.associativity == 1:
            return "Way0"
        bits = self._bits
        return " | ".join(f"N{i}={b}" for i, b in enumerate(bits))

    def explain_last_victim(self, way: int) -> str:
        return (
            f"Way {way} evicted by Tree-PLRU walk from root "
            f"(bits={self._bits}: 0→right, 1→left toward LRU)."
        )


# ---------------------------------------------------------------------------
# SRRIP / RRIP
# ---------------------------------------------------------------------------


class SRRIPPolicy(ReplacementPolicy):
    """
    Static Re-Reference Interval Prediction (Jaleel et al., ISCA 2010).

    Per-way M-bit RRPV counters in ``[0, 2^M - 1]``.
      Insert: RRPV = 2^M - 2  (distant)
      Hit:    RRPV = 0        (near-immediate)
      Victim: first way with RRPV == 2^M - 1; else age all and retry.
    """

    def __init__(self, associativity: int, num_bits: int = 2) -> None:
        super().__init__(associativity)
        if num_bits < 1:
            raise ValueError("num_bits must be >= 1")
        self.num_bits = num_bits
        self.max_rrpv = (1 << num_bits) - 1
        self.insert_rrpv = self.max_rrpv - 1
        self._rrpv: List[int] = [self.max_rrpv] * associativity
        self._last_aging_steps = 0

    def reset(self) -> None:
        self._rrpv = [self.max_rrpv] * self.associativity
        self._last_aging_steps = 0

    def on_hit(self, way: int) -> None:
        self._rrpv[way] = 0

    def on_insert(self, way: int) -> None:
        self._rrpv[way] = self.insert_rrpv

    def select_victim(self, valid_mask: Sequence[bool]) -> int:
        free = [i for i, v in enumerate(valid_mask) if not v]
        if free:
            return free[0]

        self._last_aging_steps = 0
        while True:
            for way in range(self.associativity):
                if valid_mask[way] and self._rrpv[way] == self.max_rrpv:
                    return way
            # Aging step
            self._last_aging_steps += 1
            for way in range(self.associativity):
                if valid_mask[way] and self._rrpv[way] < self.max_rrpv:
                    self._rrpv[way] += 1

    def metadata_snapshot(self) -> Dict[str, Any]:
        return {
            "rrpv": list(self._rrpv),
            "max_rrpv": self.max_rrpv,
            "insert_rrpv": self.insert_rrpv,
            "last_aging_steps": self._last_aging_steps,
        }

    def explain_last_victim(self, way: int) -> str:
        aging = self._last_aging_steps
        aging_note = (
            f" After {aging} aging step(s) that incremented all RRPVs."
            if aging
            else ""
        )
        return (
            f"Way {way} evicted because its RRPV reached {self.max_rrpv} "
            f"(distant/distant+).{aging_note} "
            f"Current RRPVs: {self._rrpv}."
        )


# ---------------------------------------------------------------------------
# OPT / Belady (oracle)
# ---------------------------------------------------------------------------


class OPTPolicy(ReplacementPolicy):
    """
    Belady's MIN / OPT: evict the line whose next use is farthest in the future.

    Requires the full remaining address-tag stream for the set (oracle).
    Call ``set_future_tags`` before each access when the future window changes,
    or let the cache controller inject futures via ``prime_future``.
    """

    def __init__(self, associativity: int) -> None:
        super().__init__(associativity)
        # Parallel arrays: next-use distance for each way (inf if never reused)
        self._next_use: List[float] = [float("inf")] * associativity
        self._future_tags: List[int] = []
        self._way_tags: List[Optional[int]] = [None] * associativity

    def reset(self) -> None:
        self._next_use = [float("inf")] * self.associativity
        self._future_tags = []
        self._way_tags = [None] * self.associativity

    def set_way_tag(self, way: int, tag: Optional[int]) -> None:
        self._way_tags[way] = tag

    def prime_future(self, future_tags: Sequence[int]) -> None:
        """Provide upcoming tags that will touch this set (in order)."""
        self._future_tags = list(future_tags)

    def _recompute_next_use(self) -> None:
        for way, tag in enumerate(self._way_tags):
            if tag is None:
                self._next_use[way] = float("inf")
                continue
            try:
                self._next_use[way] = self._future_tags.index(tag)
            except ValueError:
                self._next_use[way] = float("inf")

    def on_hit(self, way: int) -> None:
        # Consume the imminent reuse from the future window if present
        tag = self._way_tags[way]
        if tag is not None and self._future_tags and self._future_tags[0] == tag:
            self._future_tags.pop(0)
        self._recompute_next_use()

    def on_insert(self, way: int) -> None:
        # Tag is set by the controller via set_way_tag before/after insert
        self._recompute_next_use()

    def select_victim(self, valid_mask: Sequence[bool]) -> int:
        free = [i for i, v in enumerate(valid_mask) if not v]
        if free:
            return free[0]
        self._recompute_next_use()
        candidates = [i for i, v in enumerate(valid_mask) if v]
        return max(candidates, key=lambda i: self._next_use[i])

    def metadata_snapshot(self) -> Dict[str, Any]:
        return {
            "next_use_distance": [
                None if d == float("inf") else int(d) for d in self._next_use
            ],
            "future_window_len": len(self._future_tags),
        }

    def explain_last_victim(self, way: int) -> str:
        dist = self._next_use[way]
        dist_s = "never reused" if dist == float("inf") else f"next use in {int(dist)} accesses"
        return (
            f"Way {way} evicted by Belady OPT: farthest next reference "
            f"({dist_s})."
        )


# ---------------------------------------------------------------------------
# Factory
# ---------------------------------------------------------------------------

POLICY_NAMES = (
    "random",
    "fifo",
    "lru",
    "lfu",
    "plru",
    "srrip",
    "opt",
)


def create_policy(
    name: str,
    associativity: int,
    *,
    srrip_bits: int = 2,
    random_seed: Optional[int] = None,
) -> ReplacementPolicy:
    """Instantiate a replacement policy by canonical name."""
    key = name.strip().lower()
    if key == "random":
        return RandomPolicy(associativity, seed=random_seed)
    if key == "fifo":
        return FIFOPolicy(associativity)
    if key == "lru":
        return LRUPolicy(associativity)
    if key == "lfu":
        return LFUPolicy(associativity)
    if key in ("plru", "tree-plru", "pseudo-lru"):
        return TreePLRUPolicy(associativity)
    if key in ("srrip", "rrip"):
        return SRRIPPolicy(associativity, num_bits=srrip_bits)
    if key in ("opt", "belady", "min"):
        return OPTPolicy(associativity)
    raise ValueError(
        f"Unknown policy '{name}'. Choose from: {', '.join(POLICY_NAMES)}"
    )
