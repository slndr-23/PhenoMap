import { describe, expect, it } from 'vitest';
import { comparePeriods, fieldMean, growthSeries, mean } from './stats';
import type { MeasurementField, Period, PlantRecord } from './types';

const rec = (periodId: string, plantId: string, values: PlantRecord['values']): PlantRecord => ({
  id: `${periodId}-${plantId}`,
  projectId: 'p',
  periodId,
  plantId,
  values,
  updatedAt: 0,
});
const field: MeasurementField = { id: 'h', projectId: 'p', name: 'Altura', unit: 'cm', type: 'number', decimals: 1, order: 0, enabled: true };
const periods: Period[] = [
  { id: 'a', projectId: 'p', name: 'S1', startDate: '2026-01-01' },
  { id: 'b', projectId: 'p', name: 'S2', startDate: '2026-01-08' },
];

describe('stats', () => {
  it('promedia solo valores numéricos y cuenta n', () => {
    expect(mean([10, null, 20, undefined, 'x'])).toEqual({ mean: 15, n: 2 });
  });
  it('sin datos devuelve null, no un valor inventado', () => {
    expect(mean([null, null])).toEqual({ mean: null, n: 0 });
  });
  it('promedia por periodo', () => {
    const r = [rec('a', '1', { h: 10 }), rec('a', '2', { h: 20 }), rec('b', '1', { h: 30 })];
    expect(fieldMean(r, 'a', 'h').mean).toBe(15);
    expect(fieldMean(r, 'b', 'h')).toEqual({ mean: 30, n: 1 });
  });
  it('compara periodos con diferencia y porcentaje', () => {
    const r = [rec('a', '1', { h: 10 }), rec('b', '1', { h: 15 })];
    const [c] = comparePeriods(r, [field], 'a', 'b');
    expect(c.diff).toBe(5);
    expect(c.pct).toBe(50);
  });
  it('calcula crecimiento respecto al periodo anterior con dato', () => {
    const r = [rec('a', '1', { h: 10 }), rec('b', '1', { h: 14 })];
    const g = growthSeries(periods, r, 'h');
    expect(g.map((x) => x.delta)).toEqual([null, 4]);
  });
});
