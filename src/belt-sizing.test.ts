import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { calculateBeltGeometry } from './geometry';
import type { BeltProfile, Sketch } from './model';

const profiles: Record<number, BeltProfile> = { 2: 'GT2', 3: 'GT2 3mm', 5: 'HTD 5M' };
const rows = readFileSync(new URL('../fixtures/belt-sizing.csv', import.meta.url), 'utf8').trim().split(/\r?\n/).slice(1);
for (const row of rows) {
  it('sizes an equal-pulley open belt: ' + row, () => {
    const [length, pitch, expected] = row.split(',').map(Number) as [number, number, number];
    const profile = profiles[pitch]!;
    // Two equal 20T pulleys contribute 20 pitches in arcs plus two centre distances.
    const distance = (length - 20 * pitch) / 2;
    const sketch: Sketch = {
      schemaVersion: 1, profile, pulleys: [0, distance].map((x, i) => ({
        id: 'P' + i, label: 'P' + i, x, y: 0, toothCount: 20, profile, isOrigin: i === 0,
      })), idlers: [], route: ['P0', 'P1', 'P0'], dimensions: [], constraints: [],
      toleranceTeeth: 0.2, availableBeltTeeth: [], view: { centerX: 0, centerY: 0, zoom: 1 },
    };
    const result = calculateBeltGeometry(sketch);
    expect(result.lengthMm).toBeCloseTo(length, 8);
    expect(result.nearestTeeth).toBe(expected);
  });
}
