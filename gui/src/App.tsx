import { useMemo, useState } from 'react';
import { ModeSelector } from './components/ModeSelector';
import { InstructionEditor } from './components/InstructionEditor';
import { HardwareConfigPanel } from './components/HardwareConfigPanel';
import { CycleControls } from './components/CycleControls';
import { SimulationTables } from './components/SimulationTables';
import {
  DEFAULT_HARDWARE,
  DEFAULT_PROGRAM,
  runScoreboard,
  runTomasulo,
  type CycleSnapshot,
  type HardwareConfig,
  type ProgramInstruction,
  type SimMode,
} from './sim';
import './App.css';

function App() {
  const [mode, setMode] = useState<SimMode>('scoreboard');
  const [program, setProgram] = useState<ProgramInstruction[]>(DEFAULT_PROGRAM);
  const [hardware, setHardware] = useState<HardwareConfig>(DEFAULT_HARDWARE);
  const [snapshots, setSnapshots] = useState<CycleSnapshot[]>([]);
  const [cycleIndex, setCycleIndex] = useState(0);
  const [running, setRunning] = useState(false);

  const locked = running;

  const current = useMemo(
    () => (running && snapshots.length > 0 ? snapshots[cycleIndex] : null),
    [running, snapshots, cycleIndex],
  );

  const start = () => {
    if (program.length === 0) return;
    const config = { ...hardware, program };
    const result =
      mode === 'scoreboard' ? runScoreboard(config) : runTomasulo(config);
    setSnapshots(result);
    setCycleIndex(0);
    setRunning(true);
  };

  const reset = () => {
    setSnapshots([]);
    setCycleIndex(0);
    setRunning(false);
  };

  const changeMode = (next: SimMode) => {
    setMode(next);
    reset();
  };

  return (
    <div className="scheduling-simulator">
    <div className="app">
      <header className="topbar">
        <div>
          <p className="eyebrow">AUT · Advanced Computer Architecture</p>
          <h1>Dynamic Scheduling Lab</h1>
        </div>
        <p className="topbar-note">
          Cycle-accurate Scoreboard &amp; Tomasulo viewer
        </p>
      </header>

      <main className="layout">
        <aside className="sidebar">
          <ModeSelector mode={mode} onChange={changeMode} disabled={locked} />
          <HardwareConfigPanel
            hardware={hardware}
            onChange={setHardware}
            disabled={locked}
          />
          <InstructionEditor
            program={program}
            onChange={setProgram}
            disabled={locked}
          />
          <CycleControls
            cycleIndex={cycleIndex}
            totalCycles={snapshots.length}
            running={running}
            done={Boolean(current?.done)}
            onStart={start}
            onReset={reset}
            onPrev={() => setCycleIndex((i) => Math.max(0, i - 1))}
            onNext={() =>
              setCycleIndex((i) => Math.min(snapshots.length - 1, i + 1))
            }
            onJump={setCycleIndex}
          />
        </aside>

        <section className="workspace">
          <SimulationTables snapshot={current} mode={mode} />
        </section>
      </main>
    </div>
    </div>
  );
}

export default App;
