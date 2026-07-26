"""
FastAPI backend for the Cache Replacement Simulator.

Exposes REST endpoints consumed by the React frontend:
  - configure / reset a session cache
  - step / run traces
  - multi-policy benchmarks & sensitivity sweeps
  - synthetic / uploaded / manual traces
"""

from __future__ import annotations

import uuid
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from cache_core import (
    AccessType,
    Cache,
    CacheConfig,
    WriteAllocatePolicy,
    WritePolicy,
    parse_size_to_bytes,
)
from policies import POLICY_NAMES
from trace_loader import (
    SyntheticPattern,
    generate_synthetic,
    load_trace_text,
    parse_address_token,
)

app = FastAPI(
    title="Cache Replacement Simulator API",
    version="1.0.0",
    description="Set-associative cache simulator for Advanced Computer Architecture",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory sessions: session_id → Cache (+ optional pending OPT trace)
_sessions: Dict[str, Cache] = {}
_session_traces: Dict[str, List[int]] = {}
_session_kinds: Dict[str, List[str]] = {}
_session_cursors: Dict[str, int] = {}


# ---------------------------------------------------------------------------
# Request / response models
# ---------------------------------------------------------------------------


class ConfigRequest(BaseModel):
    cache_size: str = Field("16KB", description="e.g. 16KB, 1MB")
    block_size: int = 64
    associativity: int = 4
    fully_associative: bool = False
    address_bits: int = 32
    replacement: str = "lru"
    write_policy: str = "write_back"
    write_allocate: str = "write_allocate"
    srrip_bits: int = 2
    random_seed: Optional[int] = 42
    session_id: Optional[str] = None


class StepRequest(BaseModel):
    session_id: str
    address: str
    access_type: str = "R"


class RunTraceRequest(BaseModel):
    session_id: str
    addresses: Optional[List[str]] = None
    access_types: Optional[List[str]] = None
    use_loaded_trace: bool = False


class LoadTraceRequest(BaseModel):
    session_id: str
    text: Optional[str] = None
    pattern: Optional[str] = None
    pattern_params: Dict[str, Any] = Field(default_factory=dict)


class BenchmarkRequest(BaseModel):
    cache_size: str = "16KB"
    block_size: int = 64
    associativity: int = 4
    fully_associative: bool = False
    address_bits: int = 32
    write_policy: str = "write_back"
    write_allocate: str = "write_allocate"
    srrip_bits: int = 2
    policies: List[str] = Field(default_factory=lambda: list(POLICY_NAMES))
    addresses: List[str]
    access_types: Optional[List[str]] = None
    sample_every: int = 1


class SensitivityRequest(BaseModel):
    base_cache_size: str = "16KB"
    block_size: int = 64
    address_bits: int = 32
    write_policy: str = "write_back"
    write_allocate: str = "write_allocate"
    replacement: str = "lru"
    addresses: List[str]
    access_types: Optional[List[str]] = None
    associativities: List[int] = Field(default_factory=lambda: [1, 2, 4, 8, 16])
    cache_sizes: List[str] = Field(
        default_factory=lambda: ["4KB", "8KB", "16KB", "32KB", "64KB"]
    )


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _build_config(body: ConfigRequest | BenchmarkRequest | SensitivityRequest, **overrides) -> CacheConfig:
    size = parse_size_to_bytes(
        overrides.get("cache_size", getattr(body, "cache_size", None) or getattr(body, "base_cache_size"))
    )
    return CacheConfig(
        cache_size_bytes=size,
        block_size=overrides.get("block_size", body.block_size),
        associativity=overrides.get("associativity", getattr(body, "associativity", 4)),
        fully_associative=overrides.get(
            "fully_associative", getattr(body, "fully_associative", False)
        ),
        address_bits=body.address_bits,
        replacement=overrides.get("replacement", getattr(body, "replacement", "lru")),
        write_policy=WritePolicy(overrides.get("write_policy", body.write_policy)),
        write_allocate=WriteAllocatePolicy(
            overrides.get("write_allocate", body.write_allocate)
        ),
        srrip_bits=getattr(body, "srrip_bits", 2),
    )


def _parse_addr_list(addrs: List[str]) -> List[int]:
    return [parse_address_token(a) for a in addrs]


def _get_cache(session_id: str) -> Cache:
    if session_id not in _sessions:
        raise HTTPException(404, f"Unknown session_id: {session_id}")
    return _sessions[session_id]


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.get("/api/policies")
def list_policies() -> Dict[str, Any]:
    return {
        "policies": list(POLICY_NAMES),
        "patterns": [p.value for p in SyntheticPattern],
        "write_policies": [w.value for w in WritePolicy],
        "write_allocate_policies": [w.value for w in WriteAllocatePolicy],
    }


@app.post("/api/session")
def create_session(body: ConfigRequest) -> Dict[str, Any]:
    try:
        cfg = _build_config(body)
        cache = Cache(cfg)
    except (ValueError, KeyError) as exc:
        raise HTTPException(400, str(exc)) from exc

    sid = body.session_id or str(uuid.uuid4())
    _sessions[sid] = cache
    _session_traces.pop(sid, None)
    _session_kinds.pop(sid, None)
    _session_cursors[sid] = 0
    return {"session_id": sid, "config": cfg.to_dict(), "snapshot": cache.snapshot()}


@app.post("/api/session/reset")
def reset_session(body: ConfigRequest) -> Dict[str, Any]:
    if not body.session_id:
        raise HTTPException(400, "session_id required")
    return create_session(body)


@app.get("/api/session/{session_id}")
def get_session(session_id: str) -> Dict[str, Any]:
    cache = _get_cache(session_id)
    return {
        "session_id": session_id,
        "snapshot": cache.snapshot(),
        "trace_length": len(_session_traces.get(session_id, [])),
        "cursor": _session_cursors.get(session_id, 0),
    }


@app.post("/api/trace/load")
def load_trace(body: LoadTraceRequest) -> Dict[str, Any]:
    _get_cache(body.session_id)
    try:
        if body.pattern:
            accesses = generate_synthetic(body.pattern, **body.pattern_params)
        elif body.text is not None:
            accesses = load_trace_text(body.text)
        else:
            raise HTTPException(400, "Provide 'text' or 'pattern'")
    except (ValueError, TypeError) as exc:
        raise HTTPException(400, str(exc)) from exc

    addrs = [a.address for a in accesses]
    kinds = [a.kind.value for a in accesses]
    _session_traces[body.session_id] = addrs
    _session_kinds[body.session_id] = kinds
    _session_cursors[body.session_id] = 0

    cache = _sessions[body.session_id]
    if cache.config.replacement.lower() in ("opt", "belady", "min"):
        cache.prime_opt(addrs)

    return {
        "count": len(addrs),
        "preview": [
            {"address": f"0x{a:X}", "kind": k}
            for a, k in list(zip(addrs, kinds))[:32]
        ],
    }


@app.post("/api/trace/upload")
async def upload_trace(session_id: str, file: UploadFile = File(...)) -> Dict[str, Any]:
    _get_cache(session_id)
    raw = (await file.read()).decode("utf-8", errors="replace")
    return load_trace(
        LoadTraceRequest(session_id=session_id, text=raw)
    )


@app.get("/api/trace/{session_id}")
def get_loaded_trace(session_id: str) -> Dict[str, Any]:
    _get_cache(session_id)
    addrs = _session_traces.get(session_id, [])
    kinds = _session_kinds.get(session_id, [])
    return {
        "count": len(addrs),
        "addresses": [f"0x{a:X}" for a in addrs],
        "access_types": kinds,
        "cursor": _session_cursors.get(session_id, 0),
    }


@app.post("/api/step")
def step_access(body: StepRequest) -> Dict[str, Any]:
    cache = _get_cache(body.session_id)
    try:
        addr = parse_address_token(body.address)
        atype = AccessType(body.access_type.upper())
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    # For OPT with a loaded trace, keep futures consistent for manual steps
    if (
        cache.config.replacement.lower() in ("opt", "belady", "min")
        and body.session_id in _session_traces
    ):
        # Re-prime with remaining + this address if not already in stream
        cur = _session_cursors.get(body.session_id, 0)
        remaining = _session_traces[body.session_id][cur:]
        cache.prime_opt([addr] + remaining)

    result = cache.access(addr, atype)
    return {
        "result": result.to_dict(),
        "snapshot": cache.snapshot(),
        "stats": cache.stats(),
    }


@app.post("/api/step/next")
def step_next_from_trace(session_id: str) -> Dict[str, Any]:
    cache = _get_cache(session_id)
    addrs = _session_traces.get(session_id)
    kinds = _session_kinds.get(session_id)
    if not addrs:
        raise HTTPException(400, "No trace loaded for this session")
    cur = _session_cursors.get(session_id, 0)
    if cur >= len(addrs):
        raise HTTPException(400, "Trace finished")

    if cache.config.replacement.lower() in ("opt", "belady", "min"):
        cache.prime_opt(addrs[cur:])

    result = cache.access(addrs[cur], AccessType(kinds[cur]))
    _session_cursors[session_id] = cur + 1
    return {
        "result": result.to_dict(),
        "snapshot": cache.snapshot(),
        "stats": cache.stats(),
        "cursor": _session_cursors[session_id],
        "trace_length": len(addrs),
        "done": _session_cursors[session_id] >= len(addrs),
    }


@app.post("/api/run")
def run_trace(body: RunTraceRequest) -> Dict[str, Any]:
    cache = _get_cache(body.session_id)
    if body.use_loaded_trace:
        addrs = _session_traces.get(body.session_id, [])
        kinds = _session_kinds.get(body.session_id, [])
        if not addrs:
            raise HTTPException(400, "No trace loaded")
    else:
        if not body.addresses:
            raise HTTPException(400, "addresses required")
        addrs = _parse_addr_list(body.addresses)
        kinds = body.access_types or ["R"] * len(addrs)

    cache.reset()
    results = cache.run_trace(addrs, kinds)
    miss_curve = []
    misses = 0
    for i, r in enumerate(results, start=1):
        if r.miss:
            misses += 1
        miss_curve.append({"access": i, "miss_rate": misses / i})

    _session_cursors[body.session_id] = len(addrs)
    return {
        "stats": cache.stats(),
        "snapshot": cache.snapshot(),
        "miss_curve": miss_curve,
        "last_explanation": results[-1].explanation if results else "",
        "results_tail": [r.to_dict() for r in results[-20:]],
    }


@app.post("/api/benchmark")
def benchmark(body: BenchmarkRequest) -> Dict[str, Any]:
    addrs = _parse_addr_list(body.addresses)
    kinds = body.access_types or ["R"] * len(addrs)
    sample = max(1, body.sample_every)

    series: Dict[str, Any] = {}
    summary = []

    for policy in body.policies:
        try:
            cfg = _build_config(body, replacement=policy)
            cache = Cache(cfg)
            results = cache.run_trace(addrs, kinds)
        except ValueError as exc:
            # e.g. PLRU needs power-of-two assoc
            series[policy] = {"error": str(exc)}
            continue

        curve = []
        misses = 0
        for i, r in enumerate(results, start=1):
            if r.miss:
                misses += 1
            if i % sample == 0 or i == len(results):
                curve.append({"access": i, "miss_rate": misses / i * 100.0})

        st = cache.stats()
        series[policy] = {
            "miss_curve": curve,
            "stats": st,
        }
        summary.append(
            {
                "policy": policy,
                "hit_rate": st["hit_rate"] * 100.0,
                "miss_rate": st["miss_rate"] * 100.0,
                "hits": st["hits"],
                "misses": st["misses"],
                "evictions": st["evictions"],
            }
        )

    return {"series": series, "summary": summary, "access_count": len(addrs)}


@app.post("/api/sensitivity")
def sensitivity(body: SensitivityRequest) -> Dict[str, Any]:
    addrs = _parse_addr_list(body.addresses)
    kinds = body.access_types or ["R"] * len(addrs)

    vs_assoc = []
    for assoc in body.associativities:
        try:
            cfg = CacheConfig(
                cache_size_bytes=parse_size_to_bytes(body.base_cache_size),
                block_size=body.block_size,
                associativity=assoc,
                address_bits=body.address_bits,
                replacement=body.replacement,
                write_policy=WritePolicy(body.write_policy),
                write_allocate=WriteAllocatePolicy(body.write_allocate),
            )
            cache = Cache(cfg)
            cache.run_trace(addrs, kinds)
            vs_assoc.append(
                {
                    "associativity": assoc,
                    "miss_rate": cache.stats()["miss_rate"] * 100.0,
                    "hit_rate": cache.stats()["hit_rate"] * 100.0,
                }
            )
        except ValueError as exc:
            vs_assoc.append({"associativity": assoc, "error": str(exc)})

    vs_size = []
    for size_s in body.cache_sizes:
        try:
            cfg = CacheConfig(
                cache_size_bytes=parse_size_to_bytes(size_s),
                block_size=body.block_size,
                associativity=getattr(body, "associativity", 4)
                if hasattr(body, "associativity")
                else 4,
                address_bits=body.address_bits,
                replacement=body.replacement,
                write_policy=WritePolicy(body.write_policy),
                write_allocate=WriteAllocatePolicy(body.write_allocate),
            )
            # Use 4-way as default for size sweep unless size forces otherwise
            # Rebuild with explicit 4-way when possible
            size_b = parse_size_to_bytes(size_s)
            assoc = 4
            if size_b % (body.block_size * assoc) != 0:
                assoc = 1
            cfg = CacheConfig(
                cache_size_bytes=size_b,
                block_size=body.block_size,
                associativity=assoc,
                address_bits=body.address_bits,
                replacement=body.replacement,
                write_policy=WritePolicy(body.write_policy),
                write_allocate=WriteAllocatePolicy(body.write_allocate),
            )
            cache = Cache(cfg)
            cache.run_trace(addrs, kinds)
            vs_size.append(
                {
                    "cache_size": size_s,
                    "cache_size_bytes": size_b,
                    "associativity": assoc,
                    "miss_rate": cache.stats()["miss_rate"] * 100.0,
                    "hit_rate": cache.stats()["hit_rate"] * 100.0,
                }
            )
        except ValueError as exc:
            vs_size.append({"cache_size": size_s, "error": str(exc)})

    return {"vs_associativity": vs_assoc, "vs_cache_size": vs_size}


@app.post("/api/decode")
def decode_address(session_id: str, address: str) -> Dict[str, Any]:
    cache = _get_cache(session_id)
    try:
        addr = parse_address_token(address)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return cache.decoder.decode(addr).to_dict()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("api:app", host="0.0.0.0", port=8000, reload=True)
