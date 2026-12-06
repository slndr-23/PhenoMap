import { fieldLabel, formatNumber } from '../domain/format';
import { fieldMean, mean, numericFields, sortPeriods } from '../domain/stats';
import type { Bundle, MeasurementField, PlantRecord } from '../domain/types';
import { downloadBlob, slug } from '../lib/download';
import { blobToDataURL } from '../lib/image';

const COLORS = {
  teal: 'FF176B68',
  tealSoft: 'FFE4F0EE',
  secondary: 'FF6FA7A1',
  gold: 'FFD7A441',
  background: 'FFF4F8F8',
  text: 'FF203334',
  muted: 'FF587172',
  border: 'FFD8E4E2',
  white: 'FFFFFFFF',
};

const thinBorder = {
  top: { style: 'thin', color: { argb: COLORS.border } },
  left: { style: 'thin', color: { argb: COLORS.border } },
  bottom: { style: 'thin', color: { argb: COLORS.border } },
  right: { style: 'thin', color: { argb: COLORS.border } },
};

const subtleDivider = { style: 'thin', color: { argb: COLORS.border } };
const sectionDivider = { style: 'medium', color: { argb: COLORS.secondary } };

function excelDate(iso?: string): Date | '' {
  if (!iso) return '';
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return year && month && day ? new Date(year, month - 1, day) : '';
}

function styleHeader(row: any) {
  row.height = 32;
  row.eachCell({ includeEmpty: true }, (cell: any) => {
    cell.font = { bold: true, color: { argb: COLORS.white }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.teal } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder;
  });
}

function styleBody(sheet: any, firstRow = 2) {
  for (let rowNumber = firstRow; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    row.height = Math.max(row.height || 0, 22);
    row.eachCell({ includeEmpty: true }, (cell: any) => {
      cell.font = { color: { argb: COLORS.text }, size: 10 };
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.border = { bottom: { style: 'thin', color: { argb: COLORS.border } } };
      if (rowNumber % 2 === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.background } };
    });
  }
}

function styleRows(sheet: any, firstRow: number, lastRow: number, lastColumn: number) {
  for (let rowNumber = firstRow; rowNumber <= lastRow; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    row.height = 22;
    for (let column = 1; column <= lastColumn; column++) {
      const cell = row.getCell(column);
      cell.font = { color: { argb: COLORS.text }, size: 10 };
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.border = { bottom: { style: 'thin', color: { argb: COLORS.border } } };
      if (rowNumber % 2 === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.background } };
    }
  }
}

function mergeBorder(cell: any, border: Record<string, unknown>) {
  cell.border = { ...(cell.border ?? {}), ...border };
}

function formatCompactCells(
  sheet: any,
  firstRow: number,
  lastRow: number,
  noteColumns: number[] = [],
  lastColumn = sheet.columnCount,
) {
  const notes = new Set(noteColumns);
  for (let rowNumber = firstRow; rowNumber <= lastRow; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    for (let column = 1; column <= lastColumn; column++) {
      const cell = row.getCell(column);
      const isNote = notes.has(column);
      cell.alignment = {
        vertical: isNote ? 'top' : 'middle',
        horizontal: isNote ? 'left' : 'center',
        wrapText: true,
      };
      mergeBorder(cell, { right: subtleDivider });
    }
  }
}

function addColumnDividers(sheet: any, firstRow: number, lastRow: number, columns: number[]) {
  for (const column of columns) {
    for (let rowNumber = firstRow; rowNumber <= lastRow; rowNumber++) {
      mergeBorder(sheet.getRow(rowNumber).getCell(column), { left: sectionDivider });
    }
  }
}

function addRowDividers(sheet: any, rows: number[], lastColumn: number) {
  for (const rowNumber of rows) {
    const row = sheet.getRow(rowNumber);
    for (let column = 1; column <= lastColumn; column++) {
      mergeBorder(row.getCell(column), { top: sectionDivider });
    }
  }
}

function numberFormat(field: MeasurementField) {
  return field.decimals > 0 ? `0.${'0'.repeat(field.decimals)}` : '0';
}

function exportNumber(value: number | null, field: MeasurementField) {
  if (value === null) return '';
  return Number(value.toFixed(Math.min(10, Math.max(4, field.decimals + 2))));
}

function paintRange(sheet: any, fromRow: number, toRow: number, fromColumn: number, toColumn: number, fill: string) {
  for (let row = fromRow; row <= toRow; row++) {
    for (let column = fromColumn; column <= toColumn; column++) {
      sheet.getCell(row, column).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
    }
  }
}

function hasMeasurements(record?: PlantRecord) {
  return !!record && Object.values(record.values).some((value) => value !== null && value !== '');
}

function fieldAnalysis(bundle: Bundle, field: MeasurementField) {
  let previous: number | null = null;
  return sortPeriods(bundle.periods).map((period) => {
    const result = fieldMean(bundle.records, period.id, field.id);
    const delta = result.mean !== null && previous !== null ? result.mean - previous : null;
    const pct = delta !== null && previous !== null && previous !== 0 ? delta / previous : null;
    if (result.mean !== null) previous = result.mean;
    return { period, mean: result.mean, n: result.n, delta, pct };
  });
}

export async function buildExcelWorkbook(b: Bundle) {
  const mod: any = await import('exceljs');
  const ExcelJS = mod.default ?? mod;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PhenoMap';
  wb.created = new Date();
  wb.modified = new Date();

  const periods = sortPeriods(b.periods);
  const plants = [...b.plants].sort((a, c) => a.seq - c.seq);
  const withData = periods.filter((period) => b.records.some((record) => record.periodId === period.id));
  const fields = b.fields.filter((field) => field.enabled).sort((a, c) => a.order - c.order);
  const numeric = numericFields(b.fields);
  const recordByPeriodPlant = new Map(b.records.map((record) => [`${record.periodId}:${record.plantId}`, record]));
  const analysisByField = new Map(numeric.map((field) => [field.id, fieldAnalysis(b, field)]));

  // Resumen visual con todos los campos numéricos.
  const summary = wb.addWorksheet('Resumen');
  summary.views = [{ showGridLines: false }];
  summary.properties.defaultRowHeight = 20;
  const summaryColumnCount = Math.max(6, numeric.length + 1);
  summary.columns = Array.from({ length: summaryColumnCount }, (_, index) => ({ width: index === 0 ? 24 : 18 }));
  summary.mergeCells(1, 1, 2, summaryColumnCount);
  paintRange(summary, 1, 2, 1, summaryColumnCount, COLORS.teal);
  summary.getCell('A1').value = 'PhenoMap · Reporte fenológico';
  summary.getCell('A1').font = { bold: true, size: 20, color: { argb: COLORS.white } };
  summary.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left' };
  summary.getRow(1).height = 26;
  summary.getRow(2).height = 26;
  paintRange(summary, 3, 3, 1, summaryColumnCount, COLORS.gold);
  summary.getRow(3).height = 5;

  summary.mergeCells(5, 1, 5, summaryColumnCount);
  summary.getCell('A5').value = b.project.name;
  summary.getCell('A5').font = { bold: true, size: 16, color: { argb: COLORS.teal } };
  summary.getRow(5).height = 26;
  const projectInfo: [string, string][] = [
    ['Especie', b.project.species ?? 'Sin especificar'],
    ['Ubicación', b.project.location ?? 'Sin especificar'],
  ];
  projectInfo.forEach(([label, value], index) => {
    const labelColumn = index === 0 ? 1 : 4;
    const valueColumn = labelColumn + 1;
    summary.getCell(7, labelColumn).value = label;
    summary.getCell(7, labelColumn).font = { bold: true, color: { argb: COLORS.teal } };
    summary.getCell(7, valueColumn).value = value;
    const valueEnd = index === 0 ? 3 : summaryColumnCount;
    if (valueEnd > valueColumn) summary.mergeCells(7, valueColumn, 7, valueEnd);
  });

  const cardStarts = [1, Math.floor(summaryColumnCount / 3) + 1, Math.floor((summaryColumnCount * 2) / 3) + 1];
  const cardEnds = [cardStarts[1] - 1, cardStarts[2] - 1, summaryColumnCount];
  const cards: [number, string][] = [
    [plants.length, 'Plantas'],
    [periods.length, 'Periodos'],
    [b.records.filter(hasMeasurements).length, 'Registros con datos'],
  ];
  cards.forEach(([value, label], index) => {
    summary.mergeCells(9, cardStarts[index], 10, cardEnds[index]);
    const cell = summary.getCell(9, cardStarts[index]);
    cell.value = `${value}\n${label}`;
    cell.font = { bold: true, size: 14, color: { argb: COLORS.teal } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = thinBorder;
  });
  paintRange(summary, 9, 10, 1, summaryColumnCount, COLORS.tealSoft);
  summary.getRow(9).height = 24;
  summary.getRow(10).height = 24;

  summary.getCell('A12').value = 'Descripción';
  summary.getCell('A12').font = { bold: true, color: { argb: COLORS.teal } };
  summary.mergeCells(12, 2, 13, summaryColumnCount);
  summary.getCell('B12').value = b.project.description ?? 'Sin descripción';
  summary.getCell('B12').alignment = { vertical: 'top', wrapText: true };
  summary.getCell('B12').border = thinBorder;

  summary.getCell('A15').value = 'Promedios por periodo';
  summary.getCell('A15').font = { bold: true, size: 12, color: { argb: COLORS.teal } };
  const summaryHeader = summary.getRow(16);
  summaryHeader.values = ['Periodo', ...numeric.map(fieldLabel)];
  styleHeader(summaryHeader);
  withData.forEach((period) => {
    const row = summary.addRow([
      period.name,
      ...numeric.map((field) => exportNumber(fieldMean(b.records, period.id, field.id).mean, field)),
    ]);
    numeric.forEach((field, index) => {
      row.getCell(index + 2).numFmt = numberFormat(field);
    });
  });
  if (!withData.length) summary.getCell('A17').value = 'Todavía no hay mediciones para resumir.';
  styleBody(summary, 17);
  if (withData.length) formatCompactCells(summary, 17, 16 + withData.length, [], summaryColumnCount);
  const noticeRow = Math.max(19, 18 + withData.length);
  summary.getCell(noticeRow, 1).value = 'Documento de consulta. No es una copia de seguridad restaurable de PhenoMap.';
  summary.mergeCells(noticeRow, 1, noticeRow, summaryColumnCount);
  summary.getCell(noticeRow, 1).font = { italic: true, size: 9, color: { argb: COLORS.muted } };
  summary.getCell(noticeRow, 1).alignment = { wrapText: true };
  summary.getRow(noticeRow).height = 28;
  summary.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  summary.properties.tabColor = { argb: COLORS.teal };

  // Una fila por planta y periodo, incluso cuando falta una observación.
  const measurements = wb.addWorksheet('Mediciones');
  measurements.views = [{ state: 'frozen', xSplit: 4, ySplit: 1, topLeftCell: 'E2', showGridLines: false }];
  measurements.addRow([
    'Periodo', 'Inicio', 'Fin', 'Planta', 'Estado planta', 'Notas planta', 'Notas periodo', 'Estado del registro',
    ...fields.map(fieldLabel),
  ]);
  styleHeader(measurements.getRow(1));
  const measurementPeriodRows: number[] = [];
  for (const period of periods) {
    const periodStartRow = measurements.rowCount + 1;
    for (const plant of plants) {
      const record = recordByPeriodPlant.get(`${period.id}:${plant.id}`);
      measurements.addRow([
        period.name,
        excelDate(period.startDate),
        excelDate(period.endDate),
        plant.code,
        plant.status === 'active' ? 'Activa' : 'Archivada',
        plant.notes ?? '',
        period.notes ?? '',
        hasMeasurements(record) ? 'Con datos' : 'Sin datos',
        ...fields.map((field) => record?.values[field.id] ?? ''),
      ]);
    }
    if (measurements.rowCount >= periodStartRow) measurementPeriodRows.push(periodStartRow);
  }
  measurements.columns = [
    { width: 16 }, { width: 14 }, { width: 14 }, { width: 18 }, { width: 16 }, { width: 42 }, { width: 42 }, { width: 18 },
    ...fields.map((field) => ({ width: Math.max(14, Math.min(26, fieldLabel(field).length + 2)) })),
  ];
  measurements.getColumn(2).numFmt = 'dd/mm/yyyy';
  measurements.getColumn(3).numFmt = 'dd/mm/yyyy';
  fields.forEach((field, index) => {
    if (field.type === 'number') measurements.getColumn(index + 9).numFmt = numberFormat(field);
  });
  styleBody(measurements);
  formatCompactCells(measurements, 2, measurements.rowCount, [6, 7]);
  addColumnDividers(measurements, 1, measurements.rowCount, [6, 9]);
  addRowDividers(measurements, measurementPeriodRows.slice(1), 8 + fields.length);
  for (let rowNumber = 2; rowNumber <= measurements.rowCount; rowNumber++) {
    const row = measurements.getRow(rowNumber);
    row.height = Math.max(row.height || 0, 48);
    const statusCell = row.getCell(8);
    if (statusCell.value === 'Sin datos') {
      statusCell.font = { color: { argb: COLORS.muted }, italic: true };
      statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.background } };
    }
  }
  measurements.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 8 + fields.length } };
  measurements.properties.tabColor = { argb: COLORS.teal };

  // Promedios y crecimiento por periodo para todas las variables numéricas.
  const averages = wb.addWorksheet('Promedios');
  averages.views = [{ state: 'frozen', xSplit: 3, ySplit: 1, topLeftCell: 'D2', showGridLines: false }];
  averages.addRow([
    'Periodo', 'Inicio', 'Fin',
    ...numeric.flatMap((field) => [
      `${fieldLabel(field)} · promedio`, `${field.name} · n`, `${field.name} · cambio`, `${field.name} · cambio %`,
    ]),
  ]);
  styleHeader(averages.getRow(1));
  for (const period of withData) {
    averages.addRow([
      period.name,
      excelDate(period.startDate),
      excelDate(period.endDate),
      ...numeric.flatMap((field) => {
        const point = analysisByField.get(field.id)!.find((item) => item.period.id === period.id)!;
        return [exportNumber(point.mean, field), point.n, exportNumber(point.delta, field), point.pct ?? ''];
      }),
    ]);
  }
  averages.columns = [
    { width: 24 }, { width: 14 }, { width: 14 },
    ...numeric.flatMap(() => [{ width: 24 }, { width: 12 }, { width: 20 }, { width: 18 }]),
  ];
  averages.getColumn(2).numFmt = 'dd/mm/yyyy';
  averages.getColumn(3).numFmt = 'dd/mm/yyyy';
  numeric.forEach((field, index) => {
    averages.getColumn(4 + index * 4).numFmt = numberFormat(field);
    averages.getColumn(5 + index * 4).numFmt = '0';
    averages.getColumn(6 + index * 4).numFmt = numberFormat(field);
    averages.getColumn(7 + index * 4).numFmt = '0.0%';
  });
  styleBody(averages);
  formatCompactCells(averages, 2, averages.rowCount);
  addColumnDividers(averages, 1, averages.rowCount, numeric.map((_, index) => 4 + index * 4));
  averages.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 3 + numeric.length * 4 } };
  averages.properties.tabColor = { argb: COLORS.teal };

  // Promedio histórico de cada planta en todos los periodos registrados.
  const plantAverages = wb.addWorksheet('Promedios por planta');
  plantAverages.views = [{ state: 'frozen', xSplit: 1, ySplit: 1, topLeftCell: 'B2', showGridLines: false }];
  plantAverages.addRow([
    'Planta', 'Estado', 'Notas', 'Periodos con datos',
    ...numeric.flatMap((field) => [`${fieldLabel(field)} · promedio`, `${field.name} · n`]),
  ]);
  styleHeader(plantAverages.getRow(1));
  for (const plant of plants) {
    const records = b.records.filter((record) => record.plantId === plant.id);
    const row = plantAverages.addRow([
      plant.code,
      plant.status === 'active' ? 'Activa' : 'Archivada',
      plant.notes ?? '',
      records.filter(hasMeasurements).length,
      ...numeric.flatMap((field) => {
        const result = mean(records.map((record) => record.values[field.id]));
        return [exportNumber(result.mean, field), result.n];
      }),
    ]);
    numeric.forEach((field, index) => {
      row.getCell(5 + index * 2).numFmt = numberFormat(field);
      row.getCell(6 + index * 2).numFmt = '0';
    });
  }
  const overallRow = plantAverages.addRow([
    'Promedio general', '', '', b.records.filter(hasMeasurements).length,
    ...numeric.flatMap((field) => {
      const result = mean(b.records.map((record) => record.values[field.id]));
      return [exportNumber(result.mean, field), result.n];
    }),
  ]);
  numeric.forEach((field, index) => {
    overallRow.getCell(5 + index * 2).numFmt = numberFormat(field);
    overallRow.getCell(6 + index * 2).numFmt = '0';
  });
  plantAverages.columns = [
    { width: 18 }, { width: 14 }, { width: 42 }, { width: 20 },
    ...numeric.flatMap(() => [{ width: 24 }, { width: 12 }]),
  ];
  styleBody(plantAverages);
  formatCompactCells(plantAverages, 2, plantAverages.rowCount, [3]);
  addColumnDividers(plantAverages, 1, plantAverages.rowCount, numeric.map((_, index) => 5 + index * 2));
  for (let rowNumber = 2; rowNumber < overallRow.number; rowNumber++) {
    const row = plantAverages.getRow(rowNumber);
    row.height = Math.max(row.height || 0, 48);
  }
  overallRow.height = Math.max(overallRow.height || 0, 28);
  overallRow.font = { bold: true, color: { argb: COLORS.teal } };
  overallRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.tealSoft } };
  plantAverages.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 4 + numeric.length * 2 } };
  plantAverages.properties.tabColor = { argb: COLORS.secondary };

  // Tabla, evolución del promedio y crecimiento entre periodos por variable.
  const graphFields = numeric.filter((field) => analysisByField.get(field.id)!.some((point) => point.mean !== null));
  if (graphFields.length) {
    const analysis = wb.addWorksheet('Análisis');
    analysis.views = [{ showGridLines: false }];
    analysis.columns = Array.from({ length: 8 }, () => ({ width: 14 }));
    analysis.mergeCells('A1:H2');
    paintRange(analysis, 1, 2, 1, 8, COLORS.teal);
    analysis.getCell('A1').value = 'Análisis fenológico';
    analysis.getCell('A1').font = { bold: true, size: 18, color: { argb: COLORS.white } };
    analysis.getCell('A1').alignment = { vertical: 'middle' };
    analysis.mergeCells('A3:H3');
    analysis.getCell('A3').value = 'Los promedios usan solo valores registrados. El crecimiento compara cada promedio con el periodo anterior que tenga datos.';
    analysis.getCell('A3').font = { italic: true, size: 9, color: { argb: COLORS.muted } };
    analysis.getCell('A3').alignment = { wrapText: true };

    let sectionRow = 5;
    for (const field of graphFields) {
      const series = analysisByField.get(field.id)!.filter((point) => withData.some((period) => period.id === point.period.id));
      analysis.mergeCells(sectionRow, 1, sectionRow, 8);
      analysis.getCell(sectionRow, 1).value = fieldLabel(field);
      analysis.getCell(sectionRow, 1).font = { bold: true, size: 13, color: { argb: COLORS.teal } };
      analysis.getCell(sectionRow, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.tealSoft } };
      analysis.getRow(sectionRow).height = 24;

      const headerRow = analysis.getRow(sectionRow + 1);
      headerRow.values = ['Periodo', 'Inicio', 'Promedio', 'n', 'Cambio', 'Cambio %'];
      styleHeader(headerRow);
      series.forEach((point, index) => {
        const row = analysis.getRow(sectionRow + 2 + index);
        row.values = [
          point.period.name,
          excelDate(point.period.startDate),
          exportNumber(point.mean, field),
          point.n,
          exportNumber(point.delta, field),
          point.pct ?? '',
        ];
        row.getCell(2).numFmt = 'dd/mm/yyyy';
        row.getCell(3).numFmt = numberFormat(field);
        row.getCell(4).numFmt = '0';
        row.getCell(5).numFmt = numberFormat(field);
        row.getCell(6).numFmt = '0.0%';
      });
      const tableEnd = sectionRow + 1 + series.length;
      styleRows(analysis, sectionRow + 2, tableEnd, 6);
      formatCompactCells(analysis, sectionRow + 2, tableEnd, [], 6);

      const labels = series.map((point) => point.period.name);
      const values = series.map((point) => point.mean);
      const deltas = series.map((point) => point.delta);
      const lineId = wb.addImage({
        base64: lineChartImage(`Evolución del promedio · ${fieldLabel(field)}`, labels, values, field.decimals),
        extension: 'png',
      });
      const lineStart = tableEnd + 2;
      analysis.addImage(lineId, { tl: { col: 0.2, row: lineStart - 1 + 0.2 }, ext: { width: 720, height: 300 } });

      const barId = wb.addImage({
        base64: barChartImage(`Crecimiento entre periodos · ${fieldLabel(field)}`, labels, deltas, field.decimals),
        extension: 'png',
      });
      const barStart = lineStart + 17;
      analysis.addImage(barId, { tl: { col: 0.2, row: barStart - 1 + 0.2 }, ext: { width: 720, height: 300 } });
      sectionRow = barStart + 18;
    }
    analysis.properties.tabColor = { argb: COLORS.gold };
    analysis.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }

  // Fotografías representativas por periodo.
  const withPhotos = periods.filter((period) => b.photos.some((photo) => photo.periodId === period.id));
  if (withPhotos.length) {
    const photos = wb.addWorksheet('Fotografías');
    photos.views = [{ state: 'frozen', ySplit: 1, showGridLines: false }];
    photos.columns = [{ width: 20 }, { width: 14 }, { width: 12 }, { width: 36 }, { width: 28 }];
    photos.addRow(['Periodo', 'Fecha foto', 'Portada', 'Descripción', 'Imagen']);
    styleHeader(photos.getRow(1));
    for (const period of withPhotos) {
      const list = b.photos.filter((photo) => photo.periodId === period.id).sort((x, y) => x.order - y.order);
      for (const photo of list) {
        const row = photos.addRow([period.name, excelDate(photo.takenAt), photo.isCover ? 'Sí' : '', photo.caption ?? '']);
        row.height = 100;
        row.getCell(2).numFmt = 'dd/mm/yyyy';
        const id = wb.addImage({ base64: await blobToDataURL(photo.thumb), extension: 'jpeg' });
        photos.addImage(id, { tl: { col: 4.05, row: row.number - 1 + 0.05 }, ext: { width: 120, height: 90 } });
      }
    }
    styleBody(photos);
    formatCompactCells(photos, 2, photos.rowCount, [4], 4);
    photos.autoFilter = 'A1:E1';
    photos.properties.tabColor = { argb: COLORS.gold };
  }

  return wb;
}

export async function exportExcel(b: Bundle) {
  const wb = await buildExcelWorkbook(b);
  const buffer = await wb.xlsx.writeBuffer();
  await downloadBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `phenomap-${slug(b.project.name)}.xlsx`,
  );
}

function lineChartImage(title: string, labels: string[], values: (number | null)[], decimals: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 400;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No se pudo generar la gráfica para Excel.');

  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#D8E4E2';
  context.lineWidth = 2;
  context.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
  context.fillStyle = '#203334';
  context.font = 'bold 24px Arial';
  context.fillText(title, 34, 42);

  const plot = { x: 84, y: 72, width: 870, height: 248 };
  const numbers = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (!numbers.length) return canvas.toDataURL('image/png');
  let minimum = Math.min(...numbers);
  let maximum = Math.max(...numbers);
  const spread = maximum - minimum || Math.max(Math.abs(maximum) * 0.1, 1);
  minimum -= spread * 0.12;
  maximum += spread * 0.12;

  context.font = '14px Arial';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  for (let index = 0; index <= 4; index++) {
    const y = plot.y + (plot.height * index) / 4;
    const value = maximum - ((maximum - minimum) * index) / 4;
    context.strokeStyle = '#E4F0EE';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(plot.x, y);
    context.lineTo(plot.x + plot.width, y);
    context.stroke();
    context.fillStyle = '#587172';
    context.fillText(formatNumber(value, decimals), plot.x - 12, y);
  }

  const xFor = (index: number) => plot.x + (labels.length <= 1 ? plot.width / 2 : (plot.width * index) / (labels.length - 1));
  const yFor = (value: number) => plot.y + plot.height - ((value - minimum) / (maximum - minimum)) * plot.height;
  context.strokeStyle = '#176B68';
  context.lineWidth = 4;
  context.beginPath();
  let drawing = false;
  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value)) {
      drawing = false;
      return;
    }
    const x = xFor(index);
    const y = yFor(value);
    if (!drawing) context.moveTo(x, y);
    else context.lineTo(x, y);
    drawing = true;
  });
  context.stroke();

  context.textAlign = 'center';
  context.textBaseline = 'top';
  const labelStep = Math.max(1, Math.ceil(labels.length / 8));
  values.forEach((value, index) => {
    if (value !== null && Number.isFinite(value)) {
      const x = xFor(index);
      const y = yFor(value);
      context.fillStyle = '#176B68';
      context.beginPath();
      context.arc(x, y, 6, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#203334';
      context.font = 'bold 13px Arial';
      context.fillText(formatNumber(value, decimals), x, y - 25);
    }
    if (index % labelStep === 0 || index === labels.length - 1) {
      context.fillStyle = '#587172';
      context.font = '13px Arial';
      const label = labels[index].length > 16 ? `${labels[index].slice(0, 15)}…` : labels[index];
      context.fillText(label, xFor(index), plot.y + plot.height + 16);
    }
  });

  return canvas.toDataURL('image/png');
}

function barChartImage(title: string, labels: string[], values: (number | null)[], decimals: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 400;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No se pudo generar la gráfica de crecimiento para Excel.');

  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#D8E4E2';
  context.lineWidth = 2;
  context.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
  context.fillStyle = '#203334';
  context.font = 'bold 24px Arial';
  context.fillText(title, 34, 42);

  const plot = { x: 84, y: 72, width: 870, height: 248 };
  const numbers = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (!numbers.length) {
    context.font = '16px Arial';
    context.fillStyle = '#587172';
    context.fillText('Se necesitan al menos dos periodos con datos.', 84, 120);
    return canvas.toDataURL('image/png');
  }

  let minimum = Math.min(0, ...numbers);
  let maximum = Math.max(0, ...numbers);
  const spread = maximum - minimum || Math.max(Math.abs(maximum) * 0.2, 1);
  minimum -= spread * 0.12;
  maximum += spread * 0.12;
  const yFor = (value: number) => plot.y + plot.height - ((value - minimum) / (maximum - minimum)) * plot.height;
  const zeroY = yFor(0);

  context.font = '14px Arial';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  for (let index = 0; index <= 4; index++) {
    const y = plot.y + (plot.height * index) / 4;
    const value = maximum - ((maximum - minimum) * index) / 4;
    context.strokeStyle = '#E4F0EE';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(plot.x, y);
    context.lineTo(plot.x + plot.width, y);
    context.stroke();
    context.fillStyle = '#587172';
    context.fillText(formatNumber(value, decimals), plot.x - 12, y);
  }
  context.strokeStyle = '#587172';
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(plot.x, zeroY);
  context.lineTo(plot.x + plot.width, zeroY);
  context.stroke();

  const slot = plot.width / Math.max(labels.length, 1);
  const barWidth = Math.min(76, slot * 0.62);
  const labelStep = Math.max(1, Math.ceil(labels.length / 8));
  values.forEach((value, index) => {
    const center = plot.x + slot * index + slot / 2;
    if (value !== null && Number.isFinite(value)) {
      const valueY = yFor(value);
      context.fillStyle = value >= 0 ? '#6FA7A1' : '#B3412F';
      context.fillRect(center - barWidth / 2, Math.min(valueY, zeroY), barWidth, Math.max(2, Math.abs(zeroY - valueY)));
      context.fillStyle = '#203334';
      context.font = 'bold 13px Arial';
      context.textAlign = 'center';
      context.textBaseline = value >= 0 ? 'bottom' : 'top';
      context.fillText(formatNumber(value, decimals), center, value >= 0 ? valueY - 6 : valueY + 6);
    }
    if (index % labelStep === 0 || index === labels.length - 1) {
      context.fillStyle = '#587172';
      context.font = '13px Arial';
      context.textAlign = 'center';
      context.textBaseline = 'top';
      const label = labels[index].length > 16 ? `${labels[index].slice(0, 15)}…` : labels[index];
      context.fillText(label, center, plot.y + plot.height + 16);
    }
  });

  return canvas.toDataURL('image/png');
}
