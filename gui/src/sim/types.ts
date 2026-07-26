export type OpCode = 'LOAD' | 'STORE' | 'ADD' | 'SUB' | 'MUL' | 'DIV';
export type FuType = 'ALU' | 'MULT' | 'LOAD/STORE';
export type SimMode = 'scoreboard' | 'tomasulo';

export interface ProgramInstruction {
  label: string;
  op: OpCode;
  dest: string | null;
  src1: string | null;
  src2: string | null;
}

export interface HardwareConfig {
  latencies: Record<FuType, number>;
  functional_units: Record<FuType, number>;
}

export interface SimConfig extends HardwareConfig {
  program: ProgramInstruction[];
}

export interface InstructionTiming {
  label: string;
  op: OpCode;
  dest: string | null;
  src1: string | null;
  src2: string | null;
  issue: number | null;
  readOperands: number | null;
  executeStart: number | null;
  executeEnd: number | null;
  writeBack: number | null;
}

export interface FuStatusRow {
  name: string;
  fuType: FuType;
  busy: boolean;
  op: string | null;
  Fi: string | null;
  Fj: string | null;
  Fk: string | null;
  Qj: string | null;
  Qk: string | null;
  Rj: boolean;
  Rk: boolean;
  cyclesLeft: number;
  instructionLabel: string | null;
}

export interface RsStatusRow {
  name: string;
  fuType: FuType;
  busy: boolean;
  op: string | null;
  Vj: string | null;
  Vk: string | null;
  Qj: string | null;
  Qk: string | null;
  dest: string | null;
  cyclesLeft: number;
  instructionLabel: string | null;
}

export interface CycleSnapshot {
  clock: number;
  mode: SimMode;
  instructions: InstructionTiming[];
  registerStatus: Record<string, string | null>;
  functionalUnits?: FuStatusRow[];
  reservationStations?: RsStatusRow[];
  cdbActivity?: string | null;
  done: boolean;
}

export const DEFAULT_PROGRAM: ProgramInstruction[] = [
  { label: 'I1', op: 'LOAD', dest: 'R1', src1: '0(R2)', src2: null },
  { label: 'I2', op: 'MUL', dest: 'R3', src1: 'R1', src2: 'R4' },
  { label: 'I3', op: 'ADD', dest: 'R5', src1: 'R3', src2: 'R6' },
  { label: 'I4', op: 'SUB', dest: 'R7', src1: 'R8', src2: 'R9' },
  { label: 'I5', op: 'ADD', dest: 'R10', src1: 'R7', src2: 'R1' },
  { label: 'I6', op: 'STORE', dest: null, src1: 'R10', src2: '4(R2)' },
];

export const DEFAULT_HARDWARE: HardwareConfig = {
  latencies: { ALU: 2, MULT: 10, 'LOAD/STORE': 2 },
  functional_units: { ALU: 1, MULT: 1, 'LOAD/STORE': 1 },
};

export function fuTypeForOp(op: OpCode): FuType {
  if (op === 'ADD' || op === 'SUB') return 'ALU';
  if (op === 'MUL' || op === 'DIV') return 'MULT';
  return 'LOAD/STORE';
}

export function cell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v);
}
