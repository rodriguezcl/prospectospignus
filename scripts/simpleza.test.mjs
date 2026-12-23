import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { menuPara, buscarDestinos, tareasPara } from "../src/app/navegacion/menu.js";

function cargar(ruta) {
  const resultado = buildSync({
    entryPoints: [fileURLToPath(new URL(ruta, import.meta.url))],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    loader: { ".css": "empty" },
    external: ["react", "react/jsx-runtime", "react-dom", "react-router-dom"],
  });
  const modulo = { exports: {} };
  new Function("require", "module", "exports", resultado.outputFiles[0].text)(
    createRequire(import.meta.url),
    modulo,
    modulo.exports,
  );
  return modulo.exports;
}
const dibujar = (Componente, props) =>
  renderToStaticMarkup(h(MemoryRouter, null, h(Componente, props)));
const { MenuLateral } = cargar("../src/shared/ui/navegacion/MenuLateral.jsx");
const { UsuariosPagina } = cargar(
  "../src/features/usuarios/presentation/UsuariosPagina.jsx",
);
const { OportunidadesPagina } = cargar(
  "../src/features/oportunidades/presentation/OportunidadesPagina.jsx",
);
const { FilasVentas } = cargar(
  "../src/features/ventas/presentation/VentasPagina.jsx",
);
const { CasosDelRegistro, AccionesNegociaciones } = cargar(
  "../src/features/oportunidades/presentation/ContinuarRegistro.jsx",
);
test("acciones comerciales: un selector para varias negociaciones conserva destinos y reservas", () => {
  const perfil = { id: "v", rol: "vendedor" };
  const registro = { id: "r", nombre: "Contacto" };
  const atencion = { vendedor_id: "v" };
  const casos = [
    { id: "a", necesidad: "Alarma", estado: "cotizacion" },
    { id: "b", necesidad: "Cámaras", estado: "visita" },
    { id: "privada", necesidad: "Reservada", accesible: false },
  ];
  const html = dibujar(AccionesNegociaciones, {
    perfil,
    registro,
    contexto: { atencion, casos },
  });
  assert.match(html, /Ver negociaciones \(2\)/);
  assert.match(html, /href="\/cotizaciones\?id=a"/);
  assert.match(html, /href="\/cotizaciones\?id=b"/);
  assert.doesNotMatch(html, /Reservada|id=privada/);
  assert.match(html, /Nueva cotización/);
  const ocupado = dibujar(AccionesNegociaciones, {
    perfil,
    registro,
    contexto: { atencion: { vendedor_id: "otro" }, casos: [] },
  });
  assert.doesNotMatch(ocupado, /Nueva cotización|<button/);
  const sinCasos = dibujar(AccionesNegociaciones, {
    perfil,
    registro,
    contexto: { atencion, casos: [] },
  });
  assert.match(sinCasos, /aria-label="Nueva cotización"/);
  assert.doesNotMatch(sinCasos, /Ver negociaciones|Abrir negociación/);
});
test("Prospectos prioriza la cotización actual y agrupa las demás acciones por contacto", () => {
  const props = {
    perfil: { id: "v", rol: "vendedor" },
    registro: { id: "r", nombre: "Contacto" },
    extras: h("button", null, "Editar prospecto"),
  };
  const mostrar = (casos, vendedor_id = "v") =>
    dibujar(AccionesNegociaciones, { ...props, contexto: { atencion: { vendedor_id }, casos } });
  const [fila, panel] = mostrar([{ id: "a", estado: "cotizacion" }]).split("<dialog");
  assert.match(fila, /Ver última cotización/);
  assert.match(fila, /aria-haspopup="dialog"/);
  assert.doesNotMatch(fila, /Nueva cotización|Editar prospecto/);
  assert.match(panel, /Nueva cotización/);
  assert.match(panel, /Editar prospecto/);
  assert.match(mostrar([]).split("<dialog")[0], /Nueva cotización/);
  assert.doesNotMatch(mostrar([], "otro"), /Nueva cotización/);
});

test("Los filtros secundarios empiezan ocultos y se pueden limpiar sin desplegarlos", () => {
  const { FiltrosListado } = cargar("../src/shared/ui/FiltrosListado.jsx");
  const props = { busqueda: h("input", { name: "buscar" }), limpiar() {} };
  assert.doesNotMatch(dibujar(FiltrosListado, props), /<button/);
  const html = dibujar(FiltrosListado, { ...props, activos: 2, children: h("select") });
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /Filtros \(2\)/);
  assert.match(html, /Limpiar filtros.*hidden="".*<select/);
});

const { CrearProspecto } = cargar(
  "../src/features/oportunidades/presentation/CrearProspecto.jsx",
);

test("recorrido: abrir un prospecto existente conserva identidad y necesidad", () => {
  const html = dibujar(CasosDelRegistro, {
    casos: [
      { id: "caso-1", necesidad: "Alarma vivienda", estado: "ganada" },
      { id: "caso-2", necesidad: "Cámaras comercio", estado: "visita" },
    ],
  });
  assert.match(html, /href="\/cotizaciones\?id=caso-1"/);
  assert.match(html, /Abrir negociación: Alarma vivienda/);
  assert.match(html, /Ganada/);
  assert.match(html, /href="\/cotizaciones\?id=caso-2"/);
});
test("recorrido: alta desde Prospectos ofrece búsqueda, no duplicación de contacto", () => {
  const html = dibujar(CrearProspecto, {
    gestion: {},
    perfil: { id: "v", rol: "vendedor" },
    equipo: [],
    guardar: () => {},
  });
  assert.match(html, /Preparar cotización/);
  assert.match(html, /Buscar contacto por nombre/);
  assert.doesNotMatch(html, /name="telefono"/);
});

test("simpleza: menú conserva rutas y límites por rol; solo pendientes se pliegan", () => {
  for (const rol of ["administrador", "vendedor", "agente"]) {
    const grupos = menuPara(rol);
    const html = dibujar(MenuLateral, { grupos, abierto: true });
    assert.equal(html.includes('href="/usuarios"'), rol === "administrador");
    assert.equal(html.includes('href="/productos"'), rol === "administrador");
    assert.equal(html.includes("Catálogo comercial"), rol === "administrador");
    assert.ok(html.includes('href="/agenda"'));
    assert.equal(html.includes('Agenda de llamadas'), rol === "agente");
    assert.equal(html.includes('href="/cotizaciones"'), rol !== "agente");
    assert.equal(html.includes('href="/recuperacion"'), rol !== "vendedor");
    assert.equal(
      html.includes('class="menu-secundario"'),
      rol === "administrador",
    );
    assert.ok(!html.includes("<details open"));
    assert.ok(html.includes('href="/prospectos"'));
  }
});
test("el buscador entiende tareas y conserva los límites del menú y de Inicio", () => {
  for (const rol of ["administrador", "vendedor", "agente"]) {
    const rutas = (consulta) => buscarDestinos(rol, consulta).map((e) => e.ruta);
    assert.equal(rutas("COTIZACION nueva").includes("/cotizaciones?nueva=si"), rol!=="agente");
    if(rol==="agente")assert.ok(rutas("presupuesto").includes("/recuperacion"));
    assert.ok(rutas("cargar cliente").includes("/prospectos?nuevo=1"));
    assert.equal(rutas("precios").includes("/productos"), rol === "administrador");
    assert.equal(rutas("recuperación").includes("/recuperacion"), rol !== "vendedor");
    assert.equal(rutas("visita").includes("/agenda?nueva=visita"), rol === "vendedor");
    assert.equal(rutas("visita").includes("/prospectos?agendar=1"), rol === "administrador");
    assert.ok(!rutas("").includes("/auditoria"));
    for (const tarea of tareasPara(rol)) assert.ok(rutas("").includes(tarea.ruta));
  }
});
test("simpleza: alta de cuenta a demanda sin perder validación ni gestión", () => {
  const html = dibujar(UsuariosPagina, { gestion: {} });
  assert.match(html, /<button[^>]*>Crear cuenta<\/button>/);
  assert.doesNotMatch(html, /id="clave-usuario"/);
  assert.match(html, /Cuentas del equipo/);
  assert.match(html, /Permisos y eliminación/);
});
test("simpleza: el agente trabaja desde recuperación, sin altas de cotización ajenas a su rol", () => {
  for (const rol of ["administrador", "vendedor", "agente"]) {
    const html = dibujar(OportunidadesPagina, {gestion:{},perfil:{id:rol,rol},soloRecuperacion:rol==="agente"});
    assert.equal(html.includes("/prospectos?nuevo=1"),rol!=="agente");
    assert.equal(html.includes("Cómo funciona esta bandeja"),rol!=="agente");
    assert.equal(html.includes("Consultando recuperaciones"),rol==="agente");
    assert.equal(html.includes("/cotizaciones?nueva=si"),rol!=="agente");
  }
});
test("simpleza: venta compacta preserva condiciones, atribución y confirmación", () => {
  const html = dibujar(FilasVentas, {
    filas: [
      {
        id: "venta",
        nombre: "Contacto",
        necesidad: "Vivienda",
        condiciones: "Condición acordada",
        vendedor_visita_nombre: "Vendedor",
        canal_confirmacion: "Presencial",
      },
    ],
  });
  assert.equal((html.match(/<td/g) || []).length, 5);
  assert.match(html, /aria-label="Condiciones · Condiciones y confirmación"/);
  assert.doesNotMatch(html, /<details/);
  assert.match(html, /Condición acordada/);
  assert.match(html, /Vendedor de visita: Vendedor/);
  assert.match(html, /Presencial/);
  assert.match(html, /\/cotizaciones\?id=venta/);
});
