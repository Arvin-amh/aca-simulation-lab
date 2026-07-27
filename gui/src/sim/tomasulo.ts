import { Instruction } from './instruction';
import type {
  CycleSnapshot,
  FuType,
  ProgramInstruction,
  RsStatusRow,
  SimConfig,
} from './types';

class ReservationStation {
  name: string;
  fuType: FuType;
  busy = false;
  op: string | null = null;
  Vj: string | null = null;
  Vk: string | null = null;
  Qj: string | null = null;
  Qk: string | null = null;
  dest: string | null = null;
  currentInstruction: Instruction | null = null;
  cyclesLeft = 0;

  constructor(name: string, fuType: FuType) {
    this.name = name;
    this.fuType = fuType;
  }

  toRow(): RsStatusRow {
    return {
      name: this.name,
      fuType: this.fuType,
      busy: this.busy,
      op: this.op,
      Vj: this.Vj,
      Vk: this.Vk,
      Qj: this.Qj,
      Qk: this.Qk,
      dest: this.dest,
      cyclesLeft: this.cyclesLeft,
      instructionLabel: this.currentInstruction?.label ?? null,
    };
  }
}

function toInstruction(p: ProgramInstruction): Instruction {
  return new Instruction(p.label, p.op, p.dest, p.src1, p.src2);
}

/** Qj/Qk use the tag "Ready" when the operand is available; null means unused. */
function qReady(): string {
  return 'Ready';
}

function isOperandReady(q: string | null): boolean {
  return q === null || q === 'Ready';
}

export class TomasuloSimulator {
  clock = 0;
  latencies: Record<FuType, number>;
  instructionQueue: Instruction[];
  allInstructions: Instruction[];
  reservationStations: ReservationStation[] = [];
  registerTags: Record<string, string | null> = {};
  lastCdb: string | null = null;

  constructor(config: SimConfig) {
    this.latencies = config.latencies;
    this.instructionQueue = config.program.map(toInstruction);
    this.allInstructions = [...this.instructionQueue];

    for (const [fuType, count] of Object.entries(config.functional_units) as [
      FuType,
      number,
    ][]) {
      for (let i = 1; i <= count; i++) {
        this.reservationStations.push(
          new ReservationStation(`RS_${fuType}_${i}`, fuType),
        );
      }
    }

    for (let i = 0; i < 32; i++) {
      this.registerTags[`R${i}`] = null;
    }
  }

  private snapshot(): CycleSnapshot {
    const active: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(this.registerTags)) {
      if (v !== null) active[k] = v;
    }
    return {
      clock: this.clock,
      mode: 'tomasulo',
      instructions: this.allInstructions.map((i) => i.toTiming()),
      registerStatus: active,
      reservationStations: this.reservationStations.map((rs) => rs.toRow()),
      cdbActivity: this.lastCdb,
      done: this.allInstructions.every((i) => i.writeBack !== null),
    };
  }

  stepCycle(): CycleSnapshot {
    this.clock += 1;
    let cdbBroadcastTag: string | null = null;
    let cdbMsg: string | null = null;

    // 1. WRITE RESULT (CDB, oldest-first)
    const finished = this.reservationStations.filter(
      (rs) =>
        rs.busy &&
        rs.cyclesLeft === 0 &&
        rs.currentInstruction &&
        rs.currentInstruction.executeEnd !== null &&
        rs.currentInstruction.writeBack === null,
    );

    if (finished.length > 0) {
      finished.sort(
        (a, b) =>
          (a.currentInstruction!.issue ?? 0) -
          (b.currentInstruction!.issue ?? 0),
      );
      const winning = finished[0];
      const inst = winning.currentInstruction!;
      inst.writeBack = this.clock;
      cdbBroadcastTag = winning.name;
      cdbMsg = `${cdbBroadcastTag} broadcasts result for ${inst.label}`;

      winning.busy = false;
      winning.op =
        winning.Vj =
        winning.Vk =
        winning.Qj =
        winning.Qk =
        winning.dest =
          null;
      winning.currentInstruction = null;
    }

    if (cdbBroadcastTag) {
      for (const rs of this.reservationStations) {
        if (rs.busy) {
          if (rs.Qj === cdbBroadcastTag) {
            rs.Vj = `Val(${cdbBroadcastTag})`;
            rs.Qj = qReady();
          }
          if (rs.Qk === cdbBroadcastTag) {
            rs.Vk = `Val(${cdbBroadcastTag})`;
            rs.Qk = qReady();
          }
        }
      }
      for (const reg of Object.keys(this.registerTags)) {
        if (this.registerTags[reg] === cdbBroadcastTag) {
          this.registerTags[reg] = null;
        }
      }
    }

    // 2. EXECUTE
    for (const rs of this.reservationStations) {
      if (
        rs.busy &&
        rs.currentInstruction &&
        rs.currentInstruction.issue !== null &&
        rs.currentInstruction.writeBack === null
      ) {
        if (isOperandReady(rs.Qj) && isOperandReady(rs.Qk)) {
          if (rs.currentInstruction.executeStart === null) {
            if (rs.currentInstruction.issue < this.clock) {
              rs.currentInstruction.executeStart = this.clock;
            }
          }

          if (
            rs.currentInstruction.executeStart !== null &&
            rs.cyclesLeft > 0
          ) {
            rs.cyclesLeft -= 1;
            if (rs.cyclesLeft === 0) {
              rs.currentInstruction.executeEnd = this.clock;
            }
          }
        }
      }
    }

    // 3. ISSUE
    if (this.instructionQueue.length > 0) {
      const nextInst = this.instructionQueue[0];
      const targetRs = this.reservationStations.find(
        (rs) => rs.fuType === nextInst.fuType && !rs.busy,
      );

      if (targetRs) {
        const inst = this.instructionQueue.shift()!;
        inst.issue = this.clock;

        targetRs.busy = true;
        targetRs.op = inst.op;
        targetRs.dest = inst.dest;
        targetRs.currentInstruction = inst;
        targetRs.cyclesLeft = this.latencies[inst.fuType] ?? 2;

        if (inst.src1) {
          if (inst.src1.includes('(')) {
            targetRs.Vj = `Reg(${inst.src1})`;
            targetRs.Qj = qReady();
          } else if (
            inst.src1 in this.registerTags &&
            this.registerTags[inst.src1] !== null
          ) {
            targetRs.Qj = this.registerTags[inst.src1];
            targetRs.Vj = null;
          } else {
            targetRs.Vj = `Reg(${inst.src1})`;
            targetRs.Qj = qReady();
          }
        } else {
          targetRs.Vj = null;
          targetRs.Qj = null;
        }

        if (inst.src2) {
          if (inst.src2.includes('(')) {
            targetRs.Vk = `Reg(${inst.src2})`;
            targetRs.Qk = qReady();
          } else if (
            inst.src2 in this.registerTags &&
            this.registerTags[inst.src2] !== null
          ) {
            targetRs.Qk = this.registerTags[inst.src2];
            targetRs.Vk = null;
          } else {
            targetRs.Vk = `Reg(${inst.src2})`;
            targetRs.Qk = qReady();
          }
        } else {
          targetRs.Vk = null;
          targetRs.Qk = null;
        }

        if (inst.dest && inst.dest in this.registerTags) {
          this.registerTags[inst.dest] = targetRs.name;
        }
      }
    }

    this.lastCdb = cdbMsg;
    return this.snapshot();
  }

  runAll(): CycleSnapshot[] {
    const snapshots: CycleSnapshot[] = [];
    while (this.allInstructions.some((i) => i.writeBack === null)) {
      snapshots.push(this.stepCycle());
    }
    return snapshots;
  }
}

export function runTomasulo(config: SimConfig): CycleSnapshot[] {
  return new TomasuloSimulator(config).runAll();
}
