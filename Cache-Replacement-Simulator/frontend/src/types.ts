/** Shared TypeScript types for the cache simulator API. */

export type WritePolicy = 'write_through' | 'write_back'
export type WriteAllocate = 'write_allocate' | 'no_write_allocate'
export type PolicyName =
  | 'random'
  | 'fifo'
  | 'lru'
  | 'lfu'
  | 'plru'
  | 'srrip'
  | 'opt'

export interface CacheConfigDict {
  cache_size_bytes: number
  block_size: number
  associativity: number
  num_sets: number
  num_lines: number
  address_bits: number
  tag_bits: number
  index_bits: number
  offset_bits: number
  replacement: string
  write_policy: string
  write_allocate: string
  srrip_bits: number
  fully_associative: boolean
}

export interface CacheLineDict {
  valid: boolean
  dirty: boolean
  tag: number | null
  tag_hex: string | null
  data_label: string
}

export interface CacheSetDict {
  ways: CacheLineDict[]
  policy: Record<string, unknown>
}

export interface Stats {
  accesses: number
  hits: number
  misses: number
  hit_rate: number
  miss_rate: number
  reads: number
  writes: number
  evictions: number
  writebacks: number
  memory_writes: number
}

export interface Snapshot {
  config: CacheConfigDict
  sets: CacheSetDict[]
  stats: Stats
}

export interface AddressBreakdown {
  address: number
  address_hex: string
  tag: number
  tag_hex: string
  tag_bin: string
  index: number
  index_bin: string
  offset: number
  offset_bin: string
  breakdown: string
}

export interface AccessResult {
  hit: boolean
  miss: boolean
  eviction: boolean
  write_to_memory: boolean
  allocated: boolean
  access_type: string
  address: AddressBreakdown
  set_index: number
  way: number | null
  victim_way: number | null
  victim_tag: number | null
  victim_tag_hex: string | null
  explanation: string
  policy_meta: Record<string, unknown>
}

export interface BenchmarkSummaryRow {
  policy: string
  hit_rate: number
  miss_rate: number
  hits: number
  misses: number
  evictions: number
}

export interface MissPoint {
  access: number
  miss_rate: number
}

export interface SimulatorConfig {
  cacheSize: string
  blockSize: number
  associativity: number
  fullyAssociative: boolean
  addressBits: number
  replacement: PolicyName
  writePolicy: WritePolicy
  writeAllocate: WriteAllocate
  srripBits: number
}
