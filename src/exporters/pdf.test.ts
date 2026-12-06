import { describe, expect, it, vi } from 'vitest';
import type { Bundle } from '../domain/types';

const { downloadBlob } = vi.hoisted(() => ({ downloadBlob: vi.fn() }));

vi.mock('../lib/download', async () => {
  const actual = await vi.importActual<typeof import('../lib/download')>('../lib/download');
  return { ...actual, downloadBlob };
});

import { exportPdf } from './pdf';

const bundle: Bundle = {
  project: {
    id: 'project-1',
    name: 'Proyecto PDF',
    description: 'Proyecto para comprobar la generación del informe.',
    species: 'Frijol',
    location: 'Guatemala',
    plantCounter: 1,
    createdAt: 0,
    updatedAt: 0,
  },
  fields: [
    { id: 'height', projectId: 'project-1', name: 'Altura', unit: 'cm', type: 'number', decimals: 2, order: 0, enabled: true },
  ],
  plants: [{ id: 'plant-1', projectId: 'project-1', seq: 1, code: 'P-01', status: 'active', createdAt: 0 }],
  periods: [{ id: 'period-1', projectId: 'project-1', name: 'Semana 1', startDate: '2026-08-20' }],
  records: [
    {
      id: 'record-1',
      projectId: 'project-1',
      periodId: 'period-1',
      plantId: 'plant-1',
      values: { height: 12.5 },
      updatedAt: 0,
    },
  ],
  photos: [],
};

describe('exportador PDF', () => {
  it('genera un PDF válido con la versión segura de jsPDF', async () => {
    await exportPdf(bundle);

    expect(downloadBlob).toHaveBeenCalledOnce();
    const [blob, filename] = downloadBlob.mock.calls[0] as [Blob, string];
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(1000);
    expect(filename).toBe('phenomap-proyecto-pdf.pdf');
  }, 15_000);
});
