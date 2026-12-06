import { fieldLabel, formatDate, formatNumber } from '../domain/format';
import { fieldMean, numericFields, sortPeriods } from '../domain/stats';
import type { Bundle } from '../domain/types';
import { downloadBlob, slug } from '../lib/download';
import { blobToDataURL } from '../lib/image';

const TEAL: [number, number, number] = [23, 107, 104];
const TEXT: [number, number, number] = [32, 51, 52];
const GRID: [number, number, number] = [216, 228, 226];
const GOLD: [number, number, number] = [215, 164, 65];

export async function exportPdf(b: Bundle) {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 14;
  let y = 0;
  const last = () => (doc as any).lastAutoTable.finalY as number;
  const ensure = (h: number) => {
    if (y + h > 285) {
      doc.addPage();
      y = M;
    }
  };
  const h2 = (t: string) => {
    ensure(14);
    doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...TEAL);
    doc.text(t, M, y);
    y += 6;
  };

  const periods = sortPeriods(b.periods);
  const withData = periods.filter((p) => b.records.some((r) => r.periodId === p.id));
  const nf = numericFields(b.fields);
  const fields = b.fields.filter((f) => f.enabled).sort((a, c) => a.order - c.order);

  // Encabezado
  doc.setFillColor(...TEAL).rect(0, 0, W, 28, 'F');
  doc.setFillColor(...GOLD).rect(0, 28, W, 1.5, 'F');
  doc.setTextColor(255, 255, 255).setFont('helvetica', 'bold').setFontSize(20).text('PhenoMap', M, 14);
  doc.setFont('helvetica', 'normal').setFontSize(10).text('Seguimiento fenológico', M, 21);
  y = 40;
  doc.setTextColor(...TEXT).setFont('helvetica', 'bold').setFontSize(16).text(b.project.name, M, y);
  y += 7;
  doc.setFont('helvetica', 'normal').setFontSize(10);
  const meta = [
    b.project.species && `Especie: ${b.project.species}`,
    b.project.location && `Ubicación: ${b.project.location}`,
    `Plantas: ${b.plants.length} · Periodos: ${b.periods.length}`,
    `Exportado: ${new Date().toLocaleString('es')}`,
  ].filter(Boolean) as string[];
  meta.forEach((l) => {
    doc.text(l, M, y);
    y += 5;
  });
  if (b.project.description) {
    const lines = doc.splitTextToSize(b.project.description, W - 2 * M);
    doc.text(lines, M, y);
    y += lines.length * 5;
  }
  doc.setFontSize(8).setTextColor(100, 100, 100);
  doc.text('Documento de consulta. No es una copia de seguridad restaurable de PhenoMap.', M, y + 2);
  y += 10;

  // Promedios
  if (withData.length && nf.length) {
    h2('Promedios por periodo');
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [['Periodo', 'Inicio', ...nf.map(fieldLabel)]],
      body: withData.map((p) => [
        p.name,
        formatDate(p.startDate),
        ...nf.map((f) => {
          const m = fieldMean(b.records, p.id, f.id);
          return m.mean === null ? '—' : `${formatNumber(m.mean, f.decimals)} (n=${m.n})`;
        }),
      ]),
      styles: { fontSize: 8, textColor: TEXT, lineColor: GRID },
      headStyles: { fillColor: TEAL },
      alternateRowStyles: { fillColor: [244, 248, 248] },
    });
    y = last() + 8;

    // Gráficos de evolución
    h2('Evolución de los promedios');
    for (const f of nf) {
      if (!withData.some((p) => fieldMean(b.records, p.id, f.id).mean !== null)) continue; // sin datos reales, sin gráfico
      ensure(62);
      lineChart(
        doc,
        M,
        y,
        W - 2 * M,
        52,
        fieldLabel(f),
        withData.map((p) => p.name),
        withData.map((p) => fieldMean(b.records, p.id, f.id).mean),
        f.decimals,
      );
      y += 60;
    }
  }

  // Mediciones por periodo
  if (withData.length) {
    doc.addPage();
    y = M;
    h2('Mediciones por periodo');
    for (const p of withData) {
      ensure(30);
      doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...TEXT);
      doc.text(`${p.name} · ${formatDate(p.startDate)}${p.endDate ? ` → ${formatDate(p.endDate)}` : ''}`, M, y);
      y += 2;
      const rows = b.plants
        .map((pl) => ({ pl, r: b.records.find((x) => x.periodId === p.id && x.plantId === pl.id) }))
        .filter((x) => x.r)
        .map(({ pl, r }) => [
          pl.code,
          ...fields.map((f) => {
            const v = r!.values[f.id];
            return typeof v === 'number' ? formatNumber(v, f.decimals) : v ?? '—';
          }),
        ]);
      autoTable(doc, {
        startY: y,
        margin: { left: M, right: M },
        head: [['Planta', ...fields.map(fieldLabel)]],
        body: rows as string[][],
        styles: { fontSize: 8, textColor: TEXT, lineColor: GRID },
        headStyles: { fillColor: TEAL },
      });
      y = last() + 7;
    }
  }

  // Fotografías (portada de cada periodo)
  const covers = periods
    .map((p) => {
      const list = b.photos.filter((x) => x.periodId === p.id).sort((x, z) => x.order - z.order);
      return { p, ph: list.find((x) => x.isCover) ?? list[0] };
    })
    .filter((x) => x.ph);
  if (covers.length) {
    doc.addPage();
    y = M;
    h2('Historial fotográfico');
    const cw = 56;
    const ch = 42;
    const gap = 5;
    let col = 0;
    for (const { p, ph } of covers) {
      if (col === 0) ensure(ch + 14);
      const x = M + col * (cw + gap);
      doc.addImage(await blobToDataURL(ph!.thumb), 'JPEG', x, y, cw, ch);
      doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...TEXT).text(p.name, x, y + ch + 4);
      doc.setFont('helvetica', 'normal').text(formatDate(ph!.takenAt), x, y + ch + 8);
      col++;
      if (col === 3) {
        col = 0;
        y += ch + 14;
      }
    }
  }

  // Pie de página
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(8).setTextColor(120, 120, 120).text(`PhenoMap · ${b.project.name} · ${i}/${n}`, M, 292);
  }

  await downloadBlob(doc.output('blob'), `phenomap-${slug(b.project.name)}.pdf`);
}

function lineChart(doc: any, x: number, y: number, w: number, h: number, title: string, labels: string[], vals: (number | null)[], decimals: number) {
  doc.setDrawColor(...GRID).setLineWidth(0.3).rect(x, y, w, h);
  doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor(...TEXT).text(title, x + 3, y + 5);
  const nums = vals.filter((v): v is number => v !== null);
  if (!nums.length) return;
  let lo = Math.min(...nums);
  let hi = Math.max(...nums);
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  const px = x + 16;
  const pw = w - 22;
  const py = y + 10;
  const ph = h - 22;
  const X = (i: number) => px + (labels.length === 1 ? pw / 2 : (i * pw) / (labels.length - 1));
  const Y = (v: number) => py + ph - ((v - lo) / (hi - lo)) * ph;
  doc.setFontSize(7).setFont('helvetica', 'normal').setTextColor(90, 90, 90);
  doc.text(formatNumber(hi, decimals), px - 2, py + 2, { align: 'right' });
  doc.text(formatNumber(lo, decimals), px - 2, py + ph, { align: 'right' });
  doc.setDrawColor(...GRID).line(px, py + ph, px + pw, py + ph);
  const step = Math.ceil(labels.length / 8);
  labels.forEach((l, i) => {
    if (i % step === 0) doc.text(l.length > 12 ? `${l.slice(0, 11)}…` : l, X(i), py + ph + 6, { align: 'center' });
  });
  doc.setDrawColor(...TEAL).setLineWidth(0.7);
  for (let i = 1; i < vals.length; i++) {
    const a = vals[i - 1];
    const c = vals[i];
    if (a !== null && c !== null) doc.line(X(i - 1), Y(a), X(i), Y(c));
  }
  doc.setFillColor(...TEAL);
  vals.forEach((v, i) => {
    if (v === null) return;
    doc.circle(X(i), Y(v), 1, 'F');
    doc.setTextColor(...TEXT).text(formatNumber(v, decimals), X(i), Y(v) - 2, { align: 'center' });
  });
}
