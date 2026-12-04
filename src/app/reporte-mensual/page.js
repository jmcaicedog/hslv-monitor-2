"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import SearchBar from "@/components/SearchBar";
import { fetchCurrentUser, fetchSensorAlarmState, fetchSensorsData, logReportGeneration } from "@/utils/api";
import { lastTwelveMonths } from "@/lib/monthly-report.mjs";
import { buildMonthlyExcel, buildMonthlyPdf, downloadMonthlyReport } from "@/lib/monthly-report-export";

const filters = [
  { key: "connected", label: "Con conexión" },
  { key: "disconnected", label: "Sin conexión" },
  { key: "alarm", label: "Con alarma" },
];

export default function MonthlyReportPage() {
  const [sensors, setSensors] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [location, setLocation] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilters, setStatusFilters] = useState(new Set());
  const [months, setMonths] = useState([]);
  const [month, setMonth] = useState("");
  const [name, setName] = useState("");
  const [observations, setObservations] = useState("");
  const [format, setFormat] = useState("pdf");
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const availableMonths = lastTwelveMonths();
    setMonths(availableMonths);
    setMonth(availableMonths[0]);
    Promise.all([fetchSensorsData(), fetchCurrentUser()])
      .then(([list, me]) => {
        if (!active) return;
        setSensors(list);
        setName(me.user?.name || me.user?.email || "");
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const locations = useMemo(() =>
    [...new Set(sensors.map((sensor) => sensor.description).filter(Boolean))].sort(),
  [sensors]);
  const visible = useMemo(() => sensors.filter((sensor) =>
    (!location || sensor.description === location) &&
    (!search.trim() || sensor.title.toLowerCase().includes(search.trim().toLowerCase())) &&
    (!statusFilters.size ||
      (statusFilters.has("connected") && Number(sensor.status) !== 0) ||
      (statusFilters.has("disconnected") && Number(sensor.status) === 0) ||
      (statusFilters.has("alarm") && sensor.hasActiveAlarm))),
  [sensors, location, search, statusFilters]);

  function toggle(setter, key) {
    setter((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function selectVisible(checked) {
    setSelected((previous) => {
      const next = new Set(previous);
      visible.forEach((sensor) => checked ? next.add(sensor.id) : next.delete(sensor.id));
      return next;
    });
  }

  async function generate(event) {
    event.preventDefault();
    if (!selected.size || !name.trim()) {
      setError("Selecciona al menos un sensor y escribe el nombre de quien genera el reporte.");
      return;
    }
    setError("");
    setProgress("Consultando lecturas...");
    try {
      const reports = [];
      const chosen = sensors.filter((sensor) => selected.has(sensor.id));
      for (const [index, sensor] of chosen.entries()) {
        setProgress(`Consultando sensor ${index + 1} de ${chosen.length}...`);
        const [response, alarm] = await Promise.all([
          fetch(`/api/sensors/${sensor.id}/monthly-report?month=${encodeURIComponent(month)}`, { cache: "no-store" }),
          fetchSensorAlarmState(sensor.id),
        ]);
        const payload = await response.json();
        if (!response.ok) throw new Error(`${sensor.title}: ${payload.error || "No se pudieron consultar las lecturas."}`);
        reports.push({ ...payload, sensorId: sensor.id, threshold: alarm.alarm?.threshold });
      }
      const metadata = {
        month, name: name.trim(), observations: observations.trim(),
        generatedAt: new Intl.DateTimeFormat("es-CO", {
          timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short",
        }).format(new Date()),
      };
      const blob = format === "pdf"
        ? await buildMonthlyPdf(reports, metadata, setProgress)
        : await buildMonthlyExcel(reports, metadata, setProgress);

      for (const [index, report] of reports.entries()) {
        setProgress(`Registrando sensor ${index + 1} de ${reports.length}...`);
        try {
          await logReportGeneration({
            sensorId: report.sensorId, sensorName: report.sensorName,
            reportType: format === "pdf" ? "monthly-pdf" : "monthly-excel",
            observations: metadata.observations, generatedBy: metadata.name,
            rangeLabel: `Mes: ${month} (America/Bogota)`,
            rangeStart: report.start, rangeEnd: report.end,
          });
        } catch (err) {
          throw new Error(`No se pudo registrar ${report.sensorName}. Ya se registraron ${index} sensores; el archivo no se descargó. ${err.message}`);
        }
      }
      downloadMonthlyReport(blob, month, format);
    } catch (err) {
      console.error("Error al generar reporte mensual:", err);
      setError(err instanceof Error ? err.message : "No se pudo generar el reporte.");
    } finally {
      setProgress("");
    }
  }

  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-6">
      <Link href="/" className="text-blue-700 hover:underline">← Volver a sensores</Link>
      <h1 className="mt-4 text-2xl font-bold">Reporte de mes anterior</h1>
      <p className="mt-2 text-sm text-gray-600">
        Se seleccionan las lecturas más cercanas a las 9:00 y 16:00 de cada día, en hora de Colombia, sin repetir lecturas. Los datos faltantes quedan vacíos.
      </p>
      {error && <p role="alert" className="my-4 rounded border border-red-300 bg-red-50 p-3 text-red-700">{error}</p>}
      <form onSubmit={generate} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="font-medium">Mes
            <select value={month} onChange={(event) => setMonth(event.target.value)} disabled={!!progress} className="mt-1 block w-full rounded border p-2">
              {months.map((value) => <option key={value} value={value}>{new Date(`${value}-01T12:00:00Z`).toLocaleDateString("es-CO", { timeZone: "UTC", month: "long", year: "numeric" })}</option>)}
            </select>
          </label>
          <label className="font-medium">Ubicación
            <select value={location} onChange={(event) => setLocation(event.target.value)} className="mt-1 block w-full rounded border p-2">
              <option value="">Todas las ubicaciones</option>
              {locations.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {filters.map((filter) => <button key={filter.key} type="button" onClick={() => toggle(setStatusFilters, filter.key)} aria-pressed={statusFilters.has(filter.key)} className={`rounded-full border px-3 py-1 text-sm ${statusFilters.has(filter.key) ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300"}`}>{filter.label}</button>)}
          {statusFilters.size > 0 && <button type="button" onClick={() => setStatusFilters(new Set())} className="rounded-full border px-3 py-1 text-sm">Limpiar filtros</button>}
        </div>
        <SearchBar value={search} onChange={setSearch} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{selected.size} seleccionados · {visible.length} visibles</span>
          <div className="flex gap-3 text-sm text-blue-700">
            <button type="button" disabled={!!progress} onClick={() => selectVisible(true)}>Seleccionar visibles</button>
            <button type="button" disabled={!!progress} onClick={() => selectVisible(false)}>Deseleccionar visibles</button>
          </div>
        </div>
        <div className="max-h-96 overflow-auto rounded border border-gray-300">
          {loading ? <p className="p-3">Cargando sensores...</p> : visible.length === 0 ? <p className="p-3">No hay sensores disponibles.</p> : visible.map((sensor) => (
            <label key={sensor.id} className="flex cursor-pointer items-center gap-3 border-b p-3 last:border-0 hover:bg-gray-50">
              <input type="checkbox" checked={selected.has(sensor.id)} onChange={() => toggle(setSelected, sensor.id)} disabled={!!progress} />
              <span><span className="font-medium">{sensor.title}</span><span className="block text-sm text-gray-600">{sensor.description || "Sin ubicación"}</span></span>
            </label>
          ))}
        </div>
        <label className="block font-medium">Nombre de quien genera el reporte
          <input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} disabled={!!progress} className="mt-1 block w-full rounded border p-2" />
        </label>
        <label className="block font-medium">Descripción / observaciones
          <textarea maxLength={2000} value={observations} onChange={(event) => setObservations(event.target.value)} disabled={!!progress} rows={3} className="mt-1 block w-full rounded border p-2" />
        </label>
        <label className="block font-medium">Formato
          <select value={format} onChange={(event) => setFormat(event.target.value)} disabled={!!progress} className="mt-1 block rounded border p-2">
            <option value="pdf">PDF</option><option value="excel">Excel</option>
          </select>
        </label>
        <button type="submit" disabled={loading || !!progress || !selected.size} className="rounded bg-blue-700 px-5 py-2 font-semibold text-white disabled:opacity-50">Generar reporte</button>
        {progress && <p role="status">{progress}</p>}
      </form>
    </main>
  );
}
