import Dexie, { type Table } from 'dexie';
import type {
  ID,
  MeasurementField,
  Period,
  PeriodPhoto,
  Plant,
  PlantRecord,
  Project,
  Setting,
} from '../domain/types';

export class PhenoDB extends Dexie {
  projects!: Table<Project, ID>;
  fields!: Table<MeasurementField, ID>;
  plants!: Table<Plant, ID>;
  periods!: Table<Period, ID>;
  records!: Table<PlantRecord, ID>;
  photos!: Table<PeriodPhoto, ID>;
  settings!: Table<Setting, string>;

  constructor(name = 'phenomap') {
    super(name);
    this.version(1).stores({
      projects: 'id, updatedAt',
      fields: 'id, projectId',
      plants: 'id, projectId, [projectId+seq]',
      periods: 'id, projectId, startDate',
      records: 'id, projectId, periodId, plantId, &[periodId+plantId]',
      photos: 'id, projectId, periodId',
      settings: 'key',
    });
  }
}

export const db = new PhenoDB();
