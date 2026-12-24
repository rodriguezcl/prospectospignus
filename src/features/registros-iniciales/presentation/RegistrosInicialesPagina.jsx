import { PanelContextual } from "../../../shared/ui/PanelContextual.jsx";
import { Modal } from "../../../shared/ui/Modal.jsx";
import { FiltrosListado } from "../../../shared/ui/FiltrosListado.jsx";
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

const adicionales = { origenes: [], desde: "", hasta: "", autor: "", atendido: "", situacion: "", visita: "", responsableVisita: "" };
const sinFiltros = { pagina: 0, busqueda: "", ubicacion_comercial: "", ...adicionales };

const estadosVisita = {
  sin_visita: "Sin agendar",
  programada: "Programada",
  en_curso: "En curso",
  realizada: "Realizada",
  vendida: "Vendida",
  no_vendida: "No vendida",
  sin_resultado: "Sin resultado registrado",
  cancelada: "Cancelada",
};
const resultadosVisita = ["vendida", "no_vendida", "sin_resultado"];
const etiquetaVisita = estado =>
  (resultadosVisita.includes(estado) ? "Última realizada · " : "") + estadosVisita[estado];

function ResumenVisita({ estados }) {
  if (!estados) return <span title="Seguimiento disponible en tus propias cargas">—</span>;
  const pendiente = estados.filter(e => e === "programada" || e === "en_curso");
  const resultado = estados.find(e => resultadosVisita.includes(e));
  return <div className="small">
    {pendiente.length > 0 && <div>{pendiente.map(e => estadosVisita[e]).join(" · ")}</div>}
    {resultado ? (
      <div className={resultado === "vendida" ? "text-success-emphasis fw-semibold" : ""}>
        {pendiente.length ? "Última realizada" : "Realizada"} · {estadosVisita[resultado]}
      </div>
    ) : !pendiente.length && estadosVisita[estados[0]]}
  </div>;
}

function FiltroOrigen({ opciones, valor, aplicar }) {
  const [seleccion, elegir] = useState(null);
  const nombres = opciones.filter((o) => valor.includes(o.codigo)).map((o) => o.nombre);
  return (
    <div>
      <label htmlFor="filtrar-origen" className="form-label">Origen</label>
      <button type="button" id="filtrar-origen" className="form-select text-start text-truncate"
        aria-haspopup="dialog" onClick={() => elegir(valor)}>
        {nombres.length > 1 ? nombres.length + " orígenes" : nombres[0] || "Todos"}
      </button>
      {seleccion && (
        <Modal titulo="Filtrar por origen" cerrar={() => elegir(null)}>
          <p>Elegí uno o varios orígenes. Sin selección se muestran todos.</p>
          <div className="row g-2">
            {opciones.map(({ codigo, nombre }) => (
              <label key={codigo} className="col-sm-6 d-flex gap-2 align-items-center py-2">
                <input type="checkbox" name="origen" className="form-check-input m-0 flex-shrink-0"
                  value={codigo} checked={seleccion.includes(codigo)}
                  onChange={e => elegir(e.target.checked ? [...seleccion, codigo] : seleccion.filter(v => v !== codigo))} />
                {nombre}
              </label>
            ))}
          </div>
          <div className="acciones-registro pie-acciones">
            <button type="button" className="btn btn-primary" onClick={() => {
              aplicar(seleccion);
              elegir(null);
            }}>Aplicar</button>
            <button type="button" className="btn btn-outline-secondary" disabled={!seleccion.length}
              onClick={() => elegir([])}>Quitar selección</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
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
  const vendedor = perfil?.rol === "vendedor";
  const tituloVisita = vendedor ? "Mis visitas" : administrador ? "Visitas" : "Visitas de mis cargas";
  const contacto = parametros.get("contacto");
  const agendar = administrador && parametros.get("agendar") === "1";
  const retorno = { ...(contacto && { contacto }), ...(agendar && { agendar: "1" }) };
  const [catalogos, cambiarCatalogos] = useState({
    origenes: [],
    perfiles: [],
  });
  const [lista, cambiarLista] = useState({ registros: [], total: 0 });
  const [filtros, cambiarFiltros] = useState(sinFiltros);
  const [texto, escribir] = useState("");
  const intervaloInvalido = !contacto && filtros.desde && filtros.hasta && filtros.desde > filtros.hasta;
  const filtrar = (cambios) => cambiarFiltros(f => ({ ...f, ...cambios, pagina: 0 }));
  useEffect(() => {
    if (texto === filtros.busqueda) return;
    const espera = setTimeout(() => cambiarFiltros((f) => ({ ...f, pagina: 0, busqueda: texto })), 300);
    return () => clearTimeout(espera);
  }, [texto, filtros.busqueda]);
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
          contacto
            ? gestion.obtener(contacto).then((r) => ({ registros: [r], total: 1 }))
              : intervaloInvalido ? { registros: [], total: 0 } : gestion.listar(filtros),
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
    contacto,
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
            : perfil.rol==="vendedor" ? "Prospecto guardado a tu cargo. Podés agendar una visita o preparar una cotización." : perfil.rol === "agente" ? "Prospecto guardado. Quedó disponible para los vendedores activos con un aviso en la campana." : "Prospecto guardado.",
      );
      marcarModificado(false);
      cambiarParametros(detalle.version ? retorno : { ...retorno, contacto: detalle.id }, { replace: true });
      actualizar((v) => v + 1);
    } catch (fallo) {
      if (actual === turno.current) cambiarError(fallo.message);
    } finally {
      guardia.current = false;
      cambiarGuardando(false);
    }
  }
  function limpiar() {
    escribir("");
    cambiarFiltros(sinFiltros);
    cambiarAviso("");
    if (contacto) cambiarParametros(agendar ? { agendar: "1" } : {});
  }
  function celdas(r, { atencion, acciones, visita } = {}) {
    const tecnica = administrador && !r.lote_demostracion && (
                              <AccionListado
                                texto={agendar ? "Agendar" : "Agendar visita técnica"}
                                className={agendar ? "btn-primary" : "btn-outline-primary"}
                                etiqueta={`Agendar visita técnica para ${r.nombre}`}
                                aria-haspopup="dialog"
                                disabled={guardando}
                                onClick={() => {
                                  cambiarAviso("");
                                  elegirParaVisita(r);
                                }}
                              />
    );
    const extras = <>
      {tecnica}
      {visita}
                            <AccionListado
                              texto="Editar prospecto"
                              etiqueta={`Editar ${r.nombre}`}
                              onClick={() => {
                                cambiarAviso("");
                                cambiarParametros({ ...retorno, registro: r.id });
                              }}
                            />
                            {administrador && !r.lote_demostracion && (
                              <AccionListado
                                texto="Eliminar prospecto"
                                className="btn-outline-danger"
                                disabled={guardando}
                                etiqueta={`Eliminar ${r.nombre}`}
                                onClick={() => solicitarBaja(r)}
                              />
                            )}
    </>;
    return <>
      <td data-label="Atención">{atencion || "—"}</td>
      <td data-label={tituloVisita} className="visitas-prospecto">
        <ResumenVisita estados={r.estados_visita} />
      </td>
      <td data-label="Acciones" className="acciones-prospecto">
        {agendar ? tecnica : acciones ? acciones(extras) : <PanelContextual acciones titulo={r.nombre}>{extras}</PanelContextual>}
      </td>
    </>;
  }
  return (
    <>
      <div className="cabecera-tarea">
        <EncabezadoPagina
          titulo={agendar ? "Agendar visita técnica" : "Prospectos"}
            descripcion={agendar ? "Elegí un prospecto para indicar el horario y el responsable."
              : vendedor ? "Tomá un prospecto disponible antes de contactarlo." : undefined}
        />
        <div className="acciones-cabecera">
          {agendar && <Link className="btn btn-outline-secondary" to="/agenda">Volver a Agenda</Link>}
          <button className="btn btn-primary" onClick={() => {
            cambiarAviso("");
            cambiarParametros({ ...retorno, nuevo: "1" });
          }}>Nuevo prospecto</button>
          <button className="btn btn-outline-secondary" disabled={guardando || cargando}
            onClick={() => actualizar((v) => v + 1)}>Actualizar</button>
        </div>
      </div>
      {contacto && <button className="btn btn-outline-primary mb-3" onClick={limpiar}>Ver todos los prospectos</button>}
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
          {visitaGuardada && (administrador || vendedor) && (
            <Link
              className="alert-link d-inline-block ms-2"
              to={`/agenda?id=${visitaGuardada}`}
            >
              Ver visita en Agenda
            </Link>
          )}
        </div>
      )}
      {cargando && !seleccionado && !nuevo && (
        <p role="status">Cargando prospectos…</p>
      )}
      {(seleccionado || nuevo) && (
        <Modal
          titulo={nuevo ? "Nuevo prospecto" : "Editar prospecto"}
          cerrar={() => cambiarParametros(retorno, { replace: true })}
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
            {!contacto && <>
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
            <FiltrosListado limpiar={() => filtrar(adicionales)}
              activos={[filtros.origenes.length, filtros.desde || filtros.hasta, filtros.autor, filtros.atendido, filtros.situacion, filtros.visita, filtros.responsableVisita].filter(Boolean).length}
              busqueda={
              <div>
                <label htmlFor="buscar-registros" className="visually-hidden">
                  Buscar por nombre
                </label>
                <input
                  id="buscar-registros"
                  placeholder="Buscar por nombre"
                  name="busqueda"
                  className="form-control"
                  maxLength={150}
                  type="search"
                  value={texto}
                  onChange={(e) => escribir(e.target.value)}
                />
              </div>
            }>
            {perfil.rol === "agente" && <label>Seguimiento de mis cargas
              <select className="form-select" value={filtros.situacion}
                onChange={e=>cambiarFiltros({...filtros, pagina:0, autor:"", situacion:e.target.value})}>
                <option value="">Todos los prospectos</option>
                <option value="pendiente">Pendientes de asignación</option>
                <option value="asignado">Con responsable comercial</option>
                <option value="visita">Con visita programada</option>
                <option value="negociacion">En negociación</option>
                <option value="venta">Vendidos</option>
              </select>
            </label>}
              <FiltroOrigen opciones={catalogos.origenes} valor={filtros.origenes}
                aplicar={origenes => filtrar({ origenes })} />
              <div>
                <label htmlFor="filtrar-autor" className="form-label">
                  Cargado por
                </label>
                <select
                  id="filtrar-autor" disabled={!!filtros.situacion}
                  name="autor"
                  className="form-select"
                  value={filtros.autor}
                  onChange={(e) => cambiarFiltros({ ...filtros, pagina: 0, autor: e.target.value })}
                >
                  <option value="">Todos</option>
                  {catalogos.perfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </div>
              {administrador&&<label>Responsable actual
                <select className="form-select" value={filtros.atendido} onChange={e=>cambiarFiltros({...filtros,pagina:0,atendido:e.target.value})}>
                 <option value="">Todos</option><option value="libres">Sin responsable</option>
                 {catalogos.perfiles.map(p=><option value={p.id} key={p.id}>{p.nombre}</option>)}
                </select></label>}
              <label>{tituloVisita}
                <select className="form-select" value={filtros.visita}
                  onChange={e => filtrar({ visita: e.target.value })}>
                  <option value="">Todos los estados</option>
                  {Object.keys(estadosVisita).map(valor =>
                    <option key={valor} value={valor}>{etiquetaVisita(valor)}</option>
                  )}
                </select>
              </label>
              {administrador && <label>Quién hizo la última visita
                <select className="form-select" value={filtros.responsableVisita}
                  onChange={e => filtrar({ responsableVisita: e.target.value })}>
                  <option value="">Todos</option>
                  {catalogos.perfiles.map(p => <option value={p.id} key={p.id}>{p.nombre}</option>)}
                </select>
              </label>}
              <fieldset className="w-100">
                <legend className="fs-6 fw-semibold mb-1">Fecha de creación del prospecto</legend>
                <div className="row g-2">
                  <label className="col-sm-6 col-xl-3">Desde
                    <input type="date" className="form-control" name="desde"
                      value={filtros.desde} max={filtros.hasta || undefined}
                      onChange={e => filtrar({ desde: e.target.value })} />
                  </label>
                  <label className="col-sm-6 col-xl-3">Hasta
                    <input type="date" className="form-control" name="hasta"
                      value={filtros.hasta} min={filtros.desde || undefined}
                      onChange={e => filtrar({ hasta: e.target.value })} />
                  </label>
                </div>
              </fieldset>
            </FiltrosListado>
            {(filtros.origenes.length > 0 || filtros.desde || filtros.hasta || filtros.visita || filtros.responsableVisita) && (
              <p className="small text-muted mb-2">
                {[
                  catalogos.origenes.filter(o => filtros.origenes.includes(o.codigo)).map(o => o.nombre).join(", "),
                  filtros.desde && "Creado desde el " + filtros.desde.split("-").reverse().join("/"),
                  filtros.hasta && "Hasta el " + filtros.hasta.split("-").reverse().join("/"),
                  filtros.visita && tituloVisita + " · " + etiquetaVisita(filtros.visita),
                  filtros.responsableVisita && "Última visita por " + (catalogos.perfiles.find(p => p.id === filtros.responsableVisita)?.nombre || "responsable seleccionado"),
                ].filter(Boolean).join(" · ")}
              </p>
            )}
            </>}
            {!cargando && !intervaloInvalido && <p role="status">{lista.total} {lista.total === 1 ? "prospecto" : "prospectos"}</p>}
            {intervaloInvalido ? <p role="alert">La fecha «Desde» debe ser anterior o igual a «Hasta».</p> : !lista.registros.length ? (
              !cargando && <p>No encontramos prospectos. Probá otro nombre o limpiá los filtros.</p>
            ) : (
              <div className="table-responsive" inert={cargando} aria-busy={cargando}>
                <table className="table tabla-adaptable tabla-prospectos">
                  <caption className="visually-hidden">
                    Prospectos en orden alfabético.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Prospecto</th>
                      <th scope="col">Ubicación</th>
                      <th scope="col">Atención</th>
                      <th scope="col">{tituloVisita}</th>
                      <th scope="col" className="text-end">{agendar ? "Visita técnica" : "Acciones"}</th>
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
                        {renderContinuacion?.(r, contenido => celdas(r, contenido)) || celdas(r)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!contacto && (lista.total > 20 || filtros.pagina > 0) && <nav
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
            </nav>}
          </div>
        </section>
      )}
    </>
  );
}
