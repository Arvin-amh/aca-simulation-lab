import type { SimMode } from '../sim/types';

interface Props {
  mode: SimMode;
  onChange: (mode: SimMode) => void;
  disabled?: boolean;
}

export function ModeSelector({ mode, onChange, disabled }: Props) {
  return (
    <div className="mode-selector" role="tablist" aria-label="Scheduling algorithm">
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'scoreboard'}
        className={mode === 'scoreboard' ? 'mode-btn active' : 'mode-btn'}
        disabled={disabled}
        onClick={() => onChange('scoreboard')}
      >
        <span className="mode-title">Scoreboard</span>
        <span className="mode-sub">Centralized hazard tracking</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'tomasulo'}
        className={mode === 'tomasulo' ? 'mode-btn active' : 'mode-btn'}
        disabled={disabled}
        onClick={() => onChange('tomasulo')}
      >
        <span className="mode-title">Tomasulo</span>
        <span className="mode-sub">Reservation stations + CDB</span>
      </button>
    </div>
  );
}
