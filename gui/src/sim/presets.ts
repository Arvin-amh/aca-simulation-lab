import {
  DEFAULT_HARDWARE,
  DEFAULT_PROGRAM,
  type HardwareConfig,
  type ProgramInstruction,
} from './types';

export interface SchedulingPreset {
  id: string;
  name: string;
  description: string;
  program: ProgramInstruction[];
  hardware?: HardwareConfig;
}

export const SCHEDULING_PRESETS: SchedulingPreset[] = [
  {
    id: 'mixed-workload',
    name: 'Mixed workload',
    description:
      'LOAD → MUL → ADD chain plus independent ALU ops and a STORE. Good baseline for both algorithms.',
    program: DEFAULT_PROGRAM,
    hardware: DEFAULT_HARDWARE,
  },
  {
    id: 'raw-alu',
    name: 'RAW hazard (ALU)',
    description:
      'The second ADD cannot issue until the first finishes writing R1. Clear read-after-write stall.',
    program: [
      { label: 'I1', op: 'ADD', dest: 'R1', src1: 'R2', src2: 'R3' },
      { label: 'I2', op: 'ADD', dest: 'R4', src1: 'R1', src2: 'R5' },
    ],
  },
  {
    id: 'raw-chain',
    name: 'RAW chain (LOAD → MUL → ADD)',
    description:
      'Long dependency chain across three functional units: memory load, multiply, then add.',
    program: [
      { label: 'I1', op: 'LOAD', dest: 'R1', src1: '0(R2)', src2: null },
      { label: 'I2', op: 'MUL', dest: 'R3', src1: 'R1', src2: 'R4' },
      { label: 'I3', op: 'ADD', dest: 'R5', src1: 'R3', src2: 'R6' },
    ],
  },
  {
    id: 'load-use',
    name: 'LOAD-use RAW',
    description:
      'Classic load-use penalty: ADD waits on R1 produced by the preceding LOAD.',
    program: [
      { label: 'I1', op: 'LOAD', dest: 'R1', src1: '8(R2)', src2: null },
      { label: 'I2', op: 'ADD', dest: 'R3', src1: 'R1', src2: 'R4' },
    ],
  },
  {
    id: 'waw',
    name: 'WAW hazard',
    description:
      'Two instructions write the same register. Scoreboard stalls the younger writer at issue; Tomasulo renames past it.',
    program: [
      { label: 'I1', op: 'MUL', dest: 'R1', src1: 'R2', src2: 'R3' },
      { label: 'I2', op: 'ADD', dest: 'R1', src1: 'R4', src2: 'R5' },
    ],
  },
  {
    id: 'war',
    name: 'WAR hazard',
    description:
      'Younger ADD reads R1 before older MUL writes it. Scoreboard delays write-back; Tomasulo avoids the stall.',
    program: [
      { label: 'I1', op: 'MUL', dest: 'R1', src1: 'R2', src2: 'R3' },
      { label: 'I2', op: 'ADD', dest: 'R4', src1: 'R1', src2: 'R5' },
    ],
  },
  {
    id: 'structural-alu',
    name: 'Structural hazard (ALU)',
    description:
      'Four ALU operations compete for a single ALU. Later instructions wait for a free unit.',
    program: [
      { label: 'I1', op: 'ADD', dest: 'R1', src1: 'R2', src2: 'R3' },
      { label: 'I2', op: 'SUB', dest: 'R4', src1: 'R5', src2: 'R6' },
      { label: 'I3', op: 'ADD', dest: 'R7', src1: 'R8', src2: 'R9' },
      { label: 'I4', op: 'SUB', dest: 'R10', src1: 'R11', src2: 'R12' },
    ],
    hardware: {
      latencies: { ALU: 2, MULT: 10, 'LOAD/STORE': 2 },
      functional_units: { ALU: 1, MULT: 1, 'LOAD/STORE': 1 },
    },
  },
  {
    id: 'structural-mult',
    name: 'Structural hazard (MULT)',
    description:
      'Three multiply operations queue on one multiplier. Compare issue timing in both modes.',
    program: [
      { label: 'I1', op: 'MUL', dest: 'R1', src1: 'R2', src2: 'R3' },
      { label: 'I2', op: 'MUL', dest: 'R4', src1: 'R5', src2: 'R6' },
      { label: 'I3', op: 'MUL', dest: 'R7', src1: 'R8', src2: 'R9' },
    ],
    hardware: {
      latencies: { ALU: 2, MULT: 8, 'LOAD/STORE': 2 },
      functional_units: { ALU: 1, MULT: 1, 'LOAD/STORE': 1 },
    },
  },
  {
    id: 'cdb-arbitration',
    name: 'CDB arbitration (Tomasulo)',
    description:
      'Three independent ALU ops finish close together. Only one reservation station broadcasts per cycle.',
    program: [
      { label: 'I1', op: 'ADD', dest: 'R1', src1: 'R2', src2: 'R3' },
      { label: 'I2', op: 'SUB', dest: 'R4', src1: 'R5', src2: 'R6' },
      { label: 'I3', op: 'ADD', dest: 'R7', src1: 'R8', src2: 'R9' },
      { label: 'I4', op: 'ADD', dest: 'R10', src1: 'R1', src2: 'R4' },
    ],
    hardware: {
      latencies: { ALU: 2, MULT: 10, 'LOAD/STORE': 2 },
      functional_units: { ALU: 1, MULT: 1, 'LOAD/STORE': 1 },
    },
  },
  {
    id: 'memory-mix',
    name: 'Memory + arithmetic mix',
    description:
      'Interleaved LOAD/STORE and ALU work. Useful for seeing LOAD/STORE unit occupancy.',
    program: [
      { label: 'I1', op: 'LOAD', dest: 'R1', src1: '0(R2)', src2: null },
      { label: 'I2', op: 'LOAD', dest: 'R3', src1: '4(R2)', src2: null },
      { label: 'I3', op: 'ADD', dest: 'R4', src1: 'R1', src2: 'R3' },
      { label: 'I4', op: 'STORE', dest: null, src1: 'R4', src2: '8(R2)' },
      { label: 'I5', op: 'MUL', dest: 'R5', src1: 'R4', src2: 'R6' },
    ],
  },
];

export const DEFAULT_SCHEDULING_PRESET_ID = SCHEDULING_PRESETS[0].id;
