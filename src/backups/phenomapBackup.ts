import JSZip from 'jszip';
import type {
  DatabaseSnapshot,
  MeasurementField,
  Period,
  PeriodPhoto,
  Plant,
  PlantRecord,
  Project,
  Setting,
} from '../domain/types';
import { downloadBlob, slug } from '../lib/download';
import { AppError, repo } from '../repositories/repo';

const BACKUP_KIND = 'phenomap-backup';
const BACKUP_VERSION = 1;

type StoredPhoto = Omit<PeriodPhoto, 'blob' | 'thumb'> & {
  blobType: string;
  thumbType: string;
};

interface BackupManifest {
  kind: typeof BACKUP_KIND;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  data: {
    projects: Project[];
    fields: MeasurementField[];
    plants: Plant[];
    periods: Period[];
    records: PlantRecord[];
    photos: StoredPhoto[];
    settings: Setting[];
  };
}

export interface BackupSummary {
  projects: number;
  plants: number;
  periods: number;
  records: number;
  photos: number;
  projectDetails: {
    id: string;
    name: string;
    species?: string;
    location?: string;
    plants: number;
    periods: number;
    records: number;
    photos: number;
  }[];
}

export interface PreparedBackup {
  fileName: string;
  exportedAt: string;
  summary: BackupSummary;
  restore: () => Promise<BackupSummary>;
}

function summaryOf(data: BackupManifest['data']): BackupSummary {
  return {
    projects: data.projects.length,
    plants: data.plants.length,
    periods: data.periods.length,
    records: data.records.length,
    photos: data.photos.length,
    projectDetails: data.projects.map((project) => ({
      id: project.id,
      name: project.name,
      species: project.species,
      location: project.location,
      plants: data.plants.filter((plant) => plant.projectId === project.id).length,
      periods: data.periods.filter((period) => period.projectId === project.id).length,
      records: data.records.filter((record) => record.projectId === project.id).length,
      photos: data.photos.filter((photo) => photo.projectId === project.id).length,
    })),
  };
}

export function selectProjectSnapshot(snapshot: DatabaseSnapshot, projectIds: string[]): DatabaseSnapshot {
  const selectedIds = new Set(projectIds);
  if (!selectedIds.size) throw new AppError('Selecciona al menos un proyecto.');

  const projects = snapshot.projects.filter((project) => selectedIds.has(project.id));
  if (projects.length !== selectedIds.size) throw new AppError('Uno de los proyectos seleccionados ya no existe.');

  const settings = snapshot.settings.filter((setting) => setting.key !== 'currentProjectId');
  const currentProjectId = snapshot.settings.find((setting) => setting.key === 'currentProjectId')?.value;
  settings.push({
    key: 'currentProjectId',
    value: typeof currentProjectId === 'string' && selectedIds.has(currentProjectId) ? currentProjectId : projects[0].id,
  });

  return {
    projects,
    fields: snapshot.fields.filter((field) => selectedIds.has(field.projectId)),
    plants: snapshot.plants.filter((plant) => selectedIds.has(plant.projectId)),
    periods: snapshot.periods.filter((period) => selectedIds.has(period.projectId)),
    records: snapshot.records.filter((record) => selectedIds.has(record.projectId)),
    photos: snapshot.photos.filter((photo) => selectedIds.has(photo.projectId)),
    settings,
  };
}

function localStamp(iso: string) {
  const date = new Date(iso);
  const part = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}-${part(date.getHours())}${part(date.getMinutes())}${part(date.getSeconds())}`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function ensureUnique(items: unknown[], label: string) {
  const ids = new Set<string>();
  for (const item of items) {
    if (!isObject(item) || typeof item.id !== 'string' || !item.id || ids.has(item.id)) {
      throw new AppError(`La copia contiene ${label} inválidos o repetidos.`);
    }
    ids.add(item.id);
  }
  return ids;
}

function parseManifest(text: string): BackupManifest {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AppError('La copia no contiene información válida.');
  }
  if (!isObject(raw) || raw.kind !== BACKUP_KIND) {
    throw new AppError('El archivo no es una copia de seguridad de PhenoMap.');
  }
  if (raw.version !== BACKUP_VERSION) {
    throw new AppError('Esta versión de PhenoMap no puede abrir el formato de la copia seleccionada.');
  }
  if (typeof raw.exportedAt !== 'string' || Number.isNaN(Date.parse(raw.exportedAt)) || !isObject(raw.data)) {
    throw new AppError('La copia está incompleta o dañada.');
  }
  const data = raw.data;
  const arrayNames = ['projects', 'fields', 'plants', 'periods', 'records', 'photos', 'settings'] as const;
  for (const name of arrayNames) {
    if (!Array.isArray(data[name])) throw new AppError(`La copia no contiene la sección ${name}.`);
  }

  const manifest = raw as unknown as BackupManifest;
  if (!manifest.data.projects.length) throw new AppError('La copia no contiene proyectos.');
  const projectIds = ensureUnique(manifest.data.projects, 'proyectos');
  const fieldIds = ensureUnique(manifest.data.fields, 'campos');
  const plantIds = ensureUnique(manifest.data.plants, 'plantas');
  const periodIds = ensureUnique(manifest.data.periods, 'periodos');
  ensureUnique(manifest.data.records, 'registros');
  ensureUnique(manifest.data.photos, 'fotografías');
  const fieldProjects = new Map(manifest.data.fields.map((field) => [field.id, field.projectId]));
  const plantProjects = new Map(manifest.data.plants.map((plant) => [plant.id, plant.projectId]));
  const periodProjects = new Map(manifest.data.periods.map((period) => [period.id, period.projectId]));

  for (const project of manifest.data.projects) {
    if (typeof project.name !== 'string' || typeof project.plantCounter !== 'number') {
      throw new AppError('La copia contiene un proyecto incompleto.');
    }
  }
  for (const field of manifest.data.fields) {
    if (!projectIds.has(field.projectId) || typeof field.name !== 'string' || !['number', 'text'].includes(field.type)) {
      throw new AppError('La copia contiene un campo de medición inválido.');
    }
  }
  for (const plant of manifest.data.plants) {
    if (!projectIds.has(plant.projectId) || typeof plant.code !== 'string' || !['active', 'archived'].includes(plant.status)) {
      throw new AppError('La copia contiene una planta inválida.');
    }
  }
  for (const period of manifest.data.periods) {
    if (!projectIds.has(period.projectId) || typeof period.name !== 'string' || typeof period.startDate !== 'string') {
      throw new AppError('La copia contiene un periodo inválido.');
    }
  }

  const recordPairs = new Set<string>();
  for (const record of manifest.data.records) {
    const pair = `${record.periodId}:${record.plantId}`;
    if (
      !projectIds.has(record.projectId) ||
      !periodIds.has(record.periodId) ||
      !plantIds.has(record.plantId) ||
      periodProjects.get(record.periodId) !== record.projectId ||
      plantProjects.get(record.plantId) !== record.projectId ||
      !isObject(record.values) ||
      recordPairs.has(pair)
    ) {
      throw new AppError('La copia contiene registros de medición inválidos o repetidos.');
    }
    recordPairs.add(pair);
    for (const fieldId of Object.keys(record.values)) {
      if (!fieldIds.has(fieldId) || fieldProjects.get(fieldId) !== record.projectId) {
        throw new AppError('La copia contiene mediciones sin un campo asociado.');
      }
    }
  }
  for (const photo of manifest.data.photos) {
    if (
      !projectIds.has(photo.projectId) ||
      !periodIds.has(photo.periodId) ||
      periodProjects.get(photo.periodId) !== photo.projectId ||
      typeof photo.blobType !== 'string' ||
      typeof photo.thumbType !== 'string'
    ) {
      throw new AppError('La copia contiene una fotografía inválida.');
    }
  }
  const settingKeys = new Set<string>();
  for (const setting of manifest.data.settings) {
    if (!isObject(setting) || typeof setting.key !== 'string' || settingKeys.has(setting.key)) {
      throw new AppError('La copia contiene ajustes inválidos o repetidos.');
    }
    settingKeys.add(setting.key);
  }

  return manifest;
}

export async function createBackupArchive(snapshot: DatabaseSnapshot, exportedAt = new Date().toISOString()) {
  if (!snapshot.projects.length) throw new AppError('Todavía no hay proyectos para guardar.');

  const zip = new JSZip();
  const storedPhotos: StoredPhoto[] = [];
  snapshot.photos.forEach((photo, index) => {
    const { blob, thumb, ...metadata } = photo;
    storedPhotos.push({
      ...metadata,
      blobType: blob.type || 'application/octet-stream',
      thumbType: thumb.type || 'application/octet-stream',
    });
    zip.file(`photos/${index}/original`, blob, { compression: 'STORE' });
    zip.file(`photos/${index}/thumb`, thumb, { compression: 'STORE' });
  });

  const manifest: BackupManifest = {
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt,
    data: {
      projects: snapshot.projects,
      fields: snapshot.fields,
      plants: snapshot.plants,
      periods: snapshot.periods,
      records: snapshot.records,
      photos: storedPhotos,
      settings: snapshot.settings.filter((setting) => setting.key !== 'lastBackupImportAt'),
    },
  };
  zip.file('manifest.json', JSON.stringify(manifest), { compression: 'DEFLATE' });
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/octet-stream',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  return { blob, exportedAt, summary: summaryOf(manifest.data) };
}

export async function exportBackup(projectIds?: string[]): Promise<BackupSummary> {
  const fullSnapshot = await repo.backup.snapshot();
  const selected = selectProjectSnapshot(fullSnapshot, projectIds ?? fullSnapshot.projects.map((project) => project.id));
  const created = await createBackupArchive(selected);
  const descriptor = selected.projects.length === 1 ? slug(selected.projects[0].name).slice(0, 36) : `${selected.projects.length}-proyectos`;
  await downloadBlob(created.blob, `phenomap-${descriptor}-${localStamp(created.exportedAt)}.phenomap`);
  await repo.settings.set('lastBackupAt', Date.now());
  return created.summary;
}

export async function prepareBackup(file: File, targetRepo = repo): Promise<PreparedBackup> {
  if (!file.size) throw new AppError('El archivo seleccionado está vacío.');

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new AppError('No se pudo abrir el archivo. Selecciona una copia .phenomap válida.');
  }
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile) throw new AppError('El archivo no es una copia de seguridad de PhenoMap.');
  const manifest = parseManifest(await manifestFile.async('string'));

  manifest.data.photos.forEach((_, index) => {
    if (!zip.file(`photos/${index}/original`) || !zip.file(`photos/${index}/thumb`)) {
      throw new AppError('La copia está incompleta: faltan una o más fotografías.');
    }
  });

  return {
    fileName: file.name,
    exportedAt: manifest.exportedAt,
    summary: summaryOf(manifest.data),
    restore: async () => {
      const photos: PeriodPhoto[] = [];
      for (let index = 0; index < manifest.data.photos.length; index++) {
        const stored = manifest.data.photos[index];
        const { blobType, thumbType, ...metadata } = stored;
        const original = await zip.file(`photos/${index}/original`)!.async('arraybuffer');
        const thumb = await zip.file(`photos/${index}/thumb`)!.async('arraybuffer');
        photos.push({
          ...metadata,
          blob: new Blob([original], { type: blobType }),
          thumb: new Blob([thumb], { type: thumbType }),
        });
      }

      const settings = manifest.data.settings.filter((setting) => setting.key !== 'lastBackupImportAt');
      settings.push({ key: 'lastBackupImportAt', value: Date.now() });
      const snapshot: DatabaseSnapshot = {
        projects: manifest.data.projects,
        fields: manifest.data.fields,
        plants: manifest.data.plants,
        periods: manifest.data.periods,
        records: manifest.data.records,
        photos,
        settings,
      };
      await targetRepo.backup.replace(snapshot);
      return summaryOf(manifest.data);
    },
  };
}
