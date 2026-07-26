# Cache Coherence Lab: model and paper correspondence

This laboratory is an educational, deterministic implementation of the core
ideas in:

> Jayneel Patel, Suparna Biswas, and Swarnendu Biswas, “Leveraging Cache
> Coherence to Detect and Repair False Sharing On-the-Fly,” MICRO 2024.

- [Author-hosted paper](https://www.cse.iitk.ac.in/users/swarnendu/files/papers/micro24.pdf)
- [Official research artifact](https://github.com/prospar/false-sharing-micro24)
- [DOI](https://doi.org/10.1109/MICRO61859.2024.00066)

## What is modeled

The simulator uses a directory-based MESI protocol with private L1 cache
copies and a shared LLC/directory. A trace is processed one memory access at a
time. Each step records:

- stable MESI states (`I`, `S`, `E`, and `M`) plus the paper-inspired private
  repair state (`PRV`);
- directory owner and sharer sets;
- coherence traffic (`GetS`, `GetX`, `Upgrade`, forwards, invalidations,
  acknowledgements, data responses, and writebacks);
- byte-level readers and writers, represented as private access metadata (PAM)
  collected into shared access metadata (SAM);
- fetch (`FC`) and invalidation (`IC`) counters used to identify a contended
  line, plus true-sharing (`TS`) and history (`HC`) indicators;
- exact per-byte cache and LLC data, including dirty-byte merge on repair
  termination.

The three selectable modes are:

1. **MESI** — the baseline directory protocol.
2. **FSDetect** — baseline coherence plus byte-granular false/true-sharing
   classification and counter-based detection.
3. **FSLite** — detection plus temporary per-core private copies. Disjoint
   writers can continue in `PRV`; an overlapping access ends privatization and
   merges dirty bytes into the LLC before normal coherence resumes.

## Input trace

Each non-empty line has this form:

```text
<core> <R|W> <address> [value]
```

Examples:

```text
0 W 0x100 11
1 W 0x104 22
0 R 0x100
```

Addresses and values accept decimal or hexadecimal notation. A multi-byte
access is represented by repeating adjacent byte operations in a trace; one
trace instruction itself must remain inside a single cache line.

## Correctness checks

The engine checks these invariants after every access:

- at most one cache owns a line in `M` or `E`;
- an `M`/`E` owner cannot coexist with ordinary sharers;
- directory owner and sharer metadata agree with cache states;
- a line in `PRV` belongs to a currently privatized directory entry;
- normal MESI copies are invalid while a line is privatized;
- LLC and directory line sizes remain consistent.

Automated tests cover baseline MESI ownership, read-only sharing, false
sharing, true sharing, FSLite activation and termination, dirty-byte merge,
padded data, trace validation, final-memory equivalence, and all intermediate
invariants on a mixed multi-core trace.

## Scope and interpretation

This is a teaching model of the paper’s mechanism, not a reproduction of the
authors’ gem5 experiments. It intentionally omits transient protocol states,
network backpressure, replacement conflicts, operating-system scheduling, and
the paper’s full hardware timing model. The displayed cycle and traffic costs
are internally consistent educational estimates. Protocol state, messages,
metadata, classifications, and final memory are the parts verified by the
test suite.

The presets are designed for a presentation: the same trace can be run under
all three modes to show why line-granular coherence mistakes false sharing for
communication and how private repair removes repeated invalidation ping-pong.
