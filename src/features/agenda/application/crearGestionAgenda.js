import { validarActividad } from "../domain/actividad.js";
export function crearGestionAgenda(repositorio) {
  return {
    ...repositorio,
    async consultarVista({ perfil, responsable, desde, hasta }) {
      const administrador = perfil.rol === "administrador";
      if (!perfil.activo || !perfil.id || (!administrador && perfil.rol !== "vendedor"))
        throw new Error("No tenés acceso a Agenda.");
      const vendedor = administrador ? responsable || null : perfil.id;
      const [filas, equipo] = await Promise.all([
        repositorio.listar({ vendedor, desde, hasta }),
        administrador ? repositorio.equipo() : [],
      ]);
      if (vendedor) return { filas, equipo };

      const nombres = new Map(equipo.map((p) => [p.id, p.nombre]));
      return {
        equipo,
        filas: filas.map((actividad) => ({
          ...actividad,
          responsableNombre: nombres.get(actividad.vendedor_id) || "Responsable no disponible",
        })),
      };
    },
    guardar: (entrada) =>
      repositorio.guardar({
        ...entrada,
        datos: validarActividad(entrada.datos, entrada.accion),
      }),
  };
}
