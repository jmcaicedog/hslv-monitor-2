import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { buildMonthlyExcel, buildMonthlyPdf } from "./monthly-report-export.js";

test("exporta gráficas y filas vacías en PDF y Excel", async () => {
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lX8AAAAASUVORK5CYII=";
  const context = {
    fillRect() {}, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {},
    stroke() {}, arc() {}, fill() {}, setLineDash() {},
  };
  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement() {
      return { getContext: () => context, toDataURL: () => png };
    },
  };
  try {
    const reports = [{
      sensorName: "Sensor de prueba",
      rows: [
        { date: "2024-02-01", hour: 9, reading: { timestamp: "2024-02-01T14:00:00Z", temperatura: 5 } },
        { date: "2024-02-01", hour: 16, reading: null },
      ],
      threshold: { tempMin: 1, tempMax: 10 },
    }];
    const metadata = { month: "2024-02", name: "Responsable", observations: "Prueba", generatedAt: "01/03/2024 10:00" };
    const pdf = await buildMonthlyPdf(reports, metadata, () => {});
    assert.equal((await pdf.text()).slice(0, 5), "%PDF-");

    const excel = await buildMonthlyExcel(reports, metadata, () => {});
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await excel.arrayBuffer());
    const sheet = workbook.getWorksheet("Sensor 1");
    assert.equal(sheet.getCell("D10").value, 5);
    assert.equal(sheet.getCell("D11").value, null);
    assert.equal(sheet.getImages().length, 1);
    assert.equal(sheet.getCell("B3").value, "Responsable");
  } finally {
    globalThis.document = originalDocument;
  }
});
