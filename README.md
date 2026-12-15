<div align="center">

# ACA Simulation Lab

**Explore the machine, one cycle at a time.**

Three interactive laboratories for Advanced Computer Architecture: dynamic instruction
scheduling, cache replacement, and multicore cache coherence with false-sharing repair.
All three run in one web app.

[![React 19](https://img.shields.io/badge/React-19-55dacf?style=flat-square&logo=react&logoColor=55dacf&labelColor=101e29)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-55dacf?style=flat-square&logo=typescript&logoColor=55dacf&labelColor=101e29)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-55dacf?style=flat-square&logo=vite&logoColor=55dacf&labelColor=101e29)](https://vite.dev)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python-f4af6f?style=flat-square&logo=fastapi&logoColor=f4af6f&labelColor=101e29)](https://fastapi.tiangolo.com)
[![Recharts](https://img.shields.io/badge/Recharts-3-f4af6f?style=flat-square&labelColor=101e29)](https://recharts.org)

[Labs](#the-three-labs) · [Quick start](#quick-start) · [Trace formats](#trace-formats) · [Architecture](#how-it-works) · [Project structure](#project-structure)

<img src="docs/screenshots/launcher.png" alt="ACA Simulation Lab launcher with cards for the Dynamic Scheduling, Cache Replacement, and Cache Coherence labs" width="100%" />

</div>

---

## The three labs

| | Lab | What you can do |
|:-:|---|---|
| **01** | [**Dynamic Scheduling**](#01--dynamic-scheduling-lab) | Run Scoreboard and Tomasulo on the same program and step through every cycle: instruction status, functional units, reservation stations, CDB broadcasts, and register status. |
| **02** | [**Cache Replacement**](#02--cache-replacement-lab) | Configure a set-associative cache, step through address traces, watch hits, misses, and evictions per set, and compare seven replacement policies on one trace. |
| **03** | [**Cache Coherence**](#03--cache-coherence-lab) | Step through directory MESI on a multicore trace, see byte-level false and true sharing, and compare MESI, FSDetect, and FSLite on the same trace. |

The launcher and the top navigation bar switch between labs. Navigation uses URL hashes
(`#/scheduling`, `#/cache`, `#/coherence`), so the app needs no routing server.

---

### 01 · Dynamic Scheduling Lab

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/scheduling-scoreboard.png" alt="Scoreboard mode at cycle 10 showing instruction status, functional unit status, and register result status" /></td>
    <td width="50%"><img src="docs/screenshots/scheduling-tomasulo.png" alt="Tomasulo mode at cycle 10 showing instruction status, common data bus, reservation stations, and register tags" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Scoreboard</b>: Issue → Read operands → Execute → Write result</sub></td>
    <td align="center"><sub><b>Tomasulo</b>: reservation stations, register renaming, CDB</sub></td>
  </tr>
</table>

- **Two algorithms, one program.** Switch between **Scoreboard** (centralized hazard tracking)
  and **Tomasulo** (reservation stations + common data bus). Each run produces a full set of
  cycle snapshots.
- **Cycle stepper.** Step forward and back, or jump to any cycle with the slider.
- **Every table from the textbook:**
  - Scoreboard: instruction status (Issue, Read Operands, Execute start/end, Write Back),
    functional-unit status (`Busy`, `Op`, `Fi/Fj/Fk`, `Qj/Qk`, `Rj/Rk`, cycles left), and
    register result status.
  - Tomasulo: instruction status, reservation stations (`Vj/Vk`, `Qj/Qk`, dest, latency left),
    the CDB broadcast of the current cycle, and register tags.
- **Configurable hardware.** Set the number of units (1–8) and the latency (1–64 cycles) for
  each functional-unit class: `ALU`, `MULT`, and `LOAD/STORE`.
- **Editable instruction stream.** Add, remove, or edit `LOAD`, `STORE`, `ADD`, `SUB`, `MUL`,
  and `DIV` instructions. Memory operands use the `0(R2)` form.
- **Ten built-in scenarios** that isolate one hazard at a time:

  | Scenario | What it shows |
  |---|---|
  | Mixed workload | LOAD → MUL → ADD chain plus independent ALU ops and a STORE |
  | RAW hazard (ALU) · RAW chain · LOAD-use RAW | Read-after-write stalls across one or more units |
  | WAW hazard | Scoreboard stalls the younger writer at issue; Tomasulo renames past it |
  | WAR hazard | Scoreboard delays write-back; Tomasulo avoids the stall |
  | Structural hazard (ALU / MULT) | Several instructions compete for a single unit |
  | CDB arbitration (Tomasulo) | Only one reservation station broadcasts per cycle (oldest first) |
  | Memory + arithmetic mix | LOAD/STORE unit occupancy interleaved with ALU work |

---

### 02 · Cache Replacement Lab

<img src="docs/screenshots/cache-live.png" alt="Live step-by-step view: 4 KB 4-way cache with Tree-PLRU, showing the PLRU tree for set 0, per-set ways, address breakdown, and live stats" width="100%" />

<p align="center"><sub><b>Live step-by-step</b>: the Tree-PLRU walk demo after 8 accesses. The tree shows MRU pointers and the next victim; the side panel decodes tag, index, and offset.</sub></p>

- **Cache geometry.** Cache size from 4 KB to 8 MB, block size of 16/32/64/128 B,
  associativity of 1/2/4/8/16 ways, or fully associative. Sets, tag, index, and offset bits
  are derived and shown live.
- **Seven replacement policies:** Random, FIFO, LRU, LFU, Tree-PLRU, SRRIP (2–4 RRPV bits),
  and Belady's OPT (oracle).
- **Write policies:** write-back or write-through, with write-allocate or no-write-allocate.
- **Live stepping.** Step one address, step the next trace entry, auto-play, or run the whole
  trace. Each set shows valid/dirty bits and tags; the last access is marked HIT or MISS;
  "Why this eviction?" explains the policy's choice. Tree-PLRU sets also show their decision
  tree.
- **Live stats:** accesses, hits, misses, hit and miss rate, evictions, write-backs, and
  memory writes.
- **Three trace sources:** ten teaching presets (compulsory misses, temporal loop, 4-way set
  conflict, Tree-PLRU walk, direct-mapped thrashing, LRU vs FIFO, write-back, row- and
  column-major 8×8 matrix, random walk), synthetic generators (sequential, loop, random walk,
  strided), and `.trace` / `.txt` upload.

<img src="docs/screenshots/cache-benchmark.png" alt="Benchmark and analysis view comparing seven replacement policies on an 800-access random-walk trace in a 4 KB cache" width="100%" />

<p align="center"><sub><b>Benchmark & analysis</b>: 800-access random walk on a 4 KB, 4-way cache. OPT reaches a 45% hit rate; the practical policies stay near 23–25%.</sub></p>

- **Comparative benchmark.** Run any subset of the seven policies on the same trace and plot
  miss rate against access count, plus a hit/miss bar chart and a summary table.
- **Sensitivity analysis.** Miss rate against associativity (1–16 ways) and against cache
  size (4 KB–128 KB) for the current trace.

---

### 03 · Cache Coherence Lab

<img src="docs/screenshots/coherence-fslite.png" alt="Cache coherence lab in FSLite mode, step 33 of the 4-core heavy false-sharing trace: all four cores hold the line in PRV state" width="100%" />

<p align="center"><sub><b>FSLite</b> on the 4-core heavy false-sharing trace: FC/IC crossed the threshold, so all four cores hold the line privately (<code>PRV</code>) and their disjoint writes no longer cause invalidations.</sub></p>

A deterministic teaching model of
*Patel, Biswas & Biswas, "Leveraging Cache Coherence to Detect and Repair False Sharing
On-the-Fly", MICRO 2024* ([paper](https://www.cse.iitk.ac.in/users/swarnendu/files/papers/micro24.pdf) ·
[artifact](https://github.com/prospar/false-sharing-micro24) ·
[DOI](https://doi.org/10.1109/MICRO61859.2024.00066)).

<img align="right" src="docs/screenshots/coherence-compare.png" alt="Same-trace comparison: MESI and FSDetect each have 71 invalidations and 358 messages; FSLite has 16 invalidations and 92 messages" width="300" />

- **Three protocols on one trace:**
  - **MESI**: directory-based baseline with private L1 copies and a shared LLC/directory.
  - **FSDetect**: MESI plus byte-level access metadata and fetch/invalidation counters that
    classify false and true sharing.
  - **FSLite**: detection plus repair. Disjoint writers keep private `PRV` copies; an
    overlapping access ends privatization and merges dirty bytes into the LLC.
- **Per-step views:** the current access and its outcome, directory owner/sharers with `FC`,
  `IC`, `TS`, and `HC`, every core's L1 copy byte by byte (read, write, dirty), PAM → SAM byte
  metadata, and a timeline of protocol events (`GetS`, `GetX`, `Upgrade`, invalidations,
  interventions, acks, write-backs).
- **Running metrics:** hit rate, L1 misses, invalidations, interventions, coherence and
  metadata messages, privatizations, and estimated cycles.
- **Same-trace comparison** (right) of invalidations, messages, and estimated cycles for all
  three protocols.
- **Invariant checking** after every access, such as a single `M`/`E` owner and
  directory/cache agreement.
- **Configurable system:** 2, 4, or 8 cores; 16–128 B lines; FC/IC threshold τP from 2 to 32.
- **Eight presets:** false-sharing ping-pong, true sharing, read-only sharing, padding repair,
  false → true transition, HC cooldown and recovery, 4-core heavy false sharing, and a 4-core
  two-line mixed workload. You can also edit the trace in place or upload your own.

<br clear="right" />

Deeper reading:
[model, paper correspondence, and verification notes](docs/cache-coherence-lab.md) ·
[step-by-step FSDetect / FSLite walkthrough (Persian)](docs/fsdetect-fslite-simple-fa.md)

---

## Quick start

**Requirements:** Node.js 20+ (22.18+ for `npm test`, which runs TypeScript tests
directly), Python 3.10+, and npm.

```bash
git clone https://github.com/Arvin-amh/aca-simulation-lab.git
cd aca-simulation-lab

# 1. Frontend packages
npm --prefix Cache-Replacement-Simulator/frontend install

# 2. Cache API in a local virtual environment
python3 -m venv .venv
.venv/bin/python -m pip install -r Cache-Replacement-Simulator/backend/requirements-api.txt

# 3. Start the API (port 8000) and the web app (port 5173) together
npm run dev
```

Open **http://localhost:5173**. Vite proxies `/api` to the FastAPI server on
`127.0.0.1:8000`.

<details>
<summary><b>Run the backend and frontend separately</b></summary>

```bash
# Terminal 1: FastAPI cache engine
cd Cache-Replacement-Simulator/backend
../../.venv/bin/python -m uvicorn api:app --reload --port 8000

# Terminal 2: React app
cd Cache-Replacement-Simulator/frontend
npm run dev
```

The Scheduling and Coherence labs run entirely in the browser; only the Cache Replacement
lab calls the API.
</details>

<details>
<summary><b>Optional: Streamlit companion for the cache engine</b></summary>

```bash
.venv/bin/python -m pip install -r Cache-Replacement-Simulator/backend/requirements.txt
cd Cache-Replacement-Simulator/backend
../../.venv/bin/streamlit run app.py
```
</details>

### Tests and production build

```bash
npm test        # backend unit tests + coherence engine tests + type-check and production build
npm run build   # production build only → Cache-Replacement-Simulator/frontend/dist
```

`npm test` runs the Python cache-engine tests (`unittest`), the coherence engine tests
(`node --test`, which cover MESI ownership, false/true sharing, FSLite activation and
termination, dirty-byte merge, and invariants at every step), and then `tsc -b && vite build`
for the whole app.

### Deployment

`vercel.json` builds the frontend as static files and serves the FastAPI app as a Python
function (`api/index.py`) under `/api/*`.

---

## Trace formats

**Cache Replacement**: one access per line; hex (with or without `0x`) or decimal; optional
`R`/`W` (default `R`); `#` starts a comment.

```text
# Five blocks in set 0 of a 4-way cache (4 KiB stride, 64 B lines)
0x00001000 R
0x00002000 R
0x00003000 R
0x00004000 R
0x00005000 W
```

Ready-made traces are in [`Cache-Replacement-Simulator/samples/`](Cache-Replacement-Simulator/samples):
`sequential_1k`, `loop_ws32`, `random_2k`, `matrix_row_major`, and `matrix_col_major`.
To regenerate them, run `python generate_traces.py` from the backend folder.

**Cache Coherence**: `CORE R|W ADDRESS [SIZE] [VALUE]`. The core can be written `C0` or `0`;
size defaults to 4 bytes; an access must not cross a cache-line boundary.

```text
# Two cores write disjoint 4-byte words of one 64-byte line: false sharing
C0 W 0x1000 4 0x100
C1 W 0x1004 4 0x200
C0 W 0x1000 4 0x101
C1 W 0x1004 4 0x201
# Core 1 reads core 0's bytes: true sharing (under FSLite this ends privatization)
C1 R 0x1000 4
```

---

## How it works

```mermaid
flowchart LR
    subgraph Browser["React 19 + TypeScript (Vite)"]
        Shell["Launcher and hash navigation"]
        Sched["Scheduling lab<br/>gui/src/sim<br/>scoreboard.ts · tomasulo.ts"]
        Coh["Coherence lab<br/>coherence/engine.ts<br/>MESI · FSDetect · FSLite"]
        CacheUI["Cache lab UI<br/>CacheGrid · PlruTree · Charts"]
        Shell --> Sched & CacheUI & Coh
    end
    subgraph Server["FastAPI (Python)"]
        API["api.py<br/>sessions · step · run<br/>benchmark · sensitivity"]
        Core["cache_core.py<br/>address decode · sets · write policies"]
        Pol["policies.py<br/>Random · FIFO · LRU · LFU<br/>Tree-PLRU · SRRIP · OPT"]
        Trace["trace_loader.py<br/>synthetic generators · parsers"]
        API --> Core --> Pol
        API --> Trace
    end
    CacheUI -- "/api (Vite proxy or Vercel function)" --> API
```

- **Scheduling engines** (`gui/src/sim`) run the whole program at once and return one
  snapshot per cycle; the UI only moves a cursor through them. Within each cycle the stages
  are evaluated in reverse order (write result first, issue last). Tomasulo grants the CDB to
  the oldest finished instruction.
- **Cache engine** (`Cache-Replacement-Simulator/backend`) follows the Patterson & Hennessy
  address layout: `address = [ tag | index | offset ]`, with
  `num_sets = cache_size / (block_size × associativity)`. Each policy implements one
  interface (`on_hit`, `on_insert`, `select_victim`, `explain_last_victim`), so the UI can
  explain each eviction.
- **Coherence engine** (`frontend/src/coherence/engine.ts`) processes one access at a time and
  records stable MESI states plus `PRV`, directory metadata, byte-level PAM/SAM masks,
  FC/IC/TS/HC counters, protocol messages, and exact per-byte data. It is a teaching model:
  transient states, network back-pressure, and the paper's full timing model are left out on
  purpose. See [the coherence notes](docs/cache-coherence-lab.md).

---

## Project structure

```text
aca-simulation-lab/
├── Cache-Replacement-Simulator/
│   ├── backend/                 # FastAPI cache engine
│   │   ├── api.py               #   REST API used by the React app
│   │   ├── cache_core.py        #   address decode, sets, write policies
│   │   ├── policies.py          #   Random, FIFO, LRU, LFU, Tree-PLRU, SRRIP, OPT
│   │   ├── trace_loader.py      #   synthetic generators and .trace parser
│   │   ├── generate_traces.py   #   writes samples/*.trace
│   │   ├── app.py               #   optional Streamlit UI
│   │   └── tests/               #   unittest suite
│   ├── frontend/                # unified React app (launcher + all three labs)
│   │   └── src/
│   │       ├── App.tsx          #   launcher and hash navigation
│   │       ├── CacheSimulator.tsx
│   │       ├── components/      #   CacheGrid, PlruTree, AddressInspector, Charts
│   │       └── coherence/       #   MESI / FSDetect / FSLite engine, presets, UI, tests
│   └── samples/                 # ready-to-use memory traces
├── gui/src/                     # Dynamic Scheduling lab (loaded by the unified app)
│   ├── sim/                     #   scoreboard.ts, tomasulo.ts, presets
│   └── components/              #   editor, hardware panel, cycle stepper, tables
├── api/index.py                 # Vercel entry point for the FastAPI app
├── docs/                        # coherence model notes, Persian walkthrough, screenshots
├── scripts/
│   ├── dev.py                   # starts the API and the web app together
│   └── verify.py                # runs all tests and the production build
├── package.json                 # npm run dev / build / test
└── vercel.json
```

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Vite, Recharts |
| Backend | Python, FastAPI, Pydantic, Uvicorn |
| Testing | Python `unittest`, Node test runner (`node --test`), `tsc -b` |
| Deployment | Vercel (static build + Python function) |

---

## Course context

Built as an interactive course project for **Advanced Computer Architecture** in the
Computer Engineering department at **Amirkabir University of Technology (AUT)**. The labs
follow the course topics: instruction-level parallelism and dynamic scheduling, memory
hierarchy and cache design, and coherence in multicore memory systems. The coherence lab
models the mechanism of a recent research paper (MICRO 2024).

**References:** Patterson & Hennessy (cache geometry, write policies) · Jaleel et al.,
ISCA 2010 (SRRIP/RRIP) · Patel, Biswas & Biswas, MICRO 2024 (FSDetect/FSLite).
