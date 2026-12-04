import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import ExcelJS from "exceljs";
import { buildMonthlyExcel, buildMonthlyPdf } from "./monthly-report-export.js";

async function pdfContent(blob) {
  const bytes = Buffer.from(await blob.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  const text = bytes.toString("latin1");
  const streams = [];
  for (const match of text.matchAll(/\/Filter \/FlateDecode\s*>>\s*stream\r?\n/g)) {
    const start = match.index + match[0].length;
    const end = text.indexOf("endstream", start);
    streams.push(inflateSync(bytes.subarray(start, end)).toString("latin1"));
  }
  return streams.join("\n");
}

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
        { date: "2024-02-01", hour: 9, reading: { timestamp: "2024-02-01T14:00:00Z", temperatura: 5, humedad: 40, voltaje: 3, temperatura2: 8, humedad2: 50, presion: 100, luz: 200 } },
        { date: "2024-02-01", hour: 16, reading: null },
        { date: "2024-02-02", hour: 9, reading: { timestamp: "2024-02-02T14:00:00Z", temperatura: 5, humedad: 70 } },
        { date: "2024-02-02", hour: 16, reading: { timestamp: "2024-02-02T21:00:00Z", temperatura: 5, humedad: 40 } },
        { date: "2024-02-03", hour: 9, reading: { timestamp: "2024-02-03T14:00:00Z", temperatura: 5, humedad: null } },
        { date: "2024-02-04", hour: 9, reading: { timestamp: "2024-02-04T14:00:00Z", temperatura: null, humedad: 55 } },
        { date: "2024-02-05", hour: 9, reading: { timestamp: "2024-02-05T14:00:00Z", temperatura: null, humedad: null, luz: 20 } },
      ],
      threshold: { tempMin: 1, tempMax: 10 },
    }];
    const metadata = { month: "2024-02", name: "Responsable", observations: "Prueba", generatedAt: "01/03/2024 10:00" };
    const content = await pdfContent(await buildMonthlyPdf(reports, metadata, () => {}));
    const imagePositions = [...content.matchAll(/\/I\d+ Do/g)].map((match) => match.index);
    assert.equal(imagePositions.length, 2);
    assert.ok(imagePositions[1] < content.indexOf("(Humedad \\(%\\))"));
    assert.ok(content.indexOf("(Humedad \\(%\\))") < content.indexOf("(Temperatura \\("));
    assert.doesNotMatch(content, /Voltaje|Sonda|Presi.n|Luz|2024-02-05/);
    assert.equal([...content.matchAll(/\(2024-02-01\)/g)].length, 2);
    assert.equal([...content.matchAll(/\(2024-02-03\)/g)].length, 1);
    assert.equal([...content.matchAll(/\(2024-02-04\)/g)].length, 1);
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
    assert.equal(sheet.getCell(`D${humidityRow + 3}`).value, 70);
    assert.equal(sheet.getCell(`D${humidityRow + 2}`).font.color.argb, "FFDC2626");
    assert.equal(sheet.getCell(`D${humidityRow + 3}`).font.color.argb, "FF15803D");
    assert.equal(sheet.getCell(`D${humidityRow + 4}`).font.color.argb, "FFDC2626");
    assert.deepEqual(
      Array.from({ length: 4 }, (_, index) => sheet.getCell(`A${humidityRow + 2 + index}`).value),
      ["2024-02-01", "2024-02-02", "2024-02-02", "2024-02-04"],
    );
    assert.deepEqual(
      Array.from({ length: 4 }, (_, index) => sheet.getCell(`A${temperatureRow + 2 + index}`).value),
      ["2024-02-01", "2024-02-02", "2024-02-02", "2024-02-03"],
    );
    assert.equal(sheet.getCell(`D${temperatureRow + 2}`).value, 5);
    assert.deepEqual(sheet.getCell(`D${temperatureRow + 2}`).font.color, sheet.getCell(`D${humidityRow + 5}`).font.color);
    assert.ok(!sheet.getColumn(1).values.some((value) => /Sonda|Voltaje|Presión|Luz/.test(value)));
    assert.equal(sheet.getCell("B3").value, "Responsable");

    const emptyReports = [{
      sensorName: "Sin lecturas",
      rows: [
        { date: "2024-02-01", hour: 9, reading: null },
        { date: "2024-02-01", hour: 16, reading: { timestamp: "2024-02-01T21:00:00Z", voltaje: 3 } },
      ],
    }];
    const emptyExcel = new ExcelJS.Workbook();
    await emptyExcel.xlsx.load(await (await buildMonthlyExcel(emptyReports, metadata, () => {})).arrayBuffer());
    const emptySheet = emptyExcel.getWorksheet("Sensor 1");
    const emptyHumidity = emptySheet.getColumn(1).values.findIndex((value) => value === "Humedad (%)");
    const emptyTemperature = emptySheet.getColumn(1).values.findIndex((value) => value === "Temperatura (°C)");
    assert.equal(emptySheet.getImages().length, 2);
    assert.equal(emptySheet.getCell(`A${emptyHumidity + 2}`).value, null);
    assert.equal(emptySheet.getCell(`A${emptyTemperature + 2}`).value, null);
    const emptyPdf = await pdfContent(await buildMonthlyPdf(emptyReports, metadata, () => {}));
    assert.doesNotMatch(emptyPdf, /2024-02-01|Voltaje/);

    const zeroReports = [{
      sensorName: "Con cero",
      rows: [{ date: "2024-02-01", hour: 9, reading: { timestamp: "2024-02-01T14:00:00Z", humedad: 0 } }],
    }];
    const zeroExcel = new ExcelJS.Workbook();
    await zeroExcel.xlsx.load(await (await buildMonthlyExcel(zeroReports, metadata, () => {})).arrayBuffer());
    const zeroSheet = zeroExcel.getWorksheet("Sensor 1");
    const zeroHumidity = zeroSheet.getColumn(1).values.findIndex((value) => value === "Humedad (%)");
    assert.equal(zeroSheet.getCell(`D${zeroHumidity + 2}`).value, 0);
    const zeroPdf = await pdfContent(await buildMonthlyPdf(zeroReports, metadata, () => {}));
    assert.match(zeroPdf, /\(0\.00\)/);
  } finally {
    globalThis.document = originalDocument;
  }
});
