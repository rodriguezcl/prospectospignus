import { useEffect, useRef, useState } from "react";
import { Modal } from "../../../shared/ui/Modal.jsx";
import { CamposVisita } from "./VisitaInicial.jsx";

export function VisitaTecnica({ registro, gestion, cerrar, confirmar }) {
  const [responsables, cambiarResponsables] = useState(null);
  const [error, cambiarError] = useState("");
  const [guardando, cambiarGuardando] = useState(false);
  const [operacion] = useState(() => crypto.randomUUID());
  const enviando = useRef(false);

  useEffect(() => {
    let vigente = true;
    gestion
      .responsablesVisita()
      .then((personas) => {
        if (vigente) cambiarResponsables(personas);
      })
      .catch((fallo) => {
        if (vigente) cambiarError(fallo.message);
      });
    return () => {
      vigente = false;
    };
  }, [gestion]);

  async function guardar(evento) {
    evento.preventDefault();
    if (enviando.current) return;
    const datos = Object.fromEntries(new FormData(evento.currentTarget));
    const persona = responsables?.find((p) => p.id === datos.responsable);
    if (!persona)
      return cambiarError("Elegí quién realizará la visita técnica.");
    enviando.current = true;
    cambiarGuardando(true);
    cambiarError("");
    try {
      const id = await gestion.agendarVisitaTecnica(
        operacion,
        registro.id,
        datos,
      );
      confirmar(id, persona.nombre);
    } catch (fallo) {
      cambiarError(fallo.message);
    } finally {
      enviando.current = false;
      cambiarGuardando(false);
    }
  }

  return (
    <Modal
      titulo="Agendar visita técnica"
      cerrar={cerrar}
      ocupado={guardando}
      error={error}
    >
      <p>
        <strong>{registro.nombre}</strong>
        {registro.telefono && ` · ${registro.telefono}`}
        {registro.ubicacion && ` · ${registro.ubicacion}`}
      </p>
      <form onSubmit={guardar}>
        <fieldset disabled={guardando}>
          <label className="form-label" htmlFor="visita-responsable">
            Responsable de la visita *
          </label>
          <select
            id="visita-responsable"
            name="responsable"
            className="form-select"
            required
            defaultValue=""
            disabled={!responsables?.length}
          >
            <option disabled value="">
              {responsables
                ? "Seleccioná un responsable"
                : error
                  ? "Sin datos"
                  : "Cargando responsables…"}
            </option>
            {responsables?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre} ·{" "}
                {p.rol === "vendedor" ? "Vendedor" : "Administrador"}
              </option>
            ))}
          </select>
          {responsables?.length === 0 && (
            <p role="alert">No hay responsables disponibles.</p>
          )}
          <p className="small text-muted mt-2">
            El responsable recibirá un aviso en la campana con la fecha y hora
            de Córdoba. Si el prospecto está libre y elegís un vendedor, también
            quedará a su cargo la atención comercial. Si ya tiene vendedor, lo conserva.
          </p>
          <CamposVisita />
          <div className="acciones-registro pie-acciones">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!responsables?.length}
            >
              {guardando ? "Agendando…" : "Agendar visita técnica"}
            </button>
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={cerrar}
            >
              Cancelar
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
