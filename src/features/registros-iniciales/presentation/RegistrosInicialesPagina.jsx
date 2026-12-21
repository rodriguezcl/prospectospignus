import { Modal } from "../../../shared/ui/Modal.jsx";
import { AccionListado } from "../../../shared/ui/AccionListado.jsx";
import {
  CampoUbicacionComercial,
  FiltroUbicacionComercial,
} from "../../../shared/ui/UbicacionComercial.jsx";
import { nombreUbicacionComercial } from "../../../shared/domain/ubicacionComercial.js";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { EncabezadoPagina } from "../../../shared/ui/contenido/EncabezadoPagina.jsx";
import { camposRegistro } from "../domain/registro.js";
import { IconoAccion } from "../../../shared/ui/IconoAccion.jsx";
import { VisitaInicial } from "./VisitaInicial.jsx";
import { VisitaTecnica } from "./VisitaTecnica.jsx";

const fecha = (valor) =>
  new Intl.DateTimeFormat("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Argentina/Cordoba",
  }).format(new Date(valor));
export function RegistrosInicialesPagina({
  gestion,
  perfil,
  renderContinuacion,
}) {
  const [parametros, cambiarParametros] = useSearchParams();
  const seleccionado = parametros.get("registro");
  const nuevo = parametros.get("nuevo") === "1";
  const administrador = perfil?.rol === "administrador";
  const [catalogos, cambiarCatalogos] = useState({
    origenes: [],
    perfiles: [],
  });
  const [lista, cambiarLista] = useState({ registros: [], total: 0 });
  const [filtros, cambiarFiltros] = useState({
    pagina: 0,
    busqueda: "",
    origen: "",
    autor: "",
    ubicacion_comercial: "",
  });
  const [detalle, cambiarDetalle] = useState(null);
  const [eventos, cambiarEventos] = useState([]);
  const [revision, actualizar] = useState(0);
  const [cargando, cambiarCargando] = useState(true);
  const [guardando, cambiarGuardando] = useState(false);
  const [error, cambiarError] = useState("");
  const [aviso, cambiarAviso] = useState("");
  const [programarVisita, cambiarProgramarVisita] = useState(false);
  const [visitaGuardada, cambiarVisitaGuardada] = useState(null);
  const [paraVisita, elegirParaVisita] = useState(null);
  const [baja, cambiarBaja] = useState(null);
  const [errorBaja, cambiarErrorBaja] = useState("");
  const modalBaja = useRef(null);
  useEffect(() => {
    if (baja) modalBaja.current?.showModal();
  }, [baja]);
  function solicitarBaja(registro) {
    cambiarErrorBaja("");
    cambiarBaja(registro);
  }
  async function eliminar(evento) {
    evento.preventDefault();
    if (guardia.current) return;
    guardia.current = true;
    cambiarGuardando(true);
    cambiarErrorBaja("");
    const motivo = new FormData(evento.currentTarget).get("motivo").trim();
    try {
      await gestion.eliminar(baja.id, baja.version, motivo);
      cambiarBaja(null);
      cambiarVisitaGuardada(null);
      cambiarAviso(
        "Prospecto eliminado del listado. Se conservó el historial de la operación.",
      );
      cambiarParametros({});
      cambiarFiltros((f) => ({ ...f, pagina: 0 }));
      actualizar((v) => v + 1);
    } catch (fallo) {
      cambiarErrorBaja(fallo.message);
    } finally {
      guardia.current = false;
      cambiarGuardando(false);
    }
  }
  const [modificado, marcarModificado] = useState(false);
  const guardia = useRef(false);
  const turno = useRef(0);
  const nombrePerfil = (id) =>
    catalogos.perfiles.find((p) => p.id === id)?.nombre ||
    (id ? "Otro integrante" : "Sin asignar");

  useEffect(() => {
    const actual = ++turno.current;
    cambiarCargando(true);
    cambiarError("");
    cambiarDetalle(null);
    cambiarProgramarVisita(false);
    marcarModificado(false);
    cambiarEventos([]);
    if (!gestion || !perfil) {
      cambiarError("No hay una sesión configurada.");
      cambiarCargando(false);
      return;
    }
    async function cargar() {
      try {
        const [catalogo, resultado, listado] = await Promise.all([
          gestion.catalogos(),
          seleccionado
            ? Promise.all([
                gestion.obtener(seleccionado),
                gestion.historial(seleccionado),
              ])
            : Promise.resolve(null),
          gestion.listar(filtros),
        ]);
        if (actual !== turno.current) return;
        cambiarCatalogos(catalogo);
        if (seleccionado) {
          cambiarDetalle(resultado[0]);
          cambiarEventos(resultado[1]);
        } else if (nuevo)
          cambiarDetalle({
            id: crypto.randomUUID(),
            version: 0,
            nombre: "",
            telefono: "",
            correo: "",
            ubicacion: "",
            observaciones: "",
            origen: "",
          });
        cambiarLista(listado);
      } catch (fallo) {
        if (actual === turno.current) cambiarError(fallo.message);
      } finally {
        if (actual === turno.current) cambiarCargando(false);
      }
    }
    void cargar();
    return () => {
      ++turno.current;
    };
  }, [
    gestion,
    perfil?.id,
    administrador,
    seleccionado,
    nuevo,
    filtros,
    revision,
  ]);

  async function guardar(evento) {
    evento.preventDefault();
    if (guardia.current) return;
    guardia.current = true;
    cambiarGuardando(true);
    cambiarError("");
    cambiarAviso("");
    cambiarVisitaGuardada(null);
    const actual = turno.current;
    const entrada = Object.fromEntries(new FormData(evento.currentTarget));
    entrada.origen = detalle.origen || entrada.origen;
    try {
      const conVisita =
        !detalle.version && perfil.rol === "vendedor" && programarVisita;
      const resultado = conVisita
        ? await gestion.guardarConVisita(detalle.id, entrada)
        : await gestion.guardar(detalle.id, detalle.version, entrada);
      if (actual !== turno.current) return;
      cambiarVisitaGuardada(resultado.visita_id || null);
      cambiarAviso(
        conVisita
          ? "Prospecto guardado y visita agendada. El contacto quedó reservado para vos."
          : detalle.version
            ? "Cambios guardados."
            : "Prospecto guardado. Ya está disponible en Cotizaciones; podés cotizar ahora o continuar después.",
      );
      marcarModificado(false);
      cambiarParametros({});
      actualizar((v) => v + 1);
    } catch (fallo) {
      if (actual === turno.current) cambiarError(fallo.message);
    } finally {
      guardia.current = false;
      cambiarGuardando(false);
    }
  }
  function filtrar(evento) {
    evento.preventDefault();
    cambiarFiltros({
      ...filtros,
      ...Object.fromEntries(new FormData(evento.currentTarget)),
      pagina: 0,
    });
  }
  return (
    <>
      <EncabezadoPagina
        titulo="Prospectos"
        descripcion="Base compartida: todos pueden consultar y editar. La autoría de cada carga se conserva."
      />
      {administrador && paraVisita && (
        <VisitaTecnica
          registro={paraVisita}
          gestion={gestion}
          cerrar={() => elegirParaVisita(null)}
          confirmar={(id, responsable) => {
            cambiarVisitaGuardada(id);
            cambiarAviso(`Visita técnica de ${paraVisita.nombre} agendada a cargo de ${responsable}.`);
            elegirParaVisita(null);
            actualizar((v) => v + 1);
          }}
        />
      )}
      {baja && (
        <dialog
          ref={modalBaja}
          className="border-0 rounded shadow p-4"
          style={{ width: "min(36rem, calc(100% - 2rem))" }}
          aria-labelledby="eliminar-prospecto-titulo"
          onCancel={(e) => {
            e.preventDefault();
            if (!guardando) cambiarBaja(null);
          }}
        >
          <h2 id="eliminar-prospecto-titulo" className="h5">
            Eliminar prospecto: {baja.nombre}
          </h2>
          <p>
            Se retirará de Prospectos y de la bandeja de Cotizaciones. Se
            anularán sus negociaciones abiertas y se cancelarán sus visitas y
            tareas pendientes. Las ventas y los casos ya cerrados conservarán su
            resultado. Se mantienen la autoría, las propuestas y el historial.
          </p>
          <form onSubmit={eliminar}>
            <label htmlFor="motivo-baja-prospecto" className="form-label">
              Motivo de eliminación
            </label>
            <textarea
              id="motivo-baja-prospecto"
              name="motivo"
              className="form-control mb-3"
              required
              minLength={5}
              maxLength={500}
              disabled={guardando}
            />
            {errorBaja && (
              <p role="alert" className="alert alert-danger">
                {errorBaja}
              </p>
            )}
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-outline-secondary"
                autoFocus
                disabled={guardando}
                onClick={() => cambiarBaja(null)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-danger"
                disabled={guardando}
              >
                {guardando ? "Eliminando…" : "Confirmar eliminación"}
              </button>
            </div>
          </form>
        </dialog>
      )}
      {error && !nuevo && !seleccionado && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}
      {aviso && (
        <div className="alert alert-success" role="status">
          {aviso}
          {visitaGuardada && (
            <Link
              className="alert-link d-inline-block ms-2"
              to={`/agenda?id=${visitaGuardada}`}
            >
              Ver visita en Agenda
            </Link>
          )}
        </div>
      )}
      <div className="d-flex flex-wrap gap-2 mb-3">
        <button
          className="btn btn-primary"
          onClick={() => {
            cambiarAviso("");
            cambiarParametros({ nuevo: "1" });
          }}
        >
          Nuevo prospecto
        </button>
        <button
          className="btn btn-outline-secondary"
          disabled={guardando || cargando}
          onClick={() => actualizar((v) => v + 1)}
        >
          Recargar
        </button>
      </div>
      {cargando && !seleccionado && !nuevo && (
        <p role="status">Cargando prospectos…</p>
      )}
      {(seleccionado || nuevo) && (
        <Modal
          titulo={nuevo ? "Nuevo prospecto" : "Editar prospecto"}
          cerrar={() => cambiarParametros({})}
          ocupado={guardando}
          error={error}
        >
          {cargando ? (
            <p role="status">Cargando prospecto…</p>
          ) : (
            detalle && (
              <>
                <section className="card">
                  <div className="card-body">
                    {detalle.lote_demostracion && (
                      <p className="alert alert-warning">
                        DEMO · Persona y teléfono ficticios. No contactar. La
                        dirección es una referencia pública, no un domicilio
                        personal.
                      </p>
                    )}
                    {!!detalle.version && (
                      <p>
                        Cargado por {nombrePerfil(detalle.creado_por)} ·{" "}
                        {fecha(detalle.creado_en)} · Versión {detalle.version}
                      </p>
                    )}
                    <form
                      key={`${detalle.id}-${detalle.version}-${revision}`}
                      onSubmit={guardar}
                      onChange={() => marcarModificado(true)}
                      aria-busy={guardando}
                    >
                      <fieldset
                        disabled={guardando || !!detalle.lote_demostracion}
                      >
                        <div className="row g-3">
                          {camposRegistro.map((campo) => (
                            <div
                              className={
                                campo.nombre === "observaciones"
                                  ? "col-12"
                                  : "col-md-6"
                              }
                              key={campo.nombre}
                            >
                              <label
                                className="form-label"
                                htmlFor={`registro-${campo.nombre}`}
                              >
                                {campo.etiqueta}
                                {campo.requerido ? " *" : ""}
                              </label>
                              {campo.nombre === "observaciones" ? (
                                <textarea
                                  id={`registro-${campo.nombre}`}
                                  name={campo.nombre}
                                  className="form-control"
                                  rows={3}
                                  maxLength={campo.limite}
                                  defaultValue={detalle[campo.nombre]}
                                />
                              ) : (
                                <input
                                  id={`registro-${campo.nombre}`}
                                  name={campo.nombre}
                                  type={campo.tipo || "text"}
                                  onBlur={
                                    campo.nombre === "nombre"
                                      ? (e) => {
                                          e.target.value = e.target.value
                                            .trim()
                                            .toUpperCase();
                                        }
                                      : undefined
                                  }
                                  className="form-control"
                                  required={campo.requerido}
                                  minLength={campo.requerido ? 2 : undefined}
                                  maxLength={campo.limite}
                                  defaultValue={detalle[campo.nombre]}
                                />
                              )}
                            </div>
                          ))}
                          <div className="col-md-6">
                            <CampoUbicacionComercial
                              valor={detalle.ubicacion_comercial}
                            />
                          </div>
                          <div className="col-md-6">
                            <label
                              className="form-label"
                              htmlFor="registro-origen"
                            >
                              Origen *
                            </label>
                            <select
                              id="registro-origen"
                              name="origen"
                              className="form-select"
                              required
                              disabled={!!detalle.version}
                              defaultValue={detalle.origen}
                            >
                              <option value="">Seleccionar origen</option>
                              {catalogos.origenes
                                .filter(
                                  (o) =>
                                    o.activo || o.codigo === detalle.origen,
                                )
                                .map((o) => (
                                  <option key={o.codigo} value={o.codigo}>
                                    {o.nombre}
                                  </option>
                                ))}
                            </select>
                            <small>
                              El origen se conserva después del alta.
                            </small>
                          </div>
                        </div>
                        {!detalle.version && perfil.rol === "vendedor" && (
                          <VisitaInicial
                            programar={programarVisita}
                            cambiar={cambiarProgramarVisita}
                          />
                        )}
                        <div className="acciones-registro pie-acciones">
                          <button className="btn btn-primary" type="submit">
                            {guardando
                              ? "Guardando…"
                              : detalle.version
                                ? "Actualizar prospecto"
                                : programarVisita
                                  ? "Guardar prospecto y agendar visita"
                                  : "Guardar prospecto"}
                          </button>
                          {administrador &&
                            !!detalle.version &&
                            !detalle.lote_demostracion && (
                              <button
                                type="button"
                                className="btn btn-danger"
                                disabled={guardando || modificado}
                                title={
                                  modificado
                                    ? "Guardá los cambios antes de eliminar"
                                    : "Eliminar " + detalle.nombre
                                }
                                onClick={() => solicitarBaja(detalle)}
                              >
                                <IconoAccion texto="Eliminar" /> Eliminar
                                prospecto
                              </button>
                            )}
                        </div>
                      </fieldset>
                    </form>
                  </div>
                </section>
                {!!detalle.version && (
                  <section className="card">
                    <div className="card-body">
                      <details className="detalle-secundario">
                        <summary>Historial (últimos 50 eventos)</summary>
                        <ul className="list-unstyled">
                          {eventos.map((e) => (
                            <li className="border-bottom py-2" key={e.id}>
                              <strong>
                                {e.tipo === "registro_creado"
                                  ? "Prospecto creado"
                                  : "Prospecto actualizado"}
                              </strong>{" "}
                              · {fecha(e.ocurrido_en)} ·{" "}
                              {nombrePerfil(e.actor_id)}
                              {e.motivo && (
                                <p className="mb-1">Motivo: {e.motivo}</p>
                              )}
                              <details>
                                <summary>Ver cambios</summary>
                                <ul>
                                  {[
                                    ...camposRegistro.map((c) => c.nombre),
                                    "ubicacion_comercial",
                                    "origen",
                                    "responsable_id",
                                  ]
                                    .filter(
                                      (c) =>
                                        !e.anterior ||
                                        e.anterior[c] !== e.nuevo[c],
                                    )
                                    .map((c) => (
                                      <li key={c}>
                                        {camposRegistro.find(
                                          (x) => x.nombre === c,
                                        )?.etiqueta ||
                                          (c === "ubicacion_comercial"
                                            ? "Ubicación del prospecto"
                                            : c === "origen"
                                              ? "Origen"
                                              : "Responsable")}
                                        :{" "}
                                        {e.anterior && (
                                          <>
                                            {c === "responsable_id"
                                              ? nombrePerfil(e.anterior[c])
                                              : c === "ubicacion_comercial"
                                                ? nombreUbicacionComercial(
                                                    e.anterior[c],
                                                  )
                                                : e.anterior[c] || "—"}{" "}
                                            →{" "}
                                          </>
                                        )}
                                        {c === "responsable_id"
                                          ? nombrePerfil(e.nuevo[c])
                                          : c === "ubicacion_comercial"
                                            ? nombreUbicacionComercial(
                                                e.nuevo[c],
                                              )
                                            : e.nuevo[c] || "—"}
                                      </li>
                                    ))}
                                </ul>
                              </details>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </div>
                  </section>
                )}
              </>
            )
          )}
        </Modal>
      )}
      {(!error || seleccionado || nuevo) && (
        <section className="card">
          <div className="card-body">
            <FiltroUbicacionComercial
              valor={filtros.ubicacion_comercial}
              cambiar={(valor) =>
                cambiarFiltros((f) => ({
                  ...f,
                  ubicacion_comercial: valor,
                  pagina: 0,
                }))
              }
            />
            <form className="row g-2 mb-3" onSubmit={filtrar}>
              <div className="col-md-4">
                <label htmlFor="buscar-registros" className="form-label">
                  Buscar por nombre
                </label>
                <input
                  id="buscar-registros"
                  name="busqueda"
                  className="form-control"
                  maxLength={150}
                  defaultValue={filtros.busqueda}
                />
              </div>
              <div className="col-md-3">
                <label htmlFor="filtrar-origen" className="form-label">
                  Origen
                </label>
                <select
                  id="filtrar-origen"
                  name="origen"
                  className="form-select"
                  defaultValue={filtros.origen}
                >
                  <option value="">Todos</option>
                  {catalogos.origenes.map((o) => (
                    <option key={o.codigo} value={o.codigo}>
                      {o.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-md-3">
                <label htmlFor="filtrar-autor" className="form-label">
                  Cargado por
                </label>
                <select
                  id="filtrar-autor"
                  name="autor"
                  className="form-select"
                  defaultValue={filtros.autor}
                >
                  <option value="">Todos</option>
                  {catalogos.perfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-md-2 align-self-end">
                <button className="btn btn-outline-primary" type="submit">
                  Filtrar
                </button>
              </div>
            </form>
            <p role="status">{lista.total} prospectos</p>
            {!lista.registros.length ? (
              <p>No hay registros con estos filtros. Podés crear uno nuevo.</p>
            ) : (
              <div className="table-responsive">
                <table className="table tabla-adaptable tabla-prospectos">
                  <caption>
                    Ordenados del más reciente al más antiguo. Fechas de
                    Argentina.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Prospecto</th>
                      <th scope="col">Ubicación</th>
                      <th scope="col">Atención</th>
                      <th scope="col">Gestión comercial</th>
                      {administrador && <th scope="col">Visita técnica</th>}
                      <th scope="col">Contacto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.registros.map((r) => (
                      <tr key={`${r.id}-${revision}`}>
                        <td data-label="Prospecto">
                          <strong>{r.nombre}</strong>{" "}
                          {r.lote_demostracion && (
                            <span className="badge bg-warning text-dark">
                              DEMO
                            </span>
                          )}
                          <small className="d-block mt-1">
                            {r.telefono || "Sin teléfono"}
                          </small>
                        </td>
                        <td data-label="Ubicación">
                          {nombreUbicacionComercial(r.ubicacion_comercial)}
                        </td>
                        {renderContinuacion?.(r, ({ atencion, acciones }) => (
                          <>
                            <td data-label="Atención">{atencion}</td>
                            <td data-label="Gestión comercial">{acciones}</td>
                          </>
                        )) || (
                          <>
                            <td data-label="Atención">—</td>
                            <td data-label="Gestión comercial">—</td>
                          </>
                        )}
                        {administrador && (
                          <td data-label="Visita técnica" className="celda-acciones">
                            {!r.lote_demostracion && (
                              <AccionListado
                                texto="Agendar"
                                etiqueta={`Agendar visita técnica para ${r.nombre}`}
                                aria-haspopup="dialog"
                                disabled={guardando}
                                onClick={() => {
                                  cambiarAviso("");
                                  elegirParaVisita(r);
                                }}
                              />
                            )}
                          </td>
                        )}
                        <td data-label="Contacto" className="celda-acciones">
                          <div className="acciones-registro acciones-contacto">
                            <AccionListado
                              texto="Editar"
                              etiqueta={`Editar ${r.nombre}`}
                              onClick={() => {
                                cambiarAviso("");
                                cambiarParametros({ registro: r.id });
                              }}
                            />
                            {administrador && !r.lote_demostracion && (
                              <AccionListado
                                texto="Eliminar"
                                className="btn-outline-danger"
                                disabled={guardando}
                                etiqueta={`Eliminar ${r.nombre}`}
                                onClick={() => solicitarBaja(r)}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <nav
              aria-label="Páginas de registros"
              className="d-flex flex-wrap gap-2 align-items-center"
            >
              <button
                className="btn btn-outline-secondary btn-sm"
                disabled={filtros.pagina === 0}
                onClick={() =>
                  cambiarFiltros((f) => ({ ...f, pagina: f.pagina - 1 }))
                }
              >
                Anterior
              </button>
              <span>Página {filtros.pagina + 1}</span>
              <button
                className="btn btn-outline-secondary btn-sm"
                disabled={(filtros.pagina + 1) * 20 >= lista.total}
                onClick={() =>
                  cambiarFiltros((f) => ({ ...f, pagina: f.pagina + 1 }))
                }
              >
                Siguiente
              </button>
            </nav>
          </div>
        </section>
      )}
    </>
  );
}
