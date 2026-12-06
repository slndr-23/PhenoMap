export type ID = string;
export type FieldType = 'number' | 'text';
export type CellValue = number | string | null;

export interface Project {
  id: ID;
  name: string;
  description?: string;
  species?: string;
  location?: string;
  plantCounter: number; // contador de IDs de planta; no se reutiliza
  createdAt: number;
  updatedAt: number;
}

export interface MeasurementField {
  id: ID;
  projectId: ID;
  category?: string;
  name: string;
  unit?: string;
  type: FieldType;
  decimals: number;
  order: number;
  enabled: boolean;
}

export interface Plant {
  id: ID;
  projectId: ID;
  seq: number;
  code: string;
  notes?: string;
  status: 'active' | 'archived';
  createdAt: number;
}

export interface Period {
  id: ID;
  projectId: ID;
  name: string;
  startDate: string; // yyyy-mm-dd, fijada por el usuario
  endDate?: string;
  notes?: string;
}

export interface PlantRecord {
  id: ID;
  projectId: ID;
  periodId: ID;
  plantId: ID;
  values: Record<ID, CellValue>; // fieldId -> valor
  updatedAt: number;
}

export interface PeriodPhoto {
  id: ID;
  projectId: ID;
  periodId: ID;
  blob: Blob;
  thumb: Blob;
  width: number;
  height: number;
  takenAt: string;
  caption?: string;
  isCover: boolean;
  order: number;
}

export interface Setting {
  key: string;
  value: unknown;
}

export interface Bundle {
  project: Project;
  fields: MeasurementField[];
  plants: Plant[];
  periods: Period[];
  records: PlantRecord[];
  photos: PeriodPhoto[];
}

export interface DatabaseSnapshot {
  projects: Project[];
  fields: MeasurementField[];
  plants: Plant[];
  periods: Period[];
  records: PlantRecord[];
  photos: PeriodPhoto[];
  settings: Setting[];
}
