import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { PhenoDB } from '../db/db';
import { createRepo } from './repo';

let n = 0;
let db: PhenoDB;
let repo: ReturnType<typeof createRepo>;
beforeEach(() => {
  db = new PhenoDB(`test-${n++}`);
  repo = createRepo(db);
});

describe('repositorio', () => {
  it('crea proyecto con campos sugeridos y plantas con IDs que no se reutilizan', async () => {
    const p = await repo.projects.create({ name: 'Tomate' }, true);
    expect((await repo.fields.list(p.id)).length).toBe(4);
    await repo.plants.add(p.id, 3);
    const [first] = await repo.plants.list(p.id);
    expect(first.code).toBe('P-01');
    await repo.plants.remove(first.id);
    await repo.plants.add(p.id, 1);
    const codes = (await repo.plants.list(p.id)).map((x) => x.code);
    expect(codes).toEqual(['P-02', 'P-03', 'P-04']);
  });

  it('serializa altas simultáneas de plantas sin repetir códigos', async () => {
    const project = await repo.projects.create({ name: 'Concurrente' }, false);
    const [firstBatch, secondBatch] = await Promise.all([
      repo.plants.add(project.id, 3),
      repo.plants.add(project.id, 2),
    ]);
    const plants = await repo.plants.list(project.id);
    expect(plants).toHaveLength(5);
    expect(new Set(plants.map((plant) => plant.seq)).size).toBe(5);
    expect(new Set([...firstBatch, ...secondBatch].map((plant) => plant.code)).size).toBe(5);
    expect(plants.map((plant) => plant.code)).toEqual(['P-01', 'P-02', 'P-03', 'P-04', 'P-05']);
  });

  it('guarda una medición por planta y periodo (upsert)', async () => {
    const p = await repo.projects.create({ name: 'X' }, true);
    const [pl] = await repo.plants.add(p.id, 1);
    const [h] = await repo.fields.list(p.id);
    const per = await repo.periods.save(p.id, { name: 'S1', startDate: '2026-01-01' });
    await repo.records.setValue(p.id, per, pl.id, h.id, 12.5);
    await repo.records.setValue(p.id, per, pl.id, h.id, 14);
    const recs = await repo.records.byPeriod(per);
    expect(recs).toHaveLength(1);
    expect(recs[0].values[h.id]).toBe(14);
  });

  it('valida fechas del periodo', async () => {
    const p = await repo.projects.create({ name: 'X' }, false);
    await expect(repo.periods.save(p.id, { name: 'S', startDate: '2026-02-01', endDate: '2026-01-01' })).rejects.toThrow(/fin/);
  });

  it('elimina un proyecto en cascada sin tocar otros', async () => {
    const a = await repo.projects.create({ name: 'A' }, true);
    const b = await repo.projects.create({ name: 'B' }, true);
    for (const p of [a, b]) {
      const [pl] = await repo.plants.add(p.id, 1);
      const per = await repo.periods.save(p.id, { name: 'S1', startDate: '2026-01-01' });
      const [f] = await repo.fields.list(p.id);
      await repo.records.setValue(p.id, per, pl.id, f.id, 1);
    }
    await repo.projects.remove(a.id);
    expect(await repo.plants.list(a.id)).toHaveLength(0);
    expect(await repo.records.byProject(a.id)).toHaveLength(0);
    expect(await repo.plants.list(b.id)).toHaveLength(1);
    expect(await repo.records.byProject(b.id)).toHaveLength(1);
  });

  it('crea y restaura una copia completa reemplazando los datos actuales', async () => {
    const original = await repo.projects.create({ name: 'Proyecto original' }, true);
    const [plant] = await repo.plants.add(original.id, 1);
    const [field] = await repo.fields.list(original.id);
    const period = await repo.periods.save(original.id, { name: 'Semana 1', startDate: '2026-01-01' });
    await repo.records.setValue(original.id, period, plant.id, field.id, 12.5);
    await db.photos.add({
      id: 'photo-1',
      projectId: original.id,
      periodId: period,
      blob: new Blob(['original'], { type: 'image/jpeg' }),
      thumb: new Blob(['thumb'], { type: 'image/jpeg' }),
      width: 800,
      height: 600,
      takenAt: '2026-01-01',
      isCover: true,
      order: 0,
    });
    await repo.settings.set('currentProjectId', original.id);

    const snapshot = await repo.backup.snapshot();
    await repo.projects.create({ name: 'Proyecto que debe desaparecer' }, false);
    await repo.settings.set('currentProjectId', 'otro');

    await repo.backup.replace(snapshot);

    expect((await repo.projects.list()).map((project) => project.name)).toEqual(['Proyecto original']);
    expect(await repo.records.byProject(original.id)).toHaveLength(1);
    expect(await repo.photos.byProject(original.id)).toHaveLength(1);
    expect(await repo.settings.get('currentProjectId')).toBe(original.id);
  });
});
