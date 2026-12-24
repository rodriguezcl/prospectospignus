import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const carpeta = new URL("../migrations/", import.meta.url);
async function prepararBase(t, hasta = Infinity) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb default '{}');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`);
  for (const f of (await readdir(carpeta))
    .filter((f) => f.endsWith(".sql") && Number(f.slice(8, 12)) <= hasta)
    .sort())
    await db.exec(await readFile(new URL(f, carpeta), "utf8"));
  const [admin, a, b, agente, inactivo, registro, otro, caso] = Array.from(
    { length: 8 },
    randomUUID,
  );
  for (const [id, rol] of [
    [admin, "administrador"],
    [a, "vendedor"],
    [b, "vendedor"],
    [agente, "agente"],
    [inactivo, "vendedor"],
  ])
    await db.query("insert into auth.users values($1,$2,$3)", [
      id,
      id + "@example.invalid",
      {
        pignus_autorizado: true,
        nombre: rol + id,
        rol,
        ...(id === admin ? {} : { creado_por: admin }),
      },
    ]);
  await db.query("update public.perfiles set activo=false where id=$1", [
    inactivo,
  ]);
  const como = async (id) => {
    await db.exec("reset role; set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  };

  return { db, como, admin, a, b, agente, inactivo, registro, otro, caso };
}

test("056 otro administrador recibe el prospecto y el aviso sin cambiar el rol ni las visitas técnicas", async (t) => {
  const { db, como, admin, a, registro } = await prepararBase(t);
  const destino = randomUUID();
  await db.query("insert into auth.users values($1,$2,$3)", [
    destino, destino + "@example.invalid",
    { pignus_autorizado: true, nombre: "Responsable de prueba", rol: "administrador", creado_por: admin },
  ]);
  await como(admin);
  await db.query("select public.guardar_registro_inicial_032($1,0,$2)", [
    registro, { nombre: "Prueba comercial", origen: "whatsapp" },
  ]);
  const equipo = await db.query("select rol from public.equipo_comercial() where id=$1", [destino]);
  assert.equal(equipo.rows[0].rol, "administrador");
  const asignacion = await db.query("select public.asignar_prospecto_050($1,1,$2) r", [registro, destino]);
  assert.equal(asignacion.rows[0].r.vendedor_id, destino);
  await db.query("select public.agendar_visita_tecnica_047($1,$2,$3,$4)", [
    randomUUID(), registro, a, { inicio_previsto: "2099-05-03T15:00Z" },
  ]);
  const avisos = async () => (await db.query(
    "select mensaje from public.avisos_prospectos where registro_id=$1 and asignado and leida_en is null", [registro],
  )).rows;
  assert.deepEqual(await avisos(), []);
  await como(destino);
  assert.match((await avisos())[0].mensaje, /PRUEBA COMERCIAL/);
  const ficha = (await db.query("select public.atencion_prospecto_039($1) r", [registro])).rows[0].r;
  assert.equal(ficha.vendedor_id, destino);
  assert.equal(ficha.visitas[0].vendedor_id, a);
});

test("050 asignación exclusiva, aviso y gestión de visitas con responsables distintos", async (t) => {
  const { db, como, admin, a, b, agente, inactivo, registro } = await prepararBase(t);
  const resumen = async () => (await db.query(
    `select atendido_por,estados_visita,responsable_ultima_visita_id,responsable_ultima_visita
       from public.prospectos_visitas_055 where id=$1`, [registro],
  )).rows[0];
  const asignar = (id, version = 1) =>
    db.query("select public.asignar_prospecto_050($1,$2,$3) r", [registro, version, id]);
  const avisos = async () => (await db.query(
    "select * from public.avisos_prospectos where registro_id=$1 and leida_en is null", [registro],
  )).rows;
  await como(agente);
  await db.query("select public.guardar_registro_inicial_032($1,0,$2)", [
    registro, { nombre: "Cliente de prueba", origen: "whatsapp" },
  ]);
  for (const actor of [agente, a, inactivo]) {
    await como(actor);
    await assert.rejects(asignar(b), /COMERCIAL_ACCESO/);
  }
  assert.equal(await resumen(), undefined);
  await como(admin);
  assert.deepEqual((await resumen()).estados_visita, ["sin_visita"]);
  for (const destino of [agente, inactivo])
    await assert.rejects(asignar(destino), /COMERCIAL_DESTINO/);
  await db.exec("begin");
  assert.equal((await asignar(admin)).rows[0].r.vendedor_id, admin);
  assert.equal((await asignar(admin)).rows[0].r.version, 2);
  assert.equal((await avisos()).length, 1);
  await assert.rejects(asignar(a, 2), /PROSPECTO_OCUPADO/);
  await db.exec("rollback");
  await assert.rejects(asignar(a, 0), /COMERCIAL_CONFLICTO/);
  assert.equal((await asignar(a)).rows[0].r.vendedor_id, a);
  assert.equal((await asignar(a)).rows[0].r.version, 2);
  await assert.rejects(asignar(b, 2), /PROSPECTO_OCUPADO/);
  await como(b);
  assert.equal((await avisos()).length, 0);
  await assert.rejects(db.query("select public.tomar_prospecto_039($1,2,false)", [registro]), /PROSPECTO_OCUPADO/);
  await como(a);
  assert.match((await avisos())[0].mensaje, /contactar: CLIENTE DE PRUEBA/);
  await como(admin);
  const visita = randomUUID();
  await db.query("select public.agendar_visita_tecnica_047($1,$2,$3,$4)", [
    visita, registro, b, { inicio_previsto: "2099-05-03T15:00Z", fin_previsto: "2099-05-03T16:00Z" },
  ]);
  const gestionar = (version, accion, datos, op = randomUUID(), id = visita) =>
    db.query("select public.gestionar_actividad_040($1,$2,$3,$4,$5)", [id, version, op, accion, datos]);
  const adelanto = { inicio_previsto: "2099-05-02T22:00Z", motivo: "Pedido del cliente" };
  assert.deepEqual((await resumen()).estados_visita, ["programada"]);
  const cierre = { inicio_real: "2020-05-01T01:00Z", fin_real: "2020-05-01T02:00Z",
    estado_venta: "no_vendida", motivo_no_venta: "Lo va a pensar" };
  await como(b);
  await db.query("select public.leer_recordatorio_agenda($1,0)", [visita]);
  await assert.rejects(gestionar(1, "adelantar", adelanto), /AGENDA_ACCESO/);
  await como(a);
  await assert.rejects(gestionar(1, "finalizar", cierre), /AGENDA_ACCESO/);
  await como(admin);
  for (const inicio_previsto of ["2099-05-03T15:00Z", "2099-05-04T15:00Z", "2020-05-01T12:00Z"])
    await assert.rejects(gestionar(1, "adelantar", { ...adelanto, inicio_previsto }), /AGENDA_ADELANTO/);
  const op = randomUUID();
  await gestionar(1, "adelantar", adelanto, op);
  await gestionar(1, "adelantar", adelanto, op);
  await assert.rejects(gestionar(1, "finalizar", cierre), /AGENDA_CONFLICTO/);
  await como(b);
  const recordatorio = (await db.query("select * from public.recordatorios_agenda()")).rows[0];
  assert.match(recordatorio.mensaje, /adelantó.*02\/05\/2099 a las 19:00/);
  await db.query("select public.leer_recordatorio_agenda($1,-1)", [visita]);
  assert.equal((await db.query("select * from public.recordatorios_agenda()")).rows.length, 0);
  await como(admin);
  await assert.rejects(gestionar(2, "finalizar", { ...cierre, fin_real: adelanto.inicio_previsto }), /AGENDA_FECHA/);
  await gestionar(2, "finalizar", cierre);
  assert.deepEqual(await resumen(), {
    atendido_por: a, estados_visita: ["realizada", "no_vendida"],
    responsable_ultima_visita_id: b, responsable_ultima_visita: ("vendedor" + b).toUpperCase(),
  });
  const fila = (await db.query("select * from public.actividades_agenda where id=$1", [visita])).rows[0];
  assert.equal(fila.estado, "realizada");
  assert.equal(fila.vendedor_id, b);
  assert.equal(fila.fin_previsto.toISOString(), "2099-05-02T23:00:00.000Z");
  assert.equal((await db.query("select public.atencion_prospecto_039($1) r", [registro])).rows[0].r.vendedor_id, a);
  assert.equal((await db.query("select id from public.eventos_agenda where actividad_id=$1 and actor_id=$2", [visita, admin])).rows.length, 3);
  await db.query("select public.tomar_prospecto_039($1,2,true)", [registro]);
  assert.equal((await resumen()).atendido_por, null);
  assert.equal((await resumen()).responsable_ultima_visita_id, b);
  await como(agente);
  assert.deepEqual((await resumen()).estados_visita, ["realizada", "no_vendida"]);
  await como(a);
  assert.deepEqual((await resumen()).estados_visita, ["sin_visita"]);
  assert.equal((await avisos()).length, 0);
  const reunion = randomUUID();
  await gestionar(0, "crear", { tipo: "reunion", titulo: "Reunión interna", inicio_previsto: "2099-05-03T15:00Z" }, randomUUID(), reunion);
  await como(admin);
  await assert.rejects(gestionar(1, "finalizar", cierre, randomUUID(), reunion), /AGENDA_ACCESO/);
  await como(a);
  const comercial = randomUUID();
  await gestionar(0, "crear", {
    registro_id: registro, tipo: "visita", titulo: "Visita comercial",
    inicio_previsto: "2099-05-03T15:00Z",
  }, randomUUID(), comercial);
  await como(admin);
  await gestionar(1, "adelantar", adelanto, randomUUID(), comercial);
  assert.deepEqual((await resumen()).estados_visita, ["programada", "realizada", "no_vendida"]);
  await como(a);
  await gestionar(2, "iniciar", {}, randomUUID(), comercial);
  await como(admin);
  assert.deepEqual((await resumen()).estados_visita, ["en_curso", "realizada", "no_vendida"]);
  await gestionar(3, "finalizar", {
    fin_real: (await db.query("select now()::text fin")).rows[0].fin,
    estado_venta: "no_vendida", motivo_no_venta: "Prefiere esperar",
  }, randomUUID(), comercial);
  const realizada = (await db.query("select * from public.actividades_agenda where id=$1", [comercial])).rows[0];
  assert.equal(realizada.estado, "realizada");
  assert.equal(realizada.vendedor_id, a);
  assert.equal(realizada.registro_id, registro);
  assert.equal((await resumen()).responsable_ultima_visita_id, a);
  assert.equal((await db.query("select public.atencion_prospecto_039($1) r", [registro])).rows[0].r.vendedor_id, a);
});

test("055 cancelaciones, visitas históricas y alcance de las cargas del agente", async (t) => {
  const { db, como, admin, a, b, agente, registro } = await prepararBase(t);
  await como(admin);
  await db.query("select public.guardar_registro_inicial_032($1,0,$2)", [
    registro, { nombre: "Contacto histórico", origen: "whatsapp" },
  ]);
  const consultar = async () => (await db.query(
    "select estados_visita, responsable_ultima_visita_id from public.prospectos_visitas_055 where id=$1", [registro],
  )).rows[0];
  const actividad = async (estado, persona, dia) => {
    await db.exec("reset role");
    await db.query(`insert into public.actividades_agenda
      (id,registro_id,vendedor_id,origen,tipo,titulo,estado,inicio_previsto,inicio_real,fin_real,resultado,creado_por)
      values ($1,$2,$3,'manual','visita','Visita comercial',$4,$5,$6,$7,'Texto antiguo sin clasificación',$3)`,
      [randomUUID(), registro, persona, estado, dia+"T10:00Z",
        estado === "realizada" ? dia+"T10:00Z" : null, estado === "realizada" ? dia+"T11:00Z" : null]);
    await como(admin);
  };
  await actividad("cancelada", a, "2020-12-12");
  assert.deepEqual(await consultar(), { estados_visita: ["cancelada"], responsable_ultima_visita_id: null });
  await actividad("realizada", b, "2020-12-10");
  await actividad("realizada", a, "2020-12-09");
  assert.deepEqual(await consultar(), { estados_visita: ["realizada", "sin_resultado"], responsable_ultima_visita_id: b });
  await como(agente);
  assert.deepEqual(await consultar(), { estados_visita: null, responsable_ultima_visita_id: null });
});

test("051 fechas sin arrastre y venta sin cotización visible una vez en Ventas e Informes", async (t) => {
  const { db, como, admin, a, b, registro } = await prepararBase(t);
  const [vieja, otra] = [randomUUID(), randomUUID()];
  for (const [id, inicio] of [[vieja, "2020-10-14"], [otra, "2020-11-11"]])
    await db.query(`insert into public.actividades_agenda
      (id,vendedor_id,origen,tipo,titulo,estado,inicio_previsto,inicio_real,creado_por)
      values ($1,$2,'manual','visita','Visita sin contacto','en_curso',$3,$3,$2)`,
      [id,a,inicio+"T15:46Z"]);
  await como(admin);
  const dia = async (fecha) => (await db.query(
    "select * from public.listar_agenda(null,$1,$1,0)", [fecha])).rows;
  assert.equal((await dia("2020-12-21")).length, 0);
  assert.equal((await dia("2020-11-11")).length, 1);
  assert.equal((await dia("2020-10-14"))[0].id, vieja);
  const operacion = randomUUID();
  const finalizar = (id, datos, op = randomUUID()) => db.query(
    "select public.gestionar_actividad_040($1,1,$2,'finalizar',$3)", [id, op, datos]);
  const venta = { estado_venta: "vendida", instalado: "Kit con sirena",
    comodato: "Central", vendido: "Sirena", precio: "500000.25", mensualidad: "65000",
    fin_real: "2020-10-14T16:46Z" };
  await assert.rejects(finalizar(vieja, {...venta, precio:"-5"}), /AGENDA_RESULTADO/);
  await assert.rejects(finalizar(vieja, {...venta, vendido:""}), /AGENDA_RESULTADO/);
  await assert.rejects(finalizar(otra, {estado_venta:"no_vendida",fin_real:"2020-11-11T17:46Z"}), /AGENDA_RESULTADO/);
  await finalizar(vieja,venta,operacion);
  await finalizar(vieja,venta,operacion);
  await como(a);
  await finalizar(otra, { estado_venta:"no_vendida", motivo_no_venta:"Todavía lo evalúa", fin_real:"2020-11-11T17:46Z" });
  const ventas = async () => (await db.query("select public.listar_ventas_concretadas('2020-10-01') r")).rows[0].r;
  const sinVenta = async () => (await db.query("select public.listar_visitas_sin_venta_051() r")).rows[0].r;
  assert.equal((await sinVenta()).filas[0].resultado_visita.motivo, "Todavía lo evalúa");
  assert.equal((await ventas()).total, 1);
  assert.equal((await ventas()).filas[0].resultado_visita.comodato, "Central");
  assert.equal((await ventas()).filas[0].cerrado_por, a);
  await como(b);
  assert.equal((await ventas()).total, 0);
  assert.equal((await sinVenta()).total, 0);
  await como(admin);
  assert.equal((await ventas()).total, 1);
  const informe = (await db.query("select public.resumen_rendimiento('2020-10-01') r")).rows[0].r;
  assert.equal(informe.empresa.ventas,1);
  assert.equal(informe.empresa.volumen_inicial,"500000.25");
  assert.equal(informe.empresa.sin_visita,0);
  assert.equal(Number(informe.filas.find((f)=>f.id===a).abono_total),65000);
  const detalle = (await db.query("select public.detalle_rendimiento('2020-10-01',$1,'ventas') r",[a])).rows[0].r;
  assert.equal(detalle.filas[0].directa,true);
  assert.equal((await db.query("select public.resumen_rendimiento('2020-11-01') r")).rows[0].r.empresa.ventas,0);
});

test("049 agenda conjunta solo para administración, con filtros, paginación y aislamiento", async (t) => {
  const { db, como, admin, a, b, agente, inactivo } = await prepararBase(t);
  await db.query(`
    insert into public.actividades_agenda
      (id, vendedor_id, origen, tipo, titulo, estado, inicio_previsto, creado_por)
    select gen_random_uuid(), case when n%2=0 then $1::uuid else $2::uuid end,
      'manual', 'reunion', 'Reunión '||n, 'programada',
      '2099-01-06 09:00-03'::timestamptz + n*interval '1 minute', $1
    from generate_series(1,101) n`, [a, b]);
  await db.query(`
    insert into public.actividades_agenda
      (id, vendedor_id, origen, tipo, titulo, estado, inicio_previsto, fin_previsto, creado_por)
    values (gen_random_uuid(), $1, 'manual', 'otra', 'Cruza medianoche', 'programada',
            '2099-01-04 23:00-03','2099-01-05 00:15-03',$1)`, [admin]);
  const listar = async (responsable, pagina = 0, hasta = "2099-01-11") =>
    (await db.query("select * from public.listar_agenda($1,'2099-01-05',$2,$3)",
      [responsable, hasta, pagina])).rows;
  await como(admin);
  const primera = await listar(null);
  const segunda = await listar(null, 1);
  assert.equal(primera.length, 100);
  assert.equal(segunda.length, 2);
  assert.equal(new Set([...primera, ...segunda].map((x) => x.id)).size, 102);
  assert.equal(primera[0].vendedor_id, admin);
  assert.equal(segunda[1].titulo, "Reunión 101");
  assert.equal((await listar(null, 0, "2099-01-05")).length, 1);
  assert.equal((await listar(a)).length, 50);
  await assert.rejects(listar(null, 0, "2099-01-12"), /AGENDA_DATOS/);
  for (const usuario of [a, b, agente, inactivo]) {
    await como(usuario);
    await assert.rejects(listar(null), /AGENDA_ACCESO/);
    assert.equal((await listar(usuario === a ? b : a)).length, 0);
    assert.equal((await listar(admin)).length, 0);
    const esperado = usuario === a ? 50 : usuario === b ? 51 : 0;
    assert.equal((await listar(usuario)).length, esperado);
    assert.equal((await db.query("select id from public.actividades_agenda")).rows.length, esperado);
    assert.deepEqual((await db.query("select id from public.equipo_agenda()")).rows,
      esperado ? [{id: usuario}] : []);
  }
});

test("048 recupera visitas de 047 sin pisar liberaciones o elegir entre dos vendedores", async (t) => {
  const {db, como, admin, a, b, registro, otro, caso} = await prepararBase(t, 47);
  const agendar = (contacto, vendedor, dias) =>
    db.query("select public.agendar_visita_tecnica_047($1,$2,$3,$4)", [
      randomUUID(), contacto, vendedor, { inicio_previsto: new Date(Date.now()+dias*86400000).toISOString() },
    ]);
  await como(admin);
  for (const contacto of [registro, otro, caso]) {
    await db.query("select public.guardar_registro_inicial_032($1,0,$2)", [
      contacto, { nombre: "Cliente " + contacto, origen: "whatsapp" },
    ]);
    await agendar(contacto, a, 3);
  }
  await agendar(caso, b, 4);
  await como(b);
  await db.query("select public.tomar_prospecto_039($1,1,false)", [otro]);
  await db.query("select public.tomar_prospecto_039($1,2,true)", [otro]);
  await db.exec("reset role");
  await db.exec(await readFile(new URL("202612210048_atencion_y_aviso_visita_tecnica.sql", carpeta), "utf8"));
  await como(admin);
  for (const contacto of [registro, otro, caso]) {
    const estado = (await db.query("select public.atencion_prospecto_039($1) r", [contacto])).rows[0].r;
    assert.equal(estado.vendedor_id, contacto === registro ? a : null);
    assert.equal(estado.visitas_tecnicas.length, contacto === caso ? 2 : 1);
  }
  await como(a);
  assert.equal((await db.query("select * from public.recordatorios_agenda()")).rows.length, 3);
});

test("agenda de prospecto sin cotización: búsqueda, reserva, reprogramación, permisos e historial", async (t) => {
  const { db, como, admin, a, b, agente, inactivo, registro, otro, caso } = await prepararBase(t);
  await como(a);
  await db.query('select public.guardar_registro_inicial_032($1,0,$2)',[registro,{nombre:'MARIO PRUEBA',telefono:'+54 9 3513 00-0000',origen:'whatsapp'}]);
  const buscar=async texto=>(await db.query('select * from public.buscar_prospectos_agenda_040($1)',[texto])).rows;
  assert.equal((await buscar('MARIO'))[0].id,registro);
  assert.equal((await buscar('3513000000'))[0].id,registro);
  const inicio = new Date(Date.now()+3*86400000).toISOString();
  const datos={tipo:'visita',titulo:'Visita comercial a Mario',estado:'programada',registro_id:registro,inicio_previsto:inicio};
  const operacion=randomUUID();
  const guardar=(id,version,op,accion,d)=>db.query('select public.gestionar_actividad_040($1,$2,$3,$4,$5)',[id,version,op,accion,d]);
  await t.test("solo administración asigna visitas técnicas y reserva al vendedor elegido", async () => {
    const registro = randomUUID();
    await como(agente);
    await db.query("select public.guardar_registro_inicial_032($1,0,$2)", [
      registro, { nombre: "Prospecto de visita", telefono: "3512225555", origen: "whatsapp" },
    ]);
    const atencion = async () => (await db.query(
      "select public.atencion_prospecto_039($1) r", [registro],
    )).rows[0].r;
    const id = randomUUID();
    const visita = {
      inicio_previsto: new Date(Date.now() + 900000).toISOString(),
      fin_previsto: inicio,
      nota: " Revisar accesos ",
    };
    const agendar = (responsable, datos = visita, op = id) =>
      db.query("select public.agendar_visita_tecnica_047($1,$2,$3,$4) id", [
        op, registro, responsable, datos,
      ]);
    for (const usuario of [agente, a, inactivo]) {
      await como(usuario);
      await assert.rejects(agendar(b), /VISITA_ADMIN/);
    }
    await como(admin);
    for (const persona of [agente, inactivo, null])
      await assert.rejects(agendar(persona), /VISITA_RESPONSABLE/);
    for (const fecha of [null, "2020-01-01", "infinity", inicio])
      await assert.rejects(agendar(b, { ...visita, inicio_previsto: fecha }), /AGENDA_FECHA/);
    assert.equal((await agendar(b)).rows[0].id, id);
    await agendar(b);
    assert.equal((await atencion()).vendedor_id, b);
    assert.equal((await atencion()).version, 2);
    assert.deepEqual((await atencion()).visitas_tecnicas, [("vendedor" + b).toUpperCase()]);
    assert.deepEqual((await db.query(
      "select actor_id,vendedor_nuevo from public.eventos_atencion_prospectos where registro_id=$1",
      [registro],
    )).rows, [{actor_id: admin, vendedor_nuevo: b}]);
    await assert.rejects(agendar(admin), /AGENDA_CONFLICTO/);
    await assert.rejects(agendar(admin, visita, randomUUID()), /VISITA_DUPLICADA/);
    const actividad = async () => (await db.query(
      "select * from public.actividades_agenda where id=$1", [id],
    )).rows[0];
    const fila = await actividad();
    assert.equal(fila.vendedor_id, b);
    assert.equal(fila.creado_por, admin);
    assert.equal(fila.tipo, "visita_tecnica");
    assert.equal(fila.registro_id, registro);
    assert.equal(fila.oportunidad_id, null);
    assert.equal(fila.estado, "programada");
    assert.equal(fila.nota, "Revisar accesos");
    assert.deepEqual((await db.query(
      "select actor_id from public.eventos_agenda where actividad_id=$1", [id],
    )).rows, [{actor_id: admin}]);
    await assert.rejects(guardar(id,1,randomUUID(),"iniciar",{}), /AGENDA_ACCESO/);
    await como(a);
    assert.equal(await actividad(), undefined);
    await assert.rejects(db.query("select public.tomar_prospecto_039($1,2,false)", [registro]), /PROSPECTO_OCUPADO/);
    assert.equal((await db.query("select * from public.avisos_prospectos where leida_en is null and registro_id=$1", [registro])).rows.length, 0);
    await como(b);
    const avisos = (await db.query("select * from public.recordatorios_agenda()")).rows;
    assert.equal(avisos.length, 1);
    assert.equal(avisos[0].actividad_id, id);
    assert.match(avisos[0].mensaje, /PROSPECTO DE VISITA.*\d{2}\/\d{2}\/\d{4} a las \d{2}:\d{2}/);
    await guardar(id,1,randomUUID(),"iniciar",{});
    await guardar(id,2,randomUUID(),"finalizar",{
      fin_real: (await db.query("select now()::text fin")).rows[0].fin,
      estado_venta: "no_vendida", motivo_no_venta: "Solo revisión",
    });
    assert.equal((await actividad()).estado, "realizada");
    assert.equal((await atencion()).vendedor_id, b);
    assert.deepEqual((await atencion()).visitas_tecnicas, []);
    await como(a);
  });
  await assert.rejects(guardar(caso,0,operacion,'crear',{...datos,inicio_previsto:'2020-01-01T12:00:00Z'}),/AGENDA_FECHA/);
  assert.equal((await db.query('select public.atencion_prospecto_039($1) r',[registro])).rows[0].r.vendedor_id,null);
  await guardar(caso,0,operacion,'crear',datos);
  await guardar(caso,0,operacion,'crear',datos);
  let actividad=(await db.query('select * from public.actividades_agenda where id=$1',[caso])).rows[0];
  assert.equal(actividad.registro_id,registro);assert.equal(actividad.oportunidad_id,null);assert.equal(actividad.estado,'programada');
  assert.equal((await db.query('select * from public.oportunidades')).rows.length,0);
  assert.equal((await db.query('select public.atencion_prospecto_039($1) r',[registro])).rows[0].r.vendedor_id,a);
  await t.test("aviso al asignar, lectura privada y recordatorio independiente sin cambiar al comercial", async () => {
    const id = randomUUID();
    const avisos = async () => (await db.query(
      "select * from public.recordatorios_agenda() where actividad_id=$1", [id],
    )).rows;
    await como(admin);
    const programar = () => db.query("select public.agendar_visita_tecnica_047($1,$2,$3,$4)", [
      id, registro, b, { inicio_previsto: "2099-01-02T01:30:00Z" },
    ]);
    await programar();
    await programar();
    const contexto = (await db.query("select public.atencion_prospecto_039($1) r", [registro])).rows[0].r;
    assert.equal(contexto.vendedor_id, a);
    assert.deepEqual(contexto.visitas_tecnicas, [("vendedor" + b).toUpperCase()]);
    assert.deepEqual(await avisos(), []);
    await como(a);
    assert.deepEqual(await avisos(), []);
    await db.query("select public.leer_recordatorio_agenda($1,0)", [id]);
    await como(b);
    const lista = await avisos();
    assert.equal(lista.length, 1);
    assert.equal(lista[0].id, id + "/0");
    assert.match(lista[0].mensaje, /Te asignaron una visita técnica: MARIO PRUEBA · 01\/01\/2099 a las 22:30 hs/);
    await db.query("select public.leer_recordatorio_agenda($1,0)", [id]);
    assert.deepEqual(await avisos(), []);
    // Simular que llegó la franja del recordatorio en la base de prueba.
    await db.exec("reset role");
    await db.query("update public.actividades_agenda set inicio_previsto=now()+interval '15 minutes' where id=$1", [id]);
    await como(b);
    assert.equal((await avisos())[0].id, id + "/1");
    await guardar(id, 1, randomUUID(), "cancelar", { motivo: "Cambio de planes" });
    assert.deepEqual(await avisos(), []);
    await como(a);
  });
  const nuevaFecha=new Date(Date.now()+4*86400000).toISOString();
  await guardar(caso,1,randomUUID(),'editar',{...datos,inicio_previsto:nuevaFecha,motivo:'Cliente solicita otro día'});
  await assert.rejects(guardar(caso,1,randomUUID(),'editar',{...datos,motivo:'Versión anterior'}),/AGENDA_CONFLICTO/);
  await assert.rejects(db.query('select public.tomar_prospecto_039($1,2,true)',[registro]),/AGENDA_CONTACTO_PENDIENTE/);
  await como(b);await assert.rejects(guardar(randomUUID(),0,randomUUID(),'crear',datos),/PROSPECTO_OCUPADO/);
  assert.equal((await db.query('select * from public.actividades_agenda where id=$1',[caso])).rows.length,0);
  await como(a);
  await guardar(caso,2,randomUUID(),'cancelar',{motivo:'Cliente solicita cancelar'});
  await como(admin);
  const tecnica = randomUUID();
  await db.query("select public.agendar_visita_tecnica_047($1,$2,$3,$4)", [
    tecnica, registro, admin, { inicio_previsto: inicio },
  ]);
  assert.equal((await db.query("select * from public.recordatorios_agenda() where actividad_id=$1", [tecnica])).rows.length, 1);
  assert.equal((await db.query('select public.atencion_prospecto_039($1) r',[registro])).rows[0].r.vendedor_id,a);
  await como(a);
  await db.query('select public.tomar_prospecto_039($1,2,true)',[registro]);
  await guardar(otro,0,randomUUID(),'crear',datos);
  await como(admin);
  const antes = (await db.query('select * from public.actividades_agenda where id=$1',[otro])).rows[0];
  await assert.rejects(guardar(otro,1,randomUUID(),'iniciar',{}),/AGENDA_ACCESO/);
  await db.query("select public.gestionar_cuenta($1,1,'editar',$2)", [
    a, { nombre: "Vendedor promovido", rol: "administrador", motivo: "Cambio de puesto" },
  ]);
  await como(a);
  assert.deepEqual((await db.query('select * from public.actividades_agenda where id=$1',[otro])).rows[0], antes);
  await guardar(otro,1,randomUUID(),'iniciar',{});
  const enCurso = (await db.query('select * from public.actividades_agenda where id=$1',[otro])).rows[0];
  assert.equal(enCurso.estado, 'en_curso');
  assert.equal(enCurso.vendedor_id, a);
  await como(admin);
  await guardar(tecnica,1,randomUUID(),'iniciar',{});
  await db.query("select public.eliminar_prospecto_034($1,1,'Contacto de prueba')",[registro]);
  assert.equal((await db.query('select estado from public.actividades_agenda where id=$1',[tecnica])).rows[0].estado,'cancelada');
  assert.equal((await db.query('select estado from public.actividades_agenda where id=$1',[otro])).rows[0].estado,'cancelada');
  assert.equal((await buscar('MARIO')).length,0);
  assert.ok((await db.query('select * from public.eventos_agenda where actividad_id=$1',[caso])).rows.length>=3);
  await como(agente);await assert.rejects(guardar(randomUUID(),0,randomUUID(),'crear',datos),/AGENDA_ACCESO/);
});
