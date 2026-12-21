function comprobar(error) {
  if (!error) return;
  if (["42P01", "PGRST202", "PGRST205"].includes(error.code))
    throw new Error("Falta actualizar Agenda en Supabase hasta la migración 052.");
  const mensajes = {
    PROSPECTO_OCUPADO:
      "Otro vendedor atiende este prospecto. Coordiná con su responsable antes de agendar.",
    PROSPECTO_NO_DISPONIBLE:
      "El prospecto ya no está disponible. Buscalo nuevamente.",
    AGENDA_ACCESO: "No tenés permiso para acceder a esta actividad.",
    AGENDA_RESULTADO: "Elegí Vendida o No vendida y completá los datos del resultado.",
    AGENDA_NEGOCIACION: "Revisá la negociación vinculada en Cotizaciones. El ciclo o el responsable no permiten confirmar esta venta.",
    AGENDA_ADELANTO: "Elegí un horario futuro anterior al turno actual.",
    AGENDA_ELEGIR_CASO: "Hay una cotización para este prospecto. Volvé a abrir la visita y elegí la que corresponde.",
    AGENDA_DUPLICADA: "Ya hay una visita para este prospecto en ese horario.",
    AGENDA_CONFLICTO:
      "La actividad cambió. Cerrá el formulario y actualizá antes de continuar.",
    AGENDA_TRANSICION:
      "La acción no corresponde al estado actual. Las visitas originadas en Cotizaciones se reprograman allí.",
    AGENDA_FECHA:
      "Revisá los horarios: al programar deben ser futuros, el fin posterior al inicio y una actividad realizada no puede tener fechas futuras.",
    AGENDA_DATOS: "Revisá los campos y el motivo del cambio.",
  };
  throw new Error(
    mensajes[error.message] ||
      (error.code === "23514"
        ? "Revisá los horarios, campos obligatorios y sus longitudes."
        : "No pudimos confirmar la operación. Reintentá sin cambiar los datos para evitar duplicados."),
  );
}
export function crearRepositorioAgenda(cliente) {
  async function rpc(nombre, parametros) {
    const { data, error } = await cliente.rpc(nombre, parametros);
    comprobar(error);
    return data;
  }
  return {
    equipo: () => rpc("equipo_agenda"),
    async listar({ vendedor, desde, hasta }) {
      const filas = [];
      for (let pagina = 0; ; pagina++) {
        const lote = await rpc("listar_agenda", {
          p_vendedor: vendedor,
          p_desde: desde,
          p_hasta: hasta,
          p_pagina: pagina,
        });
        filas.push(...lote);
        if (lote.length < 100) return filas;
      }
    },
    async actividad(id) {
      const { data, error } = await cliente
        .from("actividades_agenda")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      comprobar(error);
      return data;
    },
    async historial(id, pagina = 0) {
      const { data, error } = await cliente
        .from("eventos_agenda")
        .select("*")
        .eq("actividad_id", id)
        .order("ocurrido_en", { ascending: false })
        .order("id")
        .range(pagina * 20, pagina * 20 + 19);
      comprobar(error);
      return data;
    },
    casosVisita: (registro) => rpc("casos_visita_052", {p_registro: registro}),
    async prospectos(busqueda, vinculo = "negociacion") {
      if (vinculo === "prospecto")
        return rpc("buscar_prospectos_agenda_040", { p_busqueda: busqueda });
      const texto = busqueda.trim().replace(/[%_]/g, "");
      if (texto.length < 2) return [];
      const { data, error } = await cliente
        .from("oportunidades")
        .select("id,necesidad,prospectos!inner(nombre)")
        .neq("estado", "anulada")
        .ilike("prospectos.nombre", `%${texto}%`)
        .order("prospectos(nombre)")
        .order("id")
        .limit(20);
      comprobar(error);
      return data;
    },
    guardar: ({ id, version, operacion, accion, datos }) =>
      rpc("gestionar_actividad_040", {
        p_id: id,
        p_version: version,
        p_operacion: operacion,
        p_accion: accion,
        p_datos: datos,
      }),
    pendientes: () => rpc("pendientes_agenda_053"),
    notificaciones: () => rpc("recordatorios_agenda"),
    leer(id) {
      const [actividad, version] = id.split("/");
      return rpc("leer_recordatorio_agenda", {
        p_id: actividad,
        p_version: Number(version),
      });
    },
  };
}
