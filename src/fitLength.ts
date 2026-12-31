import { calculateBeltGeometry } from './geometry';
import { reduceSketch, type SketchAction } from './state';
import { sketchForBeltStage } from './transmission';
import type { Sketch, Pulley } from './model';

// Search along the original line of centers. Each trial runs the normal axle,
// gear and dimension solver on an isolated history. Only Apply edits the sketch.
export function fitLength(sketch: Sketch, fixed: Pulley, moving: Pulley, target: number, sku: string, move?: (action: Extract<SketchAction,{type:"FIT_BELT"}>)=>Sketch|null) {
  const beltId = sketch.activeBeltId;
  const start = Math.hypot(moving.x-fixed.x, moving.y-fixed.y);
  if (!beltId || !start || !Number.isFinite(target) || target <= 0 || moving.isOrigin) return null;
  function trial(distance: number) {
    const action: SketchAction = {type:'FIT_BELT', beltId:beltId!, sku, id:moving.id,
      x:fixed.x+(moving.x-fixed.x)*distance/start, y:fixed.y+(moving.y-fixed.y)*distance/start};
    const next=move ? move(action) : reduceSketch({present:sketch,past:[],future:[],activeEdit:null},action).present;
    if (!next) return null;
    const anchor=next.pulleys.find(p=>p.id===fixed.id)!;
    const output=next.pulleys.find(p=>p.id===moving.id)!;
    if (Math.hypot(anchor.x-fixed.x,anchor.y-fixed.y)>1e-6 || Math.hypot(output.x-action.x,output.y-action.y)>1e-6) return null;
    const length=calculateBeltGeometry(move ? sketchForBeltStage(next,next.transmission!.belts.find(b=>b.id===beltId)!) : next).lengthMm;
    return length===null ? null : {action,next,distance,error:length-target};
  }
  const initial=trial(start);
  if (!initial) return null;
  const candidates=[initial];
  for (const direction of [-1,1]) {
    let previous=initial;
    let step=Math.max(.001,Math.min(start/20,Math.abs(initial.error)/4));
    for(let i=0;i<64;i++,step*=1.5) {
      let distance=start+direction*step;
      if (distance<=0) distance=0.000001;
      let sample=trial(distance);
      if(!sample) {
        // The requested solution may lie just before a collision.
        let good=previous.distance,bad=distance;
        for(let j=0;j<32;j++){const mid=(good+bad)/2;const edge=trial(mid);if(edge){good=mid;sample=edge;}else bad=mid;}
        if(!sample || sample.error*previous.error>0) break;
      }
      if(previous.error*sample.error<=0) {
        let lo=previous,hi=sample;
        for(let j=0;j<48;j++){const mid=trial((lo.distance+hi.distance)/2);if(!mid)break;if(mid.error*lo.error<=0)hi=mid;else lo=mid;}
        candidates.push(lo,hi);break;
      }
      previous=sample;
      if(distance<=0.000001 || distance>start+target*2)break;
    }
  }
  for(const hit of candidates.filter(c=>Math.abs(c.error)<1e-5).sort((a,b)=>Math.abs(a.distance-start)-Math.abs(b.distance-start))) {
    const affected=(sketch.transmission?.belts??[]).some(b=>{
      if(b.id===beltId || b.route.length<3 || b.route[0]!==b.route.at(-1))return false;
      const before=calculateBeltGeometry(sketchForBeltStage(sketch,b)).lengthMm;
      const after=calculateBeltGeometry(sketchForBeltStage(hit.next,b)).lengthMm;
      return before!==null && (after===null || Math.abs(after-before)>1e-5);
    });
    if(!affected)return {action:hit.action,shift:hit.distance-start};
  }
  return null;
}
