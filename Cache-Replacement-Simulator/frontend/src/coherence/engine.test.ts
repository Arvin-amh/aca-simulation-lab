import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CoherenceMachine,
  compareProtocols,
  parseTrace,
  runSimulation,
} from './engine.ts'
import { TRACE_PRESETS } from './presets.ts'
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

test('a read miss downgrades M to S without an invalidation', () => {
  const machine = new CoherenceMachine({ ...base, protocol: 'mesi' })
  machine.step(access(0, 0, 'W', 0x1100))
  const snapshot = machine.step(access(1, 1, 'R', 0x1100))
  const line = snapshot.lines[0]
  assert.equal(line.invalidationCount, 0)
  assert.equal(snapshot.metrics.interventions, 1)
  assert.deepEqual(line.caches.map((copy) => copy.state), ['S', 'S', 'I', 'I'])
})

test('baseline MESI emits coherence traffic without FSDetect metadata or counters', () => {
  const trace = [
    access(0, 0, 'W', 0x1200, 1),
    access(1, 1, 'W', 0x1204, 2),
    access(2, 0, 'W', 0x1200, 3),
    access(3, 1, 'R', 0x1200),
  ]
  const run = runSimulation({ ...base, protocol: 'mesi' }, trace)
  const final = run.snapshots.at(-1)!
  const line = final.lines[0]

  assert.ok(final.metrics.coherenceMessages > 0)
  assert.equal(final.metrics.metadataMessages, 0)
  assert.equal(final.metrics.falseSharingLines, 0)
  assert.equal(final.metrics.trueSharingConflicts, 0)
  assert.equal(line.fetchCount, 0)
  assert.equal(line.invalidationCount, 0)
  assert.equal(line.trueSharing, false)
  assert.equal(line.hysteresis, 0)
  assert.equal(
    run.snapshots.some((snapshot) =>
      snapshot.messages.some((message) => ['TS_SET', 'RESET_MD', 'FS_DETECTED'].includes(message.type))),
    false,
  )
  assert.deepEqual(final.invariantErrors, [])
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

test('false-sharing preset demonstrates I to E to M before ping-pong begins', () => {
  const preset = TRACE_PRESETS.find((item) => item.id === 'false-sharing')!
  const config: CoherenceConfig = {
    cores: 2,
    lineSize: 64,
    threshold: 16,
    protocol: 'fslite',
  }
  const trace = parseTrace(preset.source, config)
  const run = runSimulation(config, trace)
  const readSnapshot = run.snapshots[1]
  const writeSnapshot = run.snapshots[2]
  const final = run.snapshots.at(-1)!

  assert.equal(readSnapshot.lines[0].caches[0].state, 'E')
  assert.equal(readSnapshot.messages.some((message) => message.type === 'Data+E'), true)
  assert.equal(writeSnapshot.lines[0].caches[0].state, 'M')
  assert.equal(writeSnapshot.messages.some((message) => message.type === 'E→M'), true)
  assert.ok(final.metrics.falseSharingLines >= 1)
  assert.ok(final.metrics.privatizations >= 1)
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
  assert.equal(final.lines[0].trueSharing, false)
  assert.equal(final.lines[0].hysteresis, 1)
  assert.deepEqual(final.invariantErrors, [])
})

test('optimized false-to-true trace reaches the conflict quickly at paper threshold', () => {
  const trace: MemoryAccess[] = []
  for (let i = 0; i < 8; i += 1) {
    trace.push(access(trace.length, 0, 'W', 0x1000, 0x100 + i))
    trace.push(access(trace.length, 1, 'W', 0x1004, 0x200 + i))
  }
  // This pair crosses FC/IC=16; the next read is intentionally overlapping.
  trace.push(access(trace.length, 0, 'W', 0x1000, 0x108))
  trace.push(access(trace.length, 1, 'W', 0x1004, 0x208))
  trace.push(access(trace.length, 1, 'R', 0x1000))

  const run = runSimulation({ ...base, threshold: 16, protocol: 'fslite' }, trace)
  const final = run.snapshots.at(-1)!
  assert.ok(final.metrics.privatizations >= 1)
  assert.ok(final.metrics.privatizationEnds >= 1)
  assert.equal(final.lines[0].trueSharing, false)
  assert.equal(final.lines[0].hysteresis, 1)
  assert.ok(final.metrics.accesses <= 20)
  assert.deepEqual(final.invariantErrors, [])
})

test('paper hysteresis delays re-privatization, cools down, and later allows PRV again', () => {
  const preset = TRACE_PRESETS.find((item) => item.id === 'hc-recovery')!
  const config: CoherenceConfig = {
    cores: preset.cores ?? 2,
    lineSize: preset.lineSize ?? 64,
    threshold: preset.threshold ?? 16,
    protocol: 'fslite',
  }
  const trace = parseTrace(preset.source, config)
  const run = runSimulation(config, trace)
  const hcValues = run.snapshots.map((snapshot) => snapshot.lines[0]?.hysteresis ?? 0)
  const firstRaised = hcValues.indexOf(1)
  const cooledDown = hcValues.findIndex((value, index) => index > firstRaised && value === 0)
  const final = run.snapshots.at(-1)!

  assert.ok(firstRaised > 0)
  assert.ok(cooledDown > firstRaised)
  assert.ok(final.metrics.privatizations >= 2)
  assert.ok(
    run.snapshots.some((snapshot) =>
      snapshot.messages.some((message) => message.type === 'HC_DEC')),
  )
  assert.deepEqual(final.invariantErrors, [])
})

test('four-core heavy preset drives large counters and preserves identical final memory', () => {
  const preset = TRACE_PRESETS.find((item) => item.id === 'four-core-heavy')!
  const config = {
    cores: preset.cores ?? 4,
    lineSize: preset.lineSize ?? 64,
    threshold: preset.threshold ?? 16,
  }
  const trace = parseTrace(preset.source, config)
  const fsdetect = runSimulation({ ...config, protocol: 'fsdetect' }, trace)
  const comparison = compareProtocols(config, trace)
  const mesi = comparison.find((row) => row.mode === 'mesi')!
  const fslite = comparison.find((row) => row.mode === 'fslite')!
  const finalDetection = fsdetect.snapshots.at(-1)!

  assert.equal(trace.length, 72)
  assert.ok(finalDetection.lines[0].fetchCount >= 64)
  assert.ok(finalDetection.lines[0].invalidationCount >= 64)
  assert.ok(fslite.metrics.invalidations < mesi.metrics.invalidations)
  assert.deepEqual(mesi.finalMemory, fslite.finalMemory)
  assert.deepEqual(finalDetection.invariantErrors, [])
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
