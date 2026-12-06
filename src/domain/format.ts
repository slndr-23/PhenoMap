import type { MeasurementField } from './types';

export const plantCode = (seq: number) => `P-${String(seq).padStart(2, '0')}`;

export function formatNumber(v: number | null | undefined, decimals = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toLocaleString('es', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function formatDate(iso?: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const fieldLabel = (f: MeasurementField) => (f.unit ? `${f.name} (${f.unit})` : f.name);

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const DEFAULT_FIELDS: Omit<MeasurementField, 'id' | 'projectId' | 'order' | 'enabled'>[] = [
  { name: 'Altura', unit: 'cm', type: 'number', decimals: 1, category: 'Crecimiento' },
  { name: 'Diámetro del tallo', unit: 'mm', type: 'number', decimals: 1, category: 'Crecimiento' },
  { name: 'Número de hojas', unit: '', type: 'number', decimals: 0, category: 'Hojas' },
  { name: 'Estado fenológico', unit: '', type: 'text', decimals: 0, category: 'Observaciones' },
];
