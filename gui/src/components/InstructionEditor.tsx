import type { OpCode, ProgramInstruction } from '../sim/types';

const OPS: OpCode[] = ['LOAD', 'STORE', 'ADD', 'SUB', 'MUL', 'DIV'];

interface Props {
  program: ProgramInstruction[];
  onChange: (program: ProgramInstruction[]) => void;
  disabled?: boolean;
}

export function InstructionEditor({ program, onChange, disabled }: Props) {
  const update = (index: number, patch: Partial<ProgramInstruction>) => {
    const next = program.map((row, i) =>
      i === index ? { ...row, ...patch } : row,
    );
    onChange(next);
  };

  const addRow = () => {
    const n = program.length + 1;
    onChange([
      ...program,
      {
        label: `I${n}`,
        op: 'ADD',
        dest: 'R0',
        src1: 'R1',
        src2: 'R2',
      },
    ]);
  };

  const removeRow = (index: number) => {
    onChange(program.filter((_, i) => i !== index));
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Instruction Sequence</h2>
        <button type="button" className="btn ghost" onClick={addRow} disabled={disabled}>
          + Add
        </button>
      </div>
      <div className="table-wrap">
        <table className="data-table editor-table">
          <thead>
            <tr>
              <th>Label</th>
              <th>Op</th>
              <th>Dest</th>
              <th>Src1</th>
              <th>Src2</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {program.map((inst, i) => (
              <tr key={`${inst.label}-${i}`}>
                <td>
                  <input
                    value={inst.label}
                    disabled={disabled}
                    onChange={(e) => update(i, { label: e.target.value })}
                  />
                </td>
                <td>
                  <select
                    value={inst.op}
                    disabled={disabled}
                    onChange={(e) =>
                      update(i, { op: e.target.value as OpCode })
                    }
                  >
                    {OPS.map((op) => (
                      <option key={op} value={op}>
                        {op}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    value={inst.dest ?? ''}
                    placeholder="—"
                    disabled={disabled}
                    onChange={(e) =>
                      update(i, {
                        dest: e.target.value.trim() === '' ? null : e.target.value.trim(),
                      })
                    }
                  />
                </td>
                <td>
                  <input
                    value={inst.src1 ?? ''}
                    placeholder="—"
                    disabled={disabled}
                    onChange={(e) =>
                      update(i, {
                        src1: e.target.value.trim() === '' ? null : e.target.value.trim(),
                      })
                    }
                  />
                </td>
                <td>
                  <input
                    value={inst.src2 ?? ''}
                    placeholder="—"
                    disabled={disabled}
                    onChange={(e) =>
                      update(i, {
                        src2: e.target.value.trim() === '' ? null : e.target.value.trim(),
                      })
                    }
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="btn danger icon"
                    disabled={disabled || program.length <= 1}
                    onClick={() => removeRow(i)}
                    aria-label="Remove instruction"
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        For LOAD/STORE use memory forms like <code>0(R2)</code>. Leave Dest empty for STORE.
      </p>
    </div>
  );
}
