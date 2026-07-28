export interface TracePreset {
  id: string
  name: string
  description: string
  source: string
  cores?: 2 | 4 | 8
  lineSize?: 16 | 32 | 64 | 128
  threshold?: 2 | 4 | 8 | 16 | 32
  protocol?: 'mesi' | 'fsdetect' | 'fslite'
}

function repeatedFalseSharing(
  iterations: number,
  lineAddress = 0x1000,
  firstOffset = 0,
  secondOffset = 4,
): string {
  const rows = [
    '# Two cores write disjoint 4-byte words in one 64-byte line.',
    '# This creates coherence ping-pong without a data dependency.',
  ]
  for (let i = 0; i < iterations; i += 1) {
    rows.push(`C0 W 0x${(lineAddress + firstOffset).toString(16)} 4 ${0x100 + i}`)
    rows.push(`C1 W 0x${(lineAddress + secondOffset).toString(16)} 4 ${0x200 + i}`)
  }
  return rows.join('\n')
}

function fourCoreFalseSharing(iterations: number): string {
  const rows = [
    '# Four cores repeatedly update four disjoint words in one 64-byte line.',
    '# Use FSDetect to watch FC/IC grow, then FSLite to see PRV remove ping-pong.',
  ]
  for (let round = 0; round < iterations; round += 1) {
    for (let core = 0; core < 4; core += 1) {
      const address = 0x5000 + core * 4
      const value = 0x10000000 + core * 0x10000 + round
      rows.push(`C${core} W 0x${address.toString(16)} 4 0x${value.toString(16)}`)
    }
  }
  return rows.join('\n')
}

function hysteresisRecovery(): string {
  return `${repeatedFalseSharing(9)}
# PRV is active. This overlap terminates it and increments HC to 1.
C1 R 0x1000 4

# A new conflict-free hot window cannot enter PRV while HC=1.
# Crossing the threshold decrements HC to 0 and resets FC/IC/SAM.
${repeatedFalseSharing(10, 0x1000, 8, 12)}

# One more clean hot window is now allowed to enter PRV again.
${repeatedFalseSharing(10, 0x1000, 16, 20)}`
}

export const TRACE_PRESETS: TracePreset[] = [
  {
    id: 'false-sharing',
    name: 'False sharing ping-pong',
    description: 'Starts with I→E→M, then disjoint writes cross the threshold and activate FSLite privatization.',
    source: `# A clean read miss has no competing copies, so Core 0 receives E.
C0 R 0x1000 4
# Core 0 writes locally: the clean exclusive line silently changes E to M.
${repeatedFalseSharing(20)}`,
  },
  {
    id: 'true-sharing',
    name: 'True sharing',
    description: 'Both cores communicate through the same bytes; privatization must be rejected.',
    source: `# Producer/consumer on the same 4-byte word
C0 W 0x2000 4 0x11111111
C1 R 0x2000 4
C1 W 0x2000 4 0x22222222
C0 R 0x2000 4
C0 W 0x2000 4 0x33333333
C1 R 0x2000 4`,
  },
  {
    id: 'read-sharing',
    name: 'Read-only sharing',
    description: 'Multiple readers settle in S state without invalidations.',
    source: `C0 R 0x3000 8
C1 R 0x3000 8
C2 R 0x3000 8
C3 R 0x3000 8`,
  },
  {
    id: 'padded',
    name: 'Padding repair',
    description: 'The same disjoint variables are moved onto separate 64-byte lines.',
    source: `# Padding places each variable on a different line
C0 W 0x4000 4 1
C1 W 0x4040 4 2
C0 W 0x4000 4 3
C1 W 0x4040 4 4
C0 W 0x4000 4 5
C1 W 0x4040 4 6`,
  },
  {
    id: 'mixed',
    name: 'False → true transition',
    description: 'FSLite reaches PRV quickly; an overlap ends PRV and increments HC.',
    source: `${repeatedFalseSharing(8)}
# One final disjoint pair crosses FC/IC=16 and starts PRV.
C0 W 0x1000 4 264
C1 W 0x1004 4 520
# Core 1 now consumes Core 0's word: true sharing
C1 R 0x1000 4
C1 W 0x1000 4 0xDEADBEEF`,
    cores: 2,
    lineSize: 64,
    threshold: 16,
    protocol: 'fslite',
  },
  {
    id: 'hc-recovery',
    name: 'HC cooldown and recovery',
    description: 'Shows HC 0→1 after PRV conflict, 1→0 after a clean hot window, then PRV starts again.',
    source: hysteresisRecovery(),
    cores: 2,
    lineSize: 64,
    threshold: 16,
    protocol: 'fslite',
  },
  {
    id: 'four-core-heavy',
    name: '4-core heavy false sharing',
    description: 'A 72-access stress trace with four disjoint writers and visibly larger traffic counters.',
    source: fourCoreFalseSharing(18),
    cores: 4,
    lineSize: 64,
    threshold: 16,
  },
  {
    id: 'four-core-two-lines',
    name: '4-core mixed two-line workload',
    description: 'One line is falsely shared while another carries true producer/consumer communication.',
    source: `${fourCoreFalseSharing(10)}

# A second line contains intentional true sharing among all four cores.
C0 W 0x6000 4 0xA0A0A0A0
C1 R 0x6000 4
C2 W 0x6000 4 0xC2C2C2C2
C3 R 0x6000 4
C1 W 0x6000 4 0xB1B1B1B1
C0 R 0x6000 4`,
    cores: 4,
    lineSize: 64,
    threshold: 16,
  },
]
