import { useState } from "react";
import { Modal } from "../../../shared/ui/Modal.jsx";
import {
  fechaHoraLocal,
  instanteCordoba,
} from "../../../shared/domain/fechaCordoba.js";
import { resultadosContacto } from "../domain/recuperacion.js";

export function GestionRecuperacion({
  caso,
  perfil,
  guardar,
  ocupado,
  error,
  cerrarError,
  cerrarVenta,
  perder,
  mejorar,
  vigente,
}) {
  const [panel, abrir] = useState("");
  const [resultado, elegir] = useState("sin_respuesta");
  const distribuir = !caso.responsable_id;
  const telefono = caso.prospectos.telefono || "";
  const digitos = telefono.replace(/\D/g, "");
  const wa = digitos.startsWith("54")
    ? digitos
    : digitos.length === 10
      ? "549" + digitos
      : "";
  function cambiar(valor) {
    cerrarError();
    abrir(valor);
  }
  async function programar(e) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const nota = datos.get("nota").trim();
    await guardar("seguimiento", {
      resultado_agente: resultado,
      plazo: instanteCordoba(datos.get("plazo")),
      resumen: [resultadosContacto[resultado], nota]
        .filter(Boolean)
        .join(" · "),
    });
  }
  if (!distribuir && caso.responsable_id !== perfil.id)
    return <p>Solo lectura. La recuperación está a cargo de otro agente.</p>;
  const cierre = ["acepta", "rechaza"].includes(resultado);
  return (
    <section className="mb-3">
      {distribuir ? (
        <button
          className="btn btn-primary"
          disabled={ocupado}
          onClick={() => cambiar("Distribuir caso")}
        >
          Distribuir caso
        </button>
      ) : (
        <>
          {digitos && (
            <div className="d-flex flex-wrap gap-3 mb-3">
              <a href={"tel:" + telefono.replace(/[^+\d]/g, "")}>
                Llamar al {telefono}
              </a>
              {wa && (
                <a
                  href={"https://wa.me/" + wa}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir WhatsApp
                </a>
              )}
            </div>
          )}
          <div className="acciones-registro">
            <button
              className="btn btn-primary"
              disabled={ocupado}
              onClick={() => cambiar("Registrar contacto")}
            >
              Registrar contacto
            </button>
            <button
              className="btn btn-outline-primary"
              disabled={ocupado}
              onClick={mejorar}
            >
              {vigente ? "Mejorar propuesta" : "Actualizar presupuesto"}
            </button>
            {vigente && (
              <button
                className="btn btn-outline-primary"
                disabled={ocupado}
                onClick={cerrarVenta}
              >
                Registrar venta
              </button>
            )}
            <button
              className="btn btn-outline-danger"
              disabled={ocupado}
              onClick={perder}
            >
              Cerrar sin venta
            </button>
          </div>
        </>
      )}
      {panel && (
        <Modal
          titulo={panel}
          ocupado={ocupado}
          error={error}
          cerrar={() => cambiar("")}
        >
          {distribuir ? (
            <>
              <p>
                El sistema asignará esta recuperación al agente disponible con
                menos casos abiertos. Podría corresponderle a otra persona.
              </p>
              <button
                className="btn btn-primary"
                disabled={ocupado}
                onClick={() =>
                  guardar("asignar", {
                    resumen:
                      "Distribución equilibrada de recuperación pendiente",
                  })
                }
              >
                Confirmar distribución
              </button>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                if (!cierre) return programar(e);
                e.preventDefault();
                cambiar("");
                if (resultado === "rechaza") perder();
                else if (vigente) cerrarVenta();
                else mejorar();
              }}
            >
              <label className="w-100 mb-3">
                Resultado del contacto
                <select
                  className="form-select"
                  value={resultado}
                  onChange={(e) => elegir(e.target.value)}
                >
                  {Object.entries(resultadosContacto).map(([id, nombre]) => (
                    <option key={id} value={id}>
                      {nombre}
                    </option>
                  ))}
                </select>
              </label>
              {cierre ? (
                resultado === "acepta" &&
                !vigente && (
                  <p>
                    Actualizá y presentá un presupuesto vigente antes de
                    registrar la venta.
                  </p>
                )
              ) : (
                <>
                  {resultado === "incorrecto" && (
                    <p>
                      Se avisará a administración. Programá cuándo revisar el
                      dato.
                    </p>
                  )}
                  {resultado === "mejora" && (
                    <p>
                      Al guardar se abrirá el cotizador. La propuesta anterior
                      se conserva.
                    </p>
                  )}
                  <label className="w-100 mb-3">
                    {resultado === "incorrecto"
                      ? "Revisar el número"
                      : "Próximo contacto"}{" "}
                    · Córdoba
                    <input
                      className="form-control"
                      required
                      type="datetime-local"
                      name="plazo"
                      min={fechaHoraLocal(Date.now() + 60000)}
                    />
                  </label>
                  <label className="w-100 mb-3">
                    Nota (opcional)
                    <textarea
                      name="nota"
                      className="form-control"
                      maxLength={1800}
                    />
                  </label>
                </>
              )}
              <button className="btn btn-primary" disabled={ocupado}>
                {cierre
                  ? "Continuar"
                  : resultado === "mejora"
                    ? "Guardar y mejorar propuesta"
                    : "Guardar y agendar"}
              </button>
            </form>
          )}
        </Modal>
      )}
    </section>
  );
}
