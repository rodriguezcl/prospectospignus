function comprobar(error) {
  if (!error) return;
  const mensajes = {
    CONTACTO_FECHA:
      "Indicá una fecha desde la asignación hasta ahora y un próximo contacto futuro.",
    CONTACTO_DUPLICADO:
      "Ya hay una actividad para este contacto en ese horario. Usá la existente.",
    TRASPASO_CONFLICTO:
      "Revisá las negociaciones y actividades en curso antes de cambiar el responsable.",
    AGENDA_DUPLICADA:
      "Ya tenés una visita para este prospecto a esa hora. Abrila desde Agenda.",
    AGENDA_NEGOCIACION:
      "La visita o el responsable cambió. Actualizá la cotización y revisá la visita.",
    AGENDA_CONTACTO_PENDIENTE:
      "El prospecto tiene una actividad pendiente en Agenda. Cancelala o completala antes de liberar o reasignar la atención.",
    PROSPECTO_OCUPADO:
      "Otro vendedor está atendiendo este prospecto. Actualizá para ver al responsable.",
    PROSPECTO_TOMAR:
      "Un vendedor debe tomar el prospecto antes de iniciar el contacto o preparar la cotización.",
    PROSPECTO_SEGUIMIENTO:
      "Ya tiene un seguimiento comercial activo. Administración debe gestionar su reasignación antes de liberar el contacto.",
    PROSPECTO_NO_DISPONIBLE:
      "El prospecto ya no está disponible. Actualizá el listado.",
    PROPUESTA_UBICACION:
      "La marca o el plan/kit no está habilitado para esa ubicación. Revisá la selección y calculá nuevamente.",
    PROPUESTA_REDONDEO:
      "Revisá el redondeo: debe tener hasta dos decimales y no superar el porcentaje autorizado en Configuración.",
    PROPUESTA_VENCIDA:
      "La cotización venció. Recalculá con los precios y dólar actuales y registrá una nueva oferta antes de confirmar la venta.",
    PROPUESTA_DOLAR:
      "El tipo de cambio requiere actualización. Actualizá los precios y volvé a calcular antes de registrar la oferta.",
    COMERCIAL_PRIMERA_OFERTA:
      "Registrá primero la oferta ofrecida para asignar el seguimiento.",
    COMERCIAL_ANULADA:
      "La negociación está anulada y conserva su historial de solo lectura.",
    COMERCIAL_ANULACION: "Confirmá la anulación y explicá el error de carga.",
    COMERCIAL_EXISTENTE:
      "Este prospecto ya tiene una negociación. Abrila o confirmá que se trata de otra necesidad.",
    COMERCIAL_INTERES:
      "Revisá los servicios de interés, el tipo de alarma y el medio de contacto.",
    COMERCIAL_PROPUESTA:
      "Guardá y seleccioná la propuesta efectivamente ofrecida de este ciclo.",
    COMERCIAL_OBJECION:
      "Indicá la objeción concreta que debe trabajar el agente.",
    COMERCIAL_NEGOCIACION:
      "Confirmá que existe una nueva negociación real, no solo una llamada sin respuesta.",
    COMERCIAL_ORIGEN: "Revisá el origen comercial del caso.",
    PROPUESTA_ACCESO:
      "Solo el responsable autorizado puede preparar esta propuesta.",
    PROPUESTA_CONFLICTO:
      "La ficha cambió. Actualizá antes de guardar la propuesta.",
    PROPUESTA_VIGENCIA:
      "Cambió el catálogo o las condiciones. Volvé a preparar la propuesta con la versión actual.",
    PROPUESTA_COMPOSICION:
      "Revisá el plan o kit y sus adicionales compatibles.",
    PROPUESTA_PRECIO:
      "Administración debe completar los precios antes de ofrecer esta composición.",
    PROPUESTA_CANTIDAD: "Revisá las cantidades de los componentes.",
    PROPUESTA_NIVEL:
      "El nivel solicitado no está permitido para esta propuesta.",
    PROPUESTA_BONIFICACION: "La bonificación supera el margen autorizado.",
    PROPUESTA_PAGO: "Revisá la parte en efectivo y el medio de pago del saldo.",
    PROPUESTA_CONGELAMIENTO:
      "El plazo de congelamiento no está habilitado para este abono y rol.",
    COMERCIAL_ACCESO: "No tenés permiso para gestionar esta oportunidad.",
    COMERCIAL_CONFLICTO: "La ficha cambió. Recargala antes de continuar.",
    COMERCIAL_CALIFICACION:
      "Completá teléfono y dirección en el registro, confirmá el contacto efectivo y detallá la necesidad.",
    COMERCIAL_PLAZO: "La próxima acción debe tener una fecha futura.",
    COMERCIAL_SIN_AGENTE:
      "No hay agentes disponibles. La oportunidad queda pendiente de asignación.",
    COMERCIAL_VENDEDOR: "Seleccioná un vendedor activo.",
    COMERCIAL_DESTINO:
      "El responsable debe estar activo y tener el rol adecuado. El agente debe estar disponible.",
    COMERCIAL_CERRADA: "La oportunidad ya está cerrada.",
    COMERCIAL_CONFIRMACION:
      "Registrá condiciones, canal y fecha válida de la aceptación expresa del prospecto.",
    COMERCIAL_RECUPERAR:
      "Derivá a recuperación antes de cerrar por razones comerciales. Solo fuera de zona o incumplimiento de requisitos permite pérdida directa.",
    COMERCIAL_RECHAZO:
      "Registrá la propuesta final y confirmá que el prospecto la rechazó.",
    COMERCIAL_MOTIVO: "Seleccioná un motivo de pérdida válido.",
    COMERCIAL_TRANSICION:
      "La acción no corresponde a la etapa actual. Revisá también las condiciones ofrecidas.",
    COMERCIAL_DATOS: "Revisá los campos obligatorios y sus longitudes.",
  };
  if (["42P01", "PGRST202", "PGRST205"].includes(error.code))
    throw new Error(
      "Falta actualizar el circuito comercial en Supabase hasta la migración 052.",
    );
  throw new Error(
    mensajes[error.message] ||
      "No pudimos confirmar la operación. Revisá la conexión y reintentá sin modificar los datos.",
  );
}
export function crearRepositorioOportunidades(cliente) {
  async function rpc(nombre, parametros) {
    const { data, error } = await cliente.rpc(nombre, parametros);
    comprobar(error);
    return data;
  }
  return {
    vincularVisita: (visita, caso) =>
      rpc("vincular_visita_052", {
        p_visita: visita.id,
        p_version: visita.version,
        p_oportunidad: caso.id,
        p_ciclo: caso.ciclo,
      }),
    evaluarPreparacion: (registro, { catalogo, selecciones }) =>
      rpc("evaluar_preparacion_052", {
        p_registro: registro,
        p_catalogo: catalogo,
        p_selecciones: selecciones,
      }),
    evaluarSelecciones: ({ oportunidad, catalogo, selecciones }) =>
      rpc("evaluar_selecciones_044", {
        p_oportunidad: oportunidad,
        p_catalogo: catalogo,
        p_selecciones: selecciones,
      }),
    metricas: (mes) => rpc("metricas_agente_054",{p_mes:mes+"-01"}),
    cartera: (mes) => rpc("cartera_agente_054", {p_mes:mes+"-01"}),
    atencion: (id) => rpc("atencion_prospecto_039", { p_registro: id }),
    traspaso: (a, vendedor, motivo, previa) =>
      rpc("traspaso_053", {
        p_registro: a.registro_id,
        p_version: a.version,
        p_vendedor: vendedor || null,
        p_motivo: motivo || null,
        p_previa: previa || null,
      }),
    registrarContacto: (a, id, datos) =>
      rpc("registrar_contacto_053", {
        p_id: id,
        p_registro: a.registro_id,
        p_version: a.version,
        p_datos: datos,
      }),
    async gestiones(id) {
      const { data, error } = await cliente
        .from("gestiones_contacto_053")
        .select("fecha,canal,resultado,nota,proxima")
        .eq("registro_id", id)
        .order("fecha", { ascending: false })
        .limit(20);
      comprobar(error);
      return data;
    },
    asignarProspecto: ({ registro, version, vendedor }) =>
      rpc("asignar_prospecto_050", {
        p_registro: registro,
        p_version: version,
        p_vendedor: vendedor,
      }),
    tomarProspecto: ({ registro, version, liberar = false }) =>
      rpc("tomar_prospecto_039", {
        p_registro: registro,
        p_version: version,
        p_liberar: liberar,
      }),
    contactos: ({
      pagina = 0,
      busqueda = "",
      atencion = "",
      ubicacion_comercial = "",
    } = {}) =>
      rpc("listar_contactos_041", {
        p_ubicacion: ubicacion_comercial,
        p_atencion: atencion,
        p_pagina: pagina,
        p_busqueda: busqueda,
      }),
    async contextoRegistro(id) {
      const registro = await cliente
        .from("registros_iniciales")
        .select(
          "id,nombre,telefono,ubicacion,ubicacion_comercial,responsable_id,lote_demostracion",
        )
        .eq("id", id)
        .single();
      comprobar(registro.error);
      const casos = await rpc("negociaciones_contacto_032", { p_registro: id });
      return {
        registro: registro.data,
        casos,
        atencion: await rpc("atencion_prospecto_039", { p_registro: id }),
      };
    },
    async propuestas(id) {
      const { data, error } = await cliente
        .from("propuestas_comerciales")
        .select(
          "id,ciclo,codigo_interno,catalogo_version,condiciones_version,detalle,creado_en",
        )
        .eq("oportunidad_id", id)
        .order("creado_en", { ascending: false })
        .limit(20);
      comprobar(error);
      return data;
    },
    guardarPropuesta: ({
      id,
      oportunidad,
      version,
      catalogo,
      condiciones,
      datos,
    }) =>
      rpc("guardar_propuesta_030", {
        p_id: id,
        p_oportunidad: oportunidad,
        p_version: version,
        p_catalogo: catalogo,
        p_condiciones: condiciones,
        p_datos: datos,
      }),
    listar: ({
      pagina = 0,
      estado = "",
      busqueda = "",
      ubicacion_comercial = "",
    } = {}) =>
      rpc("listar_casos_053", {
        p_pagina: pagina,
        p_estado: estado,
        p_busqueda: busqueda,
        p_ubicacion: ubicacion_comercial,
      }),
    async detalle(id) {
      const [ficha, eventos, propuestas, puedeAnular] = await Promise.all([
        cliente
          .from("oportunidades")
          .select("*,prospectos(*)")
          .eq("id", id)
          .single(),
        cliente
          .from("eventos_oportunidades")
          .select("id,tipo,actor_id,ocurrido_en,anterior,nuevo,solicitud")
          .eq("oportunidad_id", id)
          .order("ocurrido_en", { ascending: false })
          .limit(100),
        cliente
          .from("propuestas_comerciales")
          .select(
            "id,ciclo,codigo_interno,detalle,catalogo_version,condiciones_version,creado_en",
          )
          .eq("oportunidad_id", id)
          .order("creado_en", { ascending: false })
          .limit(20),
        rpc("puede_anular_cotizacion", { p_id: id }),
      ]);
      comprobar(ficha.error);
      comprobar(eventos.error);
      comprobar(propuestas.error);
      return {
        ...ficha.data,
        atencion: ficha.data.prospectos.registro_id
          ? await rpc("atencion_prospecto_039", {
              p_registro: ficha.data.prospectos.registro_id,
            })
          : null,
        eventos: eventos.data,
        propuestas: propuestas.data,
        puede_anular: puedeAnular,
      };
    },
    equipo: () => rpc("equipo_comercial"),
    async registros(busqueda = "") {
      let consulta = cliente
        .from("registros_iniciales")
        .select("id,nombre,telefono,ubicacion,responsable_id")
        .is("lote_demostracion", null)
        .order("nombre")
        .order("id")
        .limit(100);
      if (busqueda.trim())
        consulta = consulta.ilike(
          "nombre",
          `%${busqueda.trim().replace(/[%_]/g, "")}%`,
        );
      const { data, error } = await consulta;
      comprobar(error);
      return data;
    },
    disponibilidad: (valor) =>
      rpc("disponibilidad_agente", { p_disponible: valor }),
    guardar: ({ id, version, operacion, accion, datos }) =>
      rpc(
        accion === "iniciar_cotizacion"
          ? "iniciar_cotizacion_032"
          : accion === "anular"
            ? "anular_cotizacion"
            : accion === "corregir_perdida"
              ? "corregir_perdida"
              : accion === "reactivar"
                ? "reactivar_oportunidad"
                : "gestionar_oportunidad",
        {
          p_id: id,
          p_version: version,
          p_operacion: operacion,
          ...([
            "reactivar",
            "corregir_perdida",
            "iniciar_cotizacion",
            "anular",
          ].includes(accion)
            ? {}
            : { p_accion: accion }),
          p_datos: datos,
        },
      ),
    async notificaciones() {
      const { data, error } = await cliente
        .from("notificaciones")
        .select("*")
        .is("leida_en", null)
        .order("creado_en", { ascending: false })
        .limit(50);
      comprobar(error);
      const avisos = await cliente
        .from("avisos_prospectos")
        .select("*")
        .is("leida_en", null)
        .order("creado_en", { ascending: false })
        .limit(50);
      comprobar(avisos.error);
      return [
        ...data,
        ...avisos.data.map((n) => ({
          ...n,
          id: "prospecto-" + n.id,
          destino: n.asignado
            ? `/prospectos?registro=${n.registro_id}`
            : "/cotizaciones?atencion=disponibles",
        })),
      ];
    },
    leer: (id) =>
      String(id).startsWith("prospecto-")
        ? rpc("leer_aviso_prospecto_039", { p_id: String(id).slice(10) })
        : rpc("leer_notificacion", { p_id: id }),
  };
}
