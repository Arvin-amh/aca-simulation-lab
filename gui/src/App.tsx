import { useMemo, useState } from 'react';
import { ModeSelector } from './components/ModeSelector';
import { PresetSelector } from './components/PresetSelector';
import { InstructionEditor } from './components/InstructionEditor';
import { HardwareConfigPanel } from './components/HardwareConfigPanel';
import { CycleControls } from './components/CycleControls';
import { SimulationTables } from './components/SimulationTables';
import {
  DEFAULT_HARDWARE,
  DEFAULT_SCHEDULING_PRESET_ID,
  runScoreboard,
  runTomasulo,
  SCHEDULING_PRESETS,
  type CycleSnapshot,
  type HardwareConfig,
  type ProgramInstruction,
  type SimMode,
} from './sim';
import './App.css';

function App() {
  const [mode, setMode] = useState<SimMode>('scoreboard');
  const [presetId, setPresetId] = useState(DEFAULT_SCHEDULING_PRESET_ID);
  const [program, setProgram] = useState<ProgramInstruction[]>(
    SCHEDULING_PRESETS[0].program,
  );
  const [hardware, setHardware] = useState<HardwareConfig>(
    SCHEDULING_PRESETS[0].hardware ?? DEFAULT_HARDWARE,
  );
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

  const choosePreset = (nextId: string) => {
    if (nextId === 'custom') return;
    const preset = SCHEDULING_PRESETS.find((item) => item.id === nextId);
    if (!preset) return;
    setPresetId(nextId);
    setProgram(preset.program.map((inst) => ({ ...inst })));
    setHardware(preset.hardware ?? DEFAULT_HARDWARE);
    reset();
  };

  const updateProgram = (next: ProgramInstruction[]) => {
    setPresetId('custom');
    setProgram(next);
  };

  const updateHardware = (next: HardwareConfig) => {
    setPresetId('custom');
    setHardware(next);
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
          <PresetSelector
            presetId={presetId}
            onChange={choosePreset}
            disabled={locked}
          />
          <HardwareConfigPanel
            hardware={hardware}
            onChange={updateHardware}
            disabled={locked}
          />
          <InstructionEditor
            program={program}
            onChange={updateProgram}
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
