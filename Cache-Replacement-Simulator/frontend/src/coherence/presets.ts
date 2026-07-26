export interface TracePreset {
  id: string
  name: string
  description: string
  source: string
}

function repeatedFalseSharing(iterations: number): string {
  const rows = [
    '# Two cores write disjoint 4-byte words in one 64-byte line.',
    '# This creates coherence ping-pong without a data dependency.',
  ]
  for (let i = 0; i < iterations; i += 1) {
    rows.push(`C0 W 0x1000 4 ${0x100 + i}`)
    rows.push(`C1 W 0x1004 4 ${0x200 + i}`)
  }
  return rows.join('\n')
}

export const TRACE_PRESETS: TracePreset[] = [
  {
    id: 'false-sharing',
    name: 'False sharing ping-pong',
    description: 'Disjoint writes cross the paper threshold and activate FSLite privatization.',
    source: repeatedFalseSharing(20),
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
    description: 'FSLite first privatizes disjoint words, then terminates on an overlapping read.',
    source: `${repeatedFalseSharing(18)}
# Core 1 now consumes Core 0's word: true sharing
C1 R 0x1000 4
C1 W 0x1000 4 0xDEADBEEF`,
  },
]
