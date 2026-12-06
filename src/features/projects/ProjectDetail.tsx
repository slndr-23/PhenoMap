import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExportButtons } from '../../components/ExportButtons';
import { Button, EmptyState, Field, Modal, useUi } from '../../components/ui';
import { PeriodForm } from '../../components/PeriodForm';
import { fieldLabel, formatDate, formatNumber } from '../../domain/format';
import type { MeasurementField, Period, Plant } from '../../domain/types';
import { useCurrentProject } from '../../hooks/useCurrent';
import { repo } from '../../repositories/repo';

type Tab = 'plantas' | 'periodos' | 'campos';

export default function ProjectDetail() {
  const { id = '' } = useParams();
  const project = useLiveQuery(async () => (await repo.projects.get(id)) ?? null, [id]);
  const { project: current, setCurrent } = useCurrentProject();
  const [tab, setTab] = useState<Tab>('plantas');

  if (project === undefined) return null;
  if (project === null)
    return (
      <EmptyState title="Proyecto no encontrado">
        <Link className="btn btn-primary" to="/proyectos">
          Volver a Proyectos
        </Link>
      </EmptyState>
    );

  return (
    <div className="stack">
      <div>
        <Link to="/proyectos">← Proyectos</Link>
        <h1 style={{ marginTop: '.4rem' }}>{project.name}</h1>
        <p className="muted">{[project.species, project.location, project.description].filter(Boolean).join(' · ')}</p>
        <div className="row">
          {current?.id !== project.id && (
            <Button small onClick={() => setCurrent(project.id)}>
              Usar como proyecto activo
            </Button>
          )}
          <ExportButtons projectId={project.id} />
        </div>
      </div>
      <div className="tabs" role="tablist">
        {(['plantas', 'periodos', 'campos'] as Tab[]).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'plantas' ? 'Plantas' : t === 'periodos' ? 'Periodos' : 'Campos de medición'}
          </button>
        ))}
      </div>
      {tab === 'plantas' && <PlantsTab projectId={id} />}
      {tab === 'periodos' && <PeriodsTab projectId={id} />}
      {tab === 'campos' && <FieldsTab projectId={id} />}
    </div>
  );
}

/* ---------------- Plantas ---------------- */
function PlantsTab({ projectId }: { projectId: string }) {
  const plants = useLiveQuery(() => repo.plants.list(projectId), [projectId]);
  const { run, confirm } = useUi();
  const [qty, setQty] = useState('1');
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const [detail, setDetail] = useState<Plant | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingRef.current) return;
    const count = Number(qty);
    if (!Number.isInteger(count) || count < 1 || count > 500) return;
    addingRef.current = true;
    setAdding(true);
    try {
      const created = await run(() => repo.plants.add(projectId, count), `Se agregaron ${count} planta(s)`);
      if (created) setQty('1');
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  };
  const remove = async (p: Plant) => {
    const n = await repo.plants.recordCount(p.id);
    const ok = await confirm({
      title: `Eliminar ${p.code}`,
      message: `Se borrarán también sus ${n} registro(s) de medición. Si solo quieres dejar de medirla pero conservar su historial, mejor archívala.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (ok) await run(() => repo.plants.remove(p.id), 'Planta eliminada');
  };

  return (
    <div className="stack">
      <form className="card row" onSubmit={add} style={{ alignItems: 'flex-end' }}>
        <Field label="Cantidad de plantas a agregar" hint="Se numeran automáticamente: P-01, P-02…">
          <input type="number" min={1} max={500} value={qty} onChange={(e) => setQty(e.target.value)} disabled={adding} />
        </Field>
        <Button type="submit" disabled={adding}>{adding ? `Agregando ${qty}…` : `Agregar ${qty} planta(s)`}</Button>
      </form>
      {plants?.length === 0 && <EmptyState title="Sin plantas todavía">Agrega las plantas que vas a medir.</EmptyState>}
      {plants && plants.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Estado</th>
                <th>Notas</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {plants.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.code}</strong>
                  </td>
                  <td>{p.status === 'active' ? <span className="badge">Activa</span> : <span className="badge warn">Archivada</span>}</td>
                  <td style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.notes ?? ''}</td>
                  <td>
                    <div className="row" style={{ flexWrap: 'nowrap' }}>
                      <Button small variant="secondary" onClick={() => setDetail(p)}>
                        Ver
                      </Button>
                      <Button small variant="ghost" onClick={() => run(() => repo.plants.update(p.id, { status: p.status === 'active' ? 'archived' : 'active' }))}>
                        {p.status === 'active' ? 'Archivar' : 'Restaurar'}
                      </Button>
                      <Button small variant="ghost" onClick={() => remove(p)}>
                        Eliminar
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted">Las plantas archivadas conservan su historial y siguen contando en los promedios de los periodos donde tienen datos.</p>
      {detail && <PlantDetail plant={detail} projectId={projectId} onClose={() => setDetail(null)} />}
    </div>
  );
}

function PlantDetail({ plant, projectId, onClose }: { plant: Plant; projectId: string; onClose: () => void }) {
  const { run } = useUi();
  const fields = useLiveQuery(() => repo.fields.list(projectId), [projectId]);
  const periods = useLiveQuery(() => repo.periods.list(projectId), [projectId]);
  const records = useLiveQuery(() => repo.records.byPlant(plant.id), [plant.id]);
  const [notes, setNotes] = useState(plant.notes ?? '');
  const shown = (fields ?? []).filter((f) => f.enabled);

  return (
    <Modal title={`Planta ${plant.code}`} onClose={onClose} wide>
      <div className="stack">
        <Field label="Notas de la planta">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div>
          <Button small onClick={() => run(() => repo.plants.update(plant.id, { notes: notes.trim() || undefined }), 'Notas guardadas')}>
            Guardar notas
          </Button>
        </div>
        <h3>Historial de mediciones</h3>
        {records && records.length === 0 ? (
          <p className="muted">Esta planta aún no tiene mediciones.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Periodo</th>
                  {shown.map((f) => (
                    <th key={f.id} className="num">
                      {fieldLabel(f)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(periods ?? []).map((p) => {
                  const r = records?.find((x) => x.periodId === p.id);
                  if (!r) return null;
                  return (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      {shown.map((f) => {
                        const v = r.values[f.id];
                        return (
                          <td key={f.id} className="num">
                            {typeof v === 'number' ? formatNumber(v, f.decimals) : v || '—'}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ---------------- Periodos ---------------- */
function PeriodsTab({ projectId }: { projectId: string }) {
  const periods = useLiveQuery(() => repo.periods.list(projectId), [projectId]);
  const { run, confirm } = useUi();
  const [editing, setEditing] = useState<Period | 'new' | null>(null);

  const remove = async (p: Period) => {
    const u = await repo.periods.usage(p.id);
    const ok = await confirm({
      title: `Eliminar «${p.name}»`,
      message: `Se borrarán ${u.records} registro(s) de medición y ${u.photos} fotografía(s) de este periodo.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (ok) await run(() => repo.periods.remove(p.id), 'Periodo eliminado');
  };

  return (
    <div className="stack">
      <div>
        <Button onClick={() => setEditing('new')}>+ Nuevo periodo</Button>
      </div>
      {periods?.length === 0 && <EmptyState title="Sin periodos">Crea el primer periodo de seguimiento (semana, quincena, mes…).</EmptyState>}
      {periods?.map((p) => (
        <div key={p.id} className="card row between">
          <div>
            <strong>{p.name}</strong>
            <div className="muted">
              {formatDate(p.startDate)}
              {p.endDate && ` → ${formatDate(p.endDate)}`}
            </div>
            {p.notes && <div className="muted">{p.notes}</div>}
          </div>
          <div className="row">
            <Button small variant="secondary" onClick={() => setEditing(p)}>
              Editar
            </Button>
            <Button small variant="ghost" onClick={() => remove(p)}>
              Eliminar
            </Button>
          </div>
        </div>
      ))}
      {editing && (
        <PeriodForm
          projectId={projectId}
          period={editing === 'new' ? undefined : editing}
          suggestedName={editing === 'new' ? `Periodo ${(periods?.length ?? 0) + 1}` : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/* ---------------- Campos ---------------- */
function FieldsTab({ projectId }: { projectId: string }) {
  const fields = useLiveQuery(() => repo.fields.list(projectId), [projectId]);
  const { run, confirm } = useUi();
  const [editing, setEditing] = useState<MeasurementField | 'new' | null>(null);

  const remove = async (f: MeasurementField) => {
    const hasData = await repo.fields.hasData(projectId, f.id);
    if (hasData) {
      const ok = await confirm({
        title: `«${f.name}» tiene datos`,
        message: 'Para no perder mediciones, puedes desactivar el campo en vez de eliminarlo. ¿Eliminarlo de todos modos junto con sus valores?',
        confirmLabel: 'Eliminar con sus datos',
        danger: true,
      });
      if (!ok) return;
    }
    await run(() => repo.fields.remove(projectId, f.id), 'Campo eliminado');
  };

  return (
    <div className="stack">
      <div>
        <Button onClick={() => setEditing('new')}>+ Nuevo campo</Button>
      </div>
      <p className="muted">Elige qué se mide en este proyecto. Los campos numéricos se promedian y se grafican; los de texto sirven para observaciones.</p>
      {fields?.length === 0 && <EmptyState title="Sin campos de medición">Agrega al menos un campo para registrar mediciones.</EmptyState>}
      {fields?.map((f, i) => (
        <div key={f.id} className="card row between" style={{ opacity: f.enabled ? 1 : 0.65 }}>
          <div>
            <strong>{f.name}</strong> {f.unit && <span className="muted">({f.unit})</span>}
            <div className="muted">
              {f.type === 'number' ? `Numérico · ${f.decimals} decimales` : 'Texto'}
              {f.category && ` · ${f.category}`}
              {!f.enabled && ' · Desactivado'}
            </div>
          </div>
          <div className="row">
            <Button small variant="ghost" disabled={i === 0} aria-label="Subir" onClick={() => run(() => repo.fields.move(projectId, f.id, -1))}>
              ↑
            </Button>
            <Button small variant="ghost" disabled={i === (fields?.length ?? 0) - 1} aria-label="Bajar" onClick={() => run(() => repo.fields.move(projectId, f.id, 1))}>
              ↓
            </Button>
            <Button small variant="secondary" onClick={() => run(() => repo.fields.setEnabled(f.id, !f.enabled))}>
              {f.enabled ? 'Desactivar' : 'Activar'}
            </Button>
            <Button small variant="secondary" onClick={() => setEditing(f)}>
              Editar
            </Button>
            <Button small variant="ghost" onClick={() => remove(f)}>
              Eliminar
            </Button>
          </div>
        </div>
      ))}
      {editing && <FieldForm projectId={projectId} field={editing === 'new' ? undefined : editing} categories={[...new Set((fields ?? []).map((f) => f.category).filter(Boolean) as string[])]} onClose={() => setEditing(null)} />}
    </div>
  );
}

function FieldForm({ projectId, field, categories, onClose }: { projectId: string; field?: MeasurementField; categories: string[]; onClose: () => void }) {
  const { run } = useUi();
  const [name, setName] = useState(field?.name ?? '');
  const [unit, setUnit] = useState(field?.unit ?? '');
  const [type, setType] = useState<'number' | 'text'>(field?.type ?? 'number');
  const [decimals, setDecimals] = useState(String(field?.decimals ?? 1));
  const [category, setCategory] = useState(field?.category ?? '');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(
      () => repo.fields.save(projectId, { name, unit, type, decimals: Number(decimals), category }, field?.id),
      'Campo guardado',
    );
    if (ok) onClose();
  };

  return (
    <Modal title={field ? 'Editar campo' : 'Nuevo campo'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="Nombre *">
          <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <Field label="Tipo">
          <select value={type} onChange={(e) => setType(e.target.value as 'number' | 'text')}>
            <option value="number">Numérico (se promedia y se grafica)</option>
            <option value="text">Texto (observación)</option>
          </select>
        </Field>
        {type === 'number' && (
          <div className="grid-2">
            <Field label="Unidad" hint="cm, mm, g…">
              <input value={unit} onChange={(e) => setUnit(e.target.value)} />
            </Field>
            <Field label="Decimales al mostrar">
              <input type="number" min={0} max={6} value={decimals} onChange={(e) => setDecimals(e.target.value)} />
            </Field>
          </div>
        )}
        <Field label="Categoría" hint="Opcional, para agrupar (Crecimiento, Hojas…)">
          <input list="cats" value={category} onChange={(e) => setCategory(e.target.value)} />
          <datalist id="cats">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit">Guardar</Button>
        </div>
      </form>
    </Modal>
  );
}
