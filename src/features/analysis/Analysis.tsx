import { useLiveQuery } from 'dexie-react-hooks';
import { lazy, Suspense, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ExportButtons } from '../../components/ExportButtons';
import { EmptyState } from '../../components/ui';
import { fieldLabel, formatDate, formatNumber } from '../../domain/format';
import { comparePeriods, fieldMean, growthSeries, numericFields, sortPeriods } from '../../domain/stats';
import type { Bundle, PeriodPhoto } from '../../domain/types';
import { ProjectGate, ProjectSwitcher } from '../../hooks/useCurrent';
import { repo } from '../../repositories/repo';
import { PhotoImg, PhotoViewer } from '../records/PhotosPanel';
import { isJalapeno } from './phenologyInputs';

const PhenologyEstimate = lazy(() => import('./PhenologyEstimate'));

export default function Analysis() {
  return (
    <div className="stack">
      <h1>Análisis</h1>
      <ProjectSwitcher />
      <ProjectGate>{(p) => <AnalysisBody projectId={p.id} />}</ProjectGate>
    </div>
  );
}

const COLORS = { line: '#176B68', bar: '#6FA7A1', grid: '#D8E4E2', text: '#203334' };

function AnalysisBody({ projectId }: { projectId: string }) {
  const data = useLiveQuery(() => repo.bundle(projectId), [projectId]);
  const [fieldId, setFieldId] = useState('');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [viewing, setViewing] = useState<PeriodPhoto | null>(null);

  if (!data) return null;
  const nf = numericFields(data.fields);
  const periods = sortPeriods(data.periods);
  const withData = periods.filter((p) => data.records.some((r) => r.periodId === p.id));

  if (nf.length === 0 || withData.length === 0)
    return (
      <EmptyState title="Aún no hay datos para analizar">
        <p>
          {nf.length === 0
            ? 'Crea al menos un campo numérico en la configuración del proyecto. '
            : 'Registra mediciones en al menos un periodo. '}
          Los análisis usan solo los datos reales que registres.
        </p>
      </EmptyState>
    );

  const field = nf.find((f) => f.id === fieldId) ?? nf[0];
  const pa = withData.find((p) => p.id === a)?.id ?? withData[0].id;
  const pb = withData.find((p) => p.id === b)?.id ?? withData[withData.length - 1].id;
  const series = growthSeries(periods, data.records, field.id);
  const chartData = series
    .filter((s) => data.records.some((r) => r.periodId === s.period.id))
    .map((s) => ({ name: s.period.name, promedio: s.mean, cambio: s.delta }));
  const cmp = comparePeriods(data.records, data.fields, pa, pb);

  return (
    <>
      <div className="row between">
        <label className="field" style={{ minWidth: 240 }}>
          <span>Variable a graficar</span>
          <select value={field.id} onChange={(e) => setFieldId(e.target.value)}>
            {nf.map((f) => (
              <option key={f.id} value={f.id}>
                {fieldLabel(f)}
              </option>
            ))}
          </select>
        </label>
        <ExportButtons projectId={projectId} />
      </div>

      <section className="card stack">
        <h2>Evolución del promedio</h2>
        <div style={{ width: '100%', height: 260 }} role="img" aria-label={`Gráfico de evolución de ${field.name} por periodo`}>
          <ResponsiveContainer>
            <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
              <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fill: COLORS.text, fontSize: 12 }} />
              <YAxis tick={{ fill: COLORS.text, fontSize: 12 }} />
              <Tooltip formatter={(v: number) => formatNumber(v, field.decimals)} />
              <Line type="monotone" dataKey="promedio" name={`Promedio${field.unit ? ` (${field.unit})` : ''}`} stroke={COLORS.line} strokeWidth={3} dot={{ r: 4 }} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <h2>Crecimiento entre periodos</h2>
        <div style={{ width: '100%', height: 220 }} role="img" aria-label={`Cambio de ${field.name} respecto al periodo anterior`}>
          <ResponsiveContainer>
            <BarChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
              <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fill: COLORS.text, fontSize: 12 }} />
              <YAxis tick={{ fill: COLORS.text, fontSize: 12 }} />
              <Tooltip formatter={(v: number) => formatNumber(v, field.decimals)} />
              <Legend />
              <Bar dataKey="cambio" name="Cambio vs. periodo anterior" fill={COLORS.bar} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <AveragesTable data={data} />

      {isJalapeno(data.project.species) && (
        <Suspense fallback={<p className="muted">Cargando estimación fenológica…</p>}>
          <PhenologyEstimate key={projectId} data={data} periods={withData} />
        </Suspense>
      )}

      <section className="card stack">
        <h2>Comparar periodos</h2>
        <div className="grid-2">
          <label className="field">
            <span>Periodo A (base)</span>
            <select value={pa} onChange={(e) => setA(e.target.value)}>
              {withData.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Periodo B</span>
            <select value={pb} onChange={(e) => setB(e.target.value)}>
              {withData.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Variable</th>
                <th className="num">A</th>
                <th className="num">B</th>
                <th className="num">Diferencia</th>
                <th className="num">Cambio %</th>
              </tr>
            </thead>
            <tbody>
              {cmp.map((c) => {
                const f = nf.find((x) => x.id === c.fieldId)!;
                const cls = c.diff === null || c.diff === 0 ? '' : c.diff > 0 ? 'up' : 'down';
                return (
                  <tr key={c.fieldId}>
                    <td>{fieldLabel(f)}</td>
                    <td className="num">{formatNumber(c.a.mean, f.decimals)}</td>
                    <td className="num">{formatNumber(c.b.mean, f.decimals)}</td>
                    <td className={`num ${cls}`}>{c.diff === null ? '—' : `${c.diff > 0 ? '+' : ''}${formatNumber(c.diff, f.decimals)}`}</td>
                    <td className={`num ${cls}`}>{c.pct === null ? '—' : `${c.pct > 0 ? '+' : ''}${formatNumber(c.pct, 1)} %`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack">
        <h2>Historial fotográfico</h2>
        <p className="muted">Foto de portada de cada periodo junto con el promedio de «{field.name}».</p>
        <div className="timeline">
          {periods.map((p) => {
            const photos = data.photos.filter((x) => x.periodId === p.id).sort((x, y) => x.order - y.order);
            const cover = photos.find((x) => x.isCover) ?? photos[0];
            const m = fieldMean(data.records, p.id, field.id);
            return (
              <div className="timeline-item" key={p.id}>
                {cover ? <PhotoImg photo={cover} onClick={() => setViewing(cover)} /> : <div className="noimg">Sin foto</div>}
                <div>
                  <strong>{p.name}</strong>
                  <div className="muted">{formatDate(p.startDate)}</div>
                  <div>
                    {fieldLabel(field)}: <strong>{formatNumber(m.mean, field.decimals)}</strong> {m.n > 0 && <span className="muted">(n={m.n})</span>}
                  </div>
                  {photos.length > 1 && <div className="muted">{photos.length} fotografías</div>}
                  {photos.length > 1 && (
                    <div className="row" style={{ marginTop: 4 }}>
                      {photos.slice(0, 4).map((ph) => (
                        <button key={ph.id} onClick={() => setViewing(ph)} style={{ border: 0, padding: 0, background: 'none', width: 44 }} aria-label="Ver fotografía">
                          <PhotoImg photo={ph} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      {viewing && <PhotoViewer photo={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function AveragesTable({ data }: { data: Bundle }) {
  const nf = numericFields(data.fields);
  const periods = sortPeriods(data.periods).filter((p) => data.records.some((r) => r.periodId === p.id));
  return (
    <section className="card stack">
      <h2>Promedios por periodo</h2>
      <p className="muted">Promedio de las plantas con dato; n indica cuántas aportaron un valor.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="sticky-col">Periodo</th>
              {nf.map((f) => (
                <th key={f.id} className="num">
                  {fieldLabel(f)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.id}>
                <td className="sticky-col">
                  <strong>{p.name}</strong>
                  <div className="muted">{formatDate(p.startDate)}</div>
                </td>
                {nf.map((f) => {
                  const m = fieldMean(data.records, p.id, f.id);
                  return (
                    <td key={f.id} className="num">
                      {formatNumber(m.mean, f.decimals)} <span className="muted">n={m.n}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
