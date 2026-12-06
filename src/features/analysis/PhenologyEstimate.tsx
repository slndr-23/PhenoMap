import { useState } from 'react';
import { formatDate } from '../../domain/format';
import type { Bundle, Period } from '../../domain/types';
import { findPhenologyFields, getTreatment, preparePhenologyFeatures, studyWeek, TREATMENTS } from './phenologyInputs';
import type { Treatment } from './phenologyInputs';
import { predictPhenology } from './phenologyModel';

export default function PhenologyEstimate({ data, periods }: { data: Bundle; periods: Period[] }) {
  const [periodId, setPeriodId] = useState('');
  const [treatment, setTreatment] = useState<Treatment>();
  const [manualWeek, setManualWeek] = useState('');
  const [result, setResult] = useState<{ key: string; stage: string }>();

  const setup = findPhenologyFields(data.fields);
  const period = periods.find((p) => p.id === periodId) ?? periods[0];
  const records = data.records.filter((record) => record.periodId === period.id);
  const fieldId = 'fields' in setup ? setup.fields.treatment.id : undefined;
  const firstTreatment = fieldId ? records.map((record) => getTreatment(record.values[fieldId])).find(Boolean) : undefined;
  const selectedTreatment = treatment ?? firstTreatment ?? 'azul';
  const namedWeek = studyWeek(period.name);
  const input = 'fields' in setup
    ? preparePhenologyFeatures(records, setup.fields, namedWeek ?? Number(manualWeek), selectedTreatment)
    : setup;
  const inputKey = 'features' in input ? JSON.stringify([period.id, input.features]) : '';

  return (
    <section className="card stack" aria-labelledby="phenology-title">
      <div className="row between">
        <h2 id="phenology-title">Etapa fenológica estimada</h2>
        <span className="badge warn">Experimental</span>
      </div>
      <p className="muted">Usa las mediciones del tratamiento seleccionado. Modelo del ensayo de chile jalapeño Mixteco, semanas 1 a 10. Verifica la etapa en campo.</p>

      {'error' in setup ? <p className="notice">{setup.error}</p> : (
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          if ('features' in input) setResult({ key: inputKey, stage: predictPhenology(input.features).stage });
        }}>
          <div className="grid-2">
            <label className="field">
              <span>Periodo del ensayo</span>
              <select value={period.id} onChange={(event) => {
                setPeriodId(event.target.value);
                setTreatment(undefined);
                setManualWeek('');
                setResult(undefined);
              }}>
                {periods.map((p) => <option key={p.id} value={p.id}>{p.name} · {formatDate(p.startDate)}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Tratamiento</span>
              <select value={selectedTreatment} onChange={(event) => {
                setTreatment(event.target.value as Treatment);
                setResult(undefined);
              }}>
                {Object.entries(TREATMENTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {namedWeek === undefined && (
              <label className="field">
                <span>Semana del ensayo</span>
                <input type="number" min={1} max={10} step={1} value={manualWeek} onChange={(event) => setManualWeek(event.target.value)} required />
              </label>
            )}
          </div>
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={'error' in input}>Estimar etapa</button>
            {'features' in input && <span className="muted">{input.features[1]} plantas medidas</span>}
          </div>
          <div aria-live="polite">
            {'error' in input && <p className="muted">{input.error}</p>}
            {result && result.key === inputKey && (
              <div className="card soft">Etapa sugerida <strong>{result.stage}</strong></div>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
