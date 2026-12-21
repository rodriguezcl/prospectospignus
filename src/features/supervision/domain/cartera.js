import { fechaCordoba } from "../../../shared/domain/fechaCordoba.js";

export function agrupar(datos, persona = "", ahora = new Date(datos.corte)) {
  const propia = (f) => !persona || f.persona === persona;
  const pendientes = datos.pendientes.filter(propia);
  const visitas = pendientes.filter((v) =>
    ["visita", "visita_tecnica"].includes(v.tipo),
  );
  const casos = datos.casos.filter(propia);
  const contactos = datos.contactos.filter(propia);
  const ventas = datos.ventas.filter(propia);
  const recuperacion = casos.filter((c) => c.estado === "recuperacion");
  const ofertas = casos.filter((c) => c.oferta);
  const pasadas = visitas.filter(
    (v) => v.estado === "programada" && new Date(v.fecha) < ahora,
  );
  const hoy = fechaCordoba(ahora);
  const fin = new Date(hoy + "T00:00:00-03:00").getTime() + 8 * 86400000;
  const proximas = visitas.filter(
    (v) =>
      v.estado === "programada" &&
      new Date(v.fecha) >= ahora &&
      Date.parse(v.fecha) < fin,
  );
  const atrasados = casos.filter(
    (c) =>
      ["seguimiento", "recuperacion"].includes(c.estado) &&
      c.proxima &&
      new Date(c.proxima) < ahora,
  );
  return {
    curso: visitas.filter((v) => v.estado === "en_curso"),
    anteriores: pasadas.filter((v) => fechaCordoba(v.fecha) < hoy),
    demoradas: pasadas.filter((v) => fechaCordoba(v.fecha) === hoy),
    hoy: proximas.filter((v) => fechaCordoba(v.fecha) === hoy),
    proximas: proximas.filter((v) => fechaCordoba(v.fecha) !== hoy),
    visitas,
    contactos,
    libres: contactos.filter((c) => !c.persona),
    sinIntento: contactos.filter((c) => c.persona && !c.intento),
    casos,
    preparacion: casos.filter((c) => c.estado === "cotizacion" && !c.oferta),
    ofertas,
    vencidas: ofertas.filter((c) => new Date(c.vence) <= ahora),
    sinPaso: casos.filter((c) => !c.proxima),
    atrasados,
    retomar: ofertas.filter((c) => !c.proxima || new Date(c.proxima) < ahora),
    recuperacion,
    sinAgente: recuperacion.filter((c) => !c.persona),
    sinGestion: recuperacion.filter((c) => c.persona && !c.proxima),
    recuperacionVencida: atrasados.filter((c) => c.estado === "recuperacion"),
    ventas,
  };
}
