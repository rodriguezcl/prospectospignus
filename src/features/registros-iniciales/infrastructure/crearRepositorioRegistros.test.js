import { test } from "node:test";
import assert from "node:assert/strict";
import { crearRepositorioRegistros } from "./crearRepositorioRegistros.js";
import { crearGestionRegistros } from "../application/crearGestionRegistros.js";

function consultaPrueba() {
  const pasos = [];
  const cliente = {};
  for (const nombre of ["from","select","in","is","eq","order","gte","lt","contains","range"]) {
    cliente[nombre] = (...args) => {
      pasos.push([nombre, ...args]);
      return nombre === "range" ? { data: [], count: 0 } : cliente;
    };
  }
  return { pasos, gestion: crearGestionRegistros(crearRepositorioRegistros(cliente)) };
}

test("Prospectos combina orígenes y creación en Córdoba antes de paginar", async () => {
  const { pasos, gestion } = consultaPrueba();
  await gestion.listar({ pagina: 2, origenes: ["puerta", "referido"], desde: "2026-12-31", hasta:"2026-12-31", autor:"v" });
  assert.deepEqual(pasos.slice(2), [
    ["in","origen",["puerta","referido"]],
    ["gte","creado_en","2026-12-31T03:00:00.000Z"],
    ["lt","creado_en","2027-01-01T03:00:00.000Z"],
    ["eq","creado_por","v"], ["order","nombre"], ["order","id"], ["range",40,59],
  ]);
});

test("Prospectos admite fechas abiertas, limpia orígenes y rechaza rangos invertidos", async () => {
  for (const [filtros, esperado] of [
    [{ desde:"2026-01-01" }, ["gte"]], [{ hasta:"2026-02-28" }, ["lt"]], [{origenes:[]}, []],
  ]) {
    const { pasos, gestion } = consultaPrueba();
    await gestion.listar({ ...filtros, situacion:"visita" });
    assert.deepEqual(pasos[0], ["from","prospectos_visitas_055"]);
    assert.deepEqual(pasos[2], ["contains", "situaciones", ["visita"]]);
    assert.deepEqual(pasos.map(([op])=>op).filter(op=>["gte","lt","in"].includes(op)), esperado);
  }
  await assert.rejects(consultaPrueba().gestion.listar({desde:"2026-12-10",hasta:"2026-12-01"}), /anterior/);
});

test("el cierre de visita se filtra independientemente de la reserva actual antes de paginar", async () => {
  const { pasos, gestion } = consultaPrueba();
  await gestion.listar({ pagina: 1, atendido: "libres", responsableVisita: "b", visita: "no_vendida" });
  assert.match(pasos[1][1], /estados_visita,responsable_ultima_visita_id,responsable_ultima_visita/);
  assert.deepEqual(pasos.slice(2), [
    ["contains", "estados_visita", ["no_vendida"]],
    ["eq", "responsable_ultima_visita_id", "b"],
    ["is", "atendido_por", null],
    ["order", "nombre"], ["order", "id"], ["range", 20, 39],
  ]);
});

test("visita técnica exige responsable y usa el prospecto existente y horario de Córdoba", async () => {
  const llamadas = [];
  const gestion = crearGestionRegistros(crearRepositorioRegistros({
    rpc: async (rpc, args) => {
      llamadas.push({rpc, args});
      return { data: args.p_id };
    },
  }));
  const datos = { visita_inicio: "2099-01-01T09:30", visita_nota: " Timbre " };
  assert.throws(() => gestion.agendarVisitaTecnica("op","reg",datos), /Elegí quién/);
  assert.equal(await gestion.agendarVisitaTecnica("op","reg",{
    ...datos, responsable: "persona", estado: "realizada",
  }), "op");
  assert.deepEqual(llamadas, [{
    rpc: "agendar_visita_tecnica_047",
    args: {
      p_id: "op", p_registro: "reg", p_responsable: "persona",
      p_visita: { inicio_previsto: "2099-01-01T12:30:00.000Z", fin_previsto: null, nota: "Timbre" },
    },
  }]);
});

test("alta con visita usa RPC transaccional y la misma identidad al reintentar", async () => {
  const llamadas = [];
  const repo = crearRepositorioRegistros({
    rpc: async (rpc, args) => {
      llamadas.push({ rpc, args });
      return { data: { id: args.p_id, visita_id: args.p_id } };
    },
  });
  const datos = { nombre: "PRUEBA" },
    visita = {
      inicio_previsto: "2099-10-19T13:00:00Z",
      fin_previsto: null,
      nota: "",
    };
  await repo.guardarConVisita("estable", datos, visita);
  await repo.guardarConVisita("estable", datos, visita);
  assert.deepEqual(llamadas[0], {
    rpc: "guardar_prospecto_con_visita_042",
    args: { p_id: "estable", p_datos: datos, p_visita: visita },
  });
  assert.deepEqual(llamadas[0], llamadas[1]);
});

test("alta con visita no informa éxito parcial ni guarda sin agenda ante errores", async () => {
  for (const [respuesta, mensaje] of [
    [{ data: { id: "id" } }, /No pudimos confirmar/],
    [{ data: { id: "otro", visita_id: "otro" } }, /No pudimos confirmar/],
    [{ error: { code: "PGRST202" } }, /202610130042/],
    [{ error: { message: "AGENDA_FECHA" } }, /fecha y hora futura/],
    [{ error: { message: "ALTA_VISITA_CONFLICTO" } }, /ya fue guardado/],
    [{ error: { message: "AGENDA_ACCESO" } }, /vendedor activo/],
  ]) {
    let llamadas = 0;
    const repo = crearRepositorioRegistros({
      rpc: async () => {
        llamadas++;
        return respuesta;
      },
    });
    await assert.rejects(repo.guardarConVisita("id", {}, {}), mensaje);
    assert.equal(llamadas, 1);
  }
});
