import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import type { PreparedBackup } from '../../backups/phenomapBackup';
import { StorageNotice } from '../../components/StorageNotice';
import { Button, Field, Modal, useUi } from '../../components/ui';
import { repo } from '../../repositories/repo';
import InstitutionLogos from '../../components/InstitutionLogos';

const mb = (n?: number) => (n === undefined ? '—' : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default function Settings() {
  const { run } = useUi();
  const lastExport = useLiveQuery(() => repo.settings.get<number>('lastExportAt'), []);
  const lastBackup = useLiveQuery(() => repo.settings.get<number>('lastBackupAt'), []);
  const lastImport = useLiveQuery(() => repo.settings.get<number>('lastBackupImportAt'), []);
  const projects = useLiveQuery(() => repo.projects.list(), []);
  const projectCounts = useLiveQuery(() => repo.projects.countsAll(), []);
  const [est, setEst] = useState<{ usage?: number; quota?: number }>({});
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [pendingBackup, setPendingBackup] = useState<PreparedBackup | null>(null);
  const [wiping, setWiping] = useState(false);
  const [word, setWord] = useState('');
  const backupInput = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    setEst((await navigator.storage?.estimate?.()) ?? {});
    setPersisted((await navigator.storage?.persisted?.()) ?? null);
  };
  useEffect(() => {
    refresh();
  }, []);

  const requestPersist = async () => {
    const ok = await navigator.storage?.persist?.();
    await refresh();
    return ok;
  };

  const openExport = () => {
    setSelectedProjectIds((projects ?? []).map((project) => project.id));
    setExportOpen(true);
  };

  const toggleProject = (projectId: string) => {
    setSelectedProjectIds((selected) =>
      selected.includes(projectId) ? selected.filter((id) => id !== projectId) : [...selected, projectId],
    );
  };

  const saveBackup = async () => {
    setBackupBusy(true);
    try {
      const created = await run(
        async () => (await import('../../backups/phenomapBackup')).exportBackup(selectedProjectIds),
        'Copia descargada',
      );
      if (created) setExportOpen(false);
    } finally {
      setBackupBusy(false);
    }
  };

  const selectBackup = async (file?: File) => {
    if (!file) return;
    setBackupBusy(true);
    try {
      const prepared = await run(() => import('../../backups/phenomapBackup').then((module) => module.prepareBackup(file)));
      if (prepared) setPendingBackup(prepared);
    } finally {
      setBackupBusy(false);
      if (backupInput.current) backupInput.current.value = '';
    }
  };

  const restoreBackup = async () => {
    if (!pendingBackup) return;
    setBackupBusy(true);
    try {
      const restored = await run(() => pendingBackup.restore(), 'Copia importada correctamente');
      if (restored) {
        setPendingBackup(null);
        await refresh();
      }
    } finally {
      setBackupBusy(false);
    }
  };

  const wipe = async () => {
    const ok = await run(() => repo.wipeAll(), 'Todos los datos fueron eliminados');
    if (ok !== undefined) {
      setWiping(false);
      setWord('');
      refresh();
    }
  };

  return (
    <div className="stack">
      <h1>Ajustes</h1>
      <StorageNotice />

      <section className="card stack">
        <h2>Instituciones académicas</h2>
        <InstitutionLogos variant="large" showNames />
      </section>

      <section className="card stack">
        <h2>Almacenamiento</h2>
        <p>
          Espacio usado: <strong>{mb(est.usage)}</strong> de {mb(est.quota)} disponibles para esta aplicación.
        </p>
        <p>
          Almacenamiento persistente:{' '}
          {persisted === null ? (
            <span className="muted">no disponible en este navegador</span>
          ) : persisted ? (
            <span className="badge">Concedido</span>
          ) : (
            <span className="badge warn">No concedido</span>
          )}
        </p>
        <p className="muted">
          El almacenamiento persistente reduce el riesgo de que el navegador borre los datos por falta de espacio, pero no protege contra borrado manual, desinstalación o pérdida del dispositivo.
        </p>
        {persisted === false && (
          <div>
            <Button variant="secondary" onClick={() => run(requestPersist, 'Solicitud enviada')}>
              Solicitar almacenamiento persistente
            </Button>
          </div>
        )}
      </section>

      <section className="card stack">
        <h2>Excel y PDF</h2>
        <p>Sirven para consultar o compartir un proyecto. No permiten recuperar los datos en PhenoMap.</p>
        <p className="muted">{lastExport ? `Última exportación: ${new Date(lastExport).toLocaleString('es')}` : 'Aún no has exportado nada.'}</p>
      </section>

      <section className="card stack">
        <h2>Copia de seguridad</h2>
        <p><strong>Exportar:</strong> guarda los proyectos que selecciones, con sus mediciones y fotos.</p>
        <p><strong>Importar:</strong> recupera ese archivo en este dispositivo.</p>
        <div className="row">
          <Button disabled={backupBusy || projects?.length === 0} onClick={openExport}>
            Exportar copia
          </Button>
          <Button variant="secondary" disabled={backupBusy} onClick={() => backupInput.current?.click()}>
            Importar copia
          </Button>
          <input
            ref={backupInput}
            className="visually-hidden"
            type="file"
            accept=".phenomap,application/zip,application/octet-stream"
            onChange={(event) => selectBackup(event.target.files?.[0])}
            tabIndex={-1}
          />
        </div>
        <p className="muted">
          {lastBackup ? `Última copia exportada: ${new Date(lastBackup).toLocaleString('es')}` : 'Aún no has creado una copia.'}
          {lastImport ? ` Última importación: ${new Date(lastImport).toLocaleString('es')}.` : ''}
        </p>
      </section>

      <section className="card stack">
        <h2>Privacidad</h2>
        <p>PhenoMap no tiene cuentas ni servidor. Fotografías y registros se guardan en IndexedDB, dentro de este navegador, y la aplicación funciona sin conexión después de la primera carga.</p>
      </section>

      <section className="card stack">
        <h2>Zona de peligro</h2>
        <p>Elimina todos los proyectos, mediciones y fotografías de este dispositivo.</p>
        <div>
          <Button variant="danger" onClick={() => setWiping(true)}>
            Borrar todos los datos
          </Button>
        </div>
      </section>

      {wiping && (
        <Modal title="Borrar todos los datos" onClose={() => setWiping(false)}>
          <div className="stack">
            <p>Esta acción es permanente y no se puede deshacer. Escribe <strong>BORRAR</strong> para confirmar.</p>
            <Field label="Confirmación">
              <input value={word} onChange={(e) => setWord(e.target.value)} autoFocus />
            </Field>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button variant="secondary" onClick={() => setWiping(false)}>
                Cancelar
              </Button>
              <Button variant="danger" disabled={word.trim().toUpperCase() !== 'BORRAR'} onClick={wipe}>
                Borrar definitivamente
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {exportOpen && (
        <Modal title="Exportar copia de seguridad" onClose={() => !backupBusy && setExportOpen(false)}>
          <div className="stack">
            <p>Marca los proyectos que deseas guardar.</p>
            <label className="check backup-select-all">
              <input
                type="checkbox"
                checked={selectedProjectIds.length === (projects?.length ?? 0)}
                onChange={(event) =>
                  setSelectedProjectIds(event.target.checked ? (projects ?? []).map((project) => project.id) : [])
                }
              />
              Seleccionar todos
            </label>
            <div className="backup-project-list">
              {(projects ?? []).map((project) => {
                const counts = projectCounts?.[project.id];
                return (
                  <label className="backup-project-option" key={project.id}>
                    <input
                      type="checkbox"
                      checked={selectedProjectIds.includes(project.id)}
                      onChange={() => toggleProject(project.id)}
                    />
                    <span>
                      <strong>{project.name}</strong>
                      <small>
                        {counts?.plants ?? 0} planta(s) · {counts?.periods ?? 0} periodo(s) · {counts?.records ?? 0} registro(s)
                      </small>
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="muted">{selectedProjectIds.length} de {projects?.length ?? 0} proyecto(s) seleccionado(s).</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button variant="secondary" disabled={backupBusy} onClick={() => setExportOpen(false)}>
                Cancelar
              </Button>
              <Button disabled={backupBusy || selectedProjectIds.length === 0} onClick={saveBackup}>
                {backupBusy ? 'Exportando…' : 'Exportar selección'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {pendingBackup && (
        <Modal title="Importar copia de seguridad" onClose={() => !backupBusy && setPendingBackup(null)}>
          <div className="stack">
            <p><strong>{pendingBackup.fileName}</strong></p>
            <p className="muted">
              Copia del {new Date(pendingBackup.exportedAt).toLocaleString('es')}. Contiene{' '}
              {pendingBackup.summary.projects} proyecto(s), {pendingBackup.summary.plants} planta(s),{' '}
              {pendingBackup.summary.periods} periodo(s), {pendingBackup.summary.records} registro(s) y{' '}
              {pendingBackup.summary.photos} foto(s).
            </p>
            <div className="backup-project-list" aria-label="Proyectos incluidos en la copia">
              {pendingBackup.summary.projectDetails.map((project) => (
                <div className="backup-project-preview" key={project.id}>
                  <strong>{project.name}</strong>
                  <small>
                    {[project.species, project.location].filter(Boolean).join(' · ') || 'Sin especie ni ubicación'}
                  </small>
                  <small>
                    {project.plants} planta(s) · {project.periods} periodo(s) · {project.records} registro(s) · {project.photos} foto(s)
                  </small>
                </div>
              ))}
            </div>
            {(projects?.length ?? 0) > 0 ? (
              <div className="notice danger" role="alert">
                <strong>Este dispositivo ya tiene {projects!.length} proyecto(s).</strong>
                <p style={{ margin: '.25rem 0 0' }}>
                  Si sobrescribes, perderás todos los proyectos y datos actuales. Serán reemplazados por los de esta copia.
                </p>
              </div>
            ) : (
              <p>Se copiarán todos los datos guardados en este archivo.</p>
            )}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button variant="secondary" disabled={backupBusy} onClick={() => setPendingBackup(null)}>
                Cancelar
              </Button>
              <Button
                variant={(projects?.length ?? 0) > 0 ? 'danger' : 'primary'}
                disabled={backupBusy}
                onClick={restoreBackup}
              >
                {backupBusy ? 'Importando…' : (projects?.length ?? 0) > 0 ? 'Sobrescribir' : 'Importar'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
      <p className="muted">PhenoMap v0.1 (versión preliminar)</p>
    </div>
  );
}
