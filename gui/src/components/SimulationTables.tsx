import type { CycleSnapshot, SimMode } from '../sim/types';
import { cell } from '../sim/types';

interface Props {
  snapshot: CycleSnapshot | null;
  mode: SimMode;
}

export function SimulationTables({ snapshot, mode }: Props) {
  if (!snapshot) {
    return (
      <div className="panel empty-state">
        <p>Run the simulation to inspect cycle-by-cycle tables.</p>
      </div>
    );
  }

  const regs = Object.entries(snapshot.registerStatus);

  return (
    <div className="tables-stack">
      <div className="panel">
        <div className="panel-head">
          <h2>Instruction Status</h2>
          <span className="badge">Cycle {snapshot.clock}</span>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Inst</th>
                <th>Op</th>
                <th>Dest</th>
                <th>Src1</th>
                <th>Src2</th>
                <th>Issue</th>
                {mode === 'scoreboard' && <th>Read Op</th>}
                <th>Ex Start</th>
                <th>Ex End</th>
                <th>{mode === 'tomasulo' ? 'CDB / WB' : 'WB'}</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.instructions.map((inst) => (
                <tr
                  key={inst.label}
                  className={
                    inst.writeBack === snapshot.clock
                      ? 'row-active'
                      : inst.issue === snapshot.clock
                        ? 'row-issue'
                        : undefined
                  }
                >
                  <td>{inst.label}</td>
                  <td>{inst.op}</td>
                  <td>{cell(inst.dest)}</td>
                  <td>{cell(inst.src1)}</td>
                  <td>{cell(inst.src2)}</td>
                  <td>{cell(inst.issue)}</td>
                  {mode === 'scoreboard' && <td>{cell(inst.readOperands)}</td>}
                  <td>{cell(inst.executeStart)}</td>
                  <td>{cell(inst.executeEnd)}</td>
                  <td>{cell(inst.writeBack)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {mode === 'scoreboard' && snapshot.functionalUnits && (
        <div className="panel">
          <div className="panel-head">
            <h2>Functional Unit Status</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Busy</th>
                  <th>Op</th>
                  <th>Fi</th>
                  <th>Fj</th>
                  <th>Fk</th>
                  <th>Qj</th>
                  <th>Qk</th>
                  <th>Rj</th>
                  <th>Rk</th>
                  <th>Left</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.functionalUnits.map((fu) => (
                  <tr key={fu.name} className={fu.busy ? 'row-busy' : undefined}>
                    <td>{fu.name}</td>
                    <td>{fu.busy ? '1' : '0'}</td>
                    <td>{cell(fu.op)}</td>
                    <td>{cell(fu.Fi)}</td>
                    <td>{cell(fu.Fj)}</td>
                    <td>{cell(fu.Fk)}</td>
                    <td>{cell(fu.Qj)}</td>
                    <td>{cell(fu.Qk)}</td>
                    <td>{fu.Rj ? 'Yes' : 'No'}</td>
                    <td>{fu.Rk ? 'Yes' : 'No'}</td>
                    <td>{fu.busy ? fu.cyclesLeft : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'tomasulo' && snapshot.reservationStations && (
        <>
          <div className="panel cdb-panel">
            <div className="panel-head">
              <h2>Common Data Bus</h2>
            </div>
            <p className={snapshot.cdbActivity ? 'cdb-hot' : 'cdb-idle'}>
              {snapshot.cdbActivity ?? 'No broadcast this cycle'}
            </p>
          </div>
          <div className="panel">
            <div className="panel-head">
              <h2>Reservation Stations</h2>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Busy</th>
                    <th>Op</th>
                    <th>Vj</th>
                    <th>Vk</th>
                    <th>Qj</th>
                    <th>Qk</th>
                    <th>Dest</th>
                    <th>Lat Left</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.reservationStations.map((rs) => (
                    <tr key={rs.name} className={rs.busy ? 'row-busy' : undefined}>
                      <td>{rs.name}</td>
                      <td>{rs.busy ? '1' : '0'}</td>
                      <td>{cell(rs.op)}</td>
                      <td>{cell(rs.Vj)}</td>
                      <td>{cell(rs.Vk)}</td>
                      <td>{cell(rs.Qj)}</td>
                      <td>{cell(rs.Qk)}</td>
                      <td>{cell(rs.dest)}</td>
                      <td>{rs.busy ? rs.cyclesLeft : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <div className="panel">
        <div className="panel-head">
          <h2>
            {mode === 'scoreboard'
              ? 'Register Result Status'
              : 'Register Tag Status'}
          </h2>
        </div>
        {regs.length === 0 ? (
          <p className="hint">No pending register producers.</p>
        ) : (
          <div className="reg-chips">
            {regs.map(([reg, producer]) => (
              <div key={reg} className="reg-chip">
                <span className="reg-name">{reg}</span>
                <span className="reg-val">{producer}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
