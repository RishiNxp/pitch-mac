import {useId, useState} from 'react';
import type {Sketch,BeltGeometryResult} from '../model';
import type {SketchAction} from '../state';

export default function FitBelt({sketch,geometry,onAction}:{geometry:BeltGeometryResult;sketch:Sketch;onAction:(action:SketchAction)=>void}) {
  const [draft,edit]=useState<string|null>(null);
  const fieldId = useId();
  const [tolerance,setTolerance]=useState<string|null>(null);
  const belt=sketch.transmission?.belts.find(b=>b.id===sketch.activeBeltId);
  if(!belt)return null;
  const locked=belt.lockedTeeth!==undefined;
  const measured=belt.lockedTeeth??geometry.exactTeeth;
  const lock=()=>{
    const teeth=draft===null?measured:Number(draft);
    if(teeth!==null)onAction({type:'LOCK_TEETH',id:belt.id,teeth});
    edit(null);
  };
  return <section className={'belt-lock-card '+(geometry.passesTolerance?'within':'outside')}>
    <header><label htmlFor={fieldId}>Belt teeth</label><span>{belt.id}</span></header>
    <div className="belt-lock-row"><input id={fieldId} aria-label="Belt tooth count" inputMode="decimal"
      style={{width:Math.min(10,(draft??measured?.toFixed(3)??"—").length)+0.25+"ch"}} placeholder="—" value={draft??measured?.toFixed(3)??''} onFocus={e=>e.currentTarget.select()}
      onChange={e=>edit(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();lock();e.currentTarget.blur();}if(e.key==='Escape'){edit(null);e.stopPropagation();e.currentTarget.blur();}}}/>
      <span aria-hidden="true">T</span></div>
    <footer><label className="belt-tolerance">Tooth tolerance <span>± <input aria-label="Tooth tolerance" inputMode="decimal" value={tolerance??sketch.toleranceTeeth}
      onChange={e=>setTolerance(e.target.value)} onBlur={()=>{if(tolerance?.trim() && Number.isFinite(+tolerance)&&+tolerance>=0)onAction({type:'SET_TOLERANCE',value:+tolerance});setTolerance(null);}}
      onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></span></label>
    <button type="button" onClick={()=>locked&&draft===null?onAction({type:'LOCK_TEETH',id:belt.id,teeth:null}):lock()}>{locked&&draft===null?'Unlock':'Lock'}</button></footer>
  </section>;
}
