import { fechaCordoba } from "../../../shared/domain/fechaCordoba.js";

export const resultadosContacto = {
  sin_respuesta: "No respondió",
  llamar: "Solicita otra llamada",
  evaluando: "Está evaluando",
  mejora: "Solicita una mejora",
  acepta: "Acepta la propuesta",
  rechaza: "Rechaza la propuesta",
  incorrecto: "Número incorrecto",
  reprogramada: "Reprogramar sin llamar",
};

export function agruparRecuperaciones(datos, ahora, persona = "") {
  const grupos = {
    propias: [],
    hoy: [],
    vencidas: [],
    futuras: [],
    libres: [],
    cerradas: [],
    ventas: [],
    nuevas: [],
    vencer: [],
    hechas: [],
  };
  if (!datos) return grupos;
  const hoy = fechaCordoba(ahora);
  const corresponde = (c) => !persona || persona === c.persona;
  grupos.hechas = datos.llamadas.filter(corresponde);
  const orden = (c) => (c.fecha ? Date.parse(c.fecha) : Infinity);
  for (const c of datos.casos
    .filter(corresponde)
    .sort(
      (a, b) => orden(a) - orden(b) || a.nombre.localeCompare(b.nombre, "es"),
    )) {
    if (c.estado !== "recuperacion") {
      grupos.cerradas.push(c);
      continue;
    }
    const caso = { ...c, vencida: orden(c) < ahora };
    if (!c.persona) {
      grupos.libres.push(caso);
      continue;
    }
    grupos.propias.push(caso);
    if (!c.gestionada) grupos.nuevas.push(caso);
    if (caso.vencida) grupos.vencidas.push(caso);
    else if (c.fecha)
      grupos[fechaCordoba(c.fecha) === hoy ? "hoy" : "futuras"].push(caso);
    const vence = Date.parse(c.vence);
    if (vence > ahora && vence <= ahora + datos.anticipacion * 3600000)
      grupos.vencer.push(caso);
  }
  grupos.cerradas.sort((a, b) => Date.parse(b.cierre) - Date.parse(a.cierre));
  grupos.ventas = grupos.cerradas.filter((c) => c.estado === "ganada");
  return grupos;
}
