export const REPORT_TIME_ZONE = "America/Bogota";

export const REPORT_METRICS = [
  { key: "temperatura", label: "Temperatura", unit: "°C" },
  { key: "humedad", label: "Humedad", unit: "%" },
  { key: "temperatura2", label: "Temperatura de Sonda", unit: "°C" },
  { key: "humedad2", label: "Humedad de Sonda", unit: "%" },
  { key: "voltaje", label: "Voltaje", unit: "V" },
  { key: "presion", label: "Presión", unit: "KPa" },
  { key: "luz", label: "Luz", unit: "lx" },
];

export function lastTwelveMonths(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: REPORT_TIME_ZONE, year: "numeric", month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year").value);
  const month = Number(parts.find((part) => part.type === "month").value);
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 2 - index, 1));
    return date.toISOString().slice(0, 7);
  });
}

export function monthBounds(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    days,
    start: `${month}-01T05:00:00.000Z`,
    end: new Date(Date.UTC(year, monthNumber, 1, 5)).toISOString(),
  };
}

// Each target contributes its two closest candidates; the second is sufficient
// to resolve a collision without ever assigning one observation twice.
export function selectDailyReadings(month, candidates) {
  const bySlot = new Map();
  for (const candidate of candidates) {
    const key = `${candidate.day}|${candidate.hour}`;
    if (!bySlot.has(key)) bySlot.set(key, []);
    bySlot.get(key).push(candidate);
  }

  const result = [];
  for (let day = 1; day <= monthBounds(month).days; day += 1) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    const targets = [9, 16].map((hour) => {
      const target = Date.parse(`${date}T${String(hour).padStart(2, "0")}:00:00-05:00`);
      const choices = (bySlot.get(`${date}|${hour}`) || []).map((candidate) => ({
        candidate, distance: Math.abs(new Date(candidate.timestamp).getTime() - target),
      })).sort((a, b) => a.distance - b.distance ||
        new Date(a.candidate.timestamp) - new Date(b.candidate.timestamp));
      return { hour, choices };
    });

    const ordered = [...targets].sort((a, b) =>
      (a.choices[0]?.distance ?? Infinity) - (b.choices[0]?.distance ?? Infinity) || a.hour - b.hour
    );
    const used = new Set();
    const selected = new Map();
    for (const slot of ordered) {
      const choice = slot.choices.find(({ candidate }) => !used.has(new Date(candidate.timestamp).getTime()));
      if (choice) {
        used.add(new Date(choice.candidate.timestamp).getTime());
        selected.set(slot.hour, choice.candidate);
      }
    }
    for (const slot of targets) {
      result.push({ date, hour: slot.hour, reading: selected.get(slot.hour) || null });
    }
  }
  return result;
}
