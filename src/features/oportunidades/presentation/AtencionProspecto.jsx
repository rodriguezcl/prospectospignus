import { useId, useRef, useState } from "react";
import { AccionListado } from "../../../shared/ui/AccionListado.jsx";
import { Modal } from "../../../shared/ui/Modal.jsx";

export function AtencionProspecto({ atencion, perfil, gestion, actualizada, nombreProspecto }) {
  const [vendedores, mostrarVendedores] = useState(null);
  const [ocupado, ocupar] = useState(false);
  const [error, fallar] = useState("");
  const modal = useRef(null);
  const tituloId = useId();
  if (!atencion) return null;
  const mio = atencion.vendedor_id === perfil.id;
  const puedeLiberar =
    atencion.vendedor_id && (mio || perfil.rol === "administrador");
  const visitas = atencion.visitas_tecnicas ?? [];
  const estado = atencion.vendedor_id
    ? `En atención por ${atencion.vendedor_nombre}${mio ? " (vos)" : ""}`
    : visitas.length
      ? "Sin vendedor comercial"
      : "Disponible para contactar";
  async function abrirAsignacion() {
    ocupar(true);
    fallar("");
    mostrarVendedores([]);
    try {
      const equipo = await gestion.equipo();
      const activos = equipo.filter((p) => p.rol === "vendedor");
      mostrarVendedores(activos.sort((a, b) => a.nombre.localeCompare(b.nombre, "es")));
      if (!activos.length) fallar("No hay vendedores activos para asignar.");
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
    }
  }
  async function asignar(e) {
    e.preventDefault();
    const vendedor = new FormData(e.currentTarget).get("vendedor");
    ocupar(true);
    fallar("");
    try {
      await gestion.asignarProspecto({
        registro: atencion.registro_id,
        version: atencion.version,
        vendedor,
      });
      mostrarVendedores(null);
      actualizada();
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
    }
  }
  async function cambiar(liberar) {
    ocupar(true);
    fallar("");
    try {
      await gestion.tomarProspecto({
        registro: atencion.registro_id,
        version: atencion.version,
        liberar,
      });
      if (liberar) modal.current?.close();
      actualizada();
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
    }
  }
  return (
    <div className="atencion-prospecto">
      {puedeLiberar ? (
        <button
          type="button"
          className="btn btn-link p-0 small text-start atencion-enlace"
          aria-haspopup="dialog"
          onClick={() => {
            fallar("");
            modal.current.showModal();
          }}
        >
          {estado}
        </button>
      ) : (
        <p className="mb-0 small">{estado}</p>
      )}
      {visitas.length > 0 && (
        <small className="w-100">
          {visitas.length === 1 && visitas[0] === atencion.vendedor_nombre
            ? "Visita técnica asignada"
            : `Visita técnica a cargo de ${visitas.join(", ")}`}
        </small>
      )}
      {!atencion.vendedor_id && perfil.rol === "administrador" && nombreProspecto && (
        <AccionListado
          texto="Asignar"
          etiqueta={`Asignar vendedor a ${nombreProspecto}`}
          aria-haspopup="dialog"
          className="btn-outline-primary"
          disabled={ocupado}
          onClick={abrirAsignacion}
        />
      )}
      {vendedores && (
        <Modal
          titulo="Asignar vendedor"
          ocupado={ocupado}
          error={error}
          cerrar={() => { mostrarVendedores(null); fallar(""); }}
        >
          <form onSubmit={asignar}>
            <p>El vendedor recibirá un aviso para contactar a <strong>{nombreProspecto}</strong>.</p>
            {visitas.length > 0 && <p>Las visitas técnicas conservarán su responsable.</p>}
            <label className="w-100">
              Vendedor responsable
              <select name="vendedor" className="form-select" required disabled={ocupado}>
                <option value="">{ocupado && !vendedores.length ? "Cargando…" : "Seleccioná un vendedor"}</option>
                {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
              </select>
            </label>
            <div className="acciones-registro pie-acciones">
              <button className="btn btn-primary" disabled={ocupado || !vendedores.length}>Asignar</button>
              <button type="button" className="btn btn-outline-secondary" disabled={ocupado}
                onClick={() => { mostrarVendedores(null); fallar(""); }}>Cancelar</button>
            </div>
          </form>
        </Modal>
      )}
      {!atencion.vendedor_id && perfil.rol === "vendedor" && (
        <AccionListado
          texto="Tomar"
          etiqueta="Tomar prospecto"
          className="btn-primary"
          disabled={ocupado}
          onClick={() => cambiar(false)}
        />
      )}
      {puedeLiberar && (
        <dialog
          ref={modal}
          aria-labelledby={tituloId}
          className="border rounded p-4"
          style={{
            maxWidth: "min(480px, 95vw)",
            maxHeight: "80vh",
            overflowY: "auto",
          }}
          onCancel={(e) => {
            if (ocupado) e.preventDefault();
          }}
        >
          <h2 id={tituloId} className="h5">
            Atención del prospecto
          </h2>
          <p>{estado}</p>
          <p>
            Al liberarlo, quedará disponible para que otro vendedor lo tome.
            {visitas.length > 0 && " Las visitas técnicas conservarán su responsable."}
          </p>
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          <div className="acciones-registro pie-acciones">
            <AccionListado
              etiqueta="Cancelar"
              className="btn-outline-secondary"
              disabled={ocupado}
              onClick={() => modal.current.close()}
            />
            <AccionListado
              texto={ocupado ? "Liberando…" : "Liberar"}
              etiqueta={ocupado ? "Liberando…" : "Liberar prospecto"}
              className="btn-primary"
              disabled={ocupado}
              onClick={() => cambiar(true)}
            />
          </div>
        </dialog>
      )}
      {error && !puedeLiberar && !vendedores && (
        <p role="alert" className="text-danger mt-2">
          {error}
        </p>
      )}
    </div>
  );
}
