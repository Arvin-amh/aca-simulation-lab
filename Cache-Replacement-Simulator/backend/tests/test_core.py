"""Unit tests for address decode, Tree-PLRU, and SRRIP."""

from __future__ import annotations

import unittest

from cache_core import Cache, CacheConfig
from policies import SRRIPPolicy, TreePLRUPolicy


class TestAddressDecode(unittest.TestCase):
    def test_16kb_64b_4way(self) -> None:
        # 16KB / (64 * 4) = 64 sets → 6 index bits; offset = 6; tag = 20
        cfg = CacheConfig(cache_size_bytes=16 * 1024, block_size=64, associativity=4)
        self.assertEqual(cfg.offset_bits, 6)
        self.assertEqual(cfg.index_bits, 6)
        self.assertEqual(cfg.tag_bits, 20)
        self.assertEqual(cfg.num_sets, 64)

        fields = Cache(cfg).decoder.decode(0x00001234)
        # 0x1234 = ... 0001 0010 0011 0100
        # offset = low 6 = 0b110100 = 52
        # index  = next 6 = 0b000100 = 4? Let's compute:
        # addr >> 6 = 0x48 = 72; index = 72 & 0x3F = 8? 
        # 0x1234 >> 6 = 0x48 = 72; 72 & 63 = 8
        self.assertEqual(fields.offset, 0x1234 & 0x3F)
        self.assertEqual(fields.index, (0x1234 >> 6) & 0x3F)
        self.assertEqual(fields.tag, 0x1234 >> 12)

    def test_fully_associative(self) -> None:
        cfg = CacheConfig(
            cache_size_bytes=1024,
            block_size=64,
            associativity=1,
            fully_associative=True,
        )
        self.assertEqual(cfg.num_sets, 1)
        self.assertEqual(cfg.associativity, 16)
        self.assertEqual(cfg.index_bits, 0)


class TestTreePLRU(unittest.TestCase):
    def test_update_and_evict(self) -> None:
        p = TreePLRUPolicy(4)
        # Touch way 0 → path nodes point away from left
        p.on_insert(0)
        # Victim walk: root bit should send us away from way 0
        victim = p.select_victim([True, True, True, True])
        self.assertIn(victim, (1, 2, 3))


class TestSRRIP(unittest.TestCase):
    def test_hit_and_insert(self) -> None:
        p = SRRIPPolicy(4, num_bits=2)
        p.on_insert(0)
        self.assertEqual(p._rrpv[0], 2)
        p.on_hit(0)
        self.assertEqual(p._rrpv[0], 0)

    def test_aging_to_victim(self) -> None:
        p = SRRIPPolicy(2, num_bits=2)
        p._rrpv = [1, 2]
        v = p.select_victim([True, True])
        self.assertEqual(p._rrpv[v], 3)
        self.assertGreaterEqual(p._last_aging_steps, 1)


class TestCacheIntegration(unittest.TestCase):
    def test_lru_hit_after_miss(self) -> None:
        c = Cache(CacheConfig(cache_size_bytes=1024, block_size=32, associativity=2))
        r1 = c.access(0x1000)
        r2 = c.access(0x1000)
        self.assertTrue(r1.miss)
        self.assertTrue(r2.hit)

    def test_write_back_dirty_eviction(self) -> None:
        c = Cache(
            CacheConfig(
                cache_size_bytes=64,
                block_size=16,
                associativity=1,
                write_policy="write_back",
                write_allocate="write_allocate",
            )
        )
        # Direct-mapped: same set if index collides
        # 64/(16*1)=4 sets, index bits=2, offset=4
        c.access(0x00, "W")  # set 0
        r = c.access(0x40, "R")  # also set 0 (0x40>>4 & 3 = 0)
        self.assertTrue(r.miss)
        self.assertTrue(r.eviction)
        self.assertGreaterEqual(c.writebacks, 1)


if __name__ == "__main__":
    unittest.main()
