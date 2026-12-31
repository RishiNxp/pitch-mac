import {it,expect} from 'vitest';
import {createDemoSketch} from './demo';
import {fitLength} from './fitLength';
import {calculateBeltGeometry} from './geometry';
import {reduceSketch} from './state';

function layout(){
  const s=createDemoSketch();
  s.pulleys=s.pulleys.slice(0,2);
  s.route=['P1','P2','P1'];
  s.transmission!.belts[0]!.route=s.route;
  return s;
}
it('fits a custom length with unequal pulleys and restores the previous design on undo',()=>{
  const s=layout();
  const fit=fitLength(s,s.pulleys[0]!,s.pulleys[1]!,350,'');
  expect(fit).toBeTruthy();
  const after=reduceSketch({present:s,past:[],future:[],activeEdit:null},fit!.action);
  expect(calculateBeltGeometry(after.present).lengthMm).toBeCloseTo(350,5);
  expect(after.present.pulleys[0]).toEqual(s.pulleys[0]);
  expect(reduceSketch(after,{type:'UNDO'}).present).toEqual(s);
});
it('rejects a too-short belt and a constrained center distance',()=>{
  const s=layout();
  expect(fitLength(s,s.pulleys[0]!,s.pulleys[1]!,10,'')).toBeNull();
  s.dimensions=[{id:'D1',fromId:'P1',toId:'P2',kind:'aligned',valueMm:120,offsetMm:12}];
  expect(fitLength(s,s.pulleys[0]!,s.pulleys[1]!,350,'')).toBeNull();
});
it('locks teeth, releases a conflicting dimension, preserves length on drag, and unlocks',()=>{
  const s=layout();
  s.dimensions=[{id:'D1',fromId:'P1',toId:'P2',kind:'aligned',valueMm:120,offsetMm:12}];
  const locked=reduceSketch({present:s,past:[],future:[],activeEdit:null},{type:'LOCK_TEETH',id:'B1',teeth:175});
  expect(locked.present.dimensions).toHaveLength(0);
  expect(calculateBeltGeometry(locked.present).exactTeeth).toBeCloseTo(175,5);
  const moved=reduceSketch(locked,{type:'MOVE_OBJECT',id:'P2',x:0,y:150});
  expect(moved.present.pulleys[1]!.y).toBeGreaterThan(0);
  expect(calculateBeltGeometry(moved.present).exactTeeth).toBeCloseTo(175,5);
  const impossible=reduceSketch(moved,{type:'LOCK_TEETH',id:'B1',teeth:1});
  expect(impossible.present).toEqual(moved.present);
  const unlocked=reduceSketch(moved,{type:'LOCK_TEETH',id:'B1',teeth:null});
  expect(unlocked.present.transmission!.belts[0]!.lockedTeeth).toBeUndefined();
});
