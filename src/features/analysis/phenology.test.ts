import { describe, expect, it } from 'vitest';
import type { MeasurementField, PlantRecord } from '../../domain/types';
import { findPhenologyFields, getTreatment, isJalapeno, preparePhenologyFeatures, studyWeek } from './phenologyInputs';
import { predictPhenology } from './phenologyModel';

const fields: MeasurementField[] = [
  { id: 'cover', name: 'Color del sarán', type: 'text' },
  { id: 'leaves', name: 'Número de hojas', type: 'number' },
  { id: 'height', name: 'Altura', unit: 'cm', type: 'number' },
  { id: 'stem', name: 'Diámetro del tallo', unit: 'mm', type: 'number' },
  { id: 'count', name: 'Número de plantas', unit: 'plantas', type: 'number' },
].map((field, order) => ({ ...field, projectId: 'study', enabled: true, order, decimals: 2 } as MeasurementField));

function record(id: number, values: PlantRecord['values']): PlantRecord {
  return { id: `record-${id}`, projectId: 'study', periodId: 'period', plantId: `plant-${id}`, updatedAt: 0, values };
}

describe('phenology model inputs', () => {
  const aggregate = record(1, { cover: 'Sin sarán', count: 8, leaves: 10, height: 12, stem: 3 });

  it('recognizes the crop, treatment and explicit week labels without guessing a flexible period', () => {
    expect(isJalapeno('Chile jalapeño híbrido Mixteco')).toBe(true);
    expect(isJalapeno('Frijol')).toBe(false);
    expect(studyWeek('SEM-6')).toBe(6);
    expect(studyWeek('Semana 13 · fin del ensayo')).toBe(13);
    expect(studyWeek('Quincena 1')).toBeUndefined();
    expect(getTreatment('Malla roja')).toBe('rojo');
    expect(getTreatment('Malla negra')).toBeUndefined();
  });

  it('uses the measured sample size in an imported treatment average and encodes Sin sarán', () => {
    const setup = findPhenologyFields(fields);
    if ('error' in setup) throw new Error(setup.error);

    expect(preparePhenologyFeatures([aggregate], setup.fields, 4, 'sin_saran')).toEqual({
      features: [4, 8, 10, 12, 3, 0, 0, 1, 0],
    });
    expect(preparePhenologyFeatures([aggregate], setup.fields, 11, 'sin_saran')).toHaveProperty('error');
    expect(preparePhenologyFeatures([aggregate], setup.fields, 4, 'rojo')).toHaveProperty('error');
    expect(preparePhenologyFeatures([aggregate, record(2, aggregate.values)], setup.fields, 4, 'sin_saran')).toHaveProperty('error');
  });

  it('averages complete plant records within just the selected treatment', () => {
    const setup = findPhenologyFields(fields.filter((field) => field.id !== 'count'));
    if ('error' in setup) throw new Error(setup.error);
    const plants = Array.from({ length: 5 }, (_, i) => record(i, { cover: 'Azul', leaves: 6 + i, height: 12 + i, stem: 3 }));
    plants.push(record(6, { cover: 'Rojo', leaves: 35, height: 25, stem: 5 }));

    expect(preparePhenologyFeatures(plants, setup.fields, 4, 'azul')).toEqual({ features: [4, 5, 8, 14, 3, 1, 0, 0, 0] });
    plants[0].values.height = null;
    expect(preparePhenologyFeatures(plants, setup.fields, 4, 'azul')).toHaveProperty('error', expect.stringContaining('Altura'));
    plants[0].values.height = 200;
    expect(preparePhenologyFeatures(plants, setup.fields, 4, 'azul')).toHaveProperty('error', expect.stringContaining('intervalo'));
  });

  it('requires matching units and a single enabled field for each input', () => {
    const wrongUnit = fields.map((field) => field.id === 'height' ? { ...field, unit: 'mm' } : field);
    expect(findPhenologyFields(wrongUnit)).toHaveProperty('error', expect.stringContaining('Altura (cm)'));
    expect(findPhenologyFields([...fields, { ...fields[0], id: 'duplicate' }])).toHaveProperty('error', expect.stringContaining('Color del sarán'));
  });
});

it('evaluates the exported forest on-device using the original class names', () => {
  const prediction = predictPhenology([1, 8, 4, 9, 2.3, 1, 0, 0, 0]);
  expect(prediction.stage).toBe('Establecimiento');
  expect(prediction.probabilities.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  expect(predictPhenology([6, 8, 13, 16, 3.7, 0, 1, 0, 0]).stage).toBe('Crecimiento vegetativo');
});
