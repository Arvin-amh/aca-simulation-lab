import type { SimulatorConfig } from './types'

export interface CachePreset {
  id: string
  name: string
  description: string
  source: string
  config?: Partial<SimulatorConfig>
}

export const CACHE_PRESETS: CachePreset[] = [
  {
    id: 'compulsory-misses',
    name: 'Compulsory misses',
    description:
      'First-time sequential scan of eight words. Every access is a cold miss before lines enter the cache.',
    source: `# First touch of eight 32-bit words in one block region
0x00001000 R
0x00001004 R
0x00001008 R
0x0000100C R
0x00001010 R
0x00001014 R
0x00001018 R
0x0000101C R`,
  },
  {
    id: 'temporal-loop',
    name: 'Temporal locality loop',
    description:
      'Four cache lines are revisited many times. After warm-up, the miss rate should drop sharply.',
    source: `# Working set of four 64-byte lines
0x00002000 R
0x00002040 R
0x00002080 R
0x000020C0 R
0x00002000 R
0x00002040 R
0x00002080 R
0x000020C0 R
0x00002000 R
0x00002040 R
0x00002080 R
0x000020C0 R
0x00002000 R
0x00002040 R
0x00002080 R
0x000020C0 R`,
  },
  {
    id: 'set-conflict',
    name: '4-way set conflict',
    description:
      'Five blocks map to the same set in a 4-way cache. Expect evictions even with plenty of global capacity.',
    source: `# Five blocks in set 0 (stride 4 KiB with 64 B lines)
0x00001000 R
0x00002000 R
0x00003000 R
0x00004000 R
0x00005000 R
0x00001000 R
0x00002000 R
0x00003000 R
0x00004000 R
0x00005000 R
0x00001000 R
0x00002000 R
0x00003000 R
0x00004000 R
0x00005000 R`,
  },
  {
    id: 'tree-plru-walk',
    name: 'Tree-PLRU walk demo',
    description:
      '4-way Tree-PLRU on one set. Step through accesses and watch MRU pointers flip and the LRU victim path change.',
    config: {
      associativity: 4,
      replacement: 'plru',
      cacheSize: '4KB',
      blockSize: 64,
    },
    source: `# Force all refs into set 0 (4 KiB stride, 64 B blocks)
# Fill W0..W3 then thrash with a 5th block
0x00001000 R
0x00001000 R
0x00002000 R
0x00003000 R
0x00004000 R
0x00001000 R
0x00005000 R
0x00002000 R
0x00003000 R
0x00004000 R
0x00005000 R
0x00001000 R
0x00002000 R`,
  },
  {
    id: 'direct-mapped-thrash',
    name: 'Direct-mapped thrashing',
    description:
      'Two hot blocks fight for the only way in a direct-mapped cache. Ping-pong evictions on every switch.',
    config: {
      associativity: 1,
      replacement: 'lru',
    },
    source: `# Two addresses that collide in a direct-mapped cache
0x00001000 R
0x00002000 R
0x00001000 R
0x00002000 R
0x00001000 R
0x00002000 R
0x00001000 R
0x00002000 R`,
  },
  {
    id: 'lru-fifo-classic',
    name: 'LRU vs FIFO classic',
    description:
      'Reference string 1,2,3,4,1,2,5,1,2,3,4,5 mapped to five blocks. Compare LRU, FIFO, and OPT in benchmark mode.',
    config: {
      associativity: 3,
      replacement: 'lru',
    },
    source: `# Classic 3-way policy comparison trace
0x00001000 R
0x00002000 R
0x00003000 R
0x00004000 R
0x00001000 R
0x00002000 R
0x00005000 R
0x00001000 R
0x00002000 R
0x00003000 R
0x00004000 R
0x00005000 R`,
  },
  {
    id: 'write-back',
    name: 'Write-back behavior',
    description:
      'Repeated reads and writes to one line, then a conflicting access. Watch dirty bits and writebacks.',
    config: {
      writePolicy: 'write_back',
      writeAllocate: 'write_allocate',
    },
    source: `# Read-modify-write on one line, then conflict
0x00003000 R
0x00003000 W
0x00003000 R
0x00003004 W
0x00004000 R
0x00003000 R`,
  },
  {
    id: 'matrix-row-major',
    name: 'Matrix row-major (8×8)',
    description:
      'Row-major traversal of a small integer matrix. Strong spatial locality within 64-byte blocks.',
    source: `# 8x8 int matrix, row-major scan
0x00100000 R
0x00100004 R
0x00100008 R
0x0010000C R
0x00100010 R
0x00100014 R
0x00100018 R
0x0010001C R
0x00100020 R
0x00100024 R
0x00100028 R
0x0010002C R
0x00100030 R
0x00100034 R
0x00100038 R
0x0010003C R
0x00100040 R
0x00100044 R
0x00100048 R
0x0010004C R
0x00100050 R
0x00100054 R
0x00100058 R
0x0010005C R
0x00100060 R
0x00100064 R
0x00100068 R
0x0010006C R
0x00100070 R
0x00100074 R
0x00100078 R
0x0010007C R
0x00100080 R
0x00100084 R
0x00100088 R
0x0010008C R
0x00100090 R
0x00100094 R
0x00100098 R
0x0010009C R
0x001000A0 R
0x001000A4 R
0x001000A8 R
0x001000AC R
0x001000B0 R
0x001000B4 R
0x001000B8 R
0x001000BC R
0x001000C0 R
0x001000C4 R
0x001000C8 R
0x001000CC R
0x001000D0 R
0x001000D4 R
0x001000D8 R
0x001000DC R
0x001000E0 R
0x001000E4 R
0x001000E8 R
0x001000EC R
0x001000F0 R
0x001000F4 R
0x001000F8 R
0x001000FC R`,
  },
  {
    id: 'matrix-col-major',
    name: 'Matrix column-major (8×8)',
    description:
      'Same matrix visited column-first. Stride is 32 bytes, so spatial locality is much worse than row-major.',
    source: `# 8x8 int matrix, column-major scan
0x00100000 R
0x00100020 R
0x00100040 R
0x00100060 R
0x00100080 R
0x001000A0 R
0x001000C0 R
0x001000E0 R
0x00100004 R
0x00100024 R
0x00100044 R
0x00100064 R
0x00100084 R
0x001000A4 R
0x001000C4 R
0x001000E4 R
0x00100008 R
0x00100028 R
0x00100048 R
0x00100068 R
0x00100088 R
0x001000A8 R
0x001000C8 R
0x001000E8 R
0x0010000C R
0x0010002C R
0x0010004C R
0x0010006C R
0x0010008C R
0x001000AC R
0x001000CC R
0x001000EC R
0x00100010 R
0x00100030 R
0x00100050 R
0x00100070 R
0x00100090 R
0x001000B0 R
0x001000D0 R
0x001000F0 R
0x00100014 R
0x00100034 R
0x00100054 R
0x00100074 R
0x00100094 R
0x001000B4 R
0x001000D4 R
0x001000F4 R
0x00100018 R
0x00100038 R
0x00100058 R
0x00100078 R
0x00100098 R
0x001000B8 R
0x001000D8 R
0x001000F8 R
0x0010001C R
0x0010003C R
0x0010005C R
0x0010007C R
0x0010009C R
0x001000BC R
0x001000DC R
0x001000FC R`,
  },
  {
    id: 'random-walk',
    name: 'Random walk (short)',
    description:
      'Mixed read/write references with weak locality. Useful for comparing randomized replacement policies.',
    source: `# Short random-like trace with 15% writes
0x00001234 R
0x00004560 R
0x00007890 W
0x0000ABCD R
0x0000FEDC R
0x00001111 R
0x00002222 W
0x00003333 R
0x00004444 R
0x00005555 W
0x00006666 R
0x00007777 R
0x00008888 W
0x00009999 R
0x0000AAAA R
0x0000BBBB R
0x0000CCCC W
0x0000DDDD R
0x0000EEEE R
0x0000FFFF R
0x00001234 R
0x00004560 R
0x00007890 R
0x0000ABCD R`,
  },
]

export const DEFAULT_CACHE_PRESET_ID = CACHE_PRESETS[0].id
