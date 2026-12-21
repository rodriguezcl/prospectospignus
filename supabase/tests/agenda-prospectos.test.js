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
      resultado: "Revisión completa",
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
