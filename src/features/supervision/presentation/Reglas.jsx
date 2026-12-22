import { useState } from "react";
import { Modal } from "../../../shared/ui/Modal.jsx";
const campos = [
  ["apertura", "Inicio de jornada (hora)", 0, 22],
  ["cierre", "Fin de jornada (hora)", 1, 23],
  ["asignacion", "Prospecto sin vendedor (horas laborales)", 1, 168],
  ["intento", "Asignado sin primer intento (horas laborales)", 1, 168],
  ["seguimiento", "Oferta sin seguimiento (horas corridas)", 1, 240],
  ["llamada", "Anticipación de llamada (minutos)", 1, 1440],
  ["sin_gestion", "Recuperación sin gestión (horas corridas)", 1, 720],
  ["vencimiento", "Anticipación al vencimiento (horas)", 1, 120],
];
export function Reglas({ gestion, reglas, recargar }) {
  const [abierto, abrir] = useState(false),
    [ocupado, ocupar] = useState(false),
    [error, fallar] = useState("");
  async function guardar(e) {
    e.preventDefault();
    const valores = Object.fromEntries(new FormData(e.currentTarget));
    if (+valores.apertura >= +valores.cierre)
      return fallar("La hora de cierre debe ser posterior al inicio.");
    ocupar(true);
    try {
      await gestion.configurar({ ...valores, version: reglas.version });
      abrir(false);
      recargar();
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
    }
  }
  return (
    <>
      <button
        className="btn btn-outline-primary"
        onClick={() => {
          abrir(true);
          fallar("");
        }}
      >
        Configurar alertas
      </button>
      {abierto && (
        <Modal
          titulo="Alertas de supervisión"
          cerrar={() => abrir(false)}
          ocupado={ocupado}
          error={error}
        >
          <p>
            Los plazos de llamadas y recuperaciones se aplican a los agentes. El horario laboral se calcula de
            lunes a viernes en Córdoba, sin descontar feriados.
          </p>
          <form onSubmit={guardar}>
            <div className="row g-3">
              {campos.map(([clave, titulo, min, max]) => (
                <label className="col-md-6" key={clave}>
                  {titulo}
                  <input
                    name={clave}
                    type="number"
                    min={min}
                    max={max}
                    step="1"
                    className="form-control"
                    required
                    defaultValue={reglas[clave]}
                  />
                </label>
              ))}
            </div>
            <p className="my-3">
              Las visitas abiertas se avisan al cierre de la jornada o al
              terminar el horario previsto, lo que ocurra después. Las
              recuperaciones sin agente y los seguimientos vencidos se avisan de
              inmediato. Leer un aviso conserva el pendiente.
            </p>
            <button className="btn btn-primary" disabled={ocupado}>
              Guardar plazos
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
