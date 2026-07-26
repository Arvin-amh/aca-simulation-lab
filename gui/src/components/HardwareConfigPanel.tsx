import type { FuType, HardwareConfig } from '../sim/types';

const FU_TYPES: FuType[] = ['ALU', 'MULT', 'LOAD/STORE'];

interface Props {
  hardware: HardwareConfig;
  onChange: (hardware: HardwareConfig) => void;
  disabled?: boolean;
}

export function HardwareConfigPanel({ hardware, onChange, disabled }: Props) {
  const setLatency = (fu: FuType, value: number) => {
    onChange({
      ...hardware,
      latencies: { ...hardware.latencies, [fu]: Math.max(1, value || 1) },
    });
  };

  const setCount = (fu: FuType, value: number) => {
    onChange({
      ...hardware,
      functional_units: {
        ...hardware.functional_units,
        [fu]: Math.max(1, value || 1),
      },
    });
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Hardware</h2>
      </div>
      <div className="hw-grid">
        {FU_TYPES.map((fu) => (
          <div key={fu} className="hw-row">
            <span className="hw-label">{fu}</span>
            <label>
              Units
              <input
                type="number"
                min={1}
                max={8}
                disabled={disabled}
                value={hardware.functional_units[fu]}
                onChange={(e) => setCount(fu, Number(e.target.value))}
              />
            </label>
            <label>
              Latency
              <input
                type="number"
                min={1}
                max={64}
                disabled={disabled}
                value={hardware.latencies[fu]}
                onChange={(e) => setLatency(fu, Number(e.target.value))}
              />
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}
