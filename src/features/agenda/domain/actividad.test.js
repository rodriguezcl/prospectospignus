import { test } from "node:test";
import assert from "node:assert/strict";
import {
  actividadesDelDia,
  diasVista,
  fechaCordoba,
  fechaHoraLocal,
  franjaActividad,
  instanteCordoba,
  estadoVisible,
  validarActividad,
  visitasPendientesDe,
} from "./actividad.js";
import { crearGestionAgenda } from "../application/crearGestionAgenda.js";
import { combinarAvisos } from "../../../app/configuracion/combinarAvisos.js";
test("agenda: Córdoba, semana y horarios fuera de referencia", () => {
  assert.equal(fechaCordoba("2026-10-01T01:00:00Z"), "2026-09-30");
  assert.equal(fechaHoraLocal("2026-10-01T01:00:00Z"), "2026-09-30T22:00");
  assert.equal(instanteCordoba("2026-09-30T19:30"), "2026-09-30T22:30:00.000Z");
  assert.throws(() => instanteCordoba("2026-02-30T10:00"));
  assert.deepEqual(diasVista("2026-10-04", true), [
    "2026-09-28",
    "2026-09-29",
    "2026-09-30",
    "2026-10-01",
    "2026-10-02",
    "2026-10-03",
    "2026-10-04",
  ]);
  const a = (inicio, fin) => ({
    id: "1",
    estado: "programada",
    inicio_previsto: instanteCordoba(`2026-09-30T${inicio}`),
    fin_previsto: fin ? instanteCordoba(`2026-09-30T${fin}`) : null,
  });
  assert.equal(
    franjaActividad(a("08:00", "17:00"), "2026-09-30"),
    "Dentro de referencia",
  );
  assert.equal(
    franjaActividad(a("16:30", "17:30"), "2026-09-30"),
    "Abarca ambos períodos",
  );
  assert.equal(
    franjaActividad(a("19:30", "20:00"), "2026-09-30"),
    "Fuera de referencia",
  );
  assert.equal(
    franjaActividad(a("17:00"), "2026-09-30"),
    "Fuera de referencia",
  );
  assert.equal(
    estadoVisible(a("09:00"), new Date("2026-09-30T20:00:00Z")),
    "Pendiente de actualizar",
  );
  assert.equal(
    actividadesDelDia([a("16:30", "17:30")], "2026-09-30").length,
    1,
  );
  const nocturna = {
    ...a("23:30"),
    fin_previsto: instanteCordoba("2026-10-01T00:00"),
  };
  assert.equal(actividadesDelDia([nocturna], "2026-10-01").length, 0);
  nocturna.fin_previsto = instanteCordoba("2026-10-01T01:00");
  assert.equal(actividadesDelDia([nocturna], "2026-10-01").length, 1);
});
test("visitas sin finalizar se muestran solo en la fecha del inicio real", () => {
  const hoy = new Date("2026-12-21T14:30:00Z");
  const filas = ["2026-10-14", "2026-11-11"].map((dia, i) => ({
    id: String(i), estado: "en_curso", inicio_real: dia + "T12:46:00-03:00",
    inicio_previsto: "2026-10-13T13:40:00-03:00",
  }));
  assert.deepEqual(actividadesDelDia(filas, "2026-12-21", hoy), []);
  assert.deepEqual(actividadesDelDia(filas, "2026-10-14", hoy), [filas[0]]);
  assert.deepEqual(actividadesDelDia(filas, "2026-11-11", hoy), [filas[1]]);
  assert.equal(franjaActividad(filas[0], "2026-10-14", hoy), "Sin finalizar");
  assert.equal(actividadesDelDia([{ ...filas[0], estado: "realizada",
    fin_real: "2026-10-15T00:15:00-03:00" }], "2026-10-15", hoy).length, 1);
});
test("cada visita cerrada se muestra una vez en el día de inicio de Córdoba", () => {
  const semana = diasVista("2026-12-23", true);
  for (const tipo of ["visita", "visita_tecnica"]) {
    for (const estado of ["vendida", "no_vendida"]) {
      const turno = {
        id: "v", tipo, version: 1, estado: "programada",
        inicio_previsto: "2026-12-21T16:00:00Z",
      };
      const cierre = {
        ...turno, version: 2, estado: "realizada", resultado_visita: { estado },
        inicio_real: "2026-12-23T01:30:00Z", fin_real: "2026-12-25T12:00:00Z",
      };
      for (const filas of [[cierre], [turno, cierre], [cierre, turno]]) {
        const dias = semana.flatMap(d => actividadesDelDia(filas, d).map(a => [d, a.id]));
        assert.deepEqual(dias, [["2026-12-22", "v"]]);
      }
      assert.equal(actividadesDelDia([cierre, {...cierre, id:"otra"}], "2026-12-22").length, 2);
    }
  }
});

test("al registrar una visita realizada ofrece solo los turnos pendientes vinculados", () => {
  const visita = {id:"a", registro:"r", caso:"c", tipo:"visita", estado:"programada"};
  const tecnica = {...visita, id:"b", tipo:"visita_tecnica", estado:"en_curso", caso:null};
  const filas = [visita, tecnica, {...visita, tipo:"llamada"}, {...visita, estado:"realizada"}];
  assert.deepEqual(visitasPendientesDe(filas, "r", "prospecto"), [visita, tecnica]);
  assert.deepEqual(visitasPendientesDe(filas, "c", "negociacion"), [visita]);
  assert.deepEqual(visitasPendientesDe(filas, "otro", "prospecto"), []);
});

test("el cierre de visita requiere el desglose o el motivo", () => {
  const cierre = {inicio_real: "2020-01-01T10:00Z", fin_real: "2020-01-01T10:30Z"};
  const venta = {...cierre,estado_venta:"vendida",instalado:"Kit",vendido:"Ninguno",comodato:"Central",precio:"0",mensualidad:"95000.10"};
  assert.match(validarActividad(venta,"finalizar").resultado,/Comodato: Central/);
  assert.throws(()=>validarActividad({...venta,precio:"-2"},"finalizar"),/precio/);
  assert.throws(()=>validarActividad({...venta,vendido:" "},"finalizar"),/equipos/);
  assert.throws(()=>validarActividad({...cierre,estado_venta:"no_vendida"},"finalizar"),/motivo/);
});
test("adelantar requiere un horario futuro y un motivo válido para la negociación", () => {
  const ahora = new Date("2026-09-30T12:00:00Z");
  const datos = { inicio_previsto: "2026-09-30T23:00:00Z", motivo: "Pedido del cliente" };
  assert.deepEqual(validarActividad(datos, "adelantar", ahora), datos);
  assert.throws(() => validarActividad({ ...datos, motivo: "  abc " }, "adelantar", ahora), /motivo/);
  assert.throws(() => validarActividad({ ...datos, inicio_previsto: ahora.toISOString() }, "adelantar", ahora), /futuro/);
});
test("agenda: validación permite excepciones y rechaza realización futura", async () => {
  const ahora = new Date("2026-09-30T12:00:00Z");
  const datos = {
    titulo: "Visita nocturna",
    tipo: "visita",
    estado: "programada",
    inicio_previsto: "2026-10-02T22:30:00Z",
  };
  assert.equal(validarActividad(datos, "crear", ahora).titulo, datos.titulo);
  assert.throws(() =>
    validarActividad(
      {
        ...datos,
        estado: "realizada",
        inicio_real: datos.inicio_previsto,
        fin_real: "2026-10-02T23:00:00Z",
        resultado: "Conversación",
      },
      "crear",
      ahora,
    ),
  );
  assert.throws(() => validarActividad(datos, "editar", ahora), /motivo/);
  let envio = null;
  const gestion = crearGestionAgenda({
    guardar: async (e) => {
      envio = e;
    },
  });
  const entrada = {
    id: "id",
    operacion: "operacion",
    version: 0,
    accion: "crear",
    datos: { ...datos, inicio_previsto: "2099-01-01T22:30:00Z" },
  };
  await gestion.guardar(entrada);
  assert.equal(envio.operacion, "operacion");
});
test("agenda: avisos usan destinos propios y marcar leído no realiza actividad", async () => {
  let leido;
  const vacio = { notificaciones: async () => [] };
  const combinado = combinarAvisos(vacio, vacio, {
    notificaciones: async () => [
      { id: "uuid/2", actividad_id: "uuid", creado_en: "2026-09-30T15:00:00Z" },
    ],
    leer: async (id) => {
      leido = id;
    },
  });
  const [aviso] = await combinado.notificaciones();
  assert.equal(aviso.destino, "/agenda?id=uuid");
  await combinado.leer(aviso.id);
  assert.equal(leido, "uuid/2");
});
