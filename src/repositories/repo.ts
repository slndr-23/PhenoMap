import { db as defaultDb, type PhenoDB } from '../db/db';
import { DEFAULT_FIELDS, plantCode } from '../domain/format';
import type {
  Bundle,
  CellValue,
  DatabaseSnapshot,
  FieldType,
  ID,
  MeasurementField,
  Period,
  PeriodPhoto,
  Plant,
  PlantRecord,
  Project,
} from '../domain/types';
import { uid } from '../lib/ids';
import { processPhoto } from '../lib/image';

export class AppError extends Error {}

async function safe<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e: any) {
    if (e instanceof AppError) throw e;
    const name = e?.name ?? e?.inner?.name;
    if (name === 'QuotaExceededError') {
      throw new AppError('No hay espacio suficiente en el dispositivo. Libera espacio o exporta y elimina datos que ya no uses.');
    }
    throw new AppError(`No se pudo completar la operación. ${e?.message ?? ''}`.trim());
  }
}

export function createRepo(db: PhenoDB = defaultDb) {
  const projects = {
    list: () => db.projects.orderBy('updatedAt').reverse().toArray(),
    get: (id: ID) => db.projects.get(id),
    async countsAll() {
      const out: Record<ID, { plants: number; periods: number; fields: number; records: number }> = {};
      for (const p of await db.projects.toArray()) {
        out[p.id] = {
          plants: await db.plants.where('projectId').equals(p.id).count(),
          periods: await db.periods.where('projectId').equals(p.id).count(),
          fields: await db.fields.where('projectId').equals(p.id).count(),
          records: await db.records.where('projectId').equals(p.id).count(),
        };
      }
      return out;
    },
    create: (
      input: Pick<Project, 'name' | 'description' | 'species' | 'location'>,
      withDefaultFields: boolean,
    ) =>
      safe(async () => {
        const now = Date.now();
        const p: Project = { id: uid(), ...input, plantCounter: 0, createdAt: now, updatedAt: now };
        await db.transaction('rw', db.projects, db.fields, async () => {
          await db.projects.add(p);
          if (withDefaultFields) {
            await db.fields.bulkAdd(
              DEFAULT_FIELDS.map((f, i) => ({ ...f, id: uid(), projectId: p.id, order: i, enabled: true })),
            );
          }
        });
        return p;
      }),
    update: (id: ID, patch: Partial<Pick<Project, 'name' | 'description' | 'species' | 'location'>>) =>
      safe(() => db.projects.update(id, { ...patch, updatedAt: Date.now() })),
    remove: (id: ID) =>
      safe(() =>
        db.transaction('rw', [db.projects, db.fields, db.plants, db.periods, db.records, db.photos], async () => {
          await db.records.where('projectId').equals(id).delete();
          await db.photos.where('projectId').equals(id).delete();
          await db.plants.where('projectId').equals(id).delete();
          await db.periods.where('projectId').equals(id).delete();
          await db.fields.where('projectId').equals(id).delete();
          await db.projects.delete(id);
        }),
      ),
  };

  const touch = (id: ID) => db.projects.update(id, { updatedAt: Date.now() });

  const plants = {
    list: (projectId: ID) => db.plants.where('projectId').equals(projectId).sortBy('seq'),
    /** Crea `count` plantas con códigos P-01, P-02… sin reutilizar los de plantas eliminadas. */
    add: (projectId: ID, count: number) =>
      safe(async () => {
        if (!Number.isInteger(count) || count < 1 || count > 500) throw new AppError('Indica una cantidad entre 1 y 500.');
        return db.transaction('rw', db.projects, db.plants, async () => {
          const p = await db.projects.get(projectId);
          if (!p) throw new AppError('El proyecto ya no existe.');
          const created: Plant[] = [];
          for (let i = 1; i <= count; i++) {
            const seq = p.plantCounter + i;
            created.push({ id: uid(), projectId, seq, code: plantCode(seq), status: 'active', createdAt: Date.now() });
          }
          await db.plants.bulkAdd(created);
          await db.projects.update(projectId, { plantCounter: p.plantCounter + count, updatedAt: Date.now() });
          return created;
        });
      }),
    update: (id: ID, patch: Partial<Pick<Plant, 'notes' | 'status'>>) => safe(() => db.plants.update(id, patch)),
    recordCount: (id: ID) => db.records.where('plantId').equals(id).count(),
    remove: (id: ID) =>
      safe(() =>
        db.transaction('rw', db.plants, db.records, async () => {
          await db.records.where('plantId').equals(id).delete();
          await db.plants.delete(id);
        }),
      ),
  };

  const periods = {
    list: (projectId: ID) => db.periods.where('projectId').equals(projectId).sortBy('startDate'),
    save: (projectId: ID, input: Pick<Period, 'name' | 'startDate' | 'endDate' | 'notes'>, id?: ID) =>
      safe(async () => {
        const name = input.name.trim();
        if (!name) throw new AppError('El periodo necesita un nombre.');
        if (!input.startDate) throw new AppError('Indica la fecha de inicio.');
        if (input.endDate && input.endDate < input.startDate)
          throw new AppError('La fecha de fin no puede ser anterior a la de inicio.');
        const data = { ...input, name, endDate: input.endDate || undefined };
        if (id) {
          await db.periods.update(id, data);
          return id;
        }
        const period: Period = { id: uid(), projectId, ...data };
        await db.periods.add(period);
        await touch(projectId);
        return period.id;
      }),
    usage: async (id: ID) => ({
      records: await db.records.where('periodId').equals(id).count(),
      photos: await db.photos.where('periodId').equals(id).count(),
    }),
    remove: (id: ID) =>
      safe(() =>
        db.transaction('rw', db.periods, db.records, db.photos, async () => {
          await db.records.where('periodId').equals(id).delete();
          await db.photos.where('periodId').equals(id).delete();
          await db.periods.delete(id);
        }),
      ),
  };

  const fields = {
    list: (projectId: ID) => db.fields.where('projectId').equals(projectId).sortBy('order'),
    save: (
      projectId: ID,
      input: { name: string; unit?: string; type: FieldType; decimals: number; category?: string },
      id?: ID,
    ) =>
      safe(async () => {
        const name = input.name.trim();
        if (!name) throw new AppError('El campo necesita un nombre.');
        const data = {
          name,
          unit: input.unit?.trim() || undefined,
          type: input.type,
          decimals: Math.max(0, Math.min(6, Math.round(input.decimals || 0))),
          category: input.category?.trim() || undefined,
        };
        if (id) {
          await db.fields.update(id, data);
          return true;
        }
        const last = await db.fields.where('projectId').equals(projectId).sortBy('order');
        const f: MeasurementField = {
          id: uid(),
          projectId,
          order: last.length ? last[last.length - 1].order + 1 : 0,
          enabled: true,
          ...data,
        };
        await db.fields.add(f);
        return true;
      }),
    setEnabled: (id: ID, enabled: boolean) => safe(() => db.fields.update(id, { enabled })),
    async hasData(projectId: ID, id: ID) {
      const recs = await db.records.where('projectId').equals(projectId).toArray();
      return recs.some((r) => r.values[id] !== undefined && r.values[id] !== null && r.values[id] !== '');
    },
    /** Intercambia el orden con el campo vecino. */
    move: (projectId: ID, id: ID, dir: -1 | 1) =>
      safe(async () => {
        const list = await db.fields.where('projectId').equals(projectId).sortBy('order');
        const i = list.findIndex((f) => f.id === id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= list.length) return;
        await db.transaction('rw', db.fields, async () => {
          await db.fields.update(list[i].id, { order: list[j].order });
          await db.fields.update(list[j].id, { order: list[i].order });
        });
      }),
    remove: (projectId: ID, id: ID) =>
      safe(() =>
        db.transaction('rw', db.fields, db.records, async () => {
          const recs = await db.records.where('projectId').equals(projectId).toArray();
          for (const r of recs) {
            if (id in r.values) {
              const { [id]: _removed, ...rest } = r.values;
              await db.records.update(r.id, { values: rest });
            }
          }
          await db.fields.delete(id);
        }),
      ),
  };

  const records = {
    byProject: (projectId: ID) => db.records.where('projectId').equals(projectId).toArray(),
    byPeriod: (periodId: ID) => db.records.where('periodId').equals(periodId).toArray(),
    byPlant: (plantId: ID) => db.records.where('plantId').equals(plantId).toArray(),
    setValue: (projectId: ID, periodId: ID, plantId: ID, fieldId: ID, value: CellValue) =>
      safe(() =>
        db.transaction('rw', db.records, async () => {
          const existing = await db.records.where('[periodId+plantId]').equals([periodId, plantId]).first();
          if (existing) {
            await db.records.update(existing.id, { values: { ...existing.values, [fieldId]: value }, updatedAt: Date.now() });
          } else {
            await db.records.add({ id: uid(), projectId, periodId, plantId, values: { [fieldId]: value }, updatedAt: Date.now() });
          }
        }),
      ),
  };

  const photos = {
    /** Sin blobs: solo metadatos. Para listas usa `thumb`. */
    byPeriod: (periodId: ID) => db.photos.where('periodId').equals(periodId).sortBy('order'),
    byProject: (projectId: ID) => db.photos.where('projectId').equals(projectId).toArray(),
    add: (projectId: ID, periodId: ID, file: File, takenAt: string, caption?: string) =>
      safe(async () => {
        const { blob, thumb, width, height } = await processPhoto(file);
        await db.transaction('rw', db.photos, async () => {
          const existing = await db.photos.where('periodId').equals(periodId).toArray();
          const photo: PeriodPhoto = {
            id: uid(),
            projectId,
            periodId,
            blob,
            thumb,
            width,
            height,
            takenAt,
            caption: caption?.trim() || undefined,
            isCover: existing.length === 0,
            order: existing.length ? Math.max(...existing.map((p) => p.order)) + 1 : 0,
          };
          await db.photos.add(photo);
        });
      }),
    setCover: (periodId: ID, id: ID) =>
      safe(() =>
        db.transaction('rw', db.photos, async () => {
          const all = await db.photos.where('periodId').equals(periodId).toArray();
          for (const p of all) await db.photos.update(p.id, { isCover: p.id === id });
        }),
      ),
    updateCaption: (id: ID, caption: string) => safe(() => db.photos.update(id, { caption: caption.trim() || undefined })),
    remove: (id: ID) =>
      safe(() =>
        db.transaction('rw', db.photos, async () => {
          const p = await db.photos.get(id);
          if (!p) return;
          await db.photos.delete(id);
          if (p.isCover) {
            const rest = await db.photos.where('periodId').equals(p.periodId).sortBy('order');
            if (rest[0]) await db.photos.update(rest[0].id, { isCover: true });
          }
        }),
      ),
  };

  const settings = {
    get: async <T>(key: string): Promise<T | null> => ((await db.settings.get(key))?.value as T | undefined) ?? null,
    set: (key: string, value: unknown) => safe(() => db.settings.put({ key, value })),
  };

  async function bundle(projectId: ID): Promise<Bundle> {
    const project = await db.projects.get(projectId);
    if (!project) throw new AppError('El proyecto ya no existe.');
    return {
      project,
      fields: await fields.list(projectId),
      plants: await plants.list(projectId),
      periods: await periods.list(projectId),
      records: await records.byProject(projectId),
      photos: await photos.byProject(projectId),
    };
  }

  const backup = {
    snapshot: () =>
      safe(() =>
        db.transaction('r', [db.projects, db.fields, db.plants, db.periods, db.records, db.photos, db.settings], async () => ({
          projects: await db.projects.toArray(),
          fields: await db.fields.toArray(),
          plants: await db.plants.toArray(),
          periods: await db.periods.toArray(),
          records: await db.records.toArray(),
          photos: await db.photos.toArray(),
          settings: await db.settings.toArray(),
        })),
      ) as Promise<DatabaseSnapshot>,
    replace: (snapshot: DatabaseSnapshot) =>
      safe(() =>
        db.transaction('rw', [db.projects, db.fields, db.plants, db.periods, db.records, db.photos, db.settings], async () => {
          await Promise.all([
            db.projects.clear(),
            db.fields.clear(),
            db.plants.clear(),
            db.periods.clear(),
            db.records.clear(),
            db.photos.clear(),
            db.settings.clear(),
          ]);
          if (snapshot.projects.length) await db.projects.bulkAdd(snapshot.projects);
          if (snapshot.fields.length) await db.fields.bulkAdd(snapshot.fields);
          if (snapshot.plants.length) await db.plants.bulkAdd(snapshot.plants);
          if (snapshot.periods.length) await db.periods.bulkAdd(snapshot.periods);
          if (snapshot.records.length) await db.records.bulkAdd(snapshot.records);
          if (snapshot.photos.length) await db.photos.bulkAdd(snapshot.photos);
          if (snapshot.settings.length) await db.settings.bulkAdd(snapshot.settings);
          return true;
        }),
      ),
  };

  const wipeAll = () =>
    safe(() =>
      db.transaction('rw', [db.projects, db.fields, db.plants, db.periods, db.records, db.photos, db.settings], async () => {
        await Promise.all([
          db.projects.clear(),
          db.fields.clear(),
          db.plants.clear(),
          db.periods.clear(),
          db.records.clear(),
          db.photos.clear(),
          db.settings.clear(),
        ]);
        return true;
      }),
    );

  return { projects, plants, periods, fields, records, photos, settings, bundle, backup, wipeAll };
}

export const repo = createRepo();
