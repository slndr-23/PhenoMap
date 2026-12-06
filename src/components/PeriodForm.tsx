import { useState } from 'react';
import { todayISO } from '../domain/format';
import type { Period } from '../domain/types';
import { repo } from '../repositories/repo';
import { Button, Field, Modal, useUi } from './ui';

export function PeriodForm({
  projectId,
  period,
  suggestedName,
  onClose,
  onSaved,
}: {
  projectId: string;
  period?: Period;
  suggestedName?: string;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const { run } = useUi();
  const [name, setName] = useState(period?.name ?? suggestedName ?? '');
  const [start, setStart] = useState(period?.startDate ?? todayISO());
  const [end, setEnd] = useState(period?.endDate ?? '');
  const [notes, setNotes] = useState(period?.notes ?? '');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = await run(
      () => repo.periods.save(projectId, { name, startDate: start, endDate: end || undefined, notes: notes || undefined }, period?.id),
      'Periodo guardado',
    );
    if (id) {
      onSaved?.(id);
      onClose();
    }
  };

  return (
    <Modal title={period ? 'Editar periodo' : 'Nuevo periodo'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="Nombre *" hint="Por ejemplo: Semana 1, Quincena 2, Mes 3…">
          <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <div className="grid-2 period-date-grid">
          <Field label="Fecha de inicio *">
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
          </Field>
          <Field label="Fecha de fin">
            <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <Field label="Notas">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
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
