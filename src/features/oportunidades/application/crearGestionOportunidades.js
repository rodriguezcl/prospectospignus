import { validarOperacion } from "../domain/circuito.js";
export function crearGestionOportunidades(repositorio, referencias = {}) {
  return {
    contactos: repositorio.contactos,
    atencion: repositorio.atencion,
    tomarProspecto: repositorio.tomarProspecto,
    asignarProspecto: repositorio.asignarProspecto,
    traspaso: repositorio.traspaso,
    registrarContacto: repositorio.registrarContacto,
    gestiones: repositorio.gestiones,
    listar: repositorio.listar,
    detalle: repositorio.detalle,
    equipo: repositorio.equipo,
    registros: repositorio.registros,
    contextoRegistro: repositorio.contextoRegistro,
    disponibilidad: repositorio.disponibilidad,
    notificaciones: repositorio.notificaciones,
    leer: repositorio.leer,
    catalogo: referencias.catalogo,
    condiciones: referencias.condiciones,
    propuestas: repositorio.propuestas,
    guardarPropuesta: repositorio.guardarPropuesta,
    vincularVisita: repositorio.vincularVisita,
    evaluarPreparacion: repositorio.evaluarPreparacion,
    evaluarSelecciones: repositorio.evaluarSelecciones,
    guardar: (entrada) => repositorio.guardar(validarOperacion(entrada)),
  };
}
