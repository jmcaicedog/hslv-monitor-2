import { REPORT_TIME_ZONE } from "./monthly-report.mjs";

const readingTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: REPORT_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hour12: false,
});

function finiteValue(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function buildOutOfRangeReport(readings, threshold) {
  const tempRange = { min: finiteValue(threshold?.tempMin), max: finiteValue(threshold?.tempMax) };
  const humRange = { min: finiteValue(threshold?.humMin), max: finiteValue(threshold?.humMax) };
  const report = {
    hasThresholdConfig: [tempRange.min, tempRange.max, humRange.min, humRange.max].every(Number.isFinite),
    tempRange, humRange,
    totalTemperatureMeasurements: 0, totalHumidityMeasurements: 0,
    outTemperatureMeasurements: 0, outHumidityMeasurements: 0, outRows: [],
  };
  if (!report.hasThresholdConfig) return report;

  for (const entry of readings) {
    const rawTemperature = finiteValue(entry.temperatura);
    const rawHumidity = finiteValue(entry.humedad);
    const temperature = rawTemperature === 0 ? null : rawTemperature;
    const humidity = rawHumidity === 0 ? null : rawHumidity;
    if (temperature !== null) report.totalTemperatureMeasurements += 1;
    if (humidity !== null) report.totalHumidityMeasurements += 1;
    const isTempOut = temperature !== null && (temperature < tempRange.min || temperature > tempRange.max);
    const isHumOut = humidity !== null && (humidity < humRange.min || humidity > humRange.max);
    if (isTempOut) report.outTemperatureMeasurements += 1;
    if (isHumOut) report.outHumidityMeasurements += 1;
    if (isTempOut || isHumOut) {
      const details = [];
      if (isTempOut) details.push(`Temperatura fuera de ${tempRange.min.toFixed(2)} a ${tempRange.max.toFixed(2)} °C`);
      if (isHumOut) details.push(`Humedad fuera de ${humRange.min.toFixed(2)} a ${humRange.max.toFixed(2)} %`);
      report.outRows.push({
        label: readingTime.format(new Date(entry.timestamp)),
        temperature, humidity, details: details.join(" | "),
      });
    }
  }
  return report;
}
