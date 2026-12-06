import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { Icon } from './components/Icons';
import { useCurrentProject } from './hooks/useCurrent';
import Analysis from './features/analysis/Analysis';
import Home from './features/home/Home';
import ProjectDetail from './features/projects/ProjectDetail';
import Projects from './features/projects/Projects';
import Records from './features/records/Records';
import Settings from './features/settings/Settings';
import InstitutionLogos from './components/InstitutionLogos';

const NAV = [
  { to: '/', label: 'Inicio', icon: 'home', end: true },
  { to: '/proyectos', label: 'Proyectos', icon: 'folder' },
  { to: '/registros', label: 'Registros', icon: 'records' },
  { to: '/analisis', label: 'Análisis', icon: 'chart' },
  { to: '/ajustes', label: 'Ajustes', icon: 'gear' },
] as const;

export default function App() {
  const { project } = useCurrentProject();
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand-lockup">
          <img className="brand-mark" src="/icon-192.png" alt="" aria-hidden="true" />
          <strong>PhenoMap</strong>
        </div>
        <InstitutionLogos variant="compact" />
        {project && <span className="sub">{project.name}</span>}
      </header>
      <nav className="nav" aria-label="Secciones principales">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={'end' in n ? n.end : false} className={({ isActive }) => (isActive ? 'active' : '')}>
            <span className="nav-icon" aria-hidden="true"><Icon name={n.icon} /></span>
            <span className="nav-label">{n.label}</span>
          </NavLink>
        ))}
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/proyectos" element={<Projects />} />
          <Route path="/proyectos/:id" element={<ProjectDetail />} />
          <Route path="/registros" element={<Records />} />
          <Route path="/analisis" element={<Analysis />} />
          <Route path="/ajustes" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
