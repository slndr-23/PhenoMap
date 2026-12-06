import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, EmptyState, Field, Modal, useUi } from '../../components/ui';
import type { Project } from '../../domain/types';
import { useCurrentProject } from '../../hooks/useCurrent';
import { repo } from '../../repositories/repo';

function ProjectForm({ project, onClose }: { project?: Project; onClose: () => void }) {
  const { run } = useUi();
  const { setCurrent } = useCurrentProject();
  const nav = useNavigate();
  const [name, setName] = useState(project?.name ?? '');
  const [species, setSpecies] = useState(project?.species ?? '');
  const [location, setLocation] = useState(project?.location ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [defaults, setDefaults] = useState(true);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return run(async () => Promise.reject(new Error('El proyecto necesita un nombre.')));
    const data = { name: name.trim(), species: species.trim() || undefined, location: location.trim() || undefined, description: description.trim() || undefined };
    if (project) {
      const ok = await run(() => repo.projects.update(project.id, data), 'Proyecto actualizado');
      if (ok !== undefined) onClose();
    } else {
      const created = await run(() => repo.projects.create(data, defaults), 'Proyecto creado');
      if (created) {
        await setCurrent(created.id);
        onClose();
        nav(`/proyectos/${created.id}`);
      }
    }
  };

  return (
    <Modal title={project ? 'Editar proyecto' : 'Nuevo proyecto'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="Nombre *"><input value={name} onChange={(e) => setName(e.target.value)} autoFocus required /></Field>
        <Field label="Especie"><input value={species} onChange={(e) => setSpecies(e.target.value)} /></Field>
        <Field label="Ubicación"><input value={location} onChange={(e) => setLocation(e.target.value)} /></Field>
        <Field label="Descripción"><textarea value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        {!project && (
          <label className="check"><input type="checkbox" checked={defaults} onChange={(e) => setDefaults(e.target.checked)} />Incluir campos sugeridos (altura, diámetro, hojas y estado fenológico). Podrás editarlos.</label>
        )}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit">Guardar</Button>
        </div>
      </form>
    </Modal>
  );
}

function updatedLabel(timestamp: number) {
  return new Intl.DateTimeFormat('es-PA', { dateStyle: 'medium' }).format(timestamp);
}

export default function Projects() {
  const projects = useLiveQuery(() => repo.projects.list(), []);
  const counts = useLiveQuery(() => repo.projects.countsAll(), []);
  const { project: current, setCurrent } = useCurrentProject();
  const { confirm, run } = useUi();
  const nav = useNavigate();
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('es');
    return (projects ?? []).filter((project) =>
      [project.name, project.species, project.location, project.description]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase('es').includes(normalized)),
    );
  }, [projects, query]);

  const remove = async (project: Project) => {
    const itemCounts = counts?.[project.id];
    const ok = await confirm({
      title: 'Eliminar proyecto',
      message: `Se eliminará «${project.name}» con sus ${itemCounts?.plants ?? 0} plantas, ${itemCounts?.periods ?? 0} periodos, mediciones y fotografías. Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar', danger: true,
    });
    if (ok) await run(() => repo.projects.remove(project.id), 'Proyecto eliminado');
  };

  return (
    <div className="stack projects-page">
      <header className="projects-heading">
        <div><h1>Proyectos</h1><p className="muted">Gestiona tus cultivos y su seguimiento.</p></div>
        <Button onClick={() => setEditing('new')}><span aria-hidden="true">＋</span> Crear</Button>
      </header>

      <section className="projects-tools">
        <Field label="Buscar proyecto">
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nombre, especie o ubicación" aria-label="Buscar proyecto por nombre, especie o ubicación" />
        </Field>
        <p className="muted">{filtered.length} {filtered.length === 1 ? 'proyecto' : 'proyectos'}</p>
      </section>

      {projects?.length === 0 && <EmptyState title="No hay proyectos"><p>Crea el primero para empezar.</p><Button onClick={() => setEditing('new')}>Crear proyecto</Button></EmptyState>}
      {projects && projects.length > 0 && filtered.length === 0 && <EmptyState title="No encontramos proyectos"><p>Prueba otra búsqueda por nombre, especie o ubicación.</p></EmptyState>}

      <div className="project-cards">
        {filtered.map((project) => {
          const itemCounts = counts?.[project.id];
          const isCurrent = current?.id === project.id;
          return (
            <article key={project.id} className="project-card">
              <div className="project-card-heading">
                <div><h2>{project.name}</h2><p className="muted">{[project.species, project.location].filter(Boolean).join(' · ') || 'Sin especie ni ubicación'}</p></div>
                {isCurrent && <span className="badge">Activo</span>}
              </div>
              <p className="project-card-meta">{itemCounts?.plants ?? 0} plantas <span aria-hidden="true">·</span> Actualizado {updatedLabel(project.updatedAt)}</p>
              <div className="project-status-row"><span>Estado del seguimiento</span><b>{isCurrent ? 'Proyecto activo' : 'Disponible'}</b></div>
              <div className="project-card-actions">
                <Button onClick={() => nav(`/proyectos/${project.id}`)}>Ver proyecto</Button>
                {!isCurrent && <Button small variant="secondary" onClick={() => run(() => setCurrent(project.id), 'Proyecto activo cambiado')}>Usar como activo</Button>}
                <Button small variant="ghost" onClick={() => setEditing(project)}>Editar</Button>
                <Button small variant="ghost" onClick={() => remove(project)}>Eliminar</Button>
              </div>
            </article>
          );
        })}
      </div>
      {editing && <ProjectForm project={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
