import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Button, Modal, useUi } from '../../components/ui';
import { todayISO, formatDate } from '../../domain/format';
import type { PeriodPhoto } from '../../domain/types';
import { useObjectUrl } from '../../hooks/useCurrent';
import { repo } from '../../repositories/repo';

export function PhotoImg({ photo, full, onClick, alt }: { photo: PeriodPhoto; full?: boolean; onClick?: () => void; alt?: string }) {
  const url = useObjectUrl(full ? photo.blob : photo.thumb);
  return url ? <img src={url} alt={alt ?? photo.caption ?? 'Fotografía del periodo'} onClick={onClick} loading="lazy" /> : null;
}

export function PhotoViewer({ photo, onClose }: { photo: PeriodPhoto; onClose: () => void }) {
  return (
    <Modal title={photo.caption || `Foto del ${formatDate(photo.takenAt)}`} onClose={onClose} wide>
      <PhotoImg photo={photo} full />
      <p className="muted">Tomada el {formatDate(photo.takenAt)}</p>
    </Modal>
  );
}

export function PhotosPanel({ projectId, periodId }: { projectId: string; periodId: string }) {
  const photos = useLiveQuery(() => repo.photos.byPeriod(periodId), [periodId]);
  const { run, confirm } = useUi();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<PeriodPhoto | null>(null);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    for (const f of Array.from(files)) await run(() => repo.photos.add(projectId, periodId, f, todayISO()));
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  const del = async (p: PeriodPhoto) => {
    if (await confirm({ title: 'Eliminar fotografía', message: 'La fotografía se borrará de este dispositivo.', confirmLabel: 'Eliminar', danger: true }))
      await run(() => repo.photos.remove(p.id), 'Fotografía eliminada');
  };

  return (
    <section className="card stack">
      <div className="row between">
        <div>
          <h2 style={{ marginBottom: 0 }}>Fotografías del periodo</h2>
          <p className="muted" style={{ margin: 0 }}>
            Una foto representativa del conjunto de plantas; puedes agregar más. No se envían a ningún servidor.
          </p>
        </div>
        <div className="row">
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
          <Button small disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Procesando…' : '+ Agregar foto'}
          </Button>
        </div>
      </div>
      {photos?.length === 0 && <p className="muted">Este periodo todavía no tiene fotografías.</p>}
      <div className="photo-grid">
        {photos?.map((p) => (
          <div className="photo" key={p.id}>
            {p.isCover && <span className="badge">Portada</span>}
            <PhotoImg photo={p} onClick={() => setViewing(p)} />
            <div className="cap">
              <input
                aria-label="Descripción"
                placeholder="Descripción"
                defaultValue={p.caption ?? ''}
                style={{ minHeight: 32, padding: '.2rem .4rem', fontSize: '.8rem' }}
                onBlur={(e) => e.target.value !== (p.caption ?? '') && run(() => repo.photos.updateCaption(p.id, e.target.value))}
              />
              <div className="row" style={{ marginTop: 4, gap: 2 }}>
                {!p.isCover && (
                  <Button small variant="ghost" onClick={() => run(() => repo.photos.setCover(periodId, p.id))}>
                    Portada
                  </Button>
                )}
                <Button small variant="ghost" onClick={() => del(p)}>
                  Borrar
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
      {viewing && <PhotoViewer photo={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}
