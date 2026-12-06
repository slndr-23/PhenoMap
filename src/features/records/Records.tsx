import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PeriodForm } from '../../components/PeriodForm';
import { Button, EmptyState, useUi } from '../../components/ui';
import { fieldLabel, formatDate, formatNumber } from '../../domain/format';
import { mean } from '../../domain/stats';
import type { MeasurementField, Plant, PlantRecord, Project } from '../../domain/types';
import { ProjectGate, ProjectSwitcher } from '../../hooks/useCurrent';
import { repo } from '../../repositories/repo';
import { PhotosPanel } from './PhotosPanel';

export default function Records() {
  return (
    <div className="stack">
      <h1>Registros</h1>
      <ProjectSwitcher />
      <ProjectGate>{(p) => <RecordsBody project={p} />}</ProjectGate>
    </div>
  );
}

function RecordsBody({ project }: { project: Project }) {
  const plants = useLiveQuery(() => repo.plants.list(project.id), [project.id]);
  const fields = useLiveQuery(() => repo.fields.list(project.id), [project.id]);
  const periods = useLiveQuery(() => repo.periods.list(project.id), [project.id]);
  const [periodId, setPeriodId] = useState('');
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    if (!periods) return;
    if (!periods.some((p) => p.id === periodId)) setPeriodId(periods[periods.length - 1]?.id ?? '');
  }, [periods, periodId]);

  if (!plants || !fields || !periods) return null;
  const enabled = fields.filter((f) => f.enabled);

  if (plants.length === 0 || enabled.length === 0)
    return (
      <EmptyState title="Falta configurar el proyecto">
        <p>{plants.length === 0 ? 'Agrega al menos una planta. ' : ''}{enabled.length === 0 ? 'Activa o crea al menos un campo de medición.' : ''}</p>
        <Link className="btn btn-primary" to={`/proyectos/${project.id}`}>
          Configurar proyecto
        </Link>
      </EmptyState>
    );

  const period = periods.find((p) => p.id === periodId);

  return (
    <>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <label className="field" style={{ minWidth: 220 }}>
          <span>Periodo</span>
          <select value={periodId} onChange={(e) => setPeriodId(e.target.value)} disabled={periods.length === 0}>
            {periods.length === 0 && <option value="">Sin periodos</option>}
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {formatDate(p.startDate)}
              </option>
            ))}
          </select>
        </label>
        <Button variant="secondary" onClick={() => setCreating(true)}>
          + Nuevo periodo
        </Button>
        <label className="check">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Mostrar plantas archivadas
        </label>
      </div>

      {!period ? (
        <EmptyState title="Crea un periodo para empezar">
          <Button onClick={() => setCreating(true)}>Crear periodo</Button>
        </EmptyState>
      ) : (
        <>
          <MeasurementGrid project={project} period={period.id} plants={plants.filter((p) => showArchived || p.status === 'active')} fields={enabled} />
          <PhotosPanel projectId={project.id} periodId={period.id} />
        </>
      )}
      {creating && (
        <PeriodForm projectId={project.id} suggestedName={`Periodo ${periods.length + 1}`} onClose={() => setCreating(false)} onSaved={setPeriodId} />
      )}
    </>
  );
}

function parse(raw: string, f: MeasurementField): { ok: boolean; value: number | string | null } {
  const t = raw.trim();
  if (t === '') return { ok: true, value: null };
  if (f.type === 'text') return { ok: true, value: t };
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false, value: null };
}

function MeasurementGrid({ project, period, plants, fields }: { project: Project; period: string; plants: Plant[]; fields: MeasurementField[] }) {
  const records = useLiveQuery(() => repo.records.byPeriod(period), [period]);
  const { run, toast } = useUi();
  const byPlant = new Map<string, PlantRecord>((records ?? []).map((r) => [r.plantId, r]));

  const commit = async (plantId: string, f: MeasurementField, raw: string, current: unknown) => {
    const { ok, value } = parse(raw, f);
    if (!ok) return toast(`«${raw}» no es un número válido para ${f.name}.`, 'error');
    if ((current ?? null) === value) return;
    await run(() => repo.records.setValue(project.id, period, plantId, f.id, value));
  };

  return (
    <section className="stack">
      <p className="muted">Escribe cada valor y sal del campo (o pulsa Tab): se guarda automáticamente. Deja vacío lo que no mediste; no se cuenta en los promedios.</p>
      <div className="measurement-scroll-frame">
        {fields.length > 2 && (
          <div className="table-scroll-hint" aria-hidden="true">
            Desliza para ver más campos <span>→</span>
          </div>
        )}
        <div className="table-wrap measurements-table-wrap">
          <table className="measurements-table">
            <thead>
              <tr>
                <th className="sticky-col">Planta</th>
                {fields.map((f) => (
                  <th key={f.id} className={f.type === 'number' ? 'num' : ''}>
                    {fieldLabel(f)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {plants.map((pl) => {
                const rec = byPlant.get(pl.id);
                return (
                  <tr key={pl.id}>
                    <td className="sticky-col">
                      <strong>{pl.code}</strong> {pl.status === 'archived' && <span className="badge warn">Arch.</span>}
                    </td>
                    {fields.map((f) => {
                      const v = rec?.values[f.id] ?? null;
                      return (
                        <td key={f.id} className={`measurement-cell ${f.type === 'text' ? 'measurement-cell-text' : ''}`}>
                          <input
                            key={`${pl.id}-${f.id}-${String(v)}`}
                            className={`cell ${f.type === 'text' ? 'text' : ''}`}
                            inputMode={f.type === 'number' ? 'decimal' : 'text'}
                            aria-label={`${pl.code} ${f.name}`}
                            defaultValue={v === null ? '' : String(v).replace('.', f.type === 'number' ? ',' : '.')}
                            onBlur={(e) => commit(pl.id, f, e.target.value, v)}
                            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td className="sticky-col">Promedio</td>
                {fields.map((f) => {
                  if (f.type !== 'number') return <td key={f.id}>—</td>;
                  const m = mean((records ?? []).map((r) => r.values[f.id]));
                  return (
                    <td key={f.id} className="num">
                      {formatNumber(m.mean, f.decimals)} <span className="muted">n={m.n}</span>
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </section>
  );
}
