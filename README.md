# ACA Simulation Lab

A unified interactive project for an **Advanced Computer Architecture** course.
It combines three computer-architecture laboratories behind one themed launcher:

1. **Dynamic Scheduling Lab** — cycle-accurate Scoreboard and Tomasulo
2. **Cache Replacement Lab** — set-associative cache visualization and policy comparison
3. **Cache Coherence Lab** — directory MESI, FSDetect, and FSLite false-sharing repair

The landing page and the persistent top navigation let users switch between
all three labs without running separate frontends.

## Features

### Dynamic scheduling

- Scoreboard and Tomasulo algorithms
- Editable instruction stream
- Configurable functional units and execution latency
- Cycle-by-cycle instruction, functional-unit, reservation-station, CDB, and
  register-status views
- RAW, WAR, WAW, and structural-hazard visualization

### Cache replacement

- Configurable cache size, block size, associativity, and address width
- Random, FIFO, LRU, LFU, Tree-PLRU, SRRIP, and Belady OPT policies
- Write-through/write-back and write-allocate/no-write-allocate modes
- Manual, synthetic, and uploaded address traces
- Live stepping, autoplay, benchmark charts, and sensitivity analysis

### Cache coherence and false sharing

- Directory-based MESI with per-core private cache copies
- Coherence messages including GetS, GetX, Upgrade, invalidation, intervention,
  acknowledgements, and writeback
- Byte-level PAM/SAM access metadata inspired by Patel et al. (MICRO 2024)
- FSDetect fetch/invalidation counters and true-sharing conflict detection
- FSLite PRV mode with precise dirty-byte merge at the LLC
- Same-trace MESI/FSDetect/FSLite comparison and invariant checking
- [توضیح ساده و مرحله‌به‌مرحله‌ی FSDetect، FSLite و شبیه‌ساز](docs/fsdetect-fslite-simple-fa.md)
- [Model, paper correspondence, trace format, and verification notes](docs/cache-coherence-lab.md)

## Project structure

```text
.
├── Cache-Replacement-Simulator/
│   ├── backend/          # FastAPI cache engine and REST API
│   ├── frontend/         # Unified React interface and launcher
│   └── samples/          # Ready-to-use memory traces
├── gui/                  # Scheduling UI and simulation engines
├── scripts/
│   ├── dev.py            # Starts the API and interface together
│   └── verify.py         # Runs all checks
└── package.json          # Root one-command workflow
```

## Run locally

Requirements: Node.js 20+, Python 3.10+, and npm.

```bash
# Install the frontend packages
npm --prefix Cache-Replacement-Simulator/frontend install

# Install the cache API packages in a local virtual environment
python3 -m venv .venv
.venv/bin/python -m pip install -r Cache-Replacement-Simulator/backend/requirements-api.txt

# Start both the API and the unified interface
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Verify

```bash
npm test
```

This runs the replacement-cache and coherence-protocol tests, TypeScript
checks for all three labs, and the production frontend build.

## فارسی

این پروژه سه شبیه‌ساز درس معماری کامپیوتر پیشرفته را در یک رابط مشترک ادغام
می‌کند. پس از نصب وابستگی‌ها، با دستور `npm run dev` هم API کش و هم رابط اصلی
اجرا می‌شوند. صفحه‌ی نخست برای انتخاب شبیه‌ساز است و از نوار بالای هر صفحه نیز
می‌توان مستقیماً بین سه آزمایشگاه جابه‌جا شد.

## Technology

- React 19 + TypeScript + Vite
- FastAPI + Python
- Recharts
- Browser hash navigation (works without a routing server)

## License

This repository is intended as an educational course project.
