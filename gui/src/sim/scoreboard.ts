import { Instruction } from './instruction';
import type {
  CycleSnapshot,
  FuStatusRow,
  FuType,
  ProgramInstruction,
  SimConfig,
} from './types';

class FunctionalUnit {
  name: string;
  fuType: FuType;
  busy = false;
  op: string | null = null;
  Fi: string | null = null;
  Fj: string | null = null;
  Fk: string | null = null;
  Qj: string | null = null;
  Qk: string | null = null;
  Rj = true;
  Rk = true;
  currentInstruction: Instruction | null = null;
  cyclesLeft = 0;

  constructor(name: string, fuType: FuType) {
    this.name = name;
    this.fuType = fuType;
  }

  toRow(): FuStatusRow {
    return {
      name: this.name,
      fuType: this.fuType,
      busy: this.busy,
      op: this.op,
      Fi: this.Fi,
      Fj: this.Fj,
      Fk: this.Fk,
      Qj: this.Qj,
      Qk: this.Qk,
      Rj: this.Rj,
      Rk: this.Rk,
      cyclesLeft: this.cyclesLeft,
      instructionLabel: this.currentInstruction?.label ?? null,
    };
  }
}

function toInstruction(p: ProgramInstruction): Instruction {
  return new Instruction(p.label, p.op, p.dest, p.src1, p.src2);
}

export class ScoreboardSimulator {
  clock = 0;
  latencies: Record<FuType, number>;
  instructionQueue: Instruction[];
  allInstructions: Instruction[];
  functionalUnits: FunctionalUnit[] = [];
  registerResultStatus: Record<string, string | null> = {};

  constructor(config: SimConfig) {
    this.latencies = config.latencies;
    this.instructionQueue = config.program.map(toInstruction);
    this.allInstructions = [...this.instructionQueue];

    for (const [fuType, count] of Object.entries(config.functional_units) as [
      FuType,
      number,
    ][]) {
      for (let i = 1; i <= count; i++) {
        this.functionalUnits.push(new FunctionalUnit(`${fuType}_${i}`, fuType));
      }
    }

    for (let i = 0; i < 32; i++) {
      this.registerResultStatus[`R${i}`] = null;
    }
  }

  private snapshot(): CycleSnapshot {
    const active: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(this.registerResultStatus)) {
      if (v !== null) active[k] = v;
    }
    return {
      clock: this.clock,
      mode: 'scoreboard',
      instructions: this.allInstructions.map((i) => i.toTiming()),
      registerStatus: active,
      functionalUnits: this.functionalUnits.map((fu) => fu.toRow()),
      done: this.allInstructions.every((i) => i.writeBack !== null),
    };
  }

  stepCycle(): CycleSnapshot {
    this.clock += 1;

    // 1. WRITE RESULT
    for (const fu of this.functionalUnits) {
      if (
        fu.busy &&
        fu.cyclesLeft === 0 &&
        fu.currentInstruction &&
        fu.currentInstruction.executeEnd !== null &&
        fu.currentInstruction.writeBack === null
      ) {
        let warHazard = false;
        for (const other of this.functionalUnits) {
          if (other !== fu && other.busy && other.currentInstruction) {
            if (
              (other.Fj === fu.Fi && other.Rj) ||
              (other.Fk === fu.Fi && other.Rk)
            ) {
              if (
                (other.currentInstruction.issue ?? 0) <
                (fu.currentInstruction.issue ?? 0)
              ) {
                warHazard = true;
              }
            }
          }
        }

        if (!warHazard) {
          const inst = fu.currentInstruction;
          inst.writeBack = this.clock;

          for (const other of this.functionalUnits) {
            if (other.Qj === fu.name) {
              other.Rj = true;
              other.Qj = null;
            }
            if (other.Qk === fu.name) {
              other.Rk = true;
              other.Qk = null;
            }
          }

          if (fu.Fi && this.registerResultStatus[fu.Fi] === fu.name) {
            this.registerResultStatus[fu.Fi] = null;
          }

          fu.busy = false;
          fu.op = fu.Fi = fu.Fj = fu.Fk = fu.Qj = fu.Qk = null;
          fu.currentInstruction = null;
          fu.Rj = fu.Rk = true;
        }
      }
    }

    // 2. EXECUTE
    for (const fu of this.functionalUnits) {
      if (
        fu.busy &&
        fu.currentInstruction &&
        fu.currentInstruction.readOperands !== null &&
        fu.cyclesLeft > 0
      ) {
        if (fu.currentInstruction.executeStart === null) {
          fu.currentInstruction.executeStart = this.clock;
        }
        fu.cyclesLeft -= 1;
        if (fu.cyclesLeft === 0) {
          fu.currentInstruction.executeEnd = this.clock;
        }
      }
    }

    // 3. READ OPERANDS
    for (const fu of this.functionalUnits) {
      if (
        fu.busy &&
        fu.currentInstruction &&
        fu.currentInstruction.issue !== null &&
        fu.currentInstruction.readOperands === null
      ) {
        if (fu.Rj && fu.Rk) {
          fu.currentInstruction.readOperands = this.clock;
          fu.Rj = false;
          fu.Rk = false;
        }
      }
    }

    // 4. ISSUE
    if (this.instructionQueue.length > 0) {
      const nextInst = this.instructionQueue[0];
      const targetFu = this.functionalUnits.find(
        (fu) => fu.fuType === nextInst.fuType && !fu.busy,
      );
      const wawHazard = !!(
        nextInst.dest && this.registerResultStatus[nextInst.dest] !== null
      );

      if (targetFu && !wawHazard) {
        const inst = this.instructionQueue.shift()!;
        inst.issue = this.clock;

        targetFu.busy = true;
        targetFu.op = inst.op;
        targetFu.Fi = inst.dest;
        targetFu.Fj = inst.src1;
        targetFu.Fk = inst.src2;
        targetFu.currentInstruction = inst;
        targetFu.cyclesLeft = this.latencies[inst.fuType] ?? 2;

        const prodJ =
          inst.src1 && inst.src1 in this.registerResultStatus
            ? this.registerResultStatus[inst.src1]
            : null;
        const prodK =
          inst.src2 && inst.src2 in this.registerResultStatus
            ? this.registerResultStatus[inst.src2]
            : null;

        targetFu.Qj = prodJ;
        targetFu.Rj = prodJ === null;
        targetFu.Qk = prodK;
        targetFu.Rk = prodK === null;

        if (inst.dest) {
          this.registerResultStatus[inst.dest] = targetFu.name;
        }
      }
    }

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

export function runScoreboard(config: SimConfig): CycleSnapshot[] {
  return new ScoreboardSimulator(config).runAll();
}
