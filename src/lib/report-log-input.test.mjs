import { test } from "node:test";
import assert from "node:assert/strict";
import { reportLogTarget } from "./report-log-input.mjs";

const user = { id: "1", name: "Usuario real", email: "usuario@example.test" };

test("el registro masivo identifica el reporte completo sin asociarlo a un sensor", () => {
  assert.deepEqual(reportLogTarget({ sensorCount: 3, sensorId: 99, generatedBy: "Otro usuario" }, "monthly-pdf", user), {
    sensorId: null,
    sensorName: "Reporte masivo (3 sensores)",
    userId: "1", userName: "Usuario real", userEmail: "usuario@example.test",
  });
  assert.equal(reportLogTarget({ sensorCount: 0 }, "monthly-excel", user), null);
  assert.equal(reportLogTarget({ sensorCount: 1.5 }, "monthly-excel", user), null);
});

test("los reportes individuales siguen asociados a su sensor", () => {
  assert.deepEqual(reportLogTarget({ sensorId: 7, sensorName: "Sensor" }, "pdf", user), {
    sensorId: 7, sensorName: "Sensor",
    userId: "1", userName: "Usuario real", userEmail: "usuario@example.test",
  });
});
