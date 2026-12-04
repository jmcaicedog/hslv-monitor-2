export function reportLogTarget(body, reportType, user) {
  const identity = { userId: user.id, userName: user.name, userEmail: user.email };
  if (reportType === "monthly-pdf" || reportType === "monthly-excel" || reportType === "monthly-out-of-range-pdf") {
    if (!Number.isSafeInteger(body?.sensorCount) || body.sensorCount < 1) return null;
    return {
      sensorId: null,
      sensorName: `Reporte masivo (${body.sensorCount} ${body.sensorCount === 1 ? "sensor" : "sensores"})`,
      ...identity,
    };
  }

  const sensorIdRaw = Number(body?.sensorId);
  if (!Number.isFinite(sensorIdRaw)) return null;
  return { sensorId: Math.trunc(sensorIdRaw), sensorName: body?.sensorName, ...identity };
}
