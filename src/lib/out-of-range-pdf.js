import { jsPDF } from "jspdf";

export async function appendOutOfRangePdf(doc, report, metadata, options = {}) {
  const marginLeft = 10;
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = doc.internal.pageSize.getWidth() - 20;
  const bottom = pageHeight - 10;
  let y;
  let topMargin;

  const drawReportHeader = () => {
    doc.setTextColor(20, 20, 20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    const title = doc.splitTextToSize(`Informe de mediciones fuera de rango - ${metadata.sensorName}`, contentWidth);
    doc.text(title, marginLeft, 14);
    let headerY = 14 + title.length * 6;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    for (const text of [metadata.rangeLabel, `Usuario: ${metadata.name}`, `Generado: ${metadata.generatedAt}`]) {
      const lines = doc.splitTextToSize(text, contentWidth);
      doc.text(lines, marginLeft, headerY);
      headerY += lines.length * 5;
    }
    doc.setDrawColor(200, 200, 200);
    doc.line(marginLeft, headerY - 2, marginLeft + contentWidth, headerY - 2);
    topMargin = headerY + 2;
    y = topMargin;
  };
  const ensureSpace = (height) => {
    if (y + height <= bottom) return false;
    doc.addPage();
    drawReportHeader();
    return true;
  };

  drawReportHeader();
  if (!report.hasThresholdConfig) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(
      "No hay umbrales de temperatura y humedad configurados para este sensor.",
      contentWidth
    );
    for (const line of lines) {
      ensureSpace(5);
      doc.text(line, marginLeft, y);
      y += 5;
    }
    if (metadata.observations) {
      y += 3;
      const observationLines = doc.splitTextToSize(`Observaciones: ${metadata.observations}`, contentWidth);
      for (const line of observationLines) {
        ensureSpace(5);
        doc.text(line, marginLeft, y);
        y += 5;
      }
    }
    return;
  }

  const total = report.totalTemperatureMeasurements + report.totalHumidityMeasurements;
  const out = report.outTemperatureMeasurements + report.outHumidityMeasurements;
  const summary = [
    { label: "Rango temperatura", value: `${report.tempRange.min.toFixed(2)} a ${report.tempRange.max.toFixed(2)} °C` },
    { label: "Rango humedad", value: `${report.humRange.min.toFixed(2)} a ${report.humRange.max.toFixed(2)} %` },
    { label: "Formula", value: "(Numero de mediciones fuera de rango (temperatura y/o humedad) / Numero total de mediciones de temperatura y humedad) x 100" },
    { label: "Resultado", value: `${out} / ${total} x 100 = ${(total ? out / total * 100 : 0).toFixed(2)}%` },
    { label: "Conteo por variable", value: `Temperatura fuera de rango: ${report.outTemperatureMeasurements} de ${report.totalTemperatureMeasurements} | Humedad fuera de rango: ${report.outHumidityMeasurements} de ${report.totalHumidityMeasurements}` },
  ];
  if (metadata.observations) summary.push({ label: "Observaciones", value: metadata.observations });

  const drawSummaryHeader = () => {
    ensureSpace(12);
    doc.setFillColor(243, 244, 246);
    doc.roundedRect(marginLeft, y, contentWidth, 8, 1.5, 1.5, "F");
    doc.setDrawColor(209, 213, 219);
    doc.roundedRect(marginLeft, y, contentWidth, 8, 1.5, 1.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("Resumen del indicador", marginLeft + 3, y + 5.2);
    y += 9.5;
  };
  drawSummaryHeader();

  const labelWidth = 46;
  for (const item of summary) {
    const labelLines = doc.splitTextToSize(`${item.label}:`, labelWidth - 2);
    const valueLines = doc.splitTextToSize(item.value, contentWidth - labelWidth - 6);
    let offset = 0;
    while (offset < valueLines.length) {
      if (ensureSpace(12)) drawSummaryHeader();
      const maxLines = Math.max(1, Math.floor((bottom - y - 2) / 4));
      const chunk = valueLines.slice(offset, offset + maxLines);
      const rowHeight = Math.max(7, Math.max(offset === 0 ? labelLines.length : 0, chunk.length) * 4 + 2);
      doc.setDrawColor(209, 213, 219);
      doc.setFillColor(250, 250, 250);
      doc.rect(marginLeft, y, contentWidth, rowHeight, "FD");
      doc.line(marginLeft + labelWidth, y, marginLeft + labelWidth, y + rowHeight);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      if (offset === 0) doc.text(labelLines, marginLeft + 2, y + 4);
      doc.setFont("helvetica", "normal");
      doc.text(chunk, marginLeft + labelWidth + 2, y + 4);
      y += rowHeight;
      offset += chunk.length;
    }
  }
  y += 3;

  if (report.outRows.length === 0 && options.massive) {
    ensureSpace(8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("No hay mediciones fuera de rango para este sensor en este periodo", marginLeft, y, { maxWidth: contentWidth });
    return;
  }

  ensureSpace(16);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Detalle de mediciones fuera de rango", marginLeft, y);
  y += 6;
  if (report.outRows.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("No se encontraron mediciones fuera de rango en el periodo seleccionado.", marginLeft, y);
    return;
  }

  const colWidths = [52, 26, 22, contentWidth - 100];
  const drawTableHeader = () => {
    ensureSpace(7);
    doc.setFillColor(243, 244, 246);
    doc.rect(marginLeft, y, contentWidth, 6, "F");
    doc.rect(marginLeft, y, contentWidth, 6);
    let x = marginLeft;
    colWidths.forEach((width, index) => {
      if (index > 0) doc.line(x, y, x, y + 6);
      x += width;
    });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("Fecha / hora", marginLeft + 2, y + 4);
    doc.text("Temp (°C)", marginLeft + colWidths[0] + 2, y + 4);
    doc.text("Hum (%)", marginLeft + colWidths[0] + colWidths[1] + 2, y + 4);
    doc.text("Detalle", marginLeft + colWidths[0] + colWidths[1] + colWidths[2] + 2, y + 4);
    y += 6;
    doc.setFont("helvetica", "normal");
  };
  drawTableHeader();
  for (const [index, row] of report.outRows.entries()) {
    if (index > 0 && index % 250 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    const detailLines = doc.splitTextToSize(row.details || "", colWidths[3] - 4);
    const height = Math.max(6, detailLines.length * 4 + 2);
    if (ensureSpace(height + 1)) drawTableHeader();
    doc.rect(marginLeft, y, contentWidth, height);
    let x = marginLeft;
    colWidths.forEach((width, i) => {
      if (i > 0) doc.line(x, y, x, y + height);
      x += width;
    });
    doc.setFontSize(8);
    doc.text(String(row.label || ""), marginLeft + 2, y + 4);
    doc.text(Number.isFinite(row.temperature) ? row.temperature.toFixed(2) : "--", marginLeft + colWidths[0] + 2, y + 4);
    doc.text(Number.isFinite(row.humidity) ? row.humidity.toFixed(2) : "--", marginLeft + colWidths[0] + colWidths[1] + 2, y + 4);
    doc.text(detailLines, marginLeft + colWidths[0] + colWidths[1] + colWidths[2] + 2, y + 4);
    y += height;
  }
}

export function createOutOfRangePdf() {
  return new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
}
