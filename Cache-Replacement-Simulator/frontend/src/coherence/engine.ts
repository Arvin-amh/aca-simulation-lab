import type {
  AccessKind,
  ByteMetadataView,
  CacheCopyView,
  CoherenceConfig,
  CoherenceState,
  DirectoryLineView,
  MemoryAccess,
  ProtocolComparison,
  ProtocolMessage,
  ProtocolMode,
  SharingClass,
  SimulationMetrics,
  SimulationRun,
  SimulationSnapshot,
} from './types.ts'

interface CacheCopy {
  state: CoherenceState
  data: number[]
  dirtyMask: boolean[]
  readMask: boolean[]
  writeMask: boolean[]
}

interface ByteMetadata {
  readers: Set<number>
  writers: Set<number>
}

interface DirectoryLine {
  lineAddress: number
  llcData: number[]
  owner: number | null
  sharers: Set<number>
  fetchCount: number
  invalidationCount: number
  hysteresis: number
  trueSharing: boolean
  detectedFalseSharing: boolean
  privateMode: boolean
  bytes: ByteMetadata[]
  copies: CacheCopy[]
}

const emptyMetrics = (): SimulationMetrics => ({
  accesses: 0,
  hits: 0,
  misses: 0,
  fetchRequests: 0,
  invalidations: 0,
  interventions: 0,
  writebacks: 0,
  coherenceMessages: 0,
  metadataMessages: 0,
  privatizations: 0,
  privatizationEnds: 0,
  falseSharingLines: 0,
  trueSharingConflicts: 0,
  estimatedCycles: 0,
})

const copyMetrics = (metrics: SimulationMetrics): SimulationMetrics => ({ ...metrics })

const emptyMask = (lineSize: number): boolean[] => Array.from({ length: lineSize }, () => false)
const HC_MAX = 3
const TS_RESET_THRESHOLD = 16
const COUNTER_MAX = 127

const makeCopy = (lineSize: number, data: number[]): CacheCopy => ({
  state: 'I',
  data: [...data],
  dirtyMask: emptyMask(lineSize),
  readMask: emptyMask(lineSize),
  writeMask: emptyMask(lineSize),
})

function validateConfig(config: CoherenceConfig): void {
  if (!Number.isInteger(config.cores) || config.cores < 2 || config.cores > 16) {
    throw new Error('Core count must be an integer between 2 and 16.')
  }
  if (!Number.isInteger(config.lineSize) || config.lineSize < 4 || config.lineSize > 256) {
    throw new Error('Cache-line size must be an integer between 4 and 256 bytes.')
  }
  if (!Number.isInteger(config.threshold) || config.threshold < 1 || config.threshold > 127) {
    throw new Error('FSDetect threshold must be an integer between 1 and 127.')
  }
}

export class CoherenceMachine {
  readonly config: CoherenceConfig
  readonly metrics: SimulationMetrics
  private readonly lines = new Map<number, DirectoryLine>()
  private stepNumber = 0
  private lastMessages: ProtocolMessage[] = []

  constructor(config: CoherenceConfig) {
    validateConfig(config)
    this.config = { ...config }
    this.metrics = emptyMetrics()
  }

  initialSnapshot(): SimulationSnapshot {
    return this.snapshot(
      null,
      'Ready',
      'Choose a preset or edit the trace, then step through directory-based coherence events.',
      null,
    )
  }

  step(access: MemoryAccess): SimulationSnapshot {
    this.validateAccess(access)
    this.stepNumber += 1
    this.lastMessages = []
    this.metrics.accesses += 1

    const lineAddress = Math.floor(access.address / this.config.lineSize) * this.config.lineSize
    const offset = access.address - lineAddress
    const line = this.getLine(lineAddress)

    if (line.privateMode && this.hasTrueSharingConflict(line, access.core, access.kind, offset, access.size)) {
      this.markTrueSharing(line, 'a PRV access overlapped metadata from another core')
      this.endPrivatization(line, 'overlapping read/write bytes revealed true sharing')
    }

    let result: { hit: boolean; explanation: string }
    if (line.privateMode && this.config.protocol === 'fslite') {
      result = this.processPrivateAccess(line, access, offset)
    } else {
      result = this.processMesiAccess(line, access, offset)
    }

    if (this.config.protocol !== 'mesi') {
      this.recordMetadata(line, access.core, access.kind, offset, access.size)
      const decision = this.updateClassification(line)
      if (decision) result.explanation += ` ${decision}`
    }

    this.metrics.estimatedCycles += result.hit ? 1 : this.estimateCurrentStepCycles()
    const title = `${access.kind === 'R' ? 'Read' : 'Write'} · Core ${access.core} · ${hex(access.address)}`
    return this.snapshot(access, title, result.explanation, lineAddress)
  }

  finalize(): SimulationSnapshot {
    this.stepNumber += 1
    this.lastMessages = []
    for (const line of this.lines.values()) {
      if (line.privateMode) {
        this.endPrivatization(line, 'end of trace')
      }
      if (line.owner !== null) {
        const ownerCopy = line.copies[line.owner]
        if (ownerCopy.state === 'M') {
          this.writeBack(line, line.owner, 'final dirty owner flush')
        }
      }
    }
    return this.snapshot(
      null,
      'Final merge and writeback',
      'All private byte updates and modified MESI owners were committed to the LLC view.',
      null,
    )
  }

  finalMemory(): Record<string, number[]> {
    return Object.fromEntries(
      [...this.lines.values()]
        .sort((a, b) => a.lineAddress - b.lineAddress)
        .map((line) => [hex(line.lineAddress), [...line.llcData]]),
    )
  }

  private validateAccess(access: MemoryAccess): void {
    if (!Number.isInteger(access.core) || access.core < 0 || access.core >= this.config.cores) {
      throw new Error(`Core ${access.core} is outside the configured core range.`)
    }
    if (!Number.isInteger(access.address) || access.address < 0) {
      throw new Error('Addresses must be non-negative integers.')
    }
    if (!Number.isInteger(access.size) || access.size < 1 || access.size > this.config.lineSize) {
      throw new Error(`Access size must be between 1 and ${this.config.lineSize} bytes.`)
    }
    const offset = access.address % this.config.lineSize
    if (offset + access.size > this.config.lineSize) {
      throw new Error(`Access at ${hex(access.address)} crosses a cache-line boundary.`)
    }
  }

  private getLine(lineAddress: number): DirectoryLine {
    const existing = this.lines.get(lineAddress)
    if (existing) return existing

    const llcData = Array.from(
      { length: this.config.lineSize },
      (_, index) => (lineAddress + index) & 0xff,
    )
    const line: DirectoryLine = {
      lineAddress,
      llcData,
      owner: null,
      sharers: new Set(),
      fetchCount: 0,
      invalidationCount: 0,
      hysteresis: 0,
      trueSharing: false,
      detectedFalseSharing: false,
      privateMode: false,
      bytes: Array.from({ length: this.config.lineSize }, () => ({
        readers: new Set<number>(),
        writers: new Set<number>(),
      })),
      copies: Array.from({ length: this.config.cores }, () => makeCopy(this.config.lineSize, llcData)),
    }
    this.lines.set(lineAddress, line)
    return line
  }

  private processMesiAccess(
    line: DirectoryLine,
    access: MemoryAccess,
    offset: number,
  ): { hit: boolean; explanation: string } {
    const copy = line.copies[access.core]
    if (access.kind === 'R') {
      if (copy.state === 'M' || copy.state === 'E' || copy.state === 'S') {
        this.send(`L1 C${access.core}`, `Core ${access.core}`, 'Hit', `${copy.state} state`, 'local')
        this.metrics.hits += 1
        this.markRead(copy, offset, access.size)
        return { hit: true, explanation: `L1 hit in ${copy.state}; no coherence transaction was required.` }
      }
      this.metrics.misses += 1
      this.fetch(line, 'GetS')
      this.send(`Core ${access.core}`, 'Directory', 'GetS', `request ${hex(line.lineAddress)}`, 'request')

      if (line.owner !== null && line.owner !== access.core) {
        const oldOwner = line.owner
        const ownerCopy = line.copies[oldOwner]
        this.intervene(line, oldOwner, access.core, 'Fwd_GetS')
        if (ownerCopy.state === 'M') this.writeBack(line, oldOwner, 'modified data supplied to requester')
        ownerCopy.state = 'S'
        ownerCopy.dirtyMask.fill(false)
        line.sharers.add(oldOwner)
        line.owner = null
        this.loadCopy(copy, line.llcData, 'S')
        line.sharers.add(access.core)
        this.markRead(copy, offset, access.size)
        this.send(`Core ${oldOwner}`, `Core ${access.core}`, 'Data', 'cache-to-cache transfer', 'data')
        return {
          hit: false,
          explanation: `Read miss. Core ${oldOwner} supplied the owned line and both copies moved to S.`,
        }
      }

      if (line.sharers.size > 0) {
        this.loadCopy(copy, line.llcData, 'S')
        line.sharers.add(access.core)
        this.markRead(copy, offset, access.size)
        this.send('LLC', `Core ${access.core}`, 'Data', 'shared clean line', 'data')
        return { hit: false, explanation: 'Read miss. The directory added the requester to the sharer set.' }
      }

      this.loadCopy(copy, line.llcData, 'E')
      line.owner = access.core
      this.send('LLC', `Core ${access.core}`, 'Data+E', 'exclusive clean line', 'data')
      this.markRead(copy, offset, access.size)
      return { hit: false, explanation: 'Read miss with no other copies; the requester received E state.' }
    }

    if (copy.state === 'M') {
      this.metrics.hits += 1
      this.send(`L1 C${access.core}`, `Core ${access.core}`, 'Hit', 'M state', 'local')
      this.applyWrite(copy, access, offset)
      return { hit: true, explanation: 'Write hit in M; the update remained private and dirty.' }
    }

    if (copy.state === 'E') {
      this.metrics.hits += 1
      copy.state = 'M'
      line.owner = access.core
      this.send(`L1 C${access.core}`, `Core ${access.core}`, 'E→M', 'silent upgrade', 'local')
      this.applyWrite(copy, access, offset)
      return { hit: true, explanation: 'Write hit in E; MESI performed a silent E→M transition.' }
    }

    this.metrics.misses += 1
    const request = copy.state === 'S' ? 'Upgrade' : 'GetX'
    this.fetch(line, request)
    this.send(`Core ${access.core}`, 'Directory', request, `exclusive request ${hex(line.lineAddress)}`, 'request')

    if (line.owner !== null && line.owner !== access.core) {
      const oldOwner = line.owner
      const ownerCopy = line.copies[oldOwner]
      this.intervene(line, oldOwner, access.core, 'Fwd_GetX')
      if (ownerCopy.state === 'M') this.writeBack(line, oldOwner, 'ownership transfer')
      this.relinquishOwner(line, oldOwner)
      this.send(`Core ${oldOwner}`, `Core ${access.core}`, 'Data', 'ownership transfer', 'data')
    }

    for (const sharer of [...line.sharers]) {
      if (sharer !== access.core) this.invalidateCopy(line, sharer, `${request} from Core ${access.core}`)
    }

    line.sharers.clear()
    line.owner = access.core
    if (copy.state === 'I') this.loadCopy(copy, line.llcData, 'M')
    copy.state = 'M'
    this.applyWrite(copy, access, offset)
    this.send('Directory', `Core ${access.core}`, 'Grant M', 'all acknowledgments received', 'data')
    return {
      hit: false,
      explanation:
        request === 'Upgrade'
          ? 'Write to S required an Upgrade and invalidation of the other sharers.'
          : 'Write miss acquired exclusive ownership with GetX.',
    }
  }

  private processPrivateAccess(
    line: DirectoryLine,
    access: MemoryAccess,
    offset: number,
  ): { hit: boolean; explanation: string } {
    const copy = line.copies[access.core]
    const hit = copy.state === 'PRV'
    if (hit) {
      this.metrics.hits += 1
      this.send(`PRV C${access.core}`, `Core ${access.core}`, 'Private hit', 'no invalidation', 'local')
    } else {
      this.metrics.misses += 1
      this.send(`Core ${access.core}`, 'Directory', 'PrvGet', 'request a private line copy', 'request')
      this.loadCopy(copy, line.llcData, 'PRV')
      this.send('LLC', `Core ${access.core}`, 'Private data', 'byte-conflict checks enabled', 'data')
    }

    if (access.kind === 'R') this.markRead(copy, offset, access.size)
    else this.applyWrite(copy, access, offset)

    return {
      hit,
      explanation: hit
        ? 'FSLite private hit; disjoint-byte access avoided MESI invalidations.'
        : 'FSLite supplied a private copy after confirming no byte-level true-sharing conflict.',
    }
  }

  private beginPrivatization(line: DirectoryLine): void {
    line.privateMode = true
    line.owner = null
    line.sharers.clear()
    this.metrics.privatizations += 1
    this.send('Directory', 'Private caches', 'PRV_START', 'FC/IC threshold crossed, TS=0', 'metadata')
    for (let core = 0; core < this.config.cores; core += 1) {
      const copy = line.copies[core]
      if (copy.state !== 'I') copy.state = 'PRV'
    }
  }

  private endPrivatization(line: DirectoryLine, reason: string): void {
    const writtenBy = Array.from({ length: this.config.lineSize }, () => -1)
    for (let core = 0; core < this.config.cores; core += 1) {
      const copy = line.copies[core]
      if (copy.state !== 'PRV') continue
      for (let byte = 0; byte < this.config.lineSize; byte += 1) {
        if (!copy.dirtyMask[byte]) continue
        if (writtenBy[byte] !== -1 && writtenBy[byte] !== core) {
          throw new Error(`FSLite invariant failed: byte ${byte} has multiple private writers.`)
        }
        writtenBy[byte] = core
        line.llcData[byte] = copy.data[byte]
      }
      this.mergePam(line, core)
      copy.state = 'I'
      copy.dirtyMask.fill(false)
      this.send(`Core ${core}`, 'LLC', 'PutP', 'precise dirty-byte merge', 'data')
    }
    line.privateMode = false
    line.owner = null
    line.sharers.clear()
    this.resetDetectionWindow(line)
    this.metrics.privatizationEnds += 1
    this.send('Directory', 'All cores', 'PRV_END', reason, 'metadata')
  }

  private updateClassification(line: DirectoryLine): string | null {
    const contended = line.fetchCount > 1 || line.invalidationCount > 0
    const crossedPrivatizationThreshold =
      line.fetchCount >= this.config.threshold && line.invalidationCount >= this.config.threshold

    // Section VI of the paper periodically clears stale TS/SAM history so an
    // initialization or an old true-sharing phase cannot poison the line forever.
    const crossedMetadataResetThreshold =
      (line.fetchCount >= TS_RESET_THRESHOLD && line.invalidationCount >= TS_RESET_THRESHOLD)
      || line.fetchCount >= COUNTER_MAX
    if (line.trueSharing && crossedMetadataResetThreshold) {
      this.send(
        'Directory',
        'SAM',
        'RESET_MD',
        `stale TS window retired at FC=${line.fetchCount}, IC=${line.invalidationCount}`,
        'metadata',
      )
      this.resetDetectionWindow(line)
      return 'The stale true-sharing metadata window was reset so a new phase can be observed.'
    }

    if (!crossedPrivatizationThreshold) {
      if (contended && this.config.protocol !== 'mesi') {
        this.send(
          'Directory',
          'FS detector',
          'Observe',
          `FC=${line.fetchCount}, IC=${line.invalidationCount}`,
          'metadata',
        )
      }
      return null
    }

    if (line.trueSharing) {
      this.send(
        'Directory',
        'SAM',
        'RESET_MD',
        `threshold reached with TS=1; HC=${line.hysteresis}`,
        'metadata',
      )
      this.resetDetectionWindow(line)
      return 'The threshold was reached with TS=1, so FSLite reset the observation window instead of privatizing.'
    }

    if (!line.detectedFalseSharing) {
      line.detectedFalseSharing = true
      this.metrics.falseSharingLines += 1
      this.send(
        'Directory',
        'FS detector',
        'FS_DETECTED',
        `FC=${line.fetchCount}, IC=${line.invalidationCount}, TS=0`,
        'metadata',
      )
    }

    if (this.config.protocol === 'fslite' && !line.privateMode) {
      if (line.hysteresis > 0) {
        line.hysteresis -= 1
        const nextHysteresis = line.hysteresis
        this.send(
          'Directory',
          'HC',
          'HC_DEC',
          `another conflict-free hot window lowered HC to ${nextHysteresis}`,
          'metadata',
        )
        this.resetDetectionWindow(line)
        return `FC and IC crossed the threshold without a conflict, but HC delayed PRV and decreased to ${nextHysteresis}.`
      }
      this.beginPrivatization(line)
      return 'FSLite entered PRV mode because FC and IC crossed the threshold with TS=0 and HC=0.'
    }

    if (this.config.protocol === 'fsdetect') {
      this.send(
        'Directory',
        'FS detector',
        'Report',
        `false sharing retained for observation at FC=${line.fetchCount}, IC=${line.invalidationCount}`,
        'metadata',
      )
    }
    return null
  }

  private hasTrueSharingConflict(
    line: DirectoryLine,
    core: number,
    kind: AccessKind,
    offset: number,
    size: number,
  ): boolean {
    for (let byte = offset; byte < offset + size; byte += 1) {
      const metadata = line.bytes[byte]
      if (kind === 'R') {
        if ([...metadata.writers].some((writer) => writer !== core)) return true
      } else if (
        [...metadata.writers, ...metadata.readers].some((participant) => participant !== core)
      ) {
        return true
      }
    }
    return false
  }

  private recordMetadata(
    line: DirectoryLine,
    core: number,
    kind: AccessKind,
    offset: number,
    size: number,
  ): void {
    const conflict = this.hasTrueSharingConflict(line, core, kind, offset, size)
    if (conflict && !line.trueSharing) {
      this.markTrueSharing(line, `Core ${core} overlapped a byte recorded for another core`)
    }

    for (let byte = offset; byte < offset + size; byte += 1) {
      if (kind === 'R') line.bytes[byte].readers.add(core)
      else line.bytes[byte].writers.add(core)
    }
  }

  private markTrueSharing(line: DirectoryLine, detail: string): void {
    if (line.trueSharing) return
    line.trueSharing = true
    line.hysteresis = Math.min(HC_MAX, line.hysteresis + 1)
    this.metrics.trueSharingConflicts += 1
    this.send('SAM', 'Directory', 'TS_SET', `${detail}; HC=${line.hysteresis}`, 'metadata')
  }

  private resetDetectionWindow(line: DirectoryLine): void {
    line.fetchCount = 0
    line.invalidationCount = 0
    line.trueSharing = false
    line.detectedFalseSharing = false
    for (const byte of line.bytes) {
      byte.readers.clear()
      byte.writers.clear()
    }
    for (const copy of line.copies) {
      copy.readMask.fill(false)
      copy.writeMask.fill(false)
    }
  }

  private fetch(line: DirectoryLine, _request: 'GetS' | 'GetX' | 'Upgrade'): void {
    if (this.config.protocol !== 'mesi') {
      line.fetchCount = Math.min(COUNTER_MAX, line.fetchCount + 1)
    }
    this.metrics.fetchRequests += 1
  }

  private intervene(
    line: DirectoryLine,
    owner: number,
    requester: number,
    type: 'Fwd_GetS' | 'Fwd_GetX',
  ): void {
    // A read miss from an M owner uses Fwd_GetS: the owner downgrades to S
    // and supplies data, but its copy is not invalidated. Count IC only for
    // an exclusive request that actually requires invalidation/ownership loss.
    if (this.config.protocol !== 'mesi' && type === 'Fwd_GetX') {
      line.invalidationCount = Math.min(COUNTER_MAX, line.invalidationCount + 1)
    }
    this.metrics.interventions += 1
    this.send('Directory', `Core ${owner}`, type, `requested by Core ${requester}`, 'invalidation')
  }

  private invalidateCopy(line: DirectoryLine, core: number, reason: string): void {
    const copy = line.copies[core]
    if (copy.state === 'I') return
    this.mergePam(line, core)
    copy.state = 'I'
    copy.dirtyMask.fill(false)
    line.sharers.delete(core)
    if (line.owner === core) line.owner = null
    if (this.config.protocol !== 'mesi') {
      line.invalidationCount = Math.min(COUNTER_MAX, line.invalidationCount + 1)
    }
    this.metrics.invalidations += 1
    this.send('Directory', `Core ${core}`, 'Invalidate', reason, 'invalidation')
    this.send(`Core ${core}`, 'Directory', 'InvAck', 'copy invalidated', 'invalidation')
  }

  private relinquishOwner(line: DirectoryLine, core: number): void {
    const copy = line.copies[core]
    this.mergePam(line, core)
    copy.state = 'I'
    copy.dirtyMask.fill(false)
    line.sharers.delete(core)
    if (line.owner === core) line.owner = null
    this.metrics.invalidations += 1
  }

  private mergePam(line: DirectoryLine, core: number): void {
    if (this.config.protocol === 'mesi') return
    const copy = line.copies[core]
    const hasMetadata = copy.readMask.some(Boolean) || copy.writeMask.some(Boolean)
    if (!hasMetadata) return
    for (let byte = 0; byte < this.config.lineSize; byte += 1) {
      if (copy.readMask[byte]) line.bytes[byte].readers.add(core)
      if (copy.writeMask[byte]) line.bytes[byte].writers.add(core)
    }
    this.send(`PAM C${core}`, 'SAM', 'SEND_MD', 'read/write byte vectors', 'metadata')
  }

  private writeBack(line: DirectoryLine, core: number, detail: string): void {
    const copy = line.copies[core]
    line.llcData = [...copy.data]
    copy.dirtyMask.fill(false)
    this.metrics.writebacks += 1
    this.send(`Core ${core}`, 'LLC', 'Writeback', detail, 'data')
  }

  private loadCopy(copy: CacheCopy, data: number[], state: CoherenceState): void {
    copy.data = [...data]
    copy.state = state
    copy.dirtyMask.fill(false)
  }

  private markRead(copy: CacheCopy, offset: number, size: number): void {
    for (let byte = offset; byte < offset + size; byte += 1) copy.readMask[byte] = true
  }

  private applyWrite(copy: CacheCopy, access: MemoryAccess, offset: number): void {
    const value = access.value ?? ((this.stepNumber << 8) | access.core)
    for (let index = 0; index < access.size; index += 1) {
      const byte = offset + index
      copy.data[byte] = (value >>> ((index % 4) * 8)) & 0xff
      copy.writeMask[byte] = true
      copy.dirtyMask[byte] = true
    }
  }

  private send(
    from: string,
    to: string,
    type: string,
    detail: string,
    category: ProtocolMessage['category'],
  ): void {
    this.lastMessages.push({ from, to, type, detail, category })
    if (category === 'metadata') this.metrics.metadataMessages += 1
    else if (category !== 'local') this.metrics.coherenceMessages += 1
  }

  private estimateCurrentStepCycles(): number {
    let cycles = 10
    for (const message of this.lastMessages) {
      if (message.category === 'invalidation') cycles += 4
      else if (message.category === 'data') cycles += 8
      else if (message.category === 'metadata') cycles += 2
      else if (message.category === 'request') cycles += 3
    }
    return cycles
  }

  private classification(line: DirectoryLine): SharingClass {
    if (line.trueSharing) return 'true-sharing'
    if (line.detectedFalseSharing) return 'false-sharing'
    if (line.fetchCount > 1 || line.invalidationCount > 0) return 'contended'
    return 'none'
  }

  private invariantErrors(): string[] {
    const errors: string[] = []
    for (const line of this.lines.values()) {
      const modified = line.copies
        .map((copy, core) => ({ copy, core }))
        .filter(({ copy }) => copy.state === 'M')
      const exclusive = line.copies
        .map((copy, core) => ({ copy, core }))
        .filter(({ copy }) => copy.state === 'E')
      const validMesi = line.copies.filter((copy) => ['S', 'E', 'M'].includes(copy.state))
      const privateCopies = line.copies.filter((copy) => copy.state === 'PRV')

      if (modified.length > 1) errors.push(`${hex(line.lineAddress)} has multiple M owners.`)
      if (exclusive.length > 1) errors.push(`${hex(line.lineAddress)} has multiple E owners.`)
      if ((modified.length > 0 || exclusive.length > 0) && validMesi.length > 1) {
        errors.push(`${hex(line.lineAddress)} violates the MESI single-owner invariant.`)
      }
      if (line.privateMode && validMesi.length > 0) {
        errors.push(`${hex(line.lineAddress)} mixes PRV and stable MESI states.`)
      }
      if (!line.privateMode && privateCopies.length > 0) {
        errors.push(`${hex(line.lineAddress)} retains PRV copies after privatization ended.`)
      }
      if (line.owner !== null && !['M', 'E'].includes(line.copies[line.owner].state)) {
        errors.push(`${hex(line.lineAddress)} directory owner does not hold M/E.`)
      }
      for (const sharer of line.sharers) {
        if (line.copies[sharer].state !== 'S') {
          errors.push(`${hex(line.lineAddress)} directory sharer C${sharer} is not in S.`)
        }
      }
      for (let byte = 0; byte < this.config.lineSize; byte += 1) {
        const dirtyOwners = line.copies.filter(
          (copy) => copy.state === 'PRV' && copy.dirtyMask[byte],
        ).length
        if (dirtyOwners > 1) {
          errors.push(`${hex(line.lineAddress)} byte ${byte} has multiple private writers.`)
        }
      }
    }
    return errors
  }

  private snapshot(
    access: MemoryAccess | null,
    title: string,
    explanation: string,
    activeLineAddress: number | null,
  ): SimulationSnapshot {
    const lines: DirectoryLineView[] = [...this.lines.values()]
      .sort((a, b) => a.lineAddress - b.lineAddress)
      .map((line) => ({
        lineAddress: line.lineAddress,
        lineAddressHex: hex(line.lineAddress),
        owner: line.owner,
        sharers: [...line.sharers].sort((a, b) => a - b),
        fetchCount: line.fetchCount,
        invalidationCount: line.invalidationCount,
        hysteresis: line.hysteresis,
        trueSharing: line.trueSharing,
        detectedFalseSharing: line.detectedFalseSharing,
        privateMode: line.privateMode,
        classification: this.classification(line),
        llcData: [...line.llcData],
        bytes: line.bytes.map(
          (byte): ByteMetadataView => ({
            readers: [...byte.readers].sort((a, b) => a - b),
            writers: [...byte.writers].sort((a, b) => a - b),
          }),
        ),
        caches: line.copies.map(
          (copy, core): CacheCopyView => ({
            core,
            state: copy.state,
            data: [...copy.data],
            dirtyMask: [...copy.dirtyMask],
            readMask: [...copy.readMask],
            writeMask: [...copy.writeMask],
          }),
        ),
      }))

    return {
      step: this.stepNumber,
      access,
      title,
      explanation,
      activeLineAddress,
      messages: this.lastMessages.map((message) => ({ ...message })),
      metrics: copyMetrics(this.metrics),
      lines,
      invariantErrors: this.invariantErrors(),
    }
  }
}

export function runSimulation(config: CoherenceConfig, trace: MemoryAccess[]): SimulationRun {
  const machine = new CoherenceMachine(config)
  const snapshots = [machine.initialSnapshot()]
  for (const access of trace) snapshots.push(machine.step(access))
  snapshots.push(machine.finalize())
  return {
    config: { ...config },
    trace: trace.map((access) => ({ ...access })),
    snapshots,
    finalMemory: machine.finalMemory(),
  }
}

export function compareProtocols(
  config: Omit<CoherenceConfig, 'protocol'>,
  trace: MemoryAccess[],
): ProtocolComparison[] {
  return (['mesi', 'fsdetect', 'fslite'] satisfies ProtocolMode[]).map((mode) => {
    const run = runSimulation({ ...config, protocol: mode }, trace)
    const final = run.snapshots.at(-1)
    if (!final) throw new Error('Simulation produced no final snapshot.')
    return {
      mode,
      metrics: final.metrics,
      finalMemory: run.finalMemory,
      invariantErrors: final.invariantErrors,
    }
  })
}

export function parseTrace(source: string, config: Pick<CoherenceConfig, 'cores' | 'lineSize'>): MemoryAccess[] {
  const accesses: MemoryAccess[] = []
  const lines = source.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index].replace(/#.*/, '').trim()
    if (!raw) continue
    const parts = raw.split(/\s+/)
    if (parts.length < 3) {
      throw new Error(`Line ${index + 1}: expected CORE R|W ADDRESS [SIZE] [VALUE].`)
    }
    const coreToken = parts[0].toUpperCase().replace(/^C/, '')
    const core = Number.parseInt(coreToken, 10)
    const kind = parts[1].toUpperCase()
    const address = parseInteger(parts[2])
    const size = parts[3] ? parseInteger(parts[3]) : 4
    const value = parts[4] ? parseInteger(parts[4]) : undefined
    if (!Number.isInteger(core) || core < 0 || core >= config.cores) {
      throw new Error(`Line ${index + 1}: invalid core "${parts[0]}".`)
    }
    if (kind !== 'R' && kind !== 'W') {
      throw new Error(`Line ${index + 1}: operation must be R or W.`)
    }
    if (!Number.isInteger(address) || address < 0) {
      throw new Error(`Line ${index + 1}: invalid address "${parts[2]}".`)
    }
    if (!Number.isInteger(size) || size < 1 || size > config.lineSize) {
      throw new Error(`Line ${index + 1}: invalid size "${parts[3]}".`)
    }
    if ((address % config.lineSize) + size > config.lineSize) {
      throw new Error(`Line ${index + 1}: access crosses a cache-line boundary.`)
    }
    accesses.push({
      id: accesses.length,
      core,
      kind,
      address,
      size,
      value,
    })
  }
  return accesses
}

function parseInteger(token: string): number {
  return token.toLowerCase().startsWith('0x')
    ? Number.parseInt(token.slice(2), 16)
    : Number.parseInt(token, 10)
}

export function hex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')}`
}
