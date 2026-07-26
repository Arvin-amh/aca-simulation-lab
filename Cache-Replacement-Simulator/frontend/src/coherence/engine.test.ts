import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CoherenceMachine,
  compareProtocols,
  parseTrace,
  runSimulation,
} from './engine.ts'
import type { CoherenceConfig, MemoryAccess } from './types.ts'

const base = {
  cores: 4,
  lineSize: 64,
  threshold: 3,
} as const

const access = (
  id: number,
  core: number,
  kind: 'R' | 'W',
  address: number,
  value = id + 1,
): MemoryAccess => ({ id, core, kind, address, size: 4, value })

test('MESI enforces a single modified owner', () => {
  const machine = new CoherenceMachine({ ...base, protocol: 'mesi' })
  machine.step(access(0, 0, 'W', 0x1000))
  const snapshot = machine.step(access(1, 1, 'W', 0x1000))
  const line = snapshot.lines[0]
  assert.equal(line.caches[0].state, 'I')
  assert.equal(line.caches[1].state, 'M')
  assert.equal(line.owner, 1)
  assert.deepEqual(snapshot.invariantErrors, [])
})

test('FSDetect identifies repeated disjoint-byte contention', () => {
  const trace: MemoryAccess[] = []
  for (let i = 0; i < 6; i += 1) {
    trace.push(access(trace.length, 0, 'W', 0x1000, i))
    trace.push(access(trace.length, 1, 'W', 0x1004, i + 100))
  }
  const run = runSimulation({ ...base, protocol: 'fsdetect' }, trace)
  const final = run.snapshots.at(-1)!
  assert.equal(final.lines[0].detectedFalseSharing, true)
  assert.equal(final.lines[0].trueSharing, false)
  assert.equal(final.metrics.falseSharingLines, 1)
  assert.deepEqual(final.invariantErrors, [])
})

test('overlapping accesses are classified as true sharing', () => {
  const trace = [
    access(0, 0, 'W', 0x2000, 1),
    access(1, 1, 'R', 0x2000),
    access(2, 1, 'W', 0x2000, 2),
  ]
  const run = runSimulation({ ...base, protocol: 'fslite' }, trace)
  const final = run.snapshots.at(-1)!
  assert.equal(final.lines[0].trueSharing, true)
  assert.equal(final.metrics.privatizations, 0)
  assert.deepEqual(final.invariantErrors, [])
})

test('FSLite reduces invalidations for false sharing', () => {
  const trace: MemoryAccess[] = []
  for (let i = 0; i < 12; i += 1) {
    trace.push(access(trace.length, 0, 'W', 0x3000, i))
    trace.push(access(trace.length, 1, 'W', 0x3004, i + 100))
  }
  const comparison = compareProtocols(base, trace)
  const mesi = comparison.find((row) => row.mode === 'mesi')!
  const fslite = comparison.find((row) => row.mode === 'fslite')!
  assert.ok(fslite.metrics.privatizations >= 1)
  assert.ok(fslite.metrics.invalidations < mesi.metrics.invalidations)
  assert.ok(fslite.metrics.coherenceMessages < mesi.metrics.coherenceMessages)
})

test('FSLite and MESI produce identical final memory for disjoint writes', () => {
  const trace: MemoryAccess[] = []
  for (let i = 0; i < 10; i += 1) {
    trace.push(access(trace.length, 0, 'W', 0x4000, 0x1000 + i))
    trace.push(access(trace.length, 1, 'W', 0x4004, 0x2000 + i))
    trace.push(access(trace.length, 2, 'W', 0x4008, 0x3000 + i))
  }
  const comparison = compareProtocols(base, trace)
  assert.deepEqual(comparison[0].finalMemory, comparison[2].finalMemory)
  for (const result of comparison) assert.deepEqual(result.invariantErrors, [])
})

test('FSLite terminates privatization when a later access becomes true sharing', () => {
  const trace: MemoryAccess[] = []
  for (let i = 0; i < 8; i += 1) {
    trace.push(access(trace.length, 0, 'W', 0x4800, 0x100 + i))
    trace.push(access(trace.length, 1, 'W', 0x4804, 0x200 + i))
  }
  trace.push(access(trace.length, 1, 'R', 0x4800))
  const run = runSimulation({ ...base, protocol: 'fslite' }, trace)
  const final = run.snapshots.at(-1)!
  assert.ok(final.metrics.privatizations >= 1)
  assert.ok(final.metrics.privatizationEnds >= 1)
  assert.equal(final.lines[0].trueSharing, true)
  assert.deepEqual(final.invariantErrors, [])
})

test('all intermediate snapshots preserve coherence invariants', () => {
  const trace: MemoryAccess[] = []
  for (let index = 0; index < 80; index += 1) {
    const core = (index * 3 + 1) % 4
    const word = index % 5
    const address = 0x6000 + word * 4
    const kind = index % 4 === 0 ? 'R' : 'W'
    trace.push(access(index, core, kind, address, 0xABC000 + index))
  }
  for (const protocol of ['mesi', 'fsdetect', 'fslite'] as const) {
    const run = runSimulation({ ...base, protocol }, trace)
    for (const snapshot of run.snapshots) assert.deepEqual(snapshot.invariantErrors, [])
  }
})

test('padded variables do not trigger false-sharing detection', () => {
  const trace = [
    access(0, 0, 'W', 0x5000),
    access(1, 1, 'W', 0x5040),
    access(2, 0, 'W', 0x5000),
    access(3, 1, 'W', 0x5040),
  ]
  const run = runSimulation({ ...base, protocol: 'fsdetect' }, trace)
  assert.equal(run.snapshots.at(-1)!.metrics.falseSharingLines, 0)
})

test('trace parser accepts paper-style core operations and rejects line crossing', () => {
  const config: CoherenceConfig = { ...base, protocol: 'mesi' }
  const parsed = parseTrace('C0 W 0x1000 4 0xAA\nC1 R 0x1000 4', config)
  assert.equal(parsed.length, 2)
  assert.equal(parsed[0].address, 0x1000)
  assert.throws(() => parseTrace('C0 W 0x103F 4', config), /crosses/)
})
