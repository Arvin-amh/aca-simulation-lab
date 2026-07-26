"""
Optional Streamlit dashboard (alternative to the React UI).

Run:
  streamlit run app.py
"""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd
import plotly.express as px
import streamlit as st

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from cache_core import Cache, CacheConfig, WriteAllocatePolicy, WritePolicy, parse_size_to_bytes
from policies import POLICY_NAMES
from trace_loader import generate_synthetic, load_trace_text


st.set_page_config(page_title="Cache Simulator", layout="wide")
st.title("Set-Associative Cache Simulator")
st.caption("Streamlit companion UI — prefer the React app for the full interactive experience.")

with st.sidebar:
    st.header("Cache geometry")
    size_s = st.selectbox("Cache size", ["4KB", "8KB", "16KB", "32KB", "64KB", "1MB"], index=2)
    block = st.selectbox("Block size", [16, 32, 64, 128], index=2)
    assoc = st.selectbox("Associativity", [1, 2, 4, 8, 16], index=2)
    policy = st.selectbox("Replacement", list(POLICY_NAMES), index=2)
    write_pol = st.selectbox("Write policy", ["write_back", "write_through"])
    wa = st.selectbox("Write allocate", ["write_allocate", "no_write_allocate"])
    pattern = st.selectbox("Trace", ["loop", "sequential", "random", "strided"])

if st.button("Run all policies"):
    addrs_acc = generate_synthetic(pattern)
    addrs = [a.address for a in addrs_acc]
    kinds = [a.kind.value for a in addrs_acc]
    rows = []
    curves = []
    for p in POLICY_NAMES:
        try:
            cfg = CacheConfig(
                cache_size_bytes=parse_size_to_bytes(size_s),
                block_size=block,
                associativity=assoc,
                replacement=p,
                write_policy=WritePolicy(write_pol),
                write_allocate=WriteAllocatePolicy(wa),
            )
            cache = Cache(cfg)
            results = cache.run_trace(addrs, kinds)
            st_ = cache.stats()
            rows.append(
                {
                    "policy": p,
                    "miss_rate_%": st_["miss_rate"] * 100,
                    "hit_rate_%": st_["hit_rate"] * 100,
                    "evictions": st_["evictions"],
                }
            )
            misses = 0
            for i, r in enumerate(results, 1):
                if r.miss:
                    misses += 1
                if i % max(1, len(results) // 100) == 0 or i == len(results):
                    curves.append(
                        {"policy": p, "access": i, "miss_rate_%": misses / i * 100}
                    )
        except ValueError as exc:
            rows.append({"policy": p, "error": str(exc)})

    df = pd.DataFrame(rows)
    st.dataframe(df)
    if curves:
        fig = px.line(pd.DataFrame(curves), x="access", y="miss_rate_%", color="policy")
        st.plotly_chart(fig, use_container_width=True)

uploaded = st.file_uploader("Or upload a trace")
if uploaded is not None:
    text = uploaded.read().decode("utf-8", errors="replace")
    try:
        acc = load_trace_text(text)
        st.success(f"Parsed {len(acc)} accesses")
    except ValueError as exc:
        st.error(str(exc))
