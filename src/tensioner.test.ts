import { describe, expect, it } from 'vitest';
import { createDemoSketch } from './demo';
import { calculateBeltGeometry } from './geometry';
import { createTensionerOnSpan, findBeltSpan } from './tensioner';
import { reduceSketch } from './state';
import { worldToScreen } from './viewport';
import type { Idler, LineSegment, Point, Sketch } from './model';

function insert(sketch: Sketch, span: LineSegment, id = 'T1') {
  const click = { x: (span.start.x + span.end.x) / 2, y: (span.start.y + span.end.y) / 2 };
  const idler = createTensionerOnSpan(sketch, span, click, id);
  expect(idler).not.toBeNull();
  return reduceSketch({ present: sketch, past: [], future: [], activeEdit: null }, {
    type: 'ADD_IDLER', idler: idler!, segment: { fromId: span.fromId, toId: span.toId },
  }).present;
}

describe('tensioner creation', () => {
  it('hit tests the same span with a generous screen target after pan and zoom', () => {
    const segments = calculateBeltGeometry(createDemoSketch()).segments;
    const span = segments.find(s => s.kind === 'line') as LineSegment;
    const size = { width: 900, height: 600 };
    for (const camera of [{ centerX: 30, centerY: -100, zoom: 0.5 }, { centerX: 80, centerY: 40, zoom: 3 }]) {
      const point = worldToScreen({ x: (span.start.x + span.end.x) / 2, y: (span.start.y + span.end.y) / 2 }, camera, size);
      expect(findBeltSpan(segments, { x: point.x, y: point.y + 7 }, camera, size)?.fromId).toBe('P1');
      expect(findBeltSpan(segments, { x: -1000, y: -1000 }, camera, size)).toBeNull();
    }
  });

  it('inserts a real smooth contact on the clicked edge and deletion restores its length', () => {
    const original = createDemoSketch();
    const before = calculateBeltGeometry(original);
    const span = before.segments.find(s => s.kind === 'line') as LineSegment;
    const added = insert(original, span);
    const geometry = calculateBeltGeometry(added);
    expect(added.route).toEqual(['P1', 'T1', 'P2', 'P3', 'P4', 'P1']);
    expect(geometry.valid).toBe(true);
    expect(geometry.lengthMm).toBeGreaterThan(before.lengthMm!);
    expect(geometry.exactTeeth).not.toBe(before.exactTeeth);
    const deleted = reduceSketch({ present: added, past: [], future: [], activeEdit: null }, { type: 'DELETE_OBJECT', id: 'T1' }).present;
    expect(deleted.route).toEqual(original.route);
    expect(calculateBeltGeometry(deleted).lengthMm).toBeCloseTo(before.lengthMm!, 9);
  });

  it('chooses a fitting default diameter for a short span instead of overlapping its pulleys', () => {
    const sketch = createDemoSketch();
    const span = calculateBeltGeometry(sketch).segments.find(s => s.kind === 'line' && s.fromId === 'P3') as LineSegment;
    const added = insert(sketch, span);
    expect(added.idlers[0]!.diameterMm).toBeLessThan(30);
    expect(calculateBeltGeometry(added).valid).toBe(true);
  });

  it('supports inside tensioning with the requested side and belt geometry', () => {
    const sketch = createDemoSketch();
    const before = calculateBeltGeometry(sketch);
    const span = before.segments.find(segment => segment.kind === 'line') as LineSegment;
    const click: Point = { x: (span.start.x + span.end.x) / 2, y: (span.start.y + span.end.y) / 2 };
    const createWithSide = createTensionerOnSpan as unknown as (
      sketch: Sketch, span: LineSegment, click: Point, id: string, side: 'outside' | 'inside',
    ) => Idler | null;
    const idler = createWithSide(sketch, span, click, 'T1', 'inside');
    expect(idler?.tensionSide).toBe('inside');
    expect(idler).not.toBeNull();
    const attached = reduceSketch({ present: sketch, past: [], future: [], activeEdit: null }, {
      type: 'ADD_IDLER', idler: idler!, segment: { fromId: span.fromId, toId: span.toId },
    }).present;
    const geometry = calculateBeltGeometry(attached);
    expect(geometry.valid).toBe(true);
    expect(geometry.lengthMm).toBeGreaterThan(before.lengthMm!);
  });

  it('keeps the closing edge identity and supports a second idler', () => {
    let sketch = createDemoSketch();
    const firstSpan = calculateBeltGeometry(sketch).segments.find(s => s.kind === 'line' && s.fromId === 'P1') as LineSegment;
    sketch = insert(sketch, firstSpan, 'T1');
    const closingSpan = calculateBeltGeometry(sketch).segments.find(s => s.kind === 'line' && s.toId === 'P1') as LineSegment;
    sketch = insert(sketch, closingSpan, 'T2');
    expect(sketch.route).toEqual(['P1', 'T1', 'P2', 'P3', 'P4', 'T2', 'P1']);
    expect(calculateBeltGeometry(sketch).valid).toBe(true);
  });
});

it('keeps the belt intact when a smaller tensioner loses contact',()=>{
  const original=createDemoSketch();
  const span=calculateBeltGeometry(original).segments.find(s=>s.kind==='line') as LineSegment;
  const attached=insert(original,span);
  const history={present:attached,past:[],future:[],activeEdit:null};
  const resize=(diameterMm:number)=>reduceSketch(history,{type:'UPDATE_IDLER',id:'T1',changes:{diameterMm}});
  expect(resize(attached.idlers[0]!.diameterMm-0.1).present.route).toContain('T1');
  const smaller=resize(1);
  expect(smaller.present.idlers[0]).toMatchObject({diameterMm:1,locked:false,beltId:null});
  expect(smaller.present.transmission!.belts[0]).toMatchObject({id:'B1',route:original.route});
  expect(calculateBeltGeometry(smaller.present).lengthMm).toBeCloseTo(calculateBeltGeometry(original).lengthMm!,8);
  expect(reduceSketch(smaller,{type:'UNDO'}).present).toEqual(attached);
});

it('restores the valid pulley loop during the drag, before releasing the tensioner',()=>{
  const original=createDemoSketch();
  const span=calculateBeltGeometry(original).segments.find(s=>s.kind==='line') as LineSegment;
  const attached=insert(original,span);
  const drag=reduceSketch({present:attached,past:[],future:[],activeEdit:null},{type:'BEGIN_DRAG',id:'T1'});
  // Overlap the first pulley so the old tensioned path cannot be drawn.
  const moved=reduceSketch(drag,{type:'MOVE_OBJECT',id:'T1',x:0,y:0});
  expect(moved.activeEdit?.id).toBe('T1');
  expect(moved.present.route).toEqual(original.route);
  expect(calculateBeltGeometry(moved.present).valid).toBe(true);
  expect(moved.present.idlers[0]).toMatchObject({beltId:null,locked:false});
  expect(reduceSketch(moved,{type:'UNDO'}).present).toEqual(attached);
});
