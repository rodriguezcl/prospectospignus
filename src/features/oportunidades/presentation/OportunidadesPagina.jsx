import { useNavigate } from "react-router-dom";
import { GestionRecuperacion } from "./GestionRecuperacion.jsx";
import { PanelAgente } from "./PanelAgente.jsx";
import { Modal } from "../../../shared/ui/Modal.jsx";
import { FiltroUbicacionComercial } from "../../../shared/ui/UbicacionComercial.jsx";
import { AccionListado } from "../../../shared/ui/AccionListado.jsx";
import { nombreUbicacionComercial } from "../../../shared/domain/ubicacionComercial.js";
import { AtencionProspecto } from "./AtencionProspecto.jsx";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  accionesPermitidas,
  estados,
  acciones,
  mostrarFecha,
} from "../domain/circuito.js";
import { FormularioOportunidad } from "./FormularioOportunidad.jsx";
import { PropuestaComercial } from "./PropuestaComercial.jsx";
import { CrearProspecto } from "./CrearProspecto.jsx";
import { BandejaCotizaciones } from "./BandejaCotizaciones.jsx";
import { FiltrosCotizaciones } from "./FiltrosCotizaciones.jsx";
import { AnularCotizacion } from "./AnularCotizacion.jsx";
import { ContextoRecuperacion } from "./ContextoRecuperacion.jsx";
import { propuestaVencida } from "../domain/vigencia.js";

function ProximoPaso({ caso }) {
  const fecha = ["seguimiento", "recuperacion"].includes(caso.estado)
    ? caso.proxima_accion_en || caso.turno
    : caso.turno;
  if (!fecha)
    return ["ganada", "perdida", "anulada"].includes(caso.estado)
      ? "—"
      : "Sin próximo paso";
  return (
    <>
      {mostrarFecha(fecha)}
      {new Date(fecha) < new Date() && (
        <span className="d-block text-danger">Vencida</span>
      )}
    </>
  );
}
export function OportunidadesPagina({
  gestion,
  perfil,
  soloRecuperacion = false,
}) {
  const ir = useNavigate();
  const agente = perfil.rol === "agente";
  const rutaBandeja = soloRecuperacion ? "/recuperacion" : "/cotizaciones";
  const [parametros, navegar] = useSearchParams();
  const id = parametros.get("id");
  const nueva = !soloRecuperacion && parametros.has("nueva");
  const negociaciones =
    soloRecuperacion || parametros.get("vista") === "negociaciones";
  const [ubicacionComercial, filtrarUbicacion] = useState("");
  const [pagina, paginar] = useState(0);
  const [estado, filtrar] = useState(soloRecuperacion ? "recuperacion" : "");
  const [revision, revisar] = useState(0);
  const [busqueda, buscar] = useState("");
  const [lista, listar] = useState({ filas: [], total: 0 });
  const [equipo, guardarEquipo] = useState([]);
  const [detalle, detallar] = useState(null);
  const [error, fallar] = useState("");
  const [mensaje, informar] = useState("");
  const [cargando, cargar] = useState(true);
  const [ocupado, ocupar] = useState(false);
  const [apertura, abrirCotizador] = useState(0);
  const [accion, abrirAccion] = useState("");
  useEffect(() => abrirAccion(""), [id, revision]);
  useEffect(() => abrirCotizador(0), [id]);
  const intento = useRef(null);
  const idNuevo = useRef(crypto.randomUUID());
  useEffect(() => {
    let vigente = true;
    cargar(true);
    fallar("");
    detallar(null);
    Promise.all([
      negociaciones && !agente
        ? gestion.listar({
            pagina,
            estado,
            busqueda,
            ubicacion_comercial: ubicacionComercial,
          })
        : { filas: [], total: 0 },
      gestion.equipo(),
      id ? gestion.detalle(id) : null,
    ])
      .then(([l, e, d]) => {
        if (vigente) {
          listar(l);
          guardarEquipo(e);
          detallar(d);
        }
      })
      .catch((e) => {
        if (vigente) fallar(e.message);
      })
      .finally(() => {
        if (vigente) cargar(false);
      });
    return () => {
      vigente = false;
    };
  }, [
    gestion,
    id,
    pagina,
    estado,
    busqueda,
    revision,
    negociaciones,
    ubicacionComercial,
  ]);
  async function guardar(accion, datos) {
    ocupar(true);
    fallar("");
    informar("");
    const entrada = {
      id: detalle?.id || idNuevo.current,
      version: detalle?.version || 0,
      accion,
      datos:
        gestionAgente && ["ganar", "perder"].includes(accion)
          ? {
              ...datos,
              resultado_agente: accion === "ganar" ? "acepta" : "rechaza",
            }
          : datos,
    };
    const clave = JSON.stringify(entrada);
    if (intento.current?.clave !== clave)
      intento.current = { clave, operacion: crypto.randomUUID() };
    try {
      const resultado = await gestion.guardar({
        ...entrada,
        operacion: intento.current.operacion,
      });
      intento.current = null;
      abrirAccion("");
      idNuevo.current = crypto.randomUUID();
      informar(
        accion === "crear"
          ? "Prospecto creado y visita coordinada."
          : accion === "ganar"
            ? "Venta confirmada. Ya aparece en Ventas concretadas para el responsable del cierre y administración."
            : accion === "seguimiento"
              ? "Próximo contacto guardado."
              : accion === "reprogramar"
                ? "Visita guardada en Agenda."
                : accion === "derivar"
                  ? "Negociación enviada a Recuperación comercial."
                  : accion === "asignar"
                    ? "Caso distribuido. Revisá el responsable asignado."
                    : "Cambios guardados.",
      );
      if (datos.resultado_agente === "mejora") abrirCotizador((n) => n + 1);
      if (!gestionAgente)
        navegar({
          id: resultado,
          ...(negociaciones && !soloRecuperacion
            ? { vista: "negociaciones" }
            : {}),
          ...(accion === "iniciar_cotizacion" ? { cotizar: "si" } : {}),
        });
      revisar((n) => n + 1);
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
    }
  }
  const gestionAgente = agente && detalle?.estado === "recuperacion";
  const nombre = (id) =>
    equipo.find((p) => p.id === id)?.nombre ||
    (id ? "Participante histórico" : "Pendiente de asignación");
  const opciones = accionesPermitidas(detalle, perfil);
  const ofrecida = detalle?.propuestas?.some((p) => p.ciclo === detalle.ciclo);
  const visitas = detalle?.atencion?.visitas || [];
  const vinculada = visitas.find(
    (v) =>
      v.oportunidad_id === id &&
      v.ciclo === detalle?.ciclo &&
      v.tipo === "visita",
  );
  const secundarias = gestionAgente
    ? []
    : ofrecida
      ? opciones.filter(
          (a) =>
            !["ganar", "seguimiento", "derivar", "reprogramar"].includes(a),
        )
      : opciones;
  const previas = visitas.filter(
    (v) =>
      !v.oportunidad_id &&
      v.tipo === "visita" &&
      v.vendedor_id === detalle?.responsable_id,
  );
  async function vincular(visita) {
    ocupar(true);
    fallar("");
    try {
      await gestion.vincularVisita(visita, detalle);
      informar("Visita vinculada. Se conservan el horario y el responsable.");
      revisar((n) => n + 1);
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
    }
  }
  function cerrarAccion() {
    abrirAccion("");
    fallar("");
  }
  return (
    <section aria-labelledby="titulo-oportunidades">
      <header className="cabecera-tarea">
        <div>
          <h1 id="titulo-oportunidades">
            {soloRecuperacion ? "Recuperación comercial" : "Cotizaciones"}
          </h1>
          <p className="text-muted">
            {soloRecuperacion
              ? "Retomá los casos derivados y registrá la propuesta final."
              : negociaciones
                ? "Filtrá por etapa y abrí una negociación para continuar el seguimiento o registrar la venta."
                : perfil.rol === "vendedor"
                  ? "Elegí Tomar antes de contactar al prospecto o abrí una negociación existente."
                  : "Buscá un prospecto para cotizar o abrí una negociación existente."}
          </p>
        </div>
        <div className="acciones-cabecera">
          {!soloRecuperacion && !id && !nueva && (
            <>
              <Link
                to={
                  negociaciones && !soloRecuperacion
                    ? "/cotizaciones?vista=negociaciones&nueva=si"
                    : "/cotizaciones?nueva=si"
                }
                className="btn btn-primary"
              >
                Nueva cotización
              </Link>
              <Link
                to="/prospectos?nuevo=1"
                className="btn btn-outline-secondary"
              >
                Nuevo prospecto
              </Link>
            </>
          )}
          <button
            className="btn btn-outline-secondary"
            disabled={ocupado || cargando}
            onClick={() => revisar((n) => n + 1)}
          >
            Actualizar
          </button>
        </div>
      </header>
      {!soloRecuperacion && (
        <details className="detalle-secundario mb-3">
          <summary>Cómo funciona esta bandeja</summary>
          <p>
            Usá una cotización por necesidad. Si el cliente pide cambios, elegí
            Seguir negociando en la propuesta existente. Cuando la acepte, elegí
            Registrar venta. La instalación se informa por separado.
          </p>
        </details>
      )}
      {agente && (
        <PanelAgente gestion={gestion} perfil={perfil} revision={revision} />
      )}
      {!soloRecuperacion && (
        <nav className="vistas-listado" aria-label="Vistas de cotizaciones">
          <Link
            to="/cotizaciones"
            aria-current={!negociaciones ? "page" : undefined}
          >
            Prospectos
          </Link>
          <Link
            to="/cotizaciones?vista=negociaciones"
            aria-current={negociaciones ? "page" : undefined}
          >
            Negociaciones
          </Link>
        </nav>
      )}
      {error && !nueva && !id && (
        <p role="alert" className="alert alert-danger">
          {error}
        </p>
      )}
      {mensaje && !id && !nueva && (
        <p role="status" className="alert alert-success">
          {mensaje}
        </p>
      )}
      {cargando && !agente && <p role="status">Cargando cotizaciones…</p>}
      {nueva && (
        <Modal
          titulo="Nueva cotización"
          cerrar={() =>
            navegar(negociaciones ? { vista: "negociaciones" } : {})
          }
          ocupado={ocupado}
          error={error}
        >
          <div className="card-body">
            <CrearProspecto
              bloquear={ocupar}
              ofrecida={(id) => {
                informar("Ofrecimiento registrado.");
                navegar({ id }, { replace: true });
                revisar((n) => n + 1);
              }}
              enModal
              key={parametros.get("registro") || "buscar"}
              gestion={gestion}
              registroId={parametros.get("registro")}
              cancelar={
                <Link
                  className="btn btn-outline-secondary"
                  to={
                    negociaciones
                      ? "/cotizaciones?vista=negociaciones"
                      : rutaBandeja
                  }
                >
                  Cancelar
                </Link>
              }
              perfil={perfil}
              equipo={equipo}
              guardar={guardar}
              ocupado={ocupado}
            />
          </div>
        </Modal>
      )}
      {id && !nueva && (
        <Modal
          titulo={detalle?.prospectos?.nombre || "Negociación y cotización"}
          cerrar={() => {
            informar("");
            fallar("");
            const q = new URLSearchParams(parametros);
            q.delete("id");
            if (parametros.get("desde") === "agenda") {
              q.delete("desde");
              if (!agente) q.set("llamadas", "1");
              ir("/agenda?" + q);
            } else
              navegar(
                agente
                  ? q
                  : negociaciones && !soloRecuperacion
                    ? { vista: "negociaciones" }
                    : {},
              );
          }}
          ocupado={ocupado}
          error={error}
        >
          {mensaje && (
            <p className="alert alert-success" role="status">
              {mensaje}
            </p>
          )}
          {cargando ? (
            <p role="status">Cargando negociación…</p>
          ) : (
            detalle && (
              <div className="card-body">
                <h2 className="h4">
                  {detalle.estado === "cotizacion"
                    ? ofrecida
                      ? "Propuesta presentada"
                      : "Cotización en preparación"
                    : estados[detalle.estado]}
                </h2>
                <p>
                  {detalle.prospectos.telefono} · {detalle.prospectos.direccion}
                </p>
                <p>{detalle.necesidad}</p>
                {accion && opciones.includes(accion) && (
                  <Modal
                    titulo={
                      accion === "reprogramar" && vinculada
                        ? "Reprogramar visita"
                        : acciones[accion]
                    }
                    cerrar={cerrarAccion}
                    ocupado={ocupado}
                    error={error}
                  >
                    {accion === "reprogramar" &&
                      !vinculada &&
                      previas.length > 0 && (
                        <section className="mb-3">
                          <h3 className="h6">¿Ya coordinaste esta visita?</h3>
                          {previas.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              disabled={ocupado}
                              className="btn btn-outline-primary me-2 mb-2"
                              onClick={() => vincular(v)}
                            >
                              Vincular visita del {mostrarFecha(v.inicio)}
                            </button>
                          ))}
                          <p>Si es otra visita, elegí un horario nuevo.</p>
                        </section>
                      )}
                    <FormularioOportunidad
                      oportunidad={detalle}
                      perfil={perfil}
                      equipo={equipo}
                      tituloAccion={
                        accion === "reprogramar" && vinculada
                          ? "Reprogramar visita"
                          : undefined
                      }
                      opciones={[accion]}
                      guardar={guardar}
                      ocupado={ocupado}
                      accionSecundaria={
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          onClick={cerrarAccion}
                        >
                          Cancelar
                        </button>
                      }
                    />
                  </Modal>
                )}
                <ContextoRecuperacion oportunidad={detalle} />
                {gestionAgente && (
                  <GestionRecuperacion
                    caso={detalle}
                    perfil={perfil}
                    guardar={guardar}
                    ocupado={ocupado}
                    error={error}
                    cerrarError={() => fallar("")}
                    vigente={detalle.propuestas.some(
                      (x) => x.ciclo === detalle.ciclo && !propuestaVencida(x),
                    )}
                    mejorar={() => abrirCotizador((n) => n + 1)}
                    cerrarVenta={() => abrirAccion("ganar")}
                    perder={() => abrirAccion("perder")}
                  />
                )}
                {detalle.estado === "anulada" && (
                  <p className="alert alert-warning">
                    Anulada por error de carga: {detalle.motivo_anulacion}. El
                    contacto y el historial se conservan.
                  </p>
                )}
                {detalle.estado === "ganada" && (
                  <p className="alert alert-success">
                    Venta concretada. No la vuelvas a cargar.{" "}
                    {perfil.rol === "administrador" ||
                    detalle.cerrado_por === perfil.id ? (
                      <Link to="/ventas">Consultar en Ventas concretadas</Link>
                    ) : (
                      "El cierre se consulta por su responsable y administración."
                    )}
                  </p>
                )}
                {detalle.periodo_historico && (
                  <p className="alert alert-info">
                    Importación histórica de{" "}
                    {detalle.periodo_historico.slice(0, 7)}. Fechas de visita,
                    canal de aceptación y motivo individual no informados. El
                    historial conserva el resultado original del mes.
                  </p>
                )}
                {!gestionAgente && (
                  <AtencionProspecto
                    atencion={detalle.atencion}
                    perfil={perfil}
                    gestion={gestion}
                    actualizada={() => revisar((n) => n + 1)}
                  />
                )}
                <PropuestaComercial
                  key={`propuesta-${detalle.id}-${detalle.version}`}
                  gestion={gestion}
                  oportunidad={detalle}
                  perfil={perfil}
                  equipo={equipo}
                  abierto={true}
                  apertura={apertura}
                  bloquear={ocupar}
                  derivar={
                    opciones.includes("derivar")
                      ? () => abrirAccion("derivar")
                      : undefined
                  }
                  registrarVenta={
                    !gestionAgente && opciones.includes("ganar")
                      ? () => abrirAccion("ganar")
                      : undefined
                  }
                  accionesSeguimiento={
                    !gestionAgente && (
                      <>
                        {opciones.includes("reprogramar") &&
                          (vinculada ? (
                            <Link
                              className="btn btn-outline-primary"
                              to={`/agenda?id=${vinculada.id}`}
                            >
                              Ver visita
                            </Link>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-outline-primary"
                              onClick={() => abrirAccion("reprogramar")}
                            >
                              {previas.length
                                ? "Vincular o agendar visita"
                                : "Agendar visita"}
                            </button>
                          ))}
                        {opciones.includes("seguimiento") && (
                          <button
                            type="button"
                            className="btn btn-outline-primary"
                            onClick={() => abrirAccion("seguimiento")}
                          >
                            Agendar seguimiento
                          </button>
                        )}
                      </>
                    )
                  }
                  actualizada={() => {
                    abrirCotizador(0);
                    informar("Ofrecimiento registrado.");
                    revisar((n) => n + 1);
                  }}
                />
                <details className="my-3">
                  <summary>
                    {vinculada?.origen === "visita" &&
                    opciones.includes("reprogramar")
                      ? "Reprogramar visita y ver datos de seguimiento"
                      : "Datos de seguimiento y responsables"}
                  </summary>
                  {vinculada?.origen === "visita" &&
                    opciones.includes("reprogramar") && (
                      <button
                        className="btn btn-outline-primary mb-3"
                        onClick={() => abrirAccion("reprogramar")}
                      >
                        Reprogramar visita del {mostrarFecha(vinculada.inicio)}
                      </button>
                    )}
                  <dl>
                    <dt>Ciclo comercial</dt>
                    <dd>{detalle.ciclo || 1}</dd>
                    {detalle.responsable_historico_id && (
                      <>
                        <dt>Vendedor del histórico</dt>
                        <dd>{nombre(detalle.responsable_historico_id)}</dd>
                      </>
                    )}
                    <dt>Responsable actual</dt>
                    <dd>
                      {detalle.preparacion_compartida
                        ? "Sin asignar · primera oferta pendiente"
                        : nombre(detalle.responsable_id)}
                    </dd>
                    <dt>
                      Captador / vendedor de visita / responsable al cierre
                    </dt>
                    <dd>
                      {detalle.prospectos.captado_por
                        ? nombre(detalle.prospectos.captado_por)
                        : "No informado"}{" "}
                      /{" "}
                      {detalle.vendedor_visita_id
                        ? nombre(detalle.vendedor_visita_id)
                        : "No informado"}{" "}
                      /{" "}
                      {detalle.cerrado_por
                        ? nombre(detalle.cerrado_por)
                        : "Sin cierre"}
                    </dd>
                    <dt>Próxima acción · Córdoba</dt>
                    <dd>
                      {mostrarFecha(detalle.proxima_accion_en)}
                      {detalle.proxima_accion_en &&
                      new Date(detalle.proxima_accion_en) < new Date()
                        ? " · Vencida"
                        : ""}
                    </dd>
                    <dt>Último resumen</dt>
                    <dd className="texto-con-saltos">{detalle.resumen}</dd>
                    {detalle.interes_comercial && (
                      <>
                        <dt>Medio de contacto inicial</dt>
                        <dd>
                          {{
                            whatsapp: "WhatsApp",
                            llamada: "Llamada",
                            presencial: "Presencial",
                            correo: "Correo electrónico",
                            otro: "Otro",
                          }[detalle.canal_contacto] || "Sin registrar"}
                        </dd>
                        <dt>Observaciones para la visita</dt>
                        <dd className="texto-con-saltos">
                          {detalle.observaciones_visita || "Sin observaciones"}
                        </dd>
                      </>
                    )}
                    <dt>Condiciones finales</dt>
                    <dd className="texto-con-saltos">
                      {detalle.condiciones || "Sin registrar"}
                    </dd>
                  </dl>
                </details>
                {!!secundarias.length && (
                  <details className="my-3">
                    <summary>
                      {secundarias.length === 1
                        ? acciones[secundarias[0]]
                        : ofrecida
                          ? "Otras acciones"
                          : "Gestionar negociación"}
                    </summary>
                    <FormularioOportunidad
                      key={`${detalle.id}-${detalle.version}`}
                      oportunidad={detalle}
                      perfil={perfil}
                      equipo={equipo}
                      opciones={secundarias}
                      guardar={guardar}
                      ocupado={ocupado}
                    />
                  </details>
                )}
                {detalle.puede_anular && (
                  <AnularCotizacion guardar={guardar} ocupado={ocupado} />
                )}
                <details className="mt-4">
                  <summary>Historial de la negociación</summary>
                  {!detalle.puede_anular &&
                    perfil.rol === "vendedor" &&
                    detalle.responsable_id === perfil.id &&
                    detalle.estado !== "anulada" && (
                      <p className="small text-muted">
                        Si la cargaste por error, pedí a administración que la
                        anule.
                      </p>
                    )}
                  {detalle.eventos.map((e) => (
                    <article className="border-bottom py-3" key={e.id}>
                      <strong>
                        {e.tipo === "seguimiento" &&
                        e.anterior?.estado === "recuperacion"
                          ? "Gestión de recuperación"
                          : acciones[e.tipo] || e.tipo}
                      </strong>
                      <p>
                        {mostrarFecha(e.ocurrido_en)} · {nombre(e.actor_id)} ·
                        versión {e.nuevo.version}
                      </p>
                      <p>
                        {estados[e.anterior?.estado] || "Inicio"} →{" "}
                        {estados[e.nuevo.estado]} ·{" "}
                        {nombre(e.nuevo.responsable_id)}
                      </p>
                      <p className="texto-con-saltos">{e.nuevo.resumen}</p>
                      <p className="texto-con-saltos">{e.nuevo.condiciones}</p>
                      {e.solicitud?.datos?.objecion && (
                        <p>Objeción: {e.solicitud.datos.objecion}</p>
                      )}
                    </article>
                  ))}
                </details>
              </div>
            )
          )}
        </Modal>
      )}
      {!negociaciones && (
        <BandejaCotizaciones
          gestion={gestion}
          perfil={perfil}
          revision={revision}
        />
      )}
      {negociaciones && !agente && (
        <div className="card">
          <div className="card-body">
            <FiltroUbicacionComercial
              valor={ubicacionComercial}
              cambiar={(valor) => {
                filtrarUbicacion(valor);
                paginar(0);
              }}
            />
            <FiltrosCotizaciones
              activo={estado !== (soloRecuperacion ? "recuperacion" : "")}
              busqueda={busqueda}
              buscar={buscar}
              paginar={paginar}
              limpiar={() => {
                filtrarUbicacion("");
                filtrar(soloRecuperacion ? "recuperacion" : "");
              }}
            >
              <label>
                Filtrar etapa
                <select
                  className="form-select"
                  value={estado}
                  onChange={(e) => {
                    filtrar(e.target.value);
                    paginar(0);
                  }}
                >
                  {!soloRecuperacion && (
                    <option value="">Todas las etapas accesibles</option>
                  )}
                  <option value="sin_asignar">
                    Recuperaciones pendientes de asignación
                  </option>
                  {Object.entries(estados)
                    .filter(
                      ([id]) => !soloRecuperacion || id === "recuperacion",
                    )
                    .map(([id, texto]) => (
                      <option key={id} value={id}>
                        {texto}
                      </option>
                    ))}
                </select>
              </label>
            </FiltrosCotizaciones>
            {soloRecuperacion && perfil.rol === "administrador" && (
              <p>
                Agentes disponibles ·{" "}
                {equipo
                  .filter((p) => p.rol === "agente" && p.disponible)
                  .map((p) => p.nombre)
                  .join(", ") || "Ninguno"}{" "}
                ·{" "}
                <Link to="/supervision?vista=sinAgente">
                  Revisar pendientes de asignación
                </Link>
              </p>
            )}
            {perfil.rol === "agente" && soloRecuperacion && (
              <p className="small text-muted">
                Recuperación es una bandeja común. Solo podés gestionar tus
                casos; los pendientes se distribuyen equilibradamente.
              </p>
            )}
            <div className="table-responsive">
              <table className="table tabla-adaptable">
                <thead>
                  <tr>
                    <th>Prospecto / necesidad</th>
                    <th>Etapa</th>
                    <th>Responsable</th>
                    <th>Próxima acción · Córdoba</th>
                    <th>Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.filas.map((o) => (
                    <tr key={o.id}>
                      <td data-label="Prospecto / necesidad">
                        {o.prospectos.nombre}
                        <small className="d-block">
                          {nombreUbicacionComercial(o.ubicacion_comercial)}
                        </small>
                        <small className="d-block">{o.necesidad}</small>
                      </td>
                      <td data-label="Etapa">
                        {o.estado === "cotizacion"
                          ? o.ultima_oferta
                            ? "Presentada"
                            : "En preparación"
                          : estados[o.estado]}
                        {o.ultima_oferta &&
                          !["ganada", "perdida", "anulada"].includes(
                            o.estado,
                          ) && (
                            <small className="d-block">
                              Oferta del {mostrarFecha(o.ultima_oferta)}
                              {propuestaVencida({
                                creado_en: o.ultima_oferta,
                              }) && " · Vencida"}
                            </small>
                          )}
                        {o.estado === "recuperacion" && (
                          <small className="d-block">
                            Desde {mostrarFecha(o.derivada_en || o.creado_en)}
                          </small>
                        )}
                      </td>
                      <td data-label="Responsable">
                        {o.preparacion_compartida
                          ? "Primera oferta pendiente"
                          : nombre(o.responsable_id)}
                      </td>
                      <td data-label="Próxima acción · Córdoba">
                        <ProximoPaso caso={o} />
                      </td>
                      <td data-label="Detalle">
                        <AccionListado
                          texto="Abrir"
                          etiqueta={`Abrir negociación de ${o.prospectos.nombre}`}
                          to={`${rutaBandeja}?${soloRecuperacion ? "" : "vista=negociaciones&"}id=${o.id}`}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!cargando && !lista.filas.length && (
              <p>
                No encontramos negociaciones. Revisá la etapa o limpiá los
                filtros.
              </p>
            )}
            <div className="d-flex flex-wrap gap-3 align-items-center">
              <button
                className="btn btn-outline-secondary"
                disabled={!pagina || cargando}
                onClick={() => paginar(pagina - 1)}
              >
                Anterior
              </button>
              <span>
                {lista.total} casos comerciales · página {pagina + 1}
              </span>
              <button
                className="btn btn-outline-secondary"
                disabled={(pagina + 1) * 20 >= lista.total || cargando}
                onClick={() => paginar(pagina + 1)}
              >
                Siguiente
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
