import { useId, useRef, useState } from "react";
import { AccionListado } from "../../../shared/ui/AccionListado.jsx";
import { Modal } from "../../../shared/ui/Modal.jsx";
import { RegistrarContacto } from "./RegistrarContacto.jsx";
import { esResponsableComercial } from "../domain/circuito.js";
export function AtencionProspecto({
  atencion,
  compacta = false,
  ultimaVisita,
  perfil,
  gestion,
  actualizada,
  nombreProspecto,
}) {
  const [vendedores, mostrarVendedores] = useState(null);
  const [ocupado, ocupar] = useState(false);
  const [error, fallar] = useState("");
  const modal = useRef(null);
  const tituloId = useId();
  const [previa, prever] = useState(null);
  const [contacto, registrar] = useState(false);
  if (!atencion) return null;
  const mio = atencion.vendedor_id === perfil.id;
  const puedeLiberar =
    atencion.vendedor_id && (mio || perfil.rol === "administrador");
  const visitas = atencion.visitas_tecnicas ?? [];
  const estado = atencion.vendedor_id
    ? `En atención por ${atencion.vendedor_nombre}${mio ? " (vos)" : ""}`
    : visitas.length
      ? "Sin responsable comercial"
      : "Disponible para contactar";
  async function abrirAsignacion() {
    ocupar(true);
    fallar("");
    mostrarVendedores([]);
    try {
      prever(null);
      const [equipo, resumen] = await Promise.all([
        gestion.equipo(),
        atencion.vendedor_id ? gestion.traspaso(atencion) : null,
      ]);
      prever(resumen);
      const activos = equipo.filter(
        (p) => esResponsableComercial(p) && p.id !== atencion.vendedor_id,
      );
      mostrarVendedores(
        activos.sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
      );
      if (!activos.length) fallar("No hay responsables activos disponibles.");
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
      if (atencion.vendedor_id)
        await gestion.traspaso(
          atencion,
          vendedor,
          e.target.elements.motivo.value,
          previa,
        );
      else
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
    <div className={"atencion-prospecto" + (compacta ? " atencion-breve" : "")} data-asignado={!!atencion.vendedor_id}>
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
          {compacta ? atencion.vendedor_nombre + (mio ? " (vos)" : "") : estado}
        </button>
      ) : (
        <p className="mb-0 small">{compacta ? atencion.vendedor_id ? atencion.vendedor_nombre : visitas.length ? "Sin responsable" : "Disponible" : estado}</p>
      )}
      {ultimaVisita?.responsable_ultima_visita && (
        <small className="w-100">
          {ultimaVisita.responsable_ultima_visita_id === atencion.vendedor_id
            ? "Realizó la última visita"
            : `Última visita por ${ultimaVisita.responsable_ultima_visita}`}
        </small>
      )}
      {visitas.length > 0 && (
        <small className="w-100">
          {visitas.length === 1 && visitas[0] === atencion.vendedor_nombre
            ? "Visita técnica asignada"
            : `Visita técnica a cargo de ${visitas.join(", ")}`}
        </small>
      )}
      {!atencion.vendedor_id &&
        perfil.rol === "administrador" &&
        nombreProspecto && (
          <AccionListado
            texto="Asignar"
            etiqueta={`Asignar responsable a ${nombreProspecto}`}
            aria-haspopup="dialog"
            className="btn-outline-primary"
            disabled={ocupado}
            onClick={abrirAsignacion}
          />
        )}
      {!compacta && nombreProspecto &&
        atencion.vendedor_id &&
        (mio || perfil.rol === "administrador") && (
          <button
            type="button"
            className="btn btn-link btn-sm p-0"
            onClick={() => registrar(true)}
          >
            Registrar contacto
          </button>
        )}
      {contacto && (
        <RegistrarContacto
          gestion={gestion}
          atencion={atencion}
          nombre={nombreProspecto}
          cerrar={() => registrar(false)}
          listo={() => {
            registrar(false);
            actualizada();
          }}
        />
      )}
      {vendedores && (
        <Modal
          titulo={
            atencion.vendedor_id ? "Cambiar responsable" : "Asignar responsable"
          }
          ocupado={ocupado}
          error={error}
          cerrar={() => {
            mostrarVendedores(null);
            fallar("");
          }}
        >
          <form onSubmit={asignar}>
            <p>
              La persona asignada recibirá un aviso para contactar a{" "}
              <strong>{nombreProspecto}</strong>.
            </p>
            {visitas.length > 0 && (
              <p>Las visitas técnicas conservarán su responsable.</p>
            )}
            {previa && (
              <>
                <p>
                  Responsable actual · {atencion.vendedor_nombre}. Se conservan
                  la autoría, el historial y la recuperación.
                </p>
                {previa.conflicto ? (
                  <p role="alert">
                    Hay varias negociaciones, una actividad en curso o
                    responsables distintos. Revisá esos casos antes del
                    traspaso.
                  </p>
                ) : (
                  <p>
                    Se transfieren la atención, las negociaciones comerciales
                    indicadas y las actividades comerciales programadas.
                  </p>
                )}
                <ul>
                  {previa.casos.map((c) => (
                    <li key={c.id}>{c.nombre}</li>
                  ))}
                  {previa.actividades.map((t) => (
                    <li key={t.id}>
                      {t.titulo}
                      {t.tipo === "visita_tecnica" && " · Sin cambios"}
                    </li>
                  ))}
                </ul>
                <label className="w-100">
                  Motivo del cambio
                  <input
                    className="form-control"
                    name="motivo"
                    required
                    minLength={5}
                    maxLength={500}
                  />
                </label>
              </>
            )}
            <label className="w-100">
              Responsable comercial
              <select
                name="vendedor"
                className="form-select"
                required
                disabled={ocupado}
              >
                <option value="">
                  {ocupado && !vendedores.length
                    ? "Cargando…"
                    : "Seleccioná un responsable"}
                </option>
                {vendedores.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nombre} · {v.rol === "administrador" ? "Administrador" : "Vendedor"}
                  </option>
                ))}
              </select>
            </label>
            <div className="acciones-registro pie-acciones">
              <button
                className="btn btn-primary"
                disabled={ocupado || !vendedores.length || previa?.conflicto}
              >
                {previa ? "Confirmar cambio" : "Asignar"}
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary"
                disabled={ocupado}
                onClick={() => {
                  mostrarVendedores(null);
                  fallar("");
                }}
              >
                Cancelar
              </button>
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
            {visitas.length > 0 &&
              " Las visitas técnicas conservarán su responsable."}
          </p>
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          <div className="acciones-registro pie-acciones">
            {perfil.rol === "administrador" && (
              <button
                type="button"
                className="btn btn-outline-primary"
                disabled={ocupado}
                onClick={() => {
                  modal.current.close();
                  abrirAsignacion();
                }}
              >
                Cambiar responsable
              </button>
            )}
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
