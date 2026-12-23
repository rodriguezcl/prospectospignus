import { useState, useEffect } from "react";
import { monedaArgentina } from "../../../shared/ui/importe.js";
const motivos = {
  precio: "Precio",
  competencia: "Competencia",
  no_interesado: "Sin interés",
  otro: "Otro",
  fuera_de_zona: "Fuera de zona",
  no_cumple_requisitos: "No cumple requisitos",
};

export function ResultadosAgente({ gestion, mes, persona = "", revision = 0 }) {
  const [datos, cargar] = useState(null),
    [error, fallar] = useState("");
  useEffect(() => {
    let vigente = true;
    cargar(null);
    fallar("");
    gestion
      .metricas(mes)
      .then((d) => {
        if (vigente) cargar(d);
      })
      .catch((e) => {
        if (vigente) fallar(e.message);
      });
    return () => {
      vigente = false;
    };
  }, [gestion, mes, revision]);
  const filas = datos?.filter((a) => !persona || a.id === persona);
  if (filas?.length === 0) return <p>Sin resultados de recuperación en este período.</p>;
  return (
    <section className="card card-body mt-3">
      <h2 className="h5">Resultados de recuperación · {mes}</h2>
      {error ? (
        <p role="alert">{error}</p>
      ) : !datos ? (
        <p role="status">Consultando resultados…</p>
      ) : (
        <>
          <p className="small mt-2">
            El porcentaje divide ventas por recuperaciones finalizadas en el
            mes. El tiempo al primer contacto efectivo se calcula desde cada
            asignación del mes con respuesta registrada. Las llamadas sin
            respuesta se cuentan por separado.
          </p>
          {filas.map((f) => (
            <section key={f.id} className="py-3 border-top">
              <h3 className="h5">{f.nombre}</h3>
              <dl className="row g-2">
                {[
                  ["Recibidas", f.recibidas],
                  ["Clientes contactados", f.contactados],
                  ["Intentos sin respuesta", f.intentos],
                  ["Propuestas revisadas y ofrecidas", f.propuestas],
                  [
                    "Ventas recuperadas",
                    f.ventas + " de " + f.finalizadas + " cierres",
                  ],
                  [
                    "Recuperación",
                    f.porcentaje == null
                      ? "—"
                      : f.porcentaje.toLocaleString("es-AR") + " %",
                  ],
                  [
                    "Importe inicial recuperado",
                    monedaArgentina(f.inicial, "Sin importe registrado"),
                  ],
                  [
                    "Abono mensual recuperado",
                    monedaArgentina(f.mensual, "Sin abono registrado"),
                  ],
                  [
                    "Promedio al primer contacto",
                    f.minutos == null ? "—" : f.minutos + " min",
                  ],
                  [
                    "Motivos de rechazo",
                    Object.entries(f.rechazos || {})
                      .map(([k, n]) => (motivos[k] || k) + " (" + n + ")")
                      .join(", ") || "—",
                  ],
                ].map(([k, v]) => (
                  <div className="col-sm-6 col-lg-4" key={k}>
                    <dt className="small text-muted">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </>
      )}
    </section>
  );
}
