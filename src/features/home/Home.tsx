import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { StorageNotice } from '../../components/StorageNotice';
import { Button, useUi } from '../../components/ui';
import { formatDate, formatNumber } from '../../domain/format';
import { fieldMean, numericFields, sortPeriods } from '../../domain/stats';
import { ProjectSwitcher, useCurrentProject } from '../../hooks/useCurrent';
import { repo } from '../../repositories/repo';

function dateTime(value: number) {
  return new Intl.DateTimeFormat('es-PA', { dateStyle: 'medium', timeStyle: 'short' }).format(value);
}

export default function Home() {
  const { run } = useUi();
  const { loading, projects, project } = useCurrentProject();
  const ack = useLiveQuery(() => repo.settings.get<boolean>('storageWarningAck'), []);
  const counts = useLiveQuery(() => repo.projects.countsAll(), []);
  const data = useLiveQuery(() => (project ? repo.bundle(project.id) : undefined), [project?.id]);

  if (loading) return null;

  const totalPlants = Object.values(counts ?? {}).reduce((sum, item) => sum + item.plants, 0);
  const totalRecords = Object.values(counts ?? {}).reduce((sum, item) => sum + item.records, 0);
  const recentProjects = projects.slice(0, 2);
  const lastPeriod = data ? sortPeriods(data.periods).filter((p) => data.records.some((r) => r.periodId === p.id)).pop() : undefined;
  const fields = data ? numericFields(data.fields).slice(0, 3) : [];
  const latestActivity = data
    ? [
        ...data.records.map((record) => ({
          id: record.id,
          label: 'Registro guardado',
          detail: data.periods.find((period) => period.id === record.periodId)?.name ?? 'Medición fenológica',
          date: record.updatedAt,
        })),
        ...data.photos.map((photo) => ({
          id: photo.id,
          label: 'Fotografía añadida',
          detail: data.periods.find((period) => period.id === photo.periodId)?.name ?? 'Seguimiento visual',
          date: Date.parse(photo.takenAt) || 0,
        })),
      ].sort((a, b) => b.date - a.date).slice(0, 3)
    : [];

  return (
    <div className="stack dashboard">
      {ack !== true && (
        <StorageNotice>
          <div style={{ marginTop: '.6rem' }}>
            <Button small variant="secondary" onClick={() => run(() => repo.settings.set('storageWarningAck', true))}>Entendido</Button>
          </div>
        </StorageNotice>
      )}

      <header className="dashboard-heading">
        <div>
          <h1>Panel principal</h1>
          <p className="muted">Resumen de tus proyectos y seguimiento fenológico.</p>
        </div>
        {projects.length > 1 && <ProjectSwitcher />}
      </header>

      <section className="dashboard-summary" aria-label="Resumen general">
        <Link to="/proyectos" className="summary-tile"><strong>{String(projects.length).padStart(2, '0')}</strong><span>Proyectos</span></Link>
        <Link to="/proyectos" className="summary-tile"><strong>{totalPlants}</strong><span>Plantas</span></Link>
        <Link to="/registros" className="summary-tile"><strong>{totalRecords}</strong><span>Registros</span></Link>
      </section>

      <section className="stack dashboard-section">
        <div className="section-heading"><h2>Proyectos recientes</h2><Link className="btn btn-secondary btn-sm" to="/proyectos">Ver todos</Link></div>
        {recentProjects.length ? (
          <div className="recent-projects">
            {recentProjects.map((item) => (
              <Link className="recent-project-card" key={item.id} to={`/proyectos/${item.id}`}>
                <strong>{item.name}</strong>
                <span className="muted">{[item.species, item.location].filter(Boolean).join(' · ') || 'Proyecto de seguimiento'}</span>
                <span className="project-status-row"><span>{counts?.[item.id]?.plants ?? 0} plantas · Actualizado</span><b>{item.id === project?.id ? 'Activo' : dateTime(item.updatedAt)}</b></span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="empty dashboard-empty"><p>Aún no hay proyectos de seguimiento.</p><Link className="btn btn-primary" to="/proyectos">Crear primer proyecto</Link></div>
        )}
      </section>

      {project && (
        <section className="stack dashboard-section">
          <div className="section-heading">
            <div><h2>Seguimiento actual</h2><p className="muted">{project.name}{project.species ? ` · ${project.species}` : ''}</p></div>
            <Link className="btn btn-ghost btn-sm" to={`/proyectos/${project.id}`}>Abrir proyecto</Link>
          </div>
          <div className="current-followup card">
            {lastPeriod && data ? (
              <>
                <div className="row between"><strong>{lastPeriod.name}</strong><span className="badge">Último periodo con datos</span></div>
                <span className="muted">{formatDate(lastPeriod.startDate)}</span>
                <div className="dashboard-means">
                  {fields.map((field) => {
                    const mean = fieldMean(data.records, lastPeriod.id, field.id);
                    return <div className="mean-tile" key={field.id}><strong>{formatNumber(mean.mean, field.decimals)}{field.unit ? ` ${field.unit}` : ''}</strong><span>Promedio de {field.name.toLowerCase()} · n={mean.n}</span></div>;
                  })}
                  {fields.length === 0 && <p className="muted">Agrega campos numéricos en la configuración del proyecto.</p>}
                </div>
              </>
            ) : (
              <div className="empty"><p>Todavía no hay mediciones. Crea un periodo y registra las primeras observaciones.</p><Link className="btn btn-primary" to="/registros">Ir a registros</Link></div>
            )}
          </div>
        </section>
      )}

      <section className="stack dashboard-section">
        <div className="section-heading"><h2>Actividad reciente</h2></div>
        {latestActivity.length ? (
          <div className="activity-list">
            {latestActivity.map((activity) => <div className="activity-row" key={activity.id}><span>{activity.label}<small>{activity.detail}</small></span><strong>{activity.date ? dateTime(activity.date) : 'Fecha no disponible'}</strong></div>)}
          </div>
        ) : <p className="muted">La actividad de tus mediciones y fotografías aparecerá aquí.</p>}
      </section>
    </div>
  );
}
