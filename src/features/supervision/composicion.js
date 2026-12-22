export function componerSupervision(cliente) {
  async function consultar(nombre, parametros) {
    if (!cliente) throw new Error("No hay conexión configurada.");
    const { data, error } = await cliente.rpc(nombre, parametros);
    if (error)
      throw new Error(
        error.message.includes("COMERCIAL_CONFLICTO")
          ? "La configuración cambió. Actualizá la pantalla."
          : "No se pudo consultar Supervisión. Revisá la conexión y los permisos.",
      );
    return data;
  }
  return {
    cargar: (mes) => consultar("supervision_053", { p_mes: mes + "-01" }),
    pendientes: () => consultar("pendientes_agenda_053"),
    async notificaciones() {
      const [generales, llamadas] = await Promise.all([
        consultar("avisos_supervision_053"),
        consultar("alertas_054"),
      ]);
      return [
        ...generales,
        ...llamadas.map((n) => ({ ...n, id: "ag-" + n.id })),
      ];
    },
    leer: (clave) =>
      clave.startsWith("ag-")
        ? consultar("leer_alerta_054", { p_clave: clave.slice(3) })
        : consultar("leer_supervision_053", { p_clave: clave }),
    configurar: (datos) =>
      consultar("configurar_supervision_054", { p_datos: datos }),
    vincular: (visita, registro) =>
      consultar("vincular_contacto_053", {
        p_actividad: visita.id,
        p_version: visita.version,
        p_registro: registro,
      }),
  };
}
