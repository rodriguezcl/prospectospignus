import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accionesPermitidas,
  esResponsableComercial,
  puedeRecibirPrimeraOferta,
  validarOperacion,
  fechaCordoba,
} from "./circuito.js";
import { agruparRecuperaciones } from "./recuperacion.js";
import { validarInteres } from "./interesComercial.js";

test("un administrador asignado puede continuar su prospecto al ofrecer", () => {
  const equipo = [
    { id: "a", rol: "administrador" },
    { id: "v", rol: "vendedor" },
    { id: "g", rol: "agente" },
    { id: "i", rol: "administrador", activo: false },
    { id: "d", rol: "vendedor", lote_demostracion: "demo" },
  ];
  assert.deepEqual(equipo.filter(esResponsableComercial).map(p => p.id), ["a", "v"]);
  const opciones = vendedor_id => equipo.filter(p =>
    puedeRecibirPrimeraOferta(p, { vendedor_id })).map(p => p.id);
  assert.deepEqual(opciones("a"), ["a"]);
  assert.deepEqual(opciones("v"), ["v"]);
  assert.deepEqual(opciones(null), ["v"]);
  assert.deepEqual(opciones("i"), []);
});

test("recuperaciones separa pendientes propios, cola y cierres por hora de Córdoba",()=>{
 const ahora=Date.parse("2026-12-22T01:00:00Z");
 const caso=(id,horas,persona="a")=>({id,nombre:id,estado:"recuperacion",fecha:new Date(ahora+horas*3600000).toISOString(),persona});
 const datos={llamadas:[],anticipacion:24,casos:[caso("otro",-2,"b"),caso("posterior",2),caso("sin dueño",-1,null),caso("vencido",-2),{...caso("hoy",1),vence:new Date(ahora+5000).toISOString()},{...caso("venta",-3),estado:"ganada"}]};
 const g=agruparRecuperaciones(datos,ahora,"a");
 assert.deepEqual(g.propias.map(c=>c.id),["vencido","hoy","posterior"]);
 assert.equal(g.hoy.length,1);
 assert.equal(g.ventas.length,1);
 assert.equal(g.vencer.length,1);
 assert.equal(g.vencidas.length,1);
 assert.equal(g.futuras.length,1);
 assert.equal(agruparRecuperaciones(datos,ahora).libres.length,1);
});

test("alta estructurada: notas opcionales y servicios combinados sin duplicar", () => {
  const datos = {
    plazo: "2026-10-05",
    interes_comercial: {
      servicios: ["alarma", "camaras"],
      tipo_alarma: "a_definir",
    },
  };
  assert.equal(
    validarOperacion({ accion: "crear", datos }).datos.observaciones,
    "",
  );
  assert.equal(
    validarOperacion({
      accion: "crear",
      datos: { ...datos, observaciones: "OK" },
    }).datos.observaciones,
    "OK",
  );
  for (const servicios of [[], ["alarma", "alarma"], ["inventado"], ["cerco"]])
    assert.throws(() =>
      validarInteres({ servicios, tipo_alarma: "a_definir" }),
    );
  assert.throws(() =>
    validarInteres({ servicios: ["alarma"], tipo_alarma: "inventado" }),
  );
  assert.throws(() =>
    validarOperacion({
      accion: "crear",
      datos: { ...datos, observaciones: "a".repeat(2001) },
    }),
  );
  assert.deepEqual(
    validarInteres({ servicios: ["camaras"], tipo_alarma: "docta" }),
    { servicios: ["camaras"], tipo_alarma: null },
  );
});

test("participantes anteriores solo consultan y agente no se apropia de casos ajenos", () => {
  const perfil = { id: "agente", rol: "agente", activo: true };
  assert.deepEqual(
    accionesPermitidas(
      { estado: "recuperacion", responsable_id: "otro" },
      perfil,
    ),
    [],
  );
  assert.deepEqual(
    accionesPermitidas(
      { estado: "recuperacion", responsable_id: null },
      perfil,
    ),
    ["asignar"],
  );
  assert.deepEqual(
    accionesPermitidas({ estado: "ganada", responsable_id: "agente" }, perfil),
    [],
  );
  assert.ok(
    !accionesPermitidas(
      { estado: "recuperacion", responsable_id: "agente" },
      perfil,
    ).includes("derivar"),
  );
});
test("resumen obligatorio y fechas de Córdoba independientes del navegador", () => {
  assert.throws(() =>
    validarOperacion({ accion: "derivar", datos: { resumen: "" } }),
  );
  assert.throws(() =>
    validarOperacion({
      accion: "derivar",
      datos: { resumen: "Visita realizada" },
    }),
  );
  assert.equal(fechaCordoba("2026-09-30T09:30"), "2026-09-30T12:30:00.000Z");
});

test("solo responsable o administración pueden reactivar perdidas, nunca ganadas", () => {
  const oportunidad = { estado: "perdida", responsable_id: "vendedor" };
  assert.deepEqual(
    accionesPermitidas(oportunidad, { id: "vendedor", rol: "vendedor" }),
    ["reactivar"],
  );
  assert.deepEqual(
    accionesPermitidas(oportunidad, { id: "otro", rol: "vendedor" }),
    [],
  );
  assert.deepEqual(
    accionesPermitidas(oportunidad, { id: "admin", rol: "administrador" }),
    ["reactivar", "corregir_perdida"],
  );
  assert.throws(() =>
    validarOperacion({
      accion: "reactivar",
      datos: { resumen: "Nuevo interés" },
    }),
  );
});

import { puedeCotizar } from "./circuito.js";
test("preparación compartida: cotizar no habilita seguimiento antes de ofrecer", () => {
  const compartida = {
    estado: "cotizacion",
    preparacion_compartida: true,
    responsable_id: null,
  };
  for (const rol of ["vendedor", "administrador"]) {
    assert.equal(puedeCotizar(compartida, { id: "nuevo", rol }), true);
    assert.deepEqual(accionesPermitidas(compartida, { id: "nuevo", rol }), []);
  }
  assert.equal(
    puedeCotizar(compartida, { id: "agente", rol: "agente" }),
    false,
  );
  const asignada = {
    ...compartida,
    preparacion_compartida: false,
    responsable_id: "vendedor",
  };
  assert.equal(puedeCotizar(asignada, { id: "otro", rol: "vendedor" }), false);
  assert.equal(
    puedeCotizar(asignada, { id: "vendedor", rol: "vendedor" }),
    true,
  );
});
