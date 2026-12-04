import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth-server";
import { ensureSensorSchema, getMonthlyOutOfRangeReadings } from "@/lib/sensor-db";
import { lastTwelveMonths } from "@/lib/monthly-report.mjs";

export const dynamic = "force-dynamic";

export async function GET(request, context) {
  try {
    if (!(await getCurrentUser())) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    const { id } = await context.params;
    const sensorId = Number(id);
    const month = new URL(request.url).searchParams.get("month");
    if (!Number.isSafeInteger(sensorId) || sensorId <= 0 || !lastTwelveMonths().includes(month)) {
      return NextResponse.json({ error: "Sensor o mes inválido." }, { status: 400 });
    }
    await ensureSensorSchema();
    const result = await getMonthlyOutOfRangeReadings(sensorId, month);
    if (!result) return NextResponse.json({ error: "Sensor no encontrado." }, { status: 404 });
    return NextResponse.json(result);
  } catch (error) {
    console.error("Error al consultar mediciones fuera de rango:", error);
    return NextResponse.json({ error: "No se pudieron consultar las mediciones del mes." }, { status: 500 });
  }
}
