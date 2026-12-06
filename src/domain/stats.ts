import type { MeasurementField, Period, PlantRecord } from './types';

export interface Mean {
  mean: number | null;
  n: number;
}

/** Promedio de los valores numéricos registrados. Los vacíos no cuentan ni se inventan. */
export function mean(values: unknown[]): Mean {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return { mean: null, n: 0 };
  return { mean: nums.reduce((a, b) => a + b, 0) / nums.length, n: nums.length };
}

export function fieldMean(records: PlantRecord[], periodId: string, fieldId: string): Mean {
  return mean(records.filter((r) => r.periodId === periodId).map((r) => r.values[fieldId]));
}

export const sortPeriods = (periods: Period[]) =>
  [...periods].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name));

export const numericFields = (fields: MeasurementField[]) =>
  fields.filter((f) => f.enabled && f.type === 'number').sort((a, b) => a.order - b.order);

export interface Comparison {
  fieldId: string;
  a: Mean;
  b: Mean;
  diff: number | null;
  pct: number | null;
}

export function comparePeriods(
  records: PlantRecord[],
  fields: MeasurementField[],
  periodA: string,
  periodB: string,
): Comparison[] {
  return numericFields(fields).map((f) => {
    const a = fieldMean(records, periodA, f.id);
    const b = fieldMean(records, periodB, f.id);
    const diff = a.mean !== null && b.mean !== null ? b.mean - a.mean : null;
    const pct = diff !== null && a.mean !== null && a.mean !== 0 ? (diff / a.mean) * 100 : null;
    return { fieldId: f.id, a, b, diff, pct };
  });
}

/** Cambio de cada periodo respecto al anterior que tenga dato. */
export function growthSeries(periods: Period[], records: PlantRecord[], fieldId: string) {
  let prev: number | null = null;
  return sortPeriods(periods).map((p) => {
    const m = fieldMean(records, p.id, fieldId).mean;
    const delta = m !== null && prev !== null ? m - prev : null;
    if (m !== null) prev = m;
    return { period: p, mean: m, delta };
  });
}
