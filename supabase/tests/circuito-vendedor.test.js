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
