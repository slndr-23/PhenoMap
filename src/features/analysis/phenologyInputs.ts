import type { MeasurementField, PlantRecord } from '../../domain/types';

export const TREATMENTS = {
  azul: 'Sarán azul',
  rojo: 'Sarán rojo',
  sin_saran: 'Sin sarán',
  verde: 'Sarán verde',
} as const;

export type Treatment = keyof typeof TREATMENTS;
export type PhenologyFeatures = [number, number, number, number, number, number, number, number, number];

interface PhenologyFields {
  treatment: MeasurementField;
  leaves: MeasurementField;
  height: MeasurementField;
  diameter: MeasurementField;
  plantCount?: MeasurementField;
}

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const isJalapeno = (species?: string) => /\bjalapenos?\b/.test(normalize(species ?? ''));

export function studyWeek(name: string): number | undefined {
  const match = normalize(name).match(/^(?:sem|semana)\s*(\d+)\b/);
  return match ? Number(match[1]) : undefined;
}

export function getTreatment(value: unknown): Treatment | undefined {
  if (typeof value !== 'string') return undefined;
  const name = normalize(value).replace(/^(?:malla|saran)(?: de)? /, '');
  switch (name) {
    case 'azul': return 'azul';
    case 'roja':
    case 'rojo': return 'rojo';
    case 'sin saran': return 'sin_saran';
    case 'verde': return 'verde';
    default: return undefined;
  }
}

export function findPhenologyFields(fields: MeasurementField[]): { fields: PhenologyFields } | { error: string } {
  const matching = (names: string[]) => fields.filter((f) => f.enabled && names.includes(normalize(f.name)));
  const unique = (names: string[], type: MeasurementField['type'], unit?: string) => {
    const [field, ...others] = matching(names);
    if (field?.type === type && others.length === 0 && (!unit || normalize(field.unit ?? '') === unit)) return field;
    return undefined;
  };

  const treatment = unique(['color del saran', 'color saran', 'color de la malla'], 'text');
  const leaves = unique(['hojas', 'numero de hojas', 'cantidad de hojas'], 'number');
  const height = unique(['altura', 'altura cm', 'altura de la planta'], 'number', 'cm');
  const diameter = unique(['diametro del tallo', 'diametro tallo', 'diametro del tallo mm', 'diametro tallo mm'], 'number', 'mm');
  const countNames = ['numero de plantas', 'no plantas', 'cantidad de plantas'];
  const plantCount = unique(countNames, 'number');
  if (!treatment || !leaves || !height || !diameter || (matching(countNames).length > 0 && !plantCount)) {
    const missing = [
      !treatment && 'Color del sarán (texto)',
      !leaves && 'Hojas (número)',
      !height && 'Altura (cm)',
      !diameter && 'Diámetro del tallo (mm)',
      matching(countNames).length > 0 && !plantCount && 'Número de plantas (número)',
    ].filter(Boolean);
    return { error: `Revisa estos campos de medición y deja uno habilitado por dato: ${missing.join(', ')}.` };
  }
  return { fields: { treatment, leaves, height, diameter, plantCount } };
}

const isMeasurement = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function preparePhenologyFeatures(
  records: PlantRecord[],
  fields: PhenologyFields,
  week: number,
  treatment: Treatment,
): { features: PhenologyFeatures } | { error: string } {
  if (!Number.isInteger(week) || week < 1 || week > 10) {
    return { error: 'Indica una semana del ensayo entre 1 y 10.' };
  }

  const group = records.filter((record) => getTreatment(record.values[fields.treatment.id]) === treatment);
  if (group.length === 0) return { error: 'No hay mediciones con ese color de sarán en este periodo.' };
  if (fields.plantCount && group.length !== 1) {
    return { error: 'Con el campo Número de plantas, usa un solo registro de promedios por periodo y tratamiento.' };
  }

  const plantCount = fields.plantCount ? group[0].values[fields.plantCount.id] : group.length;
  if (typeof plantCount !== 'number' || !Number.isInteger(plantCount) || plantCount < 5 || plantCount > 8) {
    return { error: 'El modelo admite grupos de 5 a 8 plantas medidas.' };
  }

  const measurements = [
    { field: fields.leaves, min: 3.25, max: 45.88, label: 'Hojas' },
    { field: fields.height, min: 8.51, max: 27.88, label: 'Altura (cm)' },
    { field: fields.diameter, min: 2.22, max: 5.4, label: 'Diámetro del tallo (mm)' },
  ];
  const averages: number[] = [];
  for (const { field, min, max, label } of measurements) {
    const values = group.map((record) => record.values[field.id]);
    if (!values.every(isMeasurement)) return { error: `Completa o corrige ${label} en los registros del tratamiento.` };
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    if (Math.fround(average) < Math.fround(min) || Math.fround(average) > Math.fround(max)) {
      return { error: `${label} queda fuera del intervalo del ensayo (${min.toLocaleString('es')}–${max.toLocaleString('es')}).` };
    }
    averages.push(average);
  }

  const [leaves, height, diameter] = averages;
  return {
    features: [week, plantCount, leaves, height, diameter, Number(treatment === 'azul'), Number(treatment === 'rojo'), Number(treatment === 'sin_saran'), Number(treatment === 'verde')],
  };
}
