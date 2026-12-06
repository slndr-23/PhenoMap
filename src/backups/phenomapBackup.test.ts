import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { PhenoDB } from '../db/db';
import { createRepo } from '../repositories/repo';
import { createBackupArchive, prepareBackup, selectProjectSnapshot } from './phenomapBackup';

describe('copia de seguridad .phenomap', () => {
  it('exporta e importa proyectos, mediciones, ajustes y fotografías', async () => {
    const sourceDb = new PhenoDB('backup-source');
    const sourceRepo = createRepo(sourceDb);
    const project = await sourceRepo.projects.create({ name: 'Frijol' }, true);
    const [plant] = await sourceRepo.plants.add(project.id, 1);
    const [field] = await sourceRepo.fields.list(project.id);
    const period = await sourceRepo.periods.save(project.id, { name: 'Semana 1', startDate: '2026-11-01' });
    await sourceRepo.records.setValue(project.id, period, plant.id, field.id, 18.5);
    await sourceDb.photos.add({
      id: 'photo-backup',
      projectId: project.id,
      periodId: period,
      blob: new Blob(['imagen-original'], { type: 'image/jpeg' }),
      thumb: new Blob(['miniatura'], { type: 'image/jpeg' }),
      width: 1200,
      height: 900,
      takenAt: '2026-11-01',
      caption: 'Planta de referencia',
      isCover: true,
      order: 0,
    });
    await sourceRepo.settings.set('currentProjectId', project.id);

    const archive = await createBackupArchive(await sourceRepo.backup.snapshot(), '2026-11-17T05:00:00.000Z');
    expect(archive.summary).toMatchObject({ projects: 1, plants: 1, periods: 1, records: 1, photos: 1 });

    const targetDb = new PhenoDB('backup-target');
    const targetRepo = createRepo(targetDb);
    await targetRepo.projects.create({ name: 'Debe desaparecer' }, false);

    const prepared = await prepareBackup(new File([archive.blob], 'copia.phenomap'), targetRepo);
    expect(prepared.summary.photos).toBe(1);
    await prepared.restore();

    expect((await targetRepo.projects.list()).map((item) => item.name)).toEqual(['Frijol']);
    expect(await targetRepo.records.byProject(project.id)).toHaveLength(1);
    expect(await targetRepo.settings.get('currentProjectId')).toBe(project.id);
    expect(typeof (await targetRepo.settings.get('lastBackupImportAt'))).toBe('number');
    const [photo] = await targetRepo.photos.byProject(project.id);
    expect(photo.caption).toBe('Planta de referencia');
    expect(photo.blob.type).toBe('image/jpeg');
    expect(await photo.blob.text()).toBe('imagen-original');
    expect(await photo.thumb.text()).toBe('miniatura');
  });

  it('conserva los nombres y cantidades de todos los proyectos', async () => {
    const sourceRepo = createRepo(new PhenoDB('backup-multiple-source'));
    const emptyProject = await sourceRepo.projects.create({ name: 'Proyecto #2', species: 'Frijol', location: 'Panamá' }, true);
    const plantation = await sourceRepo.projects.create({ name: 'Plantación #1', species: 'Frijoles', location: 'Guatemala' }, true);
    const plants = await sourceRepo.plants.add(plantation.id, 5);
    const [field] = await sourceRepo.fields.list(plantation.id);
    const period = await sourceRepo.periods.save(plantation.id, { name: 'Semana 1', startDate: '2026-11-09' });
    for (let index = 0; index < plants.length; index++) {
      await sourceRepo.records.setValue(plantation.id, period, plants[index].id, field.id, 10 + index);
    }

    const archive = await createBackupArchive(await sourceRepo.backup.snapshot(), '2026-11-17T06:00:00.000Z');
    expect(archive.summary.projectDetails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: emptyProject.id, name: 'Proyecto #2', plants: 0, records: 0 }),
        expect.objectContaining({ id: plantation.id, name: 'Plantación #1', plants: 5, periods: 1, records: 5 }),
      ]),
    );

    const targetRepo = createRepo(new PhenoDB('backup-multiple-target'));
    const prepared = await prepareBackup(new File([archive.blob], 'dos-proyectos.phenomap'), targetRepo);
    await prepared.restore();

    expect((await targetRepo.projects.list()).map((project) => project.name).sort()).toEqual(['Plantación #1', 'Proyecto #2']);
    expect(await targetRepo.plants.list(emptyProject.id)).toHaveLength(0);
    expect(await targetRepo.plants.list(plantation.id)).toHaveLength(5);
    expect(await targetRepo.records.byProject(plantation.id)).toHaveLength(5);
  });

  it('exporta únicamente los proyectos seleccionados sin mezclar sus datos', async () => {
    const sourceRepo = createRepo(new PhenoDB('backup-selection-source'));
    const excluded = await sourceRepo.projects.create({ name: 'No exportar' }, true);
    await sourceRepo.plants.add(excluded.id, 3);
    const selected = await sourceRepo.projects.create({ name: 'Exportar este proyecto' }, true);
    await sourceRepo.plants.add(selected.id, 2);

    const snapshot = selectProjectSnapshot(await sourceRepo.backup.snapshot(), [selected.id]);
    const archive = await createBackupArchive(snapshot, '2026-11-17T07:00:00.000Z');

    expect(archive.summary).toMatchObject({ projects: 1, plants: 2 });
    expect(archive.summary.projectDetails.map((project) => project.name)).toEqual(['Exportar este proyecto']);
    expect(snapshot.fields.every((field) => field.projectId === selected.id)).toBe(true);
    expect(snapshot.plants.every((plant) => plant.projectId === selected.id)).toBe(true);
    expect(snapshot.projects.some((project) => project.id === excluded.id)).toBe(false);
  });
});
