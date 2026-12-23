import { fechaCordoba } from "../../../shared/domain/fechaCordoba.js";
export {
  zonaAgenda,
  fechaCordoba,
  fechaHoraLocal,
  instanteCordoba,
} from "../../../shared/domain/fechaCordoba.js";
export const tiposActividad = Object.freeze({
  visita: "Visita comercial",
  llamada: "Llamada",
  puerta_a_puerta: "Puerta a puerta",
  reunion: "Reunión",
  traslado: "Traslado",
  administrativa: "Tarea administrativa",
  otra: "Otra actividad",
});
export const estadosActividad = Object.freeze({
  programada: "Programada",
  en_curso: "En curso",
  realizada: "Realizada",
  cancelada: "Cancelada",
});
export function sumarDias(fecha, cantidad) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + cantidad);
  return d.toISOString().slice(0, 10);
}
export function diasVista(fecha, semanal) {
  const dia = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  const inicio = semanal ? sumarDias(fecha, -((dia + 6) % 7)) : fecha;
  return Array.from({ length: semanal ? 7 : 1 }, (_, i) =>
    sumarDias(inicio, i),
  );
}
export function inicioActividad(a) {
  return a.inicio_real || a.inicio_previsto;
}
export function finActividad(a) {
  // Un inicio sin cierre no acredita trabajo en todos los días posteriores.
  return a.fin_real || a.inicio_real || a.fin_previsto || a.inicio_previsto;
}
export function visitasPendientesDe(pendientes, vinculo, tipoVinculo) {
  if (!vinculo || !["prospecto", "negociacion"].includes(tipoVinculo)) return [];
  const campo = tipoVinculo === "prospecto" ? "registro" : "caso";
  return pendientes.filter((p) =>
    p[campo] === vinculo && ["visita", "visita_tecnica"].includes(p.tipo) &&
    ["programada", "en_curso"].includes(p.estado)
  );
}
export function actividadesDelDia(filas, dia, ahora = new Date()) {
  const desde = new Date(`${dia}T00:00:00-03:00`).getTime(),
    hasta = new Date(`${sumarDias(dia, 1)}T00:00:00-03:00`).getTime();
  // Si dos páginas se solapan durante un cambio, la versión más reciente
  // reemplaza la anterior. Dos turnos con el mismo contacto siguen siendo distintos.
  const porId = new Map();
  for (const fila of filas) {
    const anterior = porId.get(fila.id);
    if (!anterior || (fila.version ?? 0) >= (anterior.version ?? 0))
      porId.set(fila.id, fila);
  }
  return [...porId.values()]
    .filter((a) => {
      const inicio = Date.parse(inicioActividad(a));
      if (inicio >= hasta) return false;
      // Una visita cerrada pertenece al día de su inicio real, incluso si
      // se declara el fin días después. Conservar ambos horarios en el detalle.
      if (a.estado === "realizada" && ["visita", "visita_tecnica"].includes(a.tipo))
        return inicio >= desde;
      return inicio >= desde || Date.parse(finActividad(a, ahora)) > desde;
    })
    .sort(
      (a, b) =>
        new Date(inicioActividad(a)) - new Date(inicioActividad(b)) ||
        a.id.localeCompare(b.id),
    );
}
export function franjaActividad(a, dia, ahora = new Date()) {
  if (a.estado === "en_curso" && dia < fechaCordoba(ahora)) return "Sin finalizar";
  const desde = new Date(`${dia}T00:00:00-03:00`).getTime(),
    hasta = new Date(`${sumarDias(dia, 1)}T00:00:00-03:00`).getTime();
  const inicio = Math.max(new Date(inicioActividad(a)).getTime(), desde),
    fin = Math.min(new Date(a.estado === "en_curso" ? ahora : finActividad(a)).getTime(), hasta);
  const ocho = new Date(`${dia}T08:00:00-03:00`).getTime(),
    diecisiete = new Date(`${dia}T17:00:00-03:00`).getTime();
  if (inicio === fin)
    return inicio >= ocho && inicio < diecisiete
      ? "Dentro de referencia"
      : "Fuera de referencia";
  if (inicio >= ocho && fin <= diecisiete) return "Dentro de referencia";
  if (fin <= ocho || inicio >= diecisiete) return "Fuera de referencia";
  return "Abarca ambos períodos";
}
export function estadoVisible(a, ahora = new Date()) {
  return a.estado === "programada" &&
    new Date(a.fin_previsto || a.inicio_previsto) < ahora
    ? "Pendiente de actualizar"
    : estadosActividad[a.estado];
}
export function validarActividad(datos, accion, ahora = new Date()) {
  const d = { ...datos };
  if (d.estado_venta === "vendida") {
    for (const campo of ["instalado", "comodato", "vendido"]) {
      d[campo] = (d[campo] || "").trim();
      if (d[campo].length < (campo === "instalado" ? 3 : 1))
        throw new Error("Detallá la instalación, los equipos en comodato y los vendidos.");
    }
    if (![d.precio, d.mensualidad].every((v) => /^\d{1,12}(\.\d{1,2})?$/.test(v)))
      throw new Error("Indicá precio y mensualidad en pesos. Si no corresponde, ingresá 0.");
    d.resultado = `Vendida · ${d.instalado}\nComodato: ${d.comodato}\nEquipos vendidos: ${d.vendido}`;
  } else if (d.estado_venta === "no_vendida") {
    d.motivo_no_venta = (d.motivo_no_venta || "").trim();
    if (d.motivo_no_venta.length < 3) throw new Error("Indicá el motivo de la venta no concretada.");
    d.resultado = `No vendida · ${d.motivo_no_venta}`;
  }
  if (accion === "adelantar") {
    if (!d.inicio_previsto || new Date(d.inicio_previsto) <= ahora)
      throw new Error("Elegí un nuevo horario futuro. Si la visita ya ocurrió, usá Finalizar.");
    d.motivo = (d.motivo || "").trim();
    if (d.motivo.length < 5 || d.motivo.length > 2000)
      throw new Error("Indicá el motivo del adelanto (5 a 2000 caracteres).");
  }
  if (["crear", "editar"].includes(accion)) {
    d.titulo = (d.titulo || "").trim();
    d.nota = (d.nota || "").trim();
    if (
      d.titulo.length < 3 ||
      d.titulo.length > 160 ||
      !tiposActividad[d.tipo] ||
      d.nota.length > 2000
    )
      throw new Error(
        "Completá tipo y título (3 a 160 caracteres). La nota admite hasta 2000.",
      );
    if (
      d.estado !== "realizada" &&
      (!d.inicio_previsto || new Date(d.inicio_previsto) <= ahora)
    )
      throw new Error(
        "Para programar, elegí una fecha futura. Para una actividad pasada, elegí registrar realizada.",
      );
  }
  for (const sufijo of ["previsto", "real"]) {
    const inicio = d[`inicio_${sufijo}`],
      fin = d[`fin_${sufijo}`];
    if (
      (inicio && !Number.isFinite(Date.parse(inicio))) ||
      (fin &&
        (!inicio ||
          !Number.isFinite(Date.parse(fin)) ||
          new Date(fin) <= new Date(inicio)))
    )
      throw new Error("La finalización debe ser posterior al inicio.");
  }
  if (d.estado === "realizada" || ["finalizar", "corregir"].includes(accion)) {
    if (
      !d.inicio_real ||
      !d.fin_real ||
      new Date(d.inicio_real) > ahora ||
      new Date(d.fin_real) > ahora ||
      (d.resultado || "").trim().length < 3
    )
      throw new Error(
        "Indicá inicio, fin no futuros y un resultado de al menos 3 caracteres.",
      );
  }
  if (
    ["editar", "corregir", "cancelar"].includes(accion) &&
    (d.motivo || "").trim().length < 3
  )
    throw new Error("Indicá el motivo del cambio (al menos 3 caracteres).");
  return d;
}
