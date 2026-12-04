import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { buildOutOfRangeReport } from "./out-of-range-report.mjs";
import { appendOutOfRangePdf, createOutOfRangePdf } from "./out-of-range-pdf.js";
import { reportLogTarget } from "./report-log-input.mjs";

const threshold = { tempMin: 2, tempMax: 10, humMin: 40, humMax: 60 };
const metadata = {
  sensorName: "Sensor de prueba",
  rangeLabel: "Mes: 2024-02 (America/Bogota)",
  name: "Usuario", generatedAt: "01/03/2024", observations: "Prueba",
};

function pdfContent(doc) {
  const bytes = Buffer.from(doc.output("arraybuffer"));
  const raw = bytes.toString("latin1");
  return [...raw.matchAll(/\/Filter \/FlateDecode\s*>>\s*stream\r?\n/g)].map((match) => {
    const start = match.index + match[0].length;
    return inflateSync(bytes.subarray(start, raw.indexOf("endstream", start))).toString("latin1");
  }).join("\n");
}

test("calcula el indicador con todas las lecturas válidas y excluye ceros y nulos", () => {
  const timestamp = "2024-02-01T14:00:00Z";
  const report = buildOutOfRangeReport([
    { timestamp, temperatura: 0, humedad: 0 },
    { timestamp, temperatura: 5, humedad: 70 },
    { timestamp, temperatura: 20, humedad: 0 },
    { timestamp, temperatura: 2, humedad: 40 },
    { timestamp, temperatura: null, humedad: null },
  ], threshold);
  assert.equal(report.totalTemperatureMeasurements, 3);
  assert.equal(report.totalHumidityMeasurements, 2);
  assert.equal(report.outTemperatureMeasurements, 1);
  assert.equal(report.outHumidityMeasurements, 1);
  assert.equal(report.outRows.length, 2);
  assert.equal(report.outRows[1].humidity, null);
  assert.equal(report.outRows[0].label, "2024-02-01 09:00");
  assert.equal(buildOutOfRangeReport([], { ...threshold, tempMin: null }).hasThresholdConfig, false);
});

test("el PDF masivo omite la tabla vacía y muestra los sensores sin umbrales", async () => {
  const doc = createOutOfRangePdf();
  await appendOutOfRangePdf(doc, buildOutOfRangeReport([{ temperatura: 0, humedad: 0 }], threshold), metadata, { massive: true });
  doc.addPage();
  await appendOutOfRangePdf(doc, buildOutOfRangeReport([], null), { ...metadata, sensorName: "Sin umbrales" }, { massive: true });
  const content = pdfContent(doc);
  assert.match(content, /No hay mediciones fuera de rango para este sensor en este periodo/);
  assert.doesNotMatch(content, /Detalle de mediciones fuera de rango/);
  assert.match(content, /No hay umbrales de temperatura y humedad configurados/);
  assert.equal(doc.getNumberOfPages(), 2);
});

test("el PDF con datos conserva el resumen y el detalle del informe individual", async () => {
  const report = buildOutOfRangeReport([
    { timestamp: "2024-02-01T14:00:00Z", temperatura: 20, humedad: 0 },
    { timestamp: "2024-02-02T14:00:00Z", temperatura: 5, humedad: 70 },
  ], threshold);
  const doc = createOutOfRangePdf();
  await appendOutOfRangePdf(doc, report, metadata, { massive: true });
  const content = pdfContent(doc);
  assert.match(content, /Resumen del indicador/);
  assert.match(content, /Detalle de mediciones fuera de rango/);
  assert.match(content, /2 \/ 3 x 100 = 66\.67%/);
  assert.match(content, /2024-02-01 09:00/);
  assert.match(content, /20\.00/);
  assert.doesNotMatch(content, /\(0\.00\) Tj/);
});

test("el detalle se pagina y el informe individual conserva su mensaje anterior", async () => {
  const rows = Array.from({ length: 120 }, (_, i) => ({
    timestamp: new Date(Date.UTC(2024, 1, 1, 14, i)).toISOString(),
    temperatura: 20, humedad: 50,
  }));
  const doc = createOutOfRangePdf();
  await appendOutOfRangePdf(doc, buildOutOfRangeReport(rows, threshold), metadata, { massive: true });
  const content = pdfContent(doc);
  assert.ok(doc.getNumberOfPages() > 1);
  assert.ok([...content.matchAll(/Fecha \/ hora/g)].length > 1);
  assert.equal([...content.matchAll(/\(20\.00\) Tj/g)].length, 120);

  const individual = createOutOfRangePdf();
  await appendOutOfRangePdf(individual, buildOutOfRangeReport([], threshold), metadata);
  const singleContent = pdfContent(individual);
  assert.match(singleContent, /Detalle de mediciones fuera de rango/);
  assert.match(singleContent, /No se encontraron mediciones fuera de rango en el periodo seleccionado/);
});

test("el informe masivo genera un destino de log único atribuido al usuario", () => {
  const result = reportLogTarget({ sensorCount: 2, generatedBy: "Otro" }, "monthly-out-of-range-pdf", {
    id: "1", name: "Usuario", email: "usuario@example.test",
  });
  assert.equal(result.sensorId, null);
  assert.equal(result.sensorName, "Reporte masivo (2 sensores)");
  assert.equal(result.userName, "Usuario");
});
