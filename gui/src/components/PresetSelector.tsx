import { SCHEDULING_PRESETS } from '../sim/presets';

interface Props {
  presetId: string;
  onChange: (presetId: string) => void;
  disabled?: boolean;
}

export function PresetSelector({ presetId, onChange, disabled }: Props) {
  const selected = SCHEDULING_PRESETS.find((preset) => preset.id === presetId);

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Test Cases</h2>
      </div>
      <label className="preset-field">
        Scenario
        <select
          value={presetId}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          {SCHEDULING_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name}
            </option>
          ))}
          {presetId === 'custom' && <option value="custom">Custom program</option>}
        </select>
      </label>
      {selected && <p className="hint preset-description">{selected.description}</p>}
      {presetId === 'custom' && (
        <p className="hint preset-description">
          You edited the program or hardware manually. Pick a preset to restore a ready-made
          scenario.
        </p>
      )}
    </div>
  );
}
