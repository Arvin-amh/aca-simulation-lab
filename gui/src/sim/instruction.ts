import type { OpCode, FuType } from './types';
import { fuTypeForOp } from './types';

export class Instruction {
  label: string;
  op: OpCode;
  dest: string | null;
  src1: string | null;
  src2: string | null;
  fuType: FuType;

  issue: number | null = null;
  readOperands: number | null = null;
  executeStart: number | null = null;
  executeEnd: number | null = null;
  writeBack: number | null = null;

  constructor(
    label: string,
    op: OpCode,
    dest: string | null,
    src1: string | null,
    src2: string | null,
  ) {
    this.label = label;
    this.op = op;
    this.dest = dest;
    this.src1 = src1;
    this.src2 = src2;
    this.fuType = fuTypeForOp(op);
  }

  toTiming() {
    return {
      label: this.label,
      op: this.op,
      dest: this.dest,
      src1: this.src1,
      src2: this.src2,
      issue: this.issue,
      readOperands: this.readOperands,
      executeStart: this.executeStart,
      executeEnd: this.executeEnd,
      writeBack: this.writeBack,
    };
  }
}
