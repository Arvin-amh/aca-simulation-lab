interface Props {
  cycleIndex: number;
  totalCycles: number;
  running: boolean;
  done: boolean;
  onStart: () => void;
  onReset: () => void;
  onPrev: () => void;
  onNext: () => void;
  onJump: (index: number) => void;
}

export function CycleControls({
  cycleIndex,
  totalCycles,
  running,
  done,
  onStart,
  onReset,
  onPrev,
  onNext,
  onJump,
}: Props) {
  const current = running ? cycleIndex + 1 : 0;

  return (
    <div className="panel cycle-panel">
      <div className="panel-head">
        <h2>Cycle Stepper</h2>
        {running && (
          <span className="badge">
            {current} / {totalCycles}
            {done && cycleIndex === totalCycles - 1 ? ' · done' : ''}
          </span>
        )}
      </div>

      <div className="cycle-actions">
        {!running ? (
          <button type="button" className="btn primary" onClick={onStart}>
            Start Simulation
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={onPrev} disabled={cycleIndex <= 0}>
              ← Prev
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={onNext}
              disabled={cycleIndex >= totalCycles - 1}
            >
              Next →
            </button>
            <button type="button" className="btn ghost" onClick={onReset}>
              Reset
            </button>
          </>
        )}
      </div>

      {running && totalCycles > 0 && (
        <label className="cycle-slider">
          <span>Scrub cycle</span>
          <input
            type="range"
            min={0}
            max={totalCycles - 1}
            value={cycleIndex}
            onChange={(e) => onJump(Number(e.target.value))}
          />
        </label>
      )}
    </div>
  );
}
