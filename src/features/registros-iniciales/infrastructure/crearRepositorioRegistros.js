import { instanteCordoba } from "../../../shared/domain/fechaCordoba.js";

const campos =
  "id,nombre,telefono,correo,ubicacion,ubicacion_comercial,observaciones,origen,responsable_id,creado_por,creado_en,actualizado_en,version,lote_demostracion";
const camposListado = campos + ",estados_visita,responsable_ultima_visita_id,responsable_ultima_visita";
function comprobar(error) {
  if (!error) return;
  const mensajes = {
    VISITA_ADMIN: "Solo administración puede asignar visitas técnicas.",
    VISITA_RESPONSABLE:
      "La cuenta elegida no está disponible. Elegí otro vendedor o administrador activo.",
    VISITA_DUPLICADA:
      "Este prospecto ya tiene una visita técnica para esa fecha y hora. Revisá la Agenda.",
    AGENDA_ACCESO:
      "Solo un vendedor activo puede agendar una visita en su agenda.",
    AGENDA_FECHA:
      "Elegí una fecha y hora futura para la visita, con finalización posterior al inicio.",
    AGENDA_DATOS: "Revisá la fecha, la hora y las indicaciones de la visita.",
    AGENDA_CONFLICTO:
      "La visita ya fue confirmada con otros datos. Recargá el prospecto antes de continuar.",
    ALTA_VISITA_CONFLICTO:
      "Este prospecto ya fue guardado. Recargá el listado y revisá su visita en Agenda.",
    PROSPECTO_OCUPADO:
      "El prospecto está reservado por otro vendedor. Recargá el listado.",
    PROSPECTO_ADMIN: "Solo administración puede eliminar prospectos.",
    PROSPECTO_MOTIVO: "Indicá un motivo de entre 5 y 500 caracteres.",
    PROSPECTO_VINCULADO:
      "No se puede eliminar: tiene cotizaciones o antecedentes vinculados, o pertenece a una carga histórica o de demostración. Se conserva su historial.",
    PROSPECTO_DEMO:
      "Los registros de demostración se gestionan desde su proceso de limpieza.",
    PROSPECTO_NO_DISPONIBLE:
      "El prospecto ya no está disponible. Recargá el listado.",
  };
  if (mensajes[error.message]) throw new Error(mensajes[error.message]);
  if (["42P01", "PGRST205", "PGRST202"].includes(error.code))
    throw new Error(
      "Falta activar la base de prospectos en Supabase. Aplicá la migración 202610090041.",
    );
  if (error.code === "42501")
    throw new Error(
      "No tenés acceso a esta operación. Revisá tu sesión y la asignación.",
    );
  if (error.code === "40001")
    throw new Error(
      "El registro cambió o la carga ya fue confirmada. Recargá el detalle antes de guardar.",
    );
  if (["22023", "23514", "23502", "22P02", "23503"].includes(error.code))
    throw new Error("Revisá los datos y el origen del prospecto.");
  throw new Error(
    "No pudimos confirmar la operación. Revisá tu conexión y reintentá sin cambiar los datos para evitar duplicados.",
  );
}
export function crearRepositorioRegistros(cliente) {
  return {
    async responsablesVisita() {
      const { data, error } = await cliente
        .from("perfiles")
        .select("id,nombre,rol")
        .eq("activo", true)
        .is("lote_demostracion", null)
        .in("rol", ["vendedor", "administrador"])
        .order("nombre")
        .order("id");
      if (error) throw new Error("No pudimos cargar los responsables de visita.");
      return data;
    },
    async agendarVisitaTecnica(id, registro, responsable, visita) {
      const { data, error } = await cliente.rpc("agendar_visita_tecnica_047", {
        p_id: id,
        p_registro: registro,
        p_responsable: responsable,
        p_visita: visita,
      });
      if (error?.code === "PGRST202")
        throw new Error("Falta aplicar la migración 047 de visitas técnicas en Supabase.");
      comprobar(error);
      if (data !== id)
        throw new Error("No pudimos confirmar la visita. Reintentá sin cambiar los datos.");
      return data;
    },
    async guardarConVisita(id, datos, visita) {
      const { data, error } = await cliente.rpc(
        "guardar_prospecto_con_visita_042",
        {
          p_id: id,
          p_datos: datos,
          p_visita: visita,
        },
      );
      if (error?.code === "PGRST202")
        throw new Error(
          "Falta habilitar el alta con visita en Supabase: migración 202610130042. Los datos del formulario se conservan para reintentar.",
        );
      comprobar(error);
      if (data?.id !== id || data?.visita_id !== id)
        throw new Error(
          "No pudimos confirmar el prospecto y su visita. Reintentá sin cambiar los datos para evitar duplicados.",
        );
      return data;
    },
    async eliminar(id, version, motivo) {
      const { data, error } = await cliente.rpc("eliminar_prospecto_034", {
        p_id: id,
        p_version: version,
        p_motivo: motivo,
      });
      if (error?.code === "PGRST202")
        throw new Error(
          "Falta activar la eliminación con antecedentes: migración 202610060034.",
        );
      comprobar(error);
      if (data !== id)
        throw new Error(
          "El servidor no confirmó la eliminación. Reintentá con el mismo motivo.",
        );
      return data;
    },
    async catalogos() {
      const [origenes, perfiles] = await Promise.all([
        cliente
          .from("origenes_registros")
          .select("codigo,nombre,activo")
          .order("nombre"),
        cliente.rpc("autores_prospectos_032"),
      ]);
      comprobar(origenes.error);
      comprobar(perfiles.error);
      return { origenes: origenes.data, perfiles: perfiles.data };
    },
    async listar({
      pagina = 0,
      busqueda = "",
      origenes = [],
      desde = "",
      hasta = "",
      autor = "", atendido = "", situacion = "",
      visita = "", responsableVisita = "",
      ubicacion_comercial = "",
    } = {}) {
      let consulta = cliente
        .from("prospectos_visitas_055")
        .select(camposListado, { count: "exact" });
      if (situacion) consulta = consulta.contains("situaciones", [situacion]);
      if (visita) consulta = consulta.contains("estados_visita", [visita]);
      if (responsableVisita) consulta = consulta.eq("responsable_ultima_visita_id", responsableVisita);
      if (atendido) consulta = atendido === "libres"
        ? consulta.is("atendido_por", null)
        : consulta.eq("atendido_por", atendido);
      if (busqueda.trim())
        consulta = consulta.ilike(
          "nombre",
          `%${busqueda.trim().replace(/[\\%_]/g, "\\$&")}%`,
        );
      if (ubicacion_comercial)
        consulta = consulta.eq(
          "ubicacion_comercial",
          ubicacion_comercial === "sin_clasificar" ? "" : ubicacion_comercial,
        );
      if (origenes.length) consulta = consulta.in("origen", origenes);
      if (desde && hasta && desde > hasta)
        throw new Error("La fecha de inicio debe ser anterior o igual a la fecha de fin.");
      const inicioDia = (dia) => instanteCordoba(dia + "T00:00");
      if (desde) consulta = consulta.gte("creado_en", inicioDia(desde));
      if (hasta) {
        // El límite exclusivo incluye las fracciones de segundo del último día.
        const siguiente = new Date(inicioDia(hasta));
        siguiente.setUTCDate(siguiente.getUTCDate() + 1);
        consulta = consulta.lt("creado_en", siguiente.toISOString());
      }
      if (autor) consulta = consulta.eq("creado_por", autor);
      const { data, count, error } = await consulta
        .order("nombre")
        .order("id")
        .range(pagina * 20, pagina * 20 + 19);
      comprobar(error);
      return { registros: data, total: count };
    },
    async obtener(id) {
      const { data, error } = await cliente
        .from("prospectos_visitas_055")
        .select(camposListado)
        .eq("id", id)
        .maybeSingle();
      comprobar(error);
      if (!data)
        throw new Error("Registro no disponible o sin permiso de acceso.");
      return data;
    },
    async historial(id) {
      const { data, error } = await cliente
        .from("eventos_registros")
        .select("id,actor_id,tipo,ocurrido_en,motivo,anterior,nuevo")
        .eq("registro_id", id)
        .order("id", { ascending: false })
        .limit(50);
      comprobar(error);
      return data;
    },
    async guardar(id, version, datos) {
      const { data, error } = await cliente.rpc(
        "guardar_registro_inicial_041",
        {
          p_id: id,
          p_version: version,
          p_datos: datos,
        },
      );
      comprobar(error);
      if (!data?.id)
        throw new Error(
          "El servidor no confirmó el registro. Reintentá sin cambiar los datos.",
        );
      return data;
    },
  };
}
