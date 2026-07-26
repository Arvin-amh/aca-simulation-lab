# CACHELAB — Set-Associative Cache Simulator & Replacement Policy Visualizer

Interactive simulator for an Advanced Computer Architecture course: configurable
set-associative caches, modular replacement policies, synthetic/file/manual traces,
and a React UI for live step-through plus multi-policy benchmarks.

## Architecture

```
backend/
  cache_core.py      # Address decode, CacheLine/Set, Cache controller
  policies.py        # Random, FIFO, LRU, LFU, Tree-PLRU, SRRIP, OPT
  trace_loader.py    # Synthetic generators + .trace parsers
  api.py             # FastAPI REST API for the React frontend
  app.py             # Optional Streamlit companion
  generate_traces.py # Sample benchmark trace writer
frontend/            # React + Vite + Recharts UI
samples/             # Generated .trace files
```

Address layout (Patterson & Hennessy):

```
address = [ tag | set_index | block_offset ]
offset_bits = log2(block_size)
index_bits  = log2(num_sets)   # 0 if fully associative
tag_bits    = address_bits - index_bits - offset_bits
num_sets    = cache_size / (block_size × associativity)
```

## Replacement policies

| Policy | Notes |
|--------|--------|
| Random | Uniform victim among occupied ways |
| FIFO | Insertion-order queue |
| LRU | Exact recency stack |
| LFU | Frequency + age tie-break |
| Tree-PLRU | Binary tree, `N−1` bits; eviction walk 0→right, 1→left |
| SRRIP | M-bit RRPV (default M=2); insert at `2^M−2`, hit→0, age to victim |
| OPT | Belady MIN (oracle future stream) |

Write policies: Write-Through / Write-Back × Write-Allocate / No-Write-Allocate.

## Quick start

### 1. Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python generate_traces.py
uvicorn api:app --reload --port 8000
```

### 2. Frontend (React)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 — Vite proxies `/api` → `http://127.0.0.1:8000`.

### 3. Optional Streamlit UI

```bash
cd backend && source .venv/bin/activate
streamlit run app.py
```

## Trace formats

```
# comment
0x7fff5fbff608 R
0x00001000 W
1000 R
```

Hex (with or without `0x`) or decimal; optional trailing `R`/`W` (default Read).

## API sketch

- `POST /api/session` — create/reset cache session
- `POST /api/trace/load` — synthetic pattern or raw text
- `POST /api/step` — manual address step
- `POST /api/step/next` — next access from loaded trace
- `POST /api/benchmark` — compare policies (miss curves + summary)
- `POST /api/sensitivity` — miss rate vs associativity / size

## Course references

- Patterson & Hennessy — cache geometry, write policies, LRU/FIFO
- Jaleel et al., ISCA 2010 — SRRIP / RRIP
- Tree-based Pseudo-LRU — `N−1` direction bits per set
