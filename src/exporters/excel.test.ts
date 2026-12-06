import { describe, expect, it } from 'vitest';
import type { Bundle, PlantRecord } from '../domain/types';
import { buildExcelWorkbook } from './excel';

const records: PlantRecord[] = ['period-1', 'period-2'].flatMap((periodId) =>
  ['plant-1', 'plant-2'].map((plantId, index) => ({
    id: `${periodId}-${plantId}`,
    projectId: 'project-1',
    periodId,
    plantId,
    values: { height: null, shade: index === 0 ? 'Rojo' : 'Verde' },
    updatedAt: 0,
  })),
);

const bundle: Bundle = {
  project: {
    id: 'project-1',
    name: 'Proyecto de prueba',
    description: 'Descripción de prueba',
    species: 'Frijol',
    location: 'Guatemala',
    plantCounter: 2,
    createdAt: 0,
    updatedAt: 0,
  },
  fields: [
    { id: 'height', projectId: 'project-1', name: 'Altura', unit: 'cm', type: 'number', decimals: 2, order: 0, enabled: true },
    { id: 'shade', projectId: 'project-1', name: 'Color del sarán', type: 'text', decimals: 0, order: 1, enabled: true },
  ],
  plants: [
    { id: 'plant-1', projectId: 'project-1', seq: 1, code: 'Sarán rojo', notes: 'Una nota extensa para comprobar el espacio disponible.', status: 'active', createdAt: 0 },
    { id: 'plant-2', projectId: 'project-1', seq: 2, code: 'Sarán verde', notes: 'Otra nota extensa para comprobar el ajuste.', status: 'active', createdAt: 0 },
  ],
  periods: [
    { id: 'period-1', projectId: 'project-1', name: 'SEM-1', startDate: '2026-08-20', notes: 'Notas del primer periodo.' },
    { id: 'period-2', projectId: 'project-1', name: 'SEM-2', startDate: '2026-08-27', notes: 'Notas del segundo periodo.' },
  ],
  records,
  photos: [],
};

describe('exportador Excel', () => {
  it('separa periodos, amplía notas y centra datos compactos', async () => {
    const workbook = await buildExcelWorkbook(bundle);
    const measurements = workbook.getWorksheet('Mediciones')!;
    const averages = workbook.getWorksheet('Promedios')!;
    const plantAverages = workbook.getWorksheet('Promedios por planta')!;

    expect(measurements.getColumn(6).width).toBe(42);
    expect(measurements.getColumn(7).width).toBe(42);
    expect(measurements.getRow(2).height).toBeGreaterThanOrEqual(48);
    expect(measurements.getCell('F2').alignment).toMatchObject({ horizontal: 'left', vertical: 'top', wrapText: true });
    expect(measurements.getCell('D2').alignment?.horizontal).toBe('center');
    expect(measurements.getCell('J2').alignment?.horizontal).toBe('center');
    expect(measurements.getCell('A4').border.top).toMatchObject({ style: 'medium', color: { argb: 'FF6FA7A1' } });
    expect(measurements.getCell('I2').border.left?.style).toBe('medium');

    expect(averages.getCell('A2').alignment?.horizontal).toBe('center');
    expect(averages.getCell('D2').alignment?.horizontal).toBe('center');
    expect(averages.getCell('D2').border.left?.style).toBe('medium');

    expect(plantAverages.getColumn(3).width).toBe(42);
    expect(plantAverages.getRow(2).height).toBeGreaterThanOrEqual(48);
    expect(plantAverages.getCell('C2').alignment).toMatchObject({ horizontal: 'left', vertical: 'top', wrapText: true });
    expect(plantAverages.getCell('D2').alignment?.horizontal).toBe('center');
    expect(plantAverages.getCell('E2').border.left?.style).toBe('medium');

    const serialized = await workbook.xlsx.writeBuffer();
    expect(serialized.byteLength).toBeGreaterThan(1000);
  }, 15_000);
});
