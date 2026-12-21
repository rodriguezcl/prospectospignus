import { test } from "node:test";
import assert from "node:assert/strict";
import { agrupar } from "./cartera.js";
const corte = "2026-12-21T13:00:00Z";
const datos = { corte, casos: [], contactos: [], ventas: [], pendientes: [] };
test("los turnos independientes se separan por estado y día de Córdoba", () => {
  const v = (fecha, persona = "v", estado = "programada") => ({
    fecha,
    persona,
    estado,
    tipo: "visita_tecnica",
  });
  const d = {
    ...datos,
    pendientes: [
      v("2026-12-21T02:59:00Z"),
      v("2026-12-21T03:00:00Z"),
      v("2026-12-21T23:00:00Z"),
      v("2026-12-22T04:00:00Z", "a"),
      v("2026-11-10T11:00:00Z", "a", "en_curso"),
      { tipo: "llamada" },
    ],
  };
  const g = agrupar(d);
  assert.equal(g.visitas.length, 5);
  for (const k of ["anteriores", "demoradas", "hoy", "proximas", "curso"])
    assert.equal(g[k].length, 1);
  assert.equal(agrupar(d, "a").visitas.length, 2);
});
test("vigencia y seguimiento son independientes y no se mezclan responsables", () => {
  const oferta = {
    estado: "cotizacion",
    persona: "a",
    oferta: "2026-12-01",
    vence: "2026-12-06",
  };
  const d = {
    ...datos,
    casos: [
      { ...oferta, proxima: "2026-12-22" },
      { ...oferta, vence: "2026-12-23" },
      { estado: "recuperacion", persona: null },
    ],
    contactos: [{ persona: "a", intento: false }, { persona: null }],
  };
  const g = agrupar(d);
  assert.equal(g.vencidas.length, 1);
  assert.equal(g.retomar.length, 1);
  assert.notEqual(g.vencidas[0], g.retomar[0]);
  assert.equal(g.sinAgente.length, 1);
  assert.equal(g.sinIntento.length, 1);
  assert.equal(agrupar(d, "a").libres.length, 0);
});
