import { useState } from 'react';
import { repo } from '../repositories/repo';
import { Button, useUi } from './ui';

export function ExportButtons({ projectId }: { projectId: string }) {
  const { run } = useUi();
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);

  const go = async (kind: 'xlsx' | 'pdf') => {
    setBusy(kind);
    await run(async () => {
      const bundle = await repo.bundle(projectId);
      if (kind === 'xlsx') await (await import('../exporters/excel')).exportExcel(bundle);
      else await (await import('../exporters/pdf')).exportPdf(bundle);
      await repo.settings.set('lastExportAt', Date.now());
    }, 'Archivo generado');
    setBusy(null);
  };

  return (
    <div className="row">
      <Button small variant="secondary" disabled={!!busy} onClick={() => go('xlsx')}>
        {busy === 'xlsx' ? 'Generando…' : 'Exportar Excel'}
      </Button>
      <Button small variant="secondary" disabled={!!busy} onClick={() => go('pdf')}>
        {busy === 'pdf' ? 'Generando…' : 'Exportar PDF'}
      </Button>
    </div>
  );
}
