"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import SearchBar from "@/components/SearchBar";
import { fetchCurrentUser, fetchSensorAlarmState, fetchSensorsData, logReportGeneration } from "@/utils/api";
import { lastTwelveMonths } from "@/lib/monthly-report.mjs";
import { buildMonthlyExcel, buildMonthlyPdf, downloadMonthlyReport } from "@/lib/monthly-report-export";
import { buildOutOfRangeReport } from "@/lib/out-of-range-report.mjs";
import { appendOutOfRangePdf, createOutOfRangePdf } from "@/lib/out-of-range-pdf";
import { Home } from "lucide-react";

const filters = [
  { key: "connected", label: "Con conexión" },
  { key: "disconnected", label: "Sin conexión" },
  { key: "alarm", label: "Con alarma" },
];

export default function MonthlyReportForm({ outOfRange = false }) {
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
        const userName = me.user?.name?.trim() || me.user?.email?.trim();
        if (!userName) throw new Error("No se pudo identificar al usuario que genera el reporte.");
        setSensors(list);
        setName(userName);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "No se pudo cargar el formulario.");
      })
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
      setError(!name.trim()
        ? "No se pudo identificar al usuario que genera el reporte."
        : "Selecciona al menos un sensor.");
      return;
    }
    setError("");
    setProgress("Consultando lecturas...");
    try {
      const reports = [];
      const chosen = sensors.filter((sensor) => selected.has(sensor.id));
      const metadata = {
        month, name: name.trim(), observations: observations.trim(),
        generatedAt: new Intl.DateTimeFormat("es-CO", {
          timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short",
        }).format(new Date()),
      };
      const outOfRangeDoc = outOfRange ? createOutOfRangePdf() : null;
      for (const [index, sensor] of chosen.entries()) {
        setProgress(`Consultando sensor ${index + 1} de ${chosen.length}...`);
        const endpoint = outOfRange ? "monthly-out-of-range" : "monthly-report";
        const [response, alarm] = await Promise.all([
          fetch(`/api/sensors/${sensor.id}/${endpoint}?month=${encodeURIComponent(month)}`, { cache: "no-store" }),
          fetchSensorAlarmState(sensor.id),
        ]);
        const payload = await response.json();
        if (!response.ok) throw new Error(`${sensor.title}: ${payload.error || "No se pudieron consultar las lecturas."}`);
        if (outOfRange) {
          setProgress(`Preparando informe: sensor ${index + 1} de ${chosen.length}...`);
          if (index > 0) outOfRangeDoc.addPage();
          await appendOutOfRangePdf(outOfRangeDoc, buildOutOfRangeReport(payload.data, alarm.alarm?.threshold), {
            ...metadata, sensorName: payload.sensorName,
            rangeLabel: `Mes: ${month} (America/Bogota)`,
          }, { massive: true });
          reports.push({ start: payload.start, end: payload.end });
        } else {
          reports.push({ ...payload, threshold: alarm.alarm?.threshold });
        }
      }
      const blob = outOfRange ? outOfRangeDoc.output("blob") : format === "pdf"
        ? await buildMonthlyPdf(reports, metadata, setProgress)
        : await buildMonthlyExcel(reports, metadata, setProgress);

      setProgress("Registrando reporte...");
      try {
        await logReportGeneration({
          sensorCount: reports.length,
          reportType: outOfRange ? "monthly-out-of-range-pdf" : format === "pdf" ? "monthly-pdf" : "monthly-excel",
          observations: metadata.observations,
          rangeLabel: `Mes: ${month} (America/Bogota)`,
          rangeStart: reports[0].start, rangeEnd: reports[0].end,
        });
      } catch (err) {
        throw new Error(`No se pudo registrar el reporte; el archivo no se descargó. ${err instanceof Error ? err.message : ""}`);
      }
      downloadMonthlyReport(blob, month, outOfRange ? "pdf" : format, outOfRange ? "informe_fuera_de_rango" : undefined);
    } catch (err) {
      console.error("Error al generar reporte mensual:", err);
      setError(err instanceof Error ? err.message : "No se pudo generar el reporte.");
    } finally {
      setProgress("");
    }
  }

  return (
    <main className="min-h-screen bg-gray-900 p-4 text-white sm:p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold">{outOfRange ? "Informe de mediciones fuera de rango" : "Reporte de mes anterior"}</h1>
          <Link href="/" title="Volver al inicio" aria-label="Volver al inicio" className="flex items-center rounded-full bg-gray-700 p-2 text-white shadow-lg hover:bg-gray-600">
            <Home size={20} />
          </Link>
        </div>
        <p className="text-sm text-gray-300">
          {outOfRange
            ? "Se analizan todas las lecturas de temperatura y humedad del mes en hora de Colombia; los valores iguales a cero se excluyen."
            : "Se incluyen humedad y temperatura con las lecturas más cercanas a las 9:00 y 16:00 de cada día, en hora de Colombia, sin repetir lecturas. Las filas sin datos se omiten de cada tabla."}
        </p>
        {error && <p role="alert" className="rounded border border-red-700 bg-red-900/50 p-3 text-red-200">{error}</p>}
        <form onSubmit={generate} className="space-y-6">
          <section className="space-y-4 rounded-lg border border-gray-700 bg-gray-800 p-4">
            <h2 className="text-lg font-semibold">Seleccionar sensores</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="font-medium">Mes
                <select value={month} onChange={(event) => setMonth(event.target.value)} disabled={!!progress} className="mt-1 block w-full rounded-md border border-gray-600 bg-gray-900 px-3 py-2">
                  {months.map((value) => <option key={value} value={value}>{new Date(`${value}-01T12:00:00Z`).toLocaleDateString("es-CO", { timeZone: "UTC", month: "long", year: "numeric" })}</option>)}
                </select>
              </label>
              <label className="font-medium">Ubicación
                <select value={location} onChange={(event) => setLocation(event.target.value)} className="mt-1 block w-full rounded-md border border-gray-600 bg-gray-900 px-3 py-2">
                  <option value="">Todas las ubicaciones</option>
                  {locations.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {filters.map((filter) => <button key={filter.key} type="button" onClick={() => toggle(setStatusFilters, filter.key)} aria-pressed={statusFilters.has(filter.key)} className={`rounded-full border px-3 py-1 text-sm ${statusFilters.has(filter.key) ? "border-blue-500 bg-blue-600 text-white" : "border-gray-600 bg-gray-900 text-gray-200 hover:bg-gray-700"}`}>{filter.label}</button>)}
              {statusFilters.size > 0 && <button type="button" onClick={() => setStatusFilters(new Set())} className="rounded-full border border-gray-600 bg-gray-900 px-3 py-1 text-sm hover:bg-gray-700">Limpiar filtros</button>}
            </div>
            <SearchBar value={search} onChange={setSearch} dark />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{selected.size} seleccionados · {visible.length} visibles</span>
              <div className="flex gap-3 text-sm text-blue-400">
                <button type="button" disabled={!!progress} onClick={() => selectVisible(true)}>Seleccionar visibles</button>
                <button type="button" disabled={!!progress} onClick={() => selectVisible(false)}>Deseleccionar visibles</button>
              </div>
            </div>
            <div className="max-h-96 overflow-auto rounded-md border border-gray-700 bg-gray-900">
              {loading ? <p className="p-3">Cargando sensores...</p> : visible.length === 0 ? <p className="p-3">No hay sensores disponibles.</p> : visible.map((sensor) => (
                <label key={sensor.id} className="flex cursor-pointer items-center gap-3 border-b border-gray-700 p-3 last:border-0 hover:bg-gray-800">
                  <input type="checkbox" checked={selected.has(sensor.id)} onChange={() => toggle(setSelected, sensor.id)} disabled={!!progress} />
                  <span><span className="font-medium">{sensor.title}</span><span className="block text-sm text-gray-400">{sensor.description || "Sin ubicación"}</span></span>
                </label>
              ))}
            </div>
          </section>
          <section className="space-y-4 rounded-lg border border-gray-700 bg-gray-800 p-4">
            <h2 className="text-lg font-semibold">Generar reporte</h2>
            <label className="block font-medium">Nombre de quien genera el reporte
              <input readOnly value={name} className="mt-1 block w-full rounded-md border border-gray-600 bg-gray-900 px-3 py-2 text-gray-300" />
            </label>
            <label className="block font-medium">Descripción / observaciones
              <textarea maxLength={2000} value={observations} onChange={(event) => setObservations(event.target.value)} disabled={!!progress} rows={3} className="mt-1 block w-full rounded-md border border-gray-600 bg-gray-900 px-3 py-2" />
            </label>
            {outOfRange ? <p className="font-medium">Formato: PDF</p> : (
              <label className="block font-medium">Formato
                <select value={format} onChange={(event) => setFormat(event.target.value)} disabled={!!progress} className="mt-1 block rounded-md border border-gray-600 bg-gray-900 px-3 py-2">
                  <option value="pdf">PDF</option><option value="excel">Excel</option>
                </select>
              </label>
            )}
            <button type="submit" disabled={loading || !!progress || !selected.size || !name.trim()} className="w-full rounded-md bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-blue-800 sm:w-auto">Generar reporte</button>
            {progress && <p role="status">{progress}</p>}
          </section>
        </form>
      </div>
    </main>
  );
}
