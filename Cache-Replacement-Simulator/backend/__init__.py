"""
Cache Replacement Simulator — Python package root.
"""

from cache_core import Cache, CacheConfig, AddressDecoder, parse_size_to_bytes
from policies import create_policy, POLICY_NAMES

__all__ = [
    "Cache",
    "CacheConfig",
    "AddressDecoder",
    "parse_size_to_bytes",
    "create_policy",
    "POLICY_NAMES",
]
