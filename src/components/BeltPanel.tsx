
import type { BeltGeometryResult, Sketch } from '../model';
import type { SketchAction } from '../state';

type BeltPanelProps = { sketch: Sketch; geometry: BeltGeometryResult; onAction: (action: SketchAction) => void };

export default function BeltPanel({ sketch, geometry, onAction }: BeltPanelProps) {
  const hasBelts = (sketch.transmission?.belts.length ?? 0) > 0;
  const hasActiveBelt = sketch.activeBeltId != null;
  const emptyHint = sketch.pulleys.length < 2
    ? 'Add at least two pulleys to calculate a belt length.'
    : !hasActiveBelt
      ? 'Select a belt or start another belt to edit its route.'
    : sketch.route.length === 0
      ? 'Choose Create belt, select pulleys in belt order, then select the first pulley again to finish.'
      : sketch.route.length === 1
        ? `Select one more pulley, then select ${sketch.route[0]} again to close the route.`
        : sketch.route.length < 3
          ? `Select the remaining pulleys in order, then select ${sketch.route[0]} again to close the route.`
      : geometry.diagnostic ?? 'Check the route and pulley positions, then try closing the belt again.';

  return <section className="belt-panel panel-section" aria-label="Belt calculation">
    <div className="panel-section-heading"><span className="panel-section-title">Belt size</span></div>
    {sketch.transmission && hasBelts && <div className="stage-controls" aria-label="Belt stages">
      <button type="button" aria-pressed={!hasActiveBelt}
        className="topbar-action" onClick={() => onAction({ type: 'SET_ACTIVE_BELT', id: null })}>No belt</button>
      {sketch.transmission.belts.map((belt, index) => <button key={belt.id} type="button" aria-pressed={sketch.activeBeltId === belt.id}
        className="topbar-action" onClick={() => onAction({ type: 'SET_ACTIVE_BELT', id: belt.id })}>Belt {index + 1} · {belt.profile}</button>)}
      <button type="button" className="topbar-action" onClick={() => onAction({ type: 'ADD_BELT_STAGE', id: `B${sketch.transmission!.belts.length + 1}` })}>Start another belt</button>
    </div>}
    {hasActiveBelt && <label className="property-field profile-field">
      <span>Belt profile</span>
      <select value={sketch.profile} onChange={(event) => onAction({ type: 'SET_BELT_PROFILE', profile: event.target.value as Sketch['profile'] })}>
        <option value="GT2">GT2 · 2 mm pitch</option>
        <option value="GT2 3mm">GT2 · 3 mm pitch</option>
        <option value="GT3">GT3 · 3 mm pitch</option>
        <option value="HTD 5M">HTD 5M · 5 mm pitch</option>
      </select>
    </label>}

    {!(geometry.valid && hasActiveBelt) && <div className="calculation-empty" role="status">
      <b>{sketch.pulleys.length < 2 ? 'No belt yet' : !hasActiveBelt ? 'No belt selected' : sketch.route.length < 3 ? 'Create a belt route' : 'Belt path unavailable'}</b>
      <p>{emptyHint}</p>
    </div>}



  </section>;
}
