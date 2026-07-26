/** Thin fetch wrapper for the FastAPI backend. */

import type {
  AccessResult,
  BenchmarkSummaryRow,
  MissPoint,
  SimulatorConfig,
  Snapshot,
  Stats,
} from './types'

const BASE = '/api'

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = body.detail ?? JSON.stringify(body)
    } catch {
      /* ignore */
    }
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail))
  }
  return res.json() as Promise<T>
}

function configPayload(cfg: SimulatorConfig, sessionId?: string | null) {
  return {
    cache_size: cfg.cacheSize,
    block_size: cfg.blockSize,
    associativity: cfg.fullyAssociative ? 1 : cfg.associativity,
    fully_associative: cfg.fullyAssociative,
    address_bits: cfg.addressBits,
    replacement: cfg.replacement,
    write_policy: cfg.writePolicy,
    write_allocate: cfg.writeAllocate,
    srrip_bits: cfg.srripBits,
    session_id: sessionId ?? undefined,
  }
}

export async function createSession(cfg: SimulatorConfig, sessionId?: string | null) {
  return json<{ session_id: string; config: unknown; snapshot: Snapshot }>(
    await fetch(`${BASE}/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(configPayload(cfg, sessionId)),
    }),
  )
}

export async function loadSynthetic(
  sessionId: string,
  pattern: string,
  params: Record<string, unknown> = {},
) {
  return json<{ count: number; preview: { address: string; kind: string }[] }>(
    await fetch(`${BASE}/trace/load`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: sessionId,
        pattern,
        pattern_params: params,
      }),
    }),
  )
}

export async function loadTraceText(sessionId: string, text: string) {
  return json<{ count: number; preview: { address: string; kind: string }[] }>(
    await fetch(`${BASE}/trace/load`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId, text }),
    }),
  )
}

export async function stepManual(
  sessionId: string,
  address: string,
  accessType: string,
) {
  return json<{ result: AccessResult; snapshot: Snapshot; stats: Stats }>(
    await fetch(`${BASE}/step`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: sessionId,
        address,
        access_type: accessType,
      }),
    }),
  )
}

export async function stepNext(sessionId: string) {
  return json<{
    result: AccessResult
    snapshot: Snapshot
    stats: Stats
    cursor: number
    trace_length: number
    done: boolean
  }>(await fetch(`${BASE}/step/next?session_id=${encodeURIComponent(sessionId)}`, { method: 'POST' }))
}

export async function runLoadedTrace(sessionId: string) {
  return json<{
    stats: Stats
    snapshot: Snapshot
    miss_curve: MissPoint[]
    last_explanation: string
  }>(
    await fetch(`${BASE}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId, use_loaded_trace: true }),
    }),
  )
}

export async function benchmark(
  cfg: SimulatorConfig,
  policies: string[],
  addresses: string[],
  accessTypes?: string[],
) {
  return json<{
    series: Record<string, { miss_curve?: MissPoint[]; stats?: Stats; error?: string }>
    summary: BenchmarkSummaryRow[]
    access_count: number
  }>(
    await fetch(`${BASE}/benchmark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cache_size: cfg.cacheSize,
        block_size: cfg.blockSize,
        associativity: cfg.fullyAssociative ? 1 : cfg.associativity,
        fully_associative: cfg.fullyAssociative,
        address_bits: cfg.addressBits,
        write_policy: cfg.writePolicy,
        write_allocate: cfg.writeAllocate,
        srrip_bits: cfg.srripBits,
        policies,
        addresses,
        access_types: accessTypes,
        sample_every: Math.max(1, Math.floor(addresses.length / 200)),
      }),
    }),
  )
}

export async function sensitivity(
  cfg: SimulatorConfig,
  addresses: string[],
  associativities: number[],
  cacheSizes: string[],
) {
  return json<{
    vs_associativity: { associativity: number; miss_rate?: number; error?: string }[]
    vs_cache_size: {
      cache_size: string
      miss_rate?: number
      error?: string
    }[]
  }>(
    await fetch(`${BASE}/sensitivity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base_cache_size: cfg.cacheSize,
        block_size: cfg.blockSize,
        address_bits: cfg.addressBits,
        write_policy: cfg.writePolicy,
        write_allocate: cfg.writeAllocate,
        replacement: cfg.replacement,
        addresses,
        associativities,
        cache_sizes: cacheSizes,
      }),
    }),
  )
}

export async function listMeta() {
  return json<{
    policies: string[]
    patterns: string[]
    write_policies: string[]
    write_allocate_policies: string[]
  }>(await fetch(`${BASE}/policies`))
}

export async function getLoadedTrace(sessionId: string) {
  return json<{
    count: number
    addresses: string[]
    access_types: string[]
    cursor: number
  }>(await fetch(`${BASE}/trace/${encodeURIComponent(sessionId)}`))
}
