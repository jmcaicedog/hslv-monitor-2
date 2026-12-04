import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import ExcelJS from "exceljs";
import { buildMonthlyExcel, buildMonthlyPdf } from "./monthly-report-export.js";

test("exporta gráficas antes de tablas y destaca extremos solo cuando son diferentes", async () => {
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
        { date: "2024-02-01", hour: 9, reading: { timestamp: "2024-02-01T14:00:00Z", temperatura: 5, humedad: 40 } },
        { date: "2024-02-01", hour: 16, reading: null },
        { date: "2024-02-02", hour: 9, reading: { timestamp: "2024-02-02T14:00:00Z", temperatura: 5, humedad: 70 } },
        { date: "2024-02-02", hour: 16, reading: { timestamp: "2024-02-02T21:00:00Z", temperatura: 5, humedad: 40 } },
      ],
      threshold: { tempMin: 1, tempMax: 10 },
    }];
    const metadata = { month: "2024-02", name: "Responsable", observations: "Prueba", generatedAt: "01/03/2024 10:00" };
    const pdf = await buildMonthlyPdf(reports, metadata, () => {});
    const pdfBytes = Buffer.from(await pdf.arrayBuffer());
    assert.equal(pdfBytes.subarray(0, 5).toString(), "%PDF-");
    const pdfText = pdfBytes.toString("latin1");
    const streams = [];
    for (const match of pdfText.matchAll(/\/Filter \/FlateDecode\s*>>\s*stream\r?\n/g)) {
      const start = match.index + match[0].length;
      const end = pdfText.indexOf("endstream", start);
      streams.push(inflateSync(pdfBytes.subarray(start, end)).toString("latin1"));
    }
    const content = streams.join("\n");
    const imagePositions = [...content.matchAll(/\/I\d+ Do/g)].map((match) => match.index);
    assert.equal(imagePositions.length, 2);
    assert.ok(imagePositions[1] < content.indexOf("(Humedad \\(%\\))"));
    assert.ok(content.indexOf("(Humedad \\(%\\))") < content.indexOf("(Temperatura \\("));
    assert.match(content, /0\.863 0\.149 0\.149 rg/);
    assert.match(content, /0\.082 0\.502 0\.239 rg/);
    assert.equal([...content.matchAll(/0\.863 0\.149 0\.149 rg/g)].length, 2);
    assert.equal([...content.matchAll(/0\.082 0\.502 0\.239 rg/g)].length, 1);

    const excel = await buildMonthlyExcel(reports, metadata, () => {});
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await excel.arrayBuffer());
    const sheet = workbook.getWorksheet("Sensor 1");
    const images = sheet.getImages();
    assert.equal(images.length, 2);
    assert.ok(images[0].range.tl.nativeRow < images[1].range.tl.nativeRow);
    const humidityRow = sheet.getColumn(1).values.findIndex((value) => value === "Humedad (%)");
    const temperatureRow = sheet.getColumn(1).values.findIndex((value) => value === "Temperatura (°C)");
    assert.ok(images[1].range.tl.nativeRow < humidityRow);
    assert.ok(humidityRow < temperatureRow);
    assert.equal(sheet.getCell(`D${humidityRow + 2}`).value, 40);
    assert.equal(sheet.getCell(`D${humidityRow + 3}`).value, null);
    assert.equal(sheet.getCell(`D${humidityRow + 2}`).font.color.argb, "FFDC2626");
    assert.equal(sheet.getCell(`D${humidityRow + 4}`).font.color.argb, "FF15803D");
    assert.equal(sheet.getCell(`D${humidityRow + 5}`).font.color.argb, "FFDC2626");
    assert.equal(sheet.getCell(`D${temperatureRow + 2}`).value, 5);
    assert.deepEqual(sheet.getCell(`D${temperatureRow + 2}`).font.color, sheet.getCell(`D${humidityRow + 3}`).font.color);
    assert.equal(sheet.getCell("B3").value, "Responsable");
  } finally {
    globalThis.document = originalDocument;
  }
});
