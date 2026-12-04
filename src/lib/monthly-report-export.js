import { jsPDF } from "jspdf";
import ExcelJS from "exceljs";
import { REPORT_METRICS, REPORT_TIME_ZONE } from "./monthly-report.mjs";

const timeFormatter = new Intl.DateTimeFormat("es-CO", {
  timeZone: REPORT_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hour12: false,
});

function valueFor(row, key) {
  const value = row.reading?.[key];
  return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
}

function observedAt(row) {
  return row.reading ? timeFormatter.format(new Date(row.reading.timestamp)) : "";
}

function metricsFor(rows) {
  const present = REPORT_METRICS.filter(({ key }) => rows.some((row) => valueFor(row, key) !== null));
  return present.length ? present : REPORT_METRICS.slice(0, 2);
}

function extremaFor(rows, key) {
  const values = rows.map((row) => valueFor(row, key)).filter((value) => value !== null);
  return values.length ? { min: Math.min(...values), max: Math.max(...values) } : null;
}

function extremeColor(value, extrema) {
  if (value === null || !extrema || extrema.min === extrema.max) return null;
  if (value === extrema.min) return "DC2626";
  if (value === extrema.max) return "15803D";
  return null;
}

function chartFor(rows, metric, threshold) {
  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = 380;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo dibujar la gráfica.");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111827";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText(`${metric.label} (${metric.unit})`, 70, 32);
  const values = rows.map((row) => valueFor(row, metric.key));
  const numbers = values.filter((value) => value !== null);
  if (!numbers.length) {
    ctx.font = "18px sans-serif";
    ctx.fillText("Sin datos para este mes", 70, 80);
    return canvas;
  }
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  const thresholdKeys = {
    temperatura: ["tempMin", "tempMax"], temperatura2: ["tempMin", "tempMax"],
    humedad: ["humMin", "humMax"], humedad2: ["humMin", "humMax"],
    voltaje: ["voltMin"], presion: ["pressureMin", "pressureMax"],
    luz: ["lightMin", "lightMax"],
  };
  const limits = (thresholdKeys[metric.key] || []).map((key) => ({
    key, value: threshold?.[key] == null ? null : Number(threshold[key]),
  })).filter(({ value }) => value !== null && Number.isFinite(value));
  const domainMin = Math.min(min, ...limits.map(({ value }) => value));
  const domainMax = Math.max(max, ...limits.map(({ value }) => value));
  const padding = (domainMax - domainMin) * 0.1 || Math.max(Math.abs(domainMax) * 0.1, 1);
  const low = domainMin - padding;
  const high = domainMax + padding;
  const left = 75, right = 970, top = 55, bottom = 310;
  ctx.font = "14px sans-serif";
  for (let i = 0; i <= 4; i += 1) {
    const y = top + (bottom - top) * i / 4;
    ctx.strokeStyle = "#d1d5db";
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
    ctx.fillStyle = "#374151";
    ctx.fillText((high - (high - low) * i / 4).toFixed(2), 5, y + 5);
  }
  const x = (index) => left + index * (right - left) / Math.max(1, rows.length - 1);
  const y = (value) => bottom - (value - low) / (high - low) * (bottom - top);
  limits.forEach(({ key, value }) => {
    ctx.strokeStyle = key.endsWith("Min") ? "#dc2626" : "#15803d";
    ctx.setLineDash([8, 4]);
    ctx.beginPath(); ctx.moveTo(left, y(value)); ctx.lineTo(right, y(value)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fillText(`${key.endsWith("Min") ? "Min" : "Max"} conf: ${value.toFixed(2)}`, left + 5, y(value) - 4);
  });
  ctx.strokeStyle = "#8884d8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  let drawing = false;
  values.forEach((value, index) => {
    if (value === null) { drawing = false; return; }
    if (drawing) ctx.lineTo(x(index), y(value));
    else ctx.moveTo(x(index), y(value));
    drawing = true;
  });
  ctx.stroke();
  values.forEach((value, index) => {
    if (value === null) return;
    ctx.fillStyle = value === min ? "#dc2626" : value === max ? "#15803d" : "#8884d8";
    ctx.beginPath(); ctx.arc(x(index), y(value), 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = "#374151";
  ctx.fillText(rows[0].date, left, 340);
  ctx.textAlign = "right";
  ctx.fillText(rows[rows.length - 1].date, right, 340);
  ctx.fillText(`Mín: ${min.toFixed(2)}   Máx: ${max.toFixed(2)}`, right, 32);
  return canvas;
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function buildMonthlyPdf(reports, metadata, onProgress) {
  const doc = new jsPDF({ compress: true });
  const bottom = 285;
  let y = 0;
  let sensorName = "";
  const header = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    const titleLines = doc.splitTextToSize(sensorName, 190);
    doc.text(titleLines, 10, 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    let headerY = 12 + titleLines.length * 6;
    const infoLines = doc.splitTextToSize(`Mes: ${metadata.month} | Responsable: ${metadata.name}`, 190);
    doc.text(infoLines, 10, headerY);
    headerY += infoLines.length * 5;
    doc.text(`Generado: ${metadata.generatedAt}`, 10, headerY);
    headerY += 5;
    doc.text("Horas: 09:00 y 16:00 (America/Bogota)", 10, headerY);
    headerY += 3;
    doc.line(10, headerY, 200, headerY);
    y = headerY + 6;
  };
  const ensure = (height) => {
    if (y + height > bottom) { doc.addPage(); header(); }
  };
  for (let i = 0; i < reports.length; i += 1) {
    const report = reports[i];
    onProgress(`Preparando PDF: sensor ${i + 1} de ${reports.length}`);
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (i) doc.addPage();
    sensorName = report.sensorName;
    header();
    const observationLines = doc.splitTextToSize(`Observaciones: ${metadata.observations || "Sin observaciones"}`, 190);
    doc.setFontSize(9);
    for (const line of observationLines) {
      ensure(5); doc.text(line, 10, y); y += 5;
    }
    y += 3;
    const metrics = metricsFor(report.rows);
    for (const metric of metrics) {
      const chart = chartFor(report.rows, metric, report.threshold);
      ensure(73);
      doc.addImage(chart.toDataURL("image/png"), "PNG", 10, y, 190, 72);
      y += 77;
    }
    for (const metric of metrics) {
      const extrema = extremaFor(report.rows, metric.key);
      const tableHeader = () => {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.text(`${metric.label} (${metric.unit})`, 10, y);
        y += 5;
        doc.text("Fecha", 10, y);
        doc.text("Hora objetivo", 48, y);
        doc.text("Lectura real", 90, y);
        doc.text("Valor", 165, y);
        y += 5;
        doc.setFont("helvetica", "normal");
      };
      ensure(16);
      tableHeader();
      for (const row of report.rows) {
        if (y + 5 > bottom) { doc.addPage(); header(); tableHeader(); }
        doc.text(row.date, 10, y);
        doc.text(`${String(row.hour).padStart(2, "0")}:00`, 48, y);
        doc.text(observedAt(row), 90, y);
        const value = valueFor(row, metric.key);
        const color = extremeColor(value, extrema);
        if (color) doc.setTextColor(`#${color}`);
        doc.text(value === null ? "" : value.toFixed(2), 165, y);
        if (color) doc.setTextColor(0, 0, 0);
        y += 5;
      }
      y += 5;
    }
  }
  return doc.output("blob");
}

export async function buildMonthlyExcel(reports, metadata, onProgress) {
  const workbook = new ExcelJS.Workbook();
  for (let i = 0; i < reports.length; i += 1) {
    const report = reports[i];
    onProgress(`Preparando Excel: sensor ${i + 1} de ${reports.length}`);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const sheet = workbook.addWorksheet(`Sensor ${i + 1}`);
    sheet.columns = [{ width: 23 }, { width: 23 }, { width: 25 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
    sheet.addRow(["Sensor", report.sensorName]);
    sheet.addRow(["Mes", metadata.month]);
    sheet.addRow(["Responsable", metadata.name]);
    sheet.addRow(["Observaciones", metadata.observations]);
    sheet.addRow(["Generado", metadata.generatedAt]);
    sheet.addRow(["Zona horaria", REPORT_TIME_ZONE]);
    sheet.addRow([]);
    const metrics = metricsFor(report.rows);
    for (const metric of metrics) {
      const canvas = chartFor(report.rows, metric, report.threshold);
      const image = workbook.addImage({ base64: canvas.toDataURL("image/png"), extension: "png" });
      sheet.addImage(image, { tl: { col: 0, row: sheet.rowCount }, ext: { width: 620, height: 236 } });
      for (let row = 0; row < 13; row += 1) sheet.addRow([]);
    }
    for (const metric of metrics) {
      const extrema = extremaFor(report.rows, metric.key);
      const title = sheet.addRow([`${metric.label} (${metric.unit})`]);
      title.font = { bold: true };
      const header = sheet.addRow(["Fecha", "Hora objetivo", "Lectura real", "Valor"]);
      header.font = { bold: true };
      for (const row of report.rows) {
        const value = valueFor(row, metric.key);
        const excelRow = sheet.addRow([row.date, `${String(row.hour).padStart(2, "0")}:00`, observedAt(row), value]);
        const valueCell = excelRow.getCell(4);
        valueCell.numFmt = "0.00";
        const color = extremeColor(value, extrema);
        if (color) valueCell.font = { color: { argb: `FF${color}` } };
      }
      sheet.addRow([]);
    }
  }
  return new Blob([await workbook.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function downloadMonthlyReport(blob, month, format, prefix = "reporte_mensual") {
  saveBlob(blob, `${prefix}_${month}.${format === "pdf" ? "pdf" : "xlsx"}`);
}
