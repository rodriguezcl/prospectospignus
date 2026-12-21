import { useState, useEffect } from "react";
import { Modal } from "../../../shared/ui/Modal.jsx";
import {
  fechaHoraLocal,
  instanteCordoba,
} from "../../../shared/domain/fechaCordoba.js";
import { mostrarFecha } from "../domain/circuito.js";

const resultados = {
  sin_respuesta: "Sin respuesta",
  contactado: "Habló con el cliente",
  interesado: "Interesado",
  llamar: "Pidió otra llamada",
};
export function RegistrarContacto({
  gestion,
  atencion,
  nombre,
  cerrar,
  listo,
}) {
  const [clave] = useState(() => crypto.randomUUID());
  const [error, fallar] = useState(""),
    [ocupado, ocupar] = useState(false),
    [historial, guardar] = useState([]);
  useEffect(() => {
    let vivo = true;
    gestion
      .gestiones(atencion.registro_id)
      .then((h) => {
        if (vivo) guardar(h);
      })
      .catch((e) => {
        if (vivo) fallar(e.message);
      });
    return () => {
      vivo = false;
    };
  }, [gestion, atencion.registro_id]);
  async function enviar(e) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    ocupar(true);
    fallar("");
    try {
      await gestion.registrarContacto(atencion, clave, {
        ...d,
        fecha: instanteCordoba(d.fecha),
        proxima: instanteCordoba(d.proxima),
      });
      listo();
    } catch (err) {
      fallar(err.message);
      ocupar(false);
    }
  }
  return (
    <Modal
      titulo={"Registrar contacto · " + nombre}
      cerrar={cerrar}
      error={error}
      ocupado={ocupado}
    >
      <form className="d-grid gap-3" onSubmit={enviar}>
        <label>
          Fecha y hora de Córdoba
          <input
            type="datetime-local"
            className="form-control"
            name="fecha"
            defaultValue={fechaHoraLocal(new Date())}
            required
          />
        </label>
        <label>
          Medio
          <select className="form-select" name="canal" required>
            <option>WhatsApp</option>
            <option>Llamada</option>
            <option>Presencial</option>
          </select>
        </label>
        <label>
          Resultado
          <select className="form-select" name="resultado" required>
            <option value="">Elegí el resultado</option>
            {Object.entries(resultados).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Observaciones
          <textarea name="nota" maxLength={1000} className="form-control" />
        </label>
        {atencion.visitas?.map((v) => (
          <small key={v.id}>
            Visita pendiente · {mostrarFecha(v.inicio)} · {v.responsable}
          </small>
        ))}
        <label>
          Agendar otra llamada para {atencion.vendedor_nombre} (opcional)
          <input
            className="form-control"
            name="proxima"
            type="datetime-local"
          />
        </label>
        <small>
          Si ya hay un seguimiento programado en Cotizaciones, dejá la fecha
          vacía para conservarlo sin sumar otra llamada.
        </small>
        <div>
          <button className="btn btn-primary" disabled={ocupado}>
            Guardar contacto
          </button>
        </div>
      </form>
      <details className="mt-3">
        <summary>Últimos contactos registrados ({historial.length})</summary>
        {historial.map((h, i) => (
          <p key={i}>
            {mostrarFecha(h.fecha)} · {h.canal} · {resultados[h.resultado]} ·{" "}
            {h.nota}
          </p>
        ))}
      </details>
    </Modal>
  );
}
