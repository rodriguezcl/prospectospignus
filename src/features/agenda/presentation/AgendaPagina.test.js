import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { crearGestionAgenda } from "../application/crearGestionAgenda.js";
const compilado = buildSync({
  entryPoints: [fileURLToPath(new URL("./AgendaPagina.jsx", import.meta.url))],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  loader: { ".css": "empty" },
  external: ["react", "react/jsx-runtime", "react-router-dom"],
});
const modulo = { exports: {} };
new Function("require", "module", "exports", compilado.outputFiles[0].text)(
  createRequire(import.meta.url),
  modulo,
  modulo.exports,
);
const { AgendaPagina, FormularioActividad, TimelineDia, coloresEquipo } = modulo.exports;
const render = (componente) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, componente));

test("Todo el equipo distingue responsables por color y permite gestionar las visitas", async () => {
  const dia = "2026-09-30";
  const perfil = { id: "admin", rol: "administrador", activo: true };
  const equipo = [{ id: "v", nombre: "Ana" }, { id: perfil.id, nombre: "Luis" }];
  const filas = equipo.map((p, i) => ({
    id: String(i),
    vendedor_id: p.id,
    titulo: "Actividad " + i,
    estado: "programada",
    tipo: "visita",
    origen: "manual",
    inicio_previsto: dia + (i ? "T12:00:00Z" : "T14:00:00Z"),
  }));
  const consultas = [];
  const gestion = crearGestionAgenda({
    equipo: async () => equipo,
    listar: async ({ vendedor, desde, hasta }) => {
      consultas.push({ vendedor, desde, hasta });
      return filas.filter((a) => vendedor === null || vendedor === a.vendedor_id);
    },
  });
  const rango = { desde: "2026-09-28", hasta: "2026-10-04" };
  const todo = await gestion.consultarVista({ ...rango, perfil, responsable: "" });
  assert.deepEqual(consultas, [{ ...rango, vendedor: null }]);
  const colores = coloresEquipo(equipo);
  assert.deepEqual(colores, coloresEquipo([...equipo].reverse()));
  assert.notEqual(colores.get("v"), colores.get(perfil.id));
  const html = render(createElement(TimelineDia, {
    colores,
    dia, filas: todo.filas, usuarioId: perfil.id, vendedor: false,
    ahora: new Date(dia + "T10:00:00Z"),
  }));
  assert.match(html, /Luis[\s\S]*Actividad 1[\s\S]*Ana[\s\S]*Actividad 0/);
  assert.equal(html.match(/>Iniciar</g)?.length, 1);
  assert.equal(html.match(/>Finalizar</g)?.length, 2);
  assert.equal(html.match(/>Adelantar</g)?.length, 2);
  for (const color of colores.values()) assert.ok(html.includes("--color-responsable:" + color));
  const individual = await gestion.consultarVista({ ...rango, perfil, responsable: "v" });
  assert.deepEqual(individual.filas, [filas[0]]);
  assert.deepEqual(consultas[1], { ...rango, vendedor: "v" });
});

test("un vendedor consulta solo su agenda aunque se indique otro responsable", async () => {
  const perfil = { id: "yo", rol: "vendedor", activo: true };
  const gestion = crearGestionAgenda({
    equipo: () => assert.fail("No se debe solicitar el directorio del equipo"),
    listar: async ({ vendedor }) => {
      assert.equal(vendedor, perfil.id);
      return [];
    },
  });
  for (const responsable of ["", "otro"])
    await gestion.consultarVista({ perfil, responsable });
  for (const otro of [{ ...perfil, activo: false }, { ...perfil, rol: "agente" }])
    await assert.rejects(gestion.consultarVista({ perfil: otro }), /acceso/);
});

test("la visita técnica muestra el prospecto y puede iniciarla su responsable administrador", () => {
  const dibujar = (usuarioId) => render(createElement(TimelineDia, {
    dia: "2026-09-30",
    ahora: new Date("2026-09-30T10:00:00Z"),
    usuarioId,
    vendedor: false,
    filas: [{
      id: "1", titulo: "Visita técnica · PRUEBA", tipo: "visita_tecnica",
      origen: "prospecto", estado: "programada", vendedor_id: "responsable",
      registro_id: "registro", inicio_previsto: "2026-09-30T12:00:00Z",
      creado_en: "2026-09-29T12:00:00Z", actualizado_en: "2026-09-29T12:00:00Z",
    }],
  }));
  const propia = dibujar("responsable");
  assert.match(propia, /Asignada desde Prospectos/);
  assert.match(propia, /prospectos\?registro=registro/);
  assert.match(propia, />Iniciar</);
  assert.match(propia, />Finalizar</);
  assert.doesNotMatch(dibujar("otro"), />Iniciar</);
  assert.match(dibujar("otro"), />Adelantar</);
  assert.match(dibujar("otro"), />Finalizar</);
});

test("agenda: contexto, resultado y asociación opcional sin duplicar prospectos", () => {
  const formulario = (accion, actividad) =>
    render(
      createElement(FormularioActividad, {
        seleccion: { accion, actividad },
        gestion: {},
      }),
    );
  const nueva = formulario("crear");
  const turno = { estado: "programada", inicio_previsto: "2099-11-20T15:00:00Z" };
  const adelanto = formulario("adelantar", turno);
  assert.match(adelanto, /name="inicio_previsto"/);
  assert.match(adelanto, /max="2099-11-20T11:59"/);
  assert.match(adelanto, /name="motivo"/);
  assert.doesNotMatch(adelanto, /name="tipo"|name="vendedor_id"|name="titulo"/);
  assert.match(formulario("finalizar", turno), /name="inicio_real"[^>]*value=""/);
  const vencida = formulario("finalizar", { tipo: "visita", estado: "programada", inicio_previsto:"2020-09-30T18:30:00Z" });
  assert.match(vencida, /name="fin_real"[^>]*value=""/);
  const enCurso = formulario("finalizar", { estado: "en_curso", inicio_real: "2020-09-30T18:30:10Z" });
  assert.match(enCurso, /Usar la hora actual al guardar/);
  assert.doesNotMatch(enCurso, /type="checkbox"[^>]*checked/);
  assert.match(enCurso, /name="fin_real"[^>]*value=""/);
  assert.match(enCurso, />Vendida</);
  assert.match(enCurso, />No vendida</);
  assert.match(formulario("finalizar", { tipo: "visita_tecnica", inicio_real: new Date().toISOString() }), /type="checkbox"[^>]*checked/);
  assert.match(nueva, /Lugar y detalle de la actividad/);
  assert.match(nueva, /Actividad general sin contacto/);
  assert.ok(!nueva.includes('name="resultado"'));
  assert.ok(nueva.includes("Buscar prospecto por nombre o teléfono"));
  assert.match(nueva, /no requiere cotización/);
  const directo = formulario("editar", {
    estado: "programada",
    registro_id: "contacto-interno",
  });
  assert.match(directo, /Prospecto asociado a esta actividad/);
  assert.ok(!directo.includes("contacto-interno"));
  for (const accion of ["finalizar", "corregir"]) {
    const html = formulario(accion, { estado: "realizada", tipo: "llamada" });
    assert.match(html, /Resultado de la actividad/);
    assert.match(html, /name="resultado"/);
    assert.match(html, /Para registrar una venta/);
  }
  const existente = formulario("editar", {
    estado: "programada",
    oportunidad_id: "identificador-interno",
  });
  assert.match(existente, /Negociación asociada a esta actividad/);
  assert.match(existente, />Cambiar</);
  assert.match(existente, />Quitar</);
  assert.ok(!existente.includes("identificador-interno"));
  assert.match(
    existente,
    /No crea una cotización ni cambia su estado comercial/,
  );
});
test("la visita desde Prospectos conserva el contacto y no exige buscar una negociación", () => {
  const html = render(createElement(FormularioActividad, {
    seleccion: { accion: "crear", contacto: { id: "r1", nombre: "Prueba", telefono: "123456" } },
    gestion: {},
  }));
  assert.match(html, /Visita comercial · Prueba/);
  assert.match(html, /Prueba · 123456/);
  assert.match(html, /Agendar visita/);
  assert.doesNotMatch(html, /Buscar prospecto por nombre/);
});
test("agenda: roles, formulario accesible y planificación no equivale a ejecución", () => {
  for (const rol of ["administrador", "vendedor", "agente"]) {
    const html = render(
      createElement(AgendaPagina, {
        gestion: {},
        perfil: { id: "1", rol, activo: true },
      }),
    );
    assert.equal(html.includes("Registrar actividad"), rol === "vendedor");
    assert.equal(html.includes("Agenda del equipo"), rol === "administrador");
    assert.equal(html.includes("/prospectos?agendar=1"), rol === "administrador");
    assert.equal(html.includes("Todo el equipo"), rol === "administrador");
    if (rol === "administrador")
      assert.match(html, /<option value="" selected="">Todo el equipo<\/option>/);
    assert.equal(
      html.includes("Actualización cada 30 segundos"),
      rol !== "agente",
    );
  }
  const form = render(
    createElement(FormularioActividad, {
      seleccion: { accion: "crear" },
      gestion: {},
    }),
  );
  for (const nombre of [
    "titulo",
    "tipo",
    "nota",
    "inicio_previsto",
    "fin_previsto",
  ])
    assert.ok(form.includes(`name="${nombre}"`));
  const html = render(
    createElement(TimelineDia, {
      dia: "2026-09-30",
      ahora: new Date("2026-09-30T20:00:00Z"),
      vendedor: false,
      filas: [
        {
          id: "1",
          titulo: "Visita cliente",
          tipo: "visita",
          estado: "programada",
          origen: "manual",
          inicio_previsto: "2026-09-30T12:00:00Z",
          creado_en: "2026-09-29T12:00:00Z",
          actualizado_en: "2026-09-29T12:00:00Z",
        },
      ],
    }),
  );
  assert.ok(html.includes("Pendiente de actualizar"));
  assert.ok(html.includes("0 realizadas"));
  assert.ok(!html.includes(">Iniciar<"));
  assert.ok(!html.includes(">Finalizar<"));
});
