import { test } from "node:test";
import assert from "node:assert/strict";
import { lastTwelveMonths, monthBounds, selectDailyReadings } from "./monthly-report.mjs";

test("los últimos 12 meses completos usan la fecha de Colombia", () => {
  const months = lastTwelveMonths(new Date("2026-01-01T03:00:00Z"));
  assert.equal(months.length, 12);
  assert.equal(months[0], "2025-11");
  assert.equal(months[11], "2024-12");
  assert.equal(monthBounds("2024-02").days, 29);
  assert.equal(monthBounds("2024-02").end, "2024-03-01T05:00:00.000Z");
});

test("selecciona la lectura más cercana por horario sin repetir y conserva días vacíos", () => {
  const candidates = [
    { day: "2024-02-01", hour: 9, timestamp: "2024-02-01T14:10:00Z", temperatura: 10 },
    { day: "2024-02-01", hour: 9, timestamp: "2024-02-01T20:50:00Z", temperatura: 20 },
    { day: "2024-02-01", hour: 16, timestamp: "2024-02-01T14:10:00Z", temperatura: 10 },
    { day: "2024-02-01", hour: 16, timestamp: "2024-02-01T20:50:00Z", temperatura: 20 },
    { day: "2024-02-02", hour: 9, timestamp: "2024-02-02T18:00:00Z", temperatura: 30 },
    { day: "2024-02-02", hour: 16, timestamp: "2024-02-02T18:00:00Z", temperatura: 30 },
  ];
  const rows = selectDailyReadings("2024-02", candidates);
  assert.equal(rows.length, 58);
  assert.equal(rows[0].reading.temperatura, 10);
  assert.equal(rows[1].reading.temperatura, 20);
  assert.equal(rows[2].reading, null);
  assert.equal(rows[3].reading.temperatura, 30);
  assert.equal(rows[4].reading, null);
});

test("desempates usan la lectura anterior y se asigna a la primera hora", () => {
  const rows = selectDailyReadings("2025-01", [
    { day: "2025-01-01", hour: 9, timestamp: "2025-01-01T14:30:00Z" },
    { day: "2025-01-01", hour: 9, timestamp: "2025-01-01T13:30:00Z" },
    { day: "2025-01-01", hour: 16, timestamp: "2025-01-01T14:30:00Z" },
    { day: "2025-01-01", hour: 16, timestamp: "2025-01-01T13:30:00Z" },
  ]);
  assert.equal(rows[0].reading.timestamp, "2025-01-01T13:30:00Z");
  assert.equal(rows[1].reading.timestamp, "2025-01-01T14:30:00Z");
});
