import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/ui';
import type { Project } from '../domain/types';
import { repo } from '../repositories/repo';

export function useCurrentProject() {
  const projects = useLiveQuery(() => repo.projects.list(), []);
  const currentId = useLiveQuery(() => repo.settings.get<string>('currentProjectId'), []);
  const loading = projects === undefined || currentId === undefined;
  const project = useMemo<Project | null>(
    () => (loading ? null : projects!.find((p) => p.id === currentId) ?? projects![0] ?? null),
    [loading, projects, currentId],
  );
  const setCurrent = (id: string) => repo.settings.set('currentProjectId', id);
  return { loading, projects: projects ?? [], project, setCurrent };
}

export function ProjectGate({ children }: { children: (p: Project) => ReactNode }) {
  const { loading, project } = useCurrentProject();
  if (loading) return null;
  if (!project)
    return (
      <EmptyState title="Aún no hay proyectos">
        <p>Crea un proyecto para empezar a registrar mediciones.</p>
        <Link className="btn btn-primary" to="/proyectos">
          Ir a Proyectos
        </Link>
      </EmptyState>
    );
  return <>{children(project)}</>;
}

export function ProjectSwitcher() {
  const { projects, project, setCurrent } = useCurrentProject();
  if (projects.length < 2 || !project) return null;
  return (
    <label className="field" style={{ maxWidth: 360 }}>
      <span>Proyecto activo</span>
      <select value={project.id} onChange={(e) => setCurrent(e.target.value)}>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function useObjectUrl(blob?: Blob) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}
