export type ProtocolMode = 'mesi' | 'fsdetect' | 'fslite'
export type AccessKind = 'R' | 'W'
export type CoherenceState = 'I' | 'S' | 'E' | 'M' | 'PRV'
export type SharingClass = 'none' | 'contended' | 'false-sharing' | 'true-sharing'

export interface CoherenceConfig {
  cores: number
  lineSize: number
  threshold: number
  protocol: ProtocolMode
}

export interface MemoryAccess {
  id: number
  core: number
  kind: AccessKind
  address: number
  size: number
  value?: number
  label?: string
}

export interface ProtocolMessage {
  from: string
  to: string
  type: string
  detail: string
  category: 'request' | 'data' | 'invalidation' | 'metadata' | 'local'
}

export interface SimulationMetrics {
  accesses: number
  hits: number
  misses: number
  fetchRequests: number
  invalidations: number
  interventions: number
  writebacks: number
  coherenceMessages: number
  metadataMessages: number
  privatizations: number
  privatizationEnds: number
  falseSharingLines: number
  trueSharingConflicts: number
  estimatedCycles: number
}

export interface CacheCopyView {
  core: number
  state: CoherenceState
  data: number[]
  dirtyMask: boolean[]
  readMask: boolean[]
  writeMask: boolean[]
}

export interface ByteMetadataView {
  readers: number[]
  writers: number[]
}

export interface DirectoryLineView {
  lineAddress: number
  lineAddressHex: string
  owner: number | null
  sharers: number[]
  fetchCount: number
  invalidationCount: number
  hysteresis: number
  trueSharing: boolean
  detectedFalseSharing: boolean
  privateMode: boolean
  classification: SharingClass
  llcData: number[]
  bytes: ByteMetadataView[]
  caches: CacheCopyView[]
}

export interface SimulationSnapshot {
  step: number
  access: MemoryAccess | null
  title: string
  explanation: string
  activeLineAddress: number | null
  messages: ProtocolMessage[]
  metrics: SimulationMetrics
  lines: DirectoryLineView[]
  invariantErrors: string[]
}

export interface SimulationRun {
  config: CoherenceConfig
  trace: MemoryAccess[]
  snapshots: SimulationSnapshot[]
  finalMemory: Record<string, number[]>
}

export interface ProtocolComparison {
  mode: ProtocolMode
  metrics: SimulationMetrics
  finalMemory: Record<string, number[]>
  invariantErrors: string[]
}
