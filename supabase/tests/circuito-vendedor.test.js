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

test("circuito de venta tras visita previa", async (t) => {
  const { db, como, admin, a, b, agente, registro, caso } =
    await prepararBase(t);
  await como(admin);
  const [marca, familia, producto, kit] = Array.from({ length: 4 }, randomUUID);
  const item = {
    familia_id: familia,
    marca_id: marca,
    servicio: "camaras",
    unidad: "unidad",
    estado: "activo",
    validado_tecnicamente: true,
    kits_compatibles: [],
    abonos: {},
  };
  const catalogo = {
    esquema: 7,
    moneda_adicionales: "ARS",
    marcas: [{ id: marca, nombre: "MARCA", estado: "activo" }],
    familias: [
      {
        id: familia,
        nombre: "MARCA",
        marca: "MARCA",
        marca_id: marca,
        servicio: "camaras",
        estado: "activo",
      },
    ],
    items: [
      {
        ...item,
        id: producto,
        nombre: "CAMARA",
        codigo: "C",
        tipo: "adicional",
        modalidad: null,
        adicional_habilitado: true,
        incluidos: [],
        precios: { telefonico: "10" },
      },
      {
        ...item,
        id: kit,
        nombre: "KIT",
        codigo: "K",
        tipo: "kit",
        modalidad: "kit",
        adicional_habilitado: false,
        incluidos: [{ item_id: producto, cantidad: 1 }],
        precios: { telefonico: "100" },
      },
    ],
  };
  await db.query("select public.guardar_catalogo_031(0,$1,$2)", [
    randomUUID(),
    catalogo,
  ]);
  const solicitud = {
    conceptos: [
      {
        seleccion: {
          familia_id: familia,
          kit_id: kit,
          nivel: "telefonico",
          extras: [],
        },
        ordinal: 1,
        nivel_abono: null,
        meses_congelamiento: 0,
      },
    ],
    pago: { base_efectivo: "100", medio_saldo: "debito", cuotas: 1 },
  };

  await como(a);
  const ver = async (sql, args = []) => (await db.query(sql, args)).rows[0];
  const datos = {
    nombre: "Contacto de prueba",
    telefono: "3510000000",
    ubicacion: "Córdoba",
    origen: "referido",
    ubicacion_comercial: "docta",
  };
  await ver("select public.guardar_prospecto_con_visita_042($1,$2,$3)", [
    registro,
    datos,
    {
      inicio_previsto: new Date(Date.now() + 86400000).toISOString(),
      nota: "Avisar al llegar",
    },
  ]);

  const atencion = async (id) =>
    (await ver("select public.atencion_prospecto_039($1) r", [id])).r;
  const conVisita = await atencion(registro);
  assert.equal(conVisita.vendedor_id, a);
  assert.equal(conVisita.visitas[0].id, registro);
  await como(agente);
  const deAgente = randomUUID();
  await ver("select public.guardar_registro_inicial_041($1,0,$2)", [
    deAgente,
    { ...datos, nombre: "Contacto disponible", telefono: "3511234567" },
  ]);
  assert.equal((await atencion(deAgente)).vendedor_id, null);
  await como(a);
  const sinVisita = randomUUID();
  await ver("select public.guardar_registro_inicial_041($1,0,$2)", [
    sinVisita,
    { ...datos, nombre: "Sin visita", telefono: "3511111111" },
  ]);
  assert.equal((await atencion(sinVisita)).vendedor_id, a);
  const evaluar = () =>
    ver("select public.evaluar_preparacion_052($1,1,$2) r", [
      registro,
      JSON.stringify([solicitud.conceptos[0].seleccion]),
    ]);
  assert.equal((await evaluar()).r.resultados.length, 1);
  await como(b);
  assert.equal((await atencion(registro)).visitas.length, 0);
  await assert.rejects(evaluar, /PROPUESTA_ACCESO/);
  await como(a);
  const iniciar = {
    registro_id: registro,
    interes_comercial: { servicios: ["camaras"], tipo_alarma: null },
    origen_comercial: "propio",
    canal_contacto: "",
    observaciones: "",
    otra_necesidad: "no",
  };
  await ver("select public.iniciar_cotizacion_032($1,0,$2,$3)", [
    caso,
    randomUUID(),
    iniciar,
  ]);
  const estado = () =>
    ver(
      "select estado,version,preparacion_compartida from public.oportunidades where id=$1",
      [caso],
    );
  const propuesta = randomUUID();
  const ofrecer = (datos) =>
    ver("select public.guardar_propuesta_030($1,$2,1,1,0,$3)", [
      propuesta,
      caso,
      datos,
    ]);
  const ventas = async () =>
    (await ver("select public.listar_ventas_concretadas() r")).r.filas;
  const final = {
    estado_venta: "vendida",
    instalado: "Kit de cámaras",
    comodato: "Ninguno",
    vendido: "Kit de cámaras",
    precio: "90",
    mensualidad: "0",
    inicio_real: new Date(Date.now() - 3600000).toISOString(),
    fin_real: new Date(Math.floor(Date.now() / 60000) * 60000).toISOString(),
  };
  const cerrar = () =>
    ver("select public.gestionar_oportunidad($1,2,$2,'ganar',$3)", [
      caso,
      randomUUID(),
      {
        resumen: "Aceptación de la oferta",
        condiciones: "Kit de cámaras",
        aceptacion_confirmada: "si",
        canal: "presencial",
        confirmado_en: final.fin_real,
        propuesta_id: propuesta,
      },
    ]);

  const finalizar = (datos, version = 1) =>
    ver("select public.gestionar_actividad_040($1,$2,$3,'finalizar',$4)", [
      registro,
      version,
      randomUUID(),
      datos,
    ]);
  const vincular = () =>
    ver("select public.vincular_visita_052($1,1,$2,1)", [registro, caso]);
  const vinculada = {
    ...solicitud,
    visita_id: registro,
    visita_version: 1,
    visita_ciclo: 1,
  };
  await assert.rejects(
    () => ofrecer({ ...vinculada, visita_version: 2 }),
    /AGENDA_NEGOCIACION/,
  );
  assert.equal((await estado()).version, 1);
  await db.exec("begin");
  await ofrecer(vinculada);
  await ofrecer(vinculada);
  assert.equal((await atencion(registro)).visitas[0].oportunidad_id, caso);
  await cerrar();
  await finalizar(final, 2);
  const visitaEnProspectos = (await db.query(
    `select estados_visita,responsable_ultima_visita_id from public.prospectos_visitas_055
     where id=$1 and estados_visita @> array['vendida']`, [registro],
  )).rows;
  assert.deepEqual(visitaEnProspectos, [
    { estados_visita: ["realizada", "vendida"], responsable_ultima_visita_id: a },
  ]);
  assert.equal((await ventas()).length, 1);
  assert.equal(
    (
      await ver("select public.resumen_rendimiento($1) r", [
        final.fin_real.slice(0, 7) + "-01",
      ])
    ).r.empresa.ventas,
    1,
  );
  await db.exec("rollback");
  await ofrecer(solicitud);
  await db.exec("begin");
  await como(agente);
  assert.deepEqual(
    (
      await ver("select situaciones from public.mis_cargas_054 where id=$1", [
        deAgente,
      ])
    ).situaciones,
    ["pendiente"],
  );
  const mes = (
    await ver(
      "select to_char(now() at time zone 'America/Argentina/Cordoba','YYYY-MM-01') mes",
    )
  ).mes;
  const cartera = async () =>
    (await ver("select public.cartera_agente_054($1) d", [mes])).d;
  const rendimiento = async () =>
    (await ver("select public.metricas_agente_054($1) d", [mes])).d;
  const alertas = async () => (await ver("select public.alertas_054() d")).d;
  const plazo = new Date(Date.now() + 900000).toISOString();
  const gestionar = (version, accion, datos, id = randomUUID()) =>
    ver("select public.gestionar_oportunidad($1,$2,$3,$4,$5)", [
      caso,
      version,
      id,
      accion,
      datos,
    ]);
  await como(a);
  await gestionar(2, "derivar", {
    propuesta_id: propuesta,
    plazo,
    condiciones: "Kit completo",
    resumen: "Revisar oferta",
    objecion: "Precio inicial",
  });
  await como(agente);
  assert.equal((await cartera()).casos[0].persona, null);
  await ver("select public.disponibilidad_agente(true)");
  await gestionar(3, "asignar", { resumen: "Distribución equilibrada" });
  assert.equal((await cartera()).casos[0].persona, agente);
  assert.equal(
    (
      await ver(
        "select destino from public.notificaciones where oportunidad_id=$1 and destinatario_id=$2 order by id desc limit 1",
        [caso, agente],
      )
    ).destino,
    "/recuperacion?id=" + caso,
  );
  const aviso = (await alertas()).find((x) => x.id.startsWith("llamada-"));
  assert.ok(aviso);
  await ver("select public.leer_alerta_054($1)", [aviso.id]);
  assert.ok(!(await alertas()).some((x) => x.id === aviso.id));
  const intento = randomUUID();
  const seguimiento = {
    plazo,
    resumen: "No respondió",
    resultado_agente: "sin_respuesta",
  };
  await gestionar(4, "seguimiento", seguimiento, intento);
  await gestionar(4, "seguimiento", seguimiento, intento);
  await gestionar(5, "seguimiento", {
    plazo,
    resumen: "Cambio de horario",
    resultado_agente: "reprogramada",
  });
  assert.equal((await cartera()).llamadas.length, 1);
  assert.equal((await rendimiento())[0].contactados, 0);
  await gestionar(6, "seguimiento", {
    plazo,
    resumen: "Número incorrecto",
    resultado_agente: "incorrecto",
  });
  await como(admin);
  assert.ok((await alertas()).some((x) => x.id.startsWith("numero-")));
  assert.equal((await cartera()).llamadas.length, 2);
  await como(agente);
  await gestionar(7, "ganar", {
    resultado_agente: "acepta",
    canal: "llamada",
    confirmado_en: final.fin_real,
    aceptacion_confirmada: "si",
    resumen: "Acepta la oferta",
    condiciones: "Kit de cámaras",
    propuesta_id: propuesta,
  });
  const [metricas] = await rendimiento();
  assert.equal(metricas.ventas, 1);
  assert.equal(metricas.porcentaje, 100);
  assert.equal(Number(metricas.inicial), 90);
  assert.equal(metricas.intentos, 1);
  assert.equal(metricas.contactados, 1);
  assert.equal(metricas.recibidas, 1);
  assert.equal((await cartera()).casos[0].estado, "ganada");
  assert.equal((await alertas()).length, 0);
  await como(a);
  assert.equal((await ventas()).length, 0);
  await db.exec("rollback");
  await como(a);
  await assert.rejects(cartera, /COMERCIAL_ACCESO/);
  await assert.rejects(rendimiento, /COMERCIAL_ACCESO/);
  await db.exec("begin");
  await como(admin);
  const traspaso = await ver("select public.traspaso_053($1,$2) r", [
    registro,
    conVisita.version,
  ]);
  assert.equal(traspaso.r.casos.length, 1);
  await db.exec("savepoint traslado_admin");
  await ver("select public.traspaso_053($1,$2,$3,$4,$5)", [
    registro, conVisita.version, admin, "Seguimiento por administración", traspaso.r,
  ]);
  assert.equal((await atencion(registro)).vendedor_id, admin);
  assert.equal((await ver("select responsable_id from public.oportunidades where id=$1", [caso])).responsable_id, admin);
  await db.exec("rollback to traslado_admin");
  await ver("select public.traspaso_053($1,$2,$3,$4,$5)", [
    registro,
    conVisita.version,
    b,
    "Cambio de zona",
    traspaso.r,
  ]);
  assert.equal((await atencion(registro)).vendedor_id, b);
  assert.equal(
    (
      await ver("select responsable_id from public.oportunidades where id=$1", [
        caso,
      ])
    ).responsable_id,
    b,
  );
  await db.exec("rollback");
  await db.exec("begin");
  await como(admin);
  const tecnica = randomUUID();
  await ver("select public.agendar_visita_tecnica_047($1,$2,$3,$4)", [
    tecnica,
    registro,
    b,
    { inicio_previsto: new Date(Date.now() + 900000).toISOString() },
  ]);
  await ver("select public.gestionar_actividad_040($1,1,$2,'finalizar',$3)", [
    tecnica,
    randomUUID(),
    { ...final, caso_venta: caso, ciclo_venta: 1 },
  ]);
  assert.equal((await estado()).estado, "ganada");
  assert.equal((await atencion(registro)).vendedor_id, a);
  assert.equal((await ventas()).length, 1);
  const mesCierre = (
    await ver(
      "select date_trunc('month',cerrado_en at time zone 'America/Argentina/Cordoba')::date::text mes from public.oportunidades where id=$1",
      [caso],
    )
  ).mes;
  const informe = (
    await ver("select public.resumen_rendimiento_053($1) r", [mesCierre])
  ).r;
  assert.equal(informe.desglose.empresa.negociacion, 1);
  assert.equal(informe.desglose.empresa.agenda, 0);
  const actividad = await ver(
    "select public.resumen_rendimiento_053(date_trunc('month',$1::timestamptz at time zone 'America/Argentina/Cordoba')::date) r",
    [final.inicio_real],
  );
  assert.equal(actividad.r.actividad[0].tipo, "visita_tecnica");
  assert.equal((await ventas())[0].ejecutor, ("vendedor" + b).toUpperCase());
  assert.equal(
    (
      await ver("select public.resumen_rendimiento($1) r", [
        final.inicio_real.slice(0, 7) + "-01",
      ])
    ).r.empresa.visitados,
    1,
  );
  await db.exec("rollback");
  await como(a);
  await db.exec("begin");
  const seguimientos = async () =>
    (
      await db.query(
        "select id from public.actividades_agenda where origen='seguimiento' and estado='programada' and oportunidad_id=$1",
        [caso],
      )
    ).rows;
  for (const version of [2, 3]) {
    await ver(
      "select public.gestionar_oportunidad($1,$2,$3,'seguimiento',$4)",
      [
        caso,
        version,
        randomUUID(),
        {
          resumen: "Consultar el presupuesto",
          plazo: new Date(Date.now() + version * 86400000).toISOString(),
        },
      ],
    );
    assert.equal((await seguimientos()).length, 1);
  }
  await vincular();
  await finalizar(final, 2);
  assert.equal((await seguimientos()).length, 0);
  await db.exec("rollback");
  await assert.rejects(
    () =>
      ver("select public.gestionar_oportunidad($1,2,$2,'reprogramar',$3)", [
        caso,
        randomUUID(),
        {
          plazo: conVisita.visitas[0].inicio,
          resumen: "Visita coordinada al dar de alta el contacto",
        },
      ]),
    /AGENDA_DUPLICADA/,
  );
  await como(b);
  await assert.rejects(vincular, /AGENDA_NEGOCIACION/);
  await como(a);
  assert.equal(
    (await ver("select public.casos_visita_052($1) r", [registro])).r[0].id,
    caso,
  );
  await assert.rejects(() => finalizar(final), /AGENDA_ELEGIR_CASO/);
  await assert.rejects(
    () => finalizar({ ...final, caso_venta: caso, ciclo_venta: 2 }),
    /AGENDA_NEGOCIACION/,
  );
  await db.exec("begin");
  await finalizar({ ...final, caso_venta: "independiente" });
  assert.equal((await estado()).estado, "cotizacion");
  assert.equal((await ventas())[0].directa, true);
  await db.exec("rollback");
  await finalizar({ ...final, caso_venta: caso, ciclo_venta: 1 });
  assert.equal((await estado()).estado, "ganada");
  assert.equal((await ventas()).length, 1);
  await assert.rejects(cerrar);
  await como(b);
  assert.equal((await ventas()).length, 0);
});

test("supervisión, agenda, avisos, contactos y traspaso con visita técnica independiente", async (t) => {
  const { db, como, admin, a, b, agente, registro } = await prepararBase(t);
  const leer = async (sql, args = []) =>
    (await db.query("select " + sql + " r", args)).rows[0].r;
  const resumen = () => leer("public.supervision_053(current_date)");
  const pendientes = () => leer("public.pendientes_agenda_053()");
  const avisos = () => leer("public.avisos_supervision_053()");
  assert.equal(
    await leer(
      "privado.plazo_laboral_053('2026-12-18 16:00-03',4,8,17)='2026-12-21 11:00-03'",
    ),
    true,
  );
  await como(a);
  await leer("public.guardar_prospecto_con_visita_042($1,$2,$3)", [
    registro,
    {
      nombre: "Persona de prueba",
      telefono: "3511111111",
      ubicacion: "Centro",
      origen: "referido",
    },
    { inicio_previsto: new Date(Date.now() + 86400000).toISOString() },
  ]);
  await assert.rejects(resumen, /COMERCIAL_ACCESO/);
  assert.deepEqual(await avisos(), []);
  assert.equal((await pendientes()).length, 1);
  await como(agente);
  assert.deepEqual(await pendientes(), []);
  await como(admin);
  const datos = await resumen();
  assert.equal((await leer("public.listar_casos_053()")).total, 0);
  assert.equal(datos.contactos[0].persona, a);
  const ver = datos.contactos[0].version;
  await leer("public.configurar_supervision_053($1)", [
    { ...datos.reglas, intento: 3 },
  ]);
  assert.equal((await resumen()).reglas.intento, 3);
  await assert.rejects(
    leer("public.configurar_supervision_053($1)", [datos.reglas]),
    /COMERCIAL_CONFLICTO/,
  );
  await leer("public.agendar_visita_tecnica_047($1,$2,$3,$4)", [
    randomUUID(),
    registro,
    admin,
    { inicio_previsto: new Date(Date.now() + 3600000).toISOString() },
  ]);
  assert.equal((await pendientes()).length, 2);
  await db.exec(
    "reset role;update public.atencion_prospectos set tomado_en=now()-interval '8 days'",
  );
  await como(admin);
  const alertas = await avisos();
  assert.equal(alertas.length, 1);
  await leer("public.leer_supervision_053($1)", [alertas[0].id]);
  assert.deepEqual(await avisos(), []);
  await como(b);
  assert.deepEqual(await pendientes(), []);
  const parametros = [
    randomUUID(),
    registro,
    ver,
    {
      canal: "WhatsApp",
      resultado: "sin_respuesta",
      fecha: new Date(Date.now() - 30000).toISOString(),
      proxima: new Date(Date.now() + 7200000).toISOString(),
    },
  ];
  const contacto = () =>
    leer("public.registrar_contacto_053($1,$2,$3,$4)", parametros);
  await assert.rejects(contacto, /COMERCIAL_ACCESO/);
  await como(a);
  await contacto();
  await contacto();
  assert.equal((await pendientes()).length, 2);
  await como(admin);
  assert.equal((await resumen()).contactos[0].intento, true);
  const previa = await leer("public.traspaso_053($1,$2)", [registro, ver]);
  const trasladar = () =>
    leer("public.traspaso_053($1,$2,$3,$4,$5)", [
      registro,
      ver,
      b,
      "Nueva zona",
      previa,
    ]);
  await trasladar();
  await assert.rejects(trasladar(), /COMERCIAL_CONFLICTO/);
  const actual = await resumen();
  assert.equal(actual.contactos[0].persona, b);
  assert.equal(actual.contactos[0].intento, false);
  assert.equal(
    actual.pendientes.find((t) => t.tipo === "visita_tecnica").persona,
    admin,
  );
  assert.equal(actual.pendientes.filter((t) => t.persona === b).length, 2);
  await como(a);
  assert.deepEqual(await pendientes(), []);
  await como(b);
  assert.equal((await pendientes()).length, 2);
});
