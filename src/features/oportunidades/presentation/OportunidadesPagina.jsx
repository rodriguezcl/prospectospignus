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
  puedeCotizar,
} from "../domain/circuito.js";
import { FormularioOportunidad } from "./FormularioOportunidad.jsx";
import { PropuestaComercial } from "./PropuestaComercial.jsx";
import { CrearProspecto } from "./CrearProspecto.jsx";
import { BandejaCotizaciones } from "./BandejaCotizaciones.jsx";
import { FiltrosCotizaciones } from "./FiltrosCotizaciones.jsx";
import { AnularCotizacion } from "./AnularCotizacion.jsx";
import { ContextoRecuperacion } from "./ContextoRecuperacion.jsx";

export function OportunidadesPagina({
  gestion,
  perfil,
  soloRecuperacion = false,
}) {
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
  const [derivando, abrirDerivacion] = useState(false);
  const [cerrando, abrirCierre] = useState(false);
  useEffect(() => abrirCierre(false), [id, revision]);
  useEffect(() => {
    abrirDerivacion(false);
  }, [id]);
  useEffect(() => abrirCotizador(0), [id]);
  const intento = useRef(null);
  const idNuevo = useRef(crypto.randomUUID());
  useEffect(() => {
    let vigente = true;
    cargar(true);
    fallar("");
    detallar(null);
    Promise.all([
      negociaciones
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
      datos,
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
      abrirDerivacion(false);
      idNuevo.current = crypto.randomUUID();
      informar(
        accion === "crear"
          ? "Prospecto creado y visita coordinada. Abrí Preparar cotización para armar la propuesta."
          : accion === "ganar"
            ? "Venta confirmada. Ya aparece en Ventas concretadas para el responsable del cierre y administración."
            : "Cambio confirmado y guardado en el historial.",
      );
      navegar({
        id: resultado,
        ...(negociaciones && !soloRecuperacion ? { vista: "negociaciones" } : {}),
        ...(accion === "iniciar_cotizacion" ? { cotizar: "si" } : {}),
      });
      revisar((n) => n + 1);
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
    }
  }
  async function disponibilidad(valor) {
    ocupar(true);
    fallar("");
    try {
      await gestion.disponibilidad(valor);
      revisar((n) => n + 1);
      informar(
        "Disponibilidad actualizada. Los casos ya asignados conservan su responsable.",
      );
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
    }
  }
  const nombre = (id) =>
    equipo.find((p) => p.id === id)?.nombre ||
    (id ? "Participante histórico" : "Pendiente de asignación");
  const opciones = accionesPermitidas(detalle, perfil);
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
          : negociaciones ? "Filtrá por etapa y abrí una negociación para continuar el seguimiento o registrar la venta."
          : perfil.rol === "vendedor" ? "Elegí Tomar antes de contactar al prospecto o abrí una negociación existente."
          : "Buscá un prospecto para cotizar o abrí una negociación existente."}
      </p>
      </div>
      <div className="acciones-cabecera">
        {!id && !nueva && (
          <>
            <Link to={negociaciones && !soloRecuperacion ? "/cotizaciones?vista=negociaciones&nueva=si" : "/cotizaciones?nueva=si"} className="btn btn-primary">
              Nueva cotización
            </Link>
            <Link to="/prospectos?nuevo=1" className="btn btn-outline-secondary">
              Nuevo prospecto
            </Link>
          </>
        )}
        <button className="btn btn-outline-secondary" disabled={ocupado || cargando}
          onClick={() => revisar((n) => n + 1)}>Actualizar</button>
      </div>
      </header>
      <details className="detalle-secundario mb-3">
        <summary>Cómo funciona esta bandeja</summary>
        <p>
          Una ficha por necesidad comercial; un mismo prospecto puede tener
          varios casos. El historial y las acciones se consultan al abrir la
          ficha. Ganada significa aceptación comercial, no instalación.
        </p>
      </details>
      {perfil.rol === "agente" && (
        <label className="alert alert-light d-block">
          <input
            type="checkbox"
            disabled={ocupado || cargando}
            checked={
              equipo.find((p) => p.id === perfil.id)?.disponible || false
            }
            onChange={(e) => disponibilidad(e.target.checked)}
          />{" "}
          Disponible para recibir recuperaciones
        </label>
      )}
      {!soloRecuperacion && (
        <nav className="vistas-listado" aria-label="Vistas de cotizaciones">
          <Link to="/cotizaciones" aria-current={!negociaciones ? "page" : undefined}>Prospectos</Link>
          <Link to="/cotizaciones?vista=negociaciones" aria-current={negociaciones ? "page" : undefined}>Negociaciones</Link>
        </nav>
      )}
      {error && !nueva && !id && (
        <p role="alert" className="alert alert-danger">
          {error}
        </p>
      )}
      {mensaje && (
        <p role="status" className="alert alert-success">
          {mensaje}
        </p>
      )}
      {cargando && <p role="status">Cargando cotizaciones…</p>}
      {nueva && (
        <Modal
          titulo="Preparar cotización"
          cerrar={() => navegar(negociaciones ? { vista: "negociaciones" } : {})}
          ocupado={ocupado}
          error={error}
        >
          <div className="card-body">
            <CrearProspecto
              enModal
              key={parametros.get("registro") || "buscar"}
              gestion={gestion}
              registroId={parametros.get("registro")}
              cancelar={
                <Link className="btn btn-outline-secondary" to={negociaciones ? "/cotizaciones?vista=negociaciones" : rutaBandeja}>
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
          titulo="Negociación y cotización"
          cerrar={() =>
            navegar(
              soloRecuperacion
                ? {}
                : negociaciones
                  ? { vista: "negociaciones" }
                  : {},
            )
          }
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
                  {detalle.prospectos.nombre} · {estados[detalle.estado]}
                </h2>
                <p>
                  {detalle.prospectos.telefono} · {detalle.prospectos.direccion}
                </p>
                <p>{detalle.necesidad}</p>
                {derivando && opciones.includes("derivar") && (
                  <Modal
                    titulo="Derivar a Recuperación comercial"
                    cerrar={() => abrirDerivacion(false)}
                    ocupado={ocupado}
                    error={error}
                  >
                    <h3 className="h5">Derivar a Recuperación comercial</h3>
                    {detalle.propuestas?.some(
                      (p) => p.ciclo === detalle.ciclo,
                    ) ? (
                      <FormularioOportunidad
                        oportunidad={detalle}
                        perfil={perfil}
                        equipo={equipo}
                        opciones={["derivar"]}
                        guardar={guardar}
                        ocupado={ocupado}
                      />
                    ) : (
                      <p>
                        Primero elegí la oferta presentada al prospecto y
                        marcala como <strong>Ofrecida</strong> en el cotizador.
                        Así el agente recibirá los precios y condiciones
                        exactos.
                      </p>
                    )}
                    <button
                      type="button"
                      className="btn btn-outline-secondary mt-2"
                      disabled={ocupado}
                      onClick={() => abrirDerivacion(false)}
                    >
                      Volver al cotizador
                    </button>
                  </Modal>
                )}
                <ContextoRecuperacion oportunidad={detalle} />
                {soloRecuperacion && puedeCotizar(detalle, perfil) && (
                  <Link
                    className="btn btn-primary mb-3"
                    onClick={() => abrirCotizador((n) => n + 1)}
                    to={`${rutaBandeja}?id=${detalle.id}&cotizar=si`}
                  >
                    Preparar propuesta
                  </Link>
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
                {cerrando && opciones.includes("ganar") && (
                  <Modal
                    titulo="Registrar venta"
                    cerrar={() => abrirCierre(false)}
                    ocupado={ocupado}
                    error={error}
                  >
                    <h3 className="h5">Registrar venta</h3>
                    <FormularioOportunidad
                      oportunidad={detalle}
                      perfil={perfil}
                      equipo={equipo}
                      opciones={["ganar"]}
                      guardar={guardar}
                      ocupado={ocupado}
                    />
                    <button
                      type="button"
                      className="btn btn-outline-secondary align-self-start"
                      onClick={() => abrirCierre(false)}
                    >
                      Volver al cotizador
                    </button>
                  </Modal>
                )}
                <AtencionProspecto
                  atencion={detalle.atencion}
                  perfil={perfil}
                  gestion={gestion}
                  actualizada={() => revisar((n) => n + 1)}
                />
                <PropuestaComercial
                  key={`propuesta-${detalle.id}-${detalle.version}`}
                  gestion={gestion}
                  oportunidad={detalle}
                  perfil={perfil}
                  equipo={equipo}
                  abierto={true}
                  apertura={apertura}
                  derivar={
                    opciones.includes("derivar")
                      ? () => abrirDerivacion(true)
                      : undefined
                  }
                  registrarVenta={
                    opciones.includes("ganar")
                      ? () => {
                          abrirDerivacion(false);
                          abrirCierre(true);
                        }
                      : undefined
                  }
                  actualizada={() => {
                    informar("Propuesta ofrecida guardada.");
                    revisar((n) => n + 1);
                  }}
                />
                <details className="my-3">
                  <summary>Datos de seguimiento y responsables</summary>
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
                <details className="my-3">
                  <summary>
                    Seguimiento, visitas y cierre de la negociación
                  </summary>
                  {opciones.length ? (
                    <FormularioOportunidad
                      key={`${detalle.id}-${detalle.version}`}
                      oportunidad={detalle}
                      perfil={perfil}
                      equipo={equipo}
                      opciones={opciones}
                      guardar={guardar}
                      ocupado={ocupado}
                    />
                  ) : (
                    <p>
                      {detalle.preparacion_compartida
                        ? "La primera oferta registrada confirma el seguimiento comercial. Respetá la reserva de atención del prospecto."
                        : "Consulta de solo lectura: el caso está cerrado o pertenece a otro responsable."}
                    </p>
                  )}
                </details>
                {detalle.puede_anular && (
                  <AnularCotizacion guardar={guardar} ocupado={ocupado} />
                )}
                {!detalle.puede_anular &&
                  perfil.rol === "vendedor" &&
                  detalle.responsable_id === perfil.id &&
                  detalle.estado !== "anulada" && (
                    <p className="small text-muted">
                      Si esta negociación se cargó por error y ya tiene
                      actividad, pedí a administración que la anule.
                    </p>
                  )}
                <details className="mt-4">
                  <summary>Historial · últimos 100 eventos</summary>
                  {detalle.eventos.map((e) => (
                    <article className="border-bottom py-3" key={e.id}>
                      <strong>{acciones[e.tipo] || e.tipo}</strong>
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
                <Link to={rutaBandeja} className="d-inline-block mt-3">
                  Volver a la bandeja
                </Link>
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
      {negociaciones && (
        <div className="card">
          <div className="card-body">
            <FiltroUbicacionComercial
              valor={ubicacionComercial}
              cambiar={(valor) => {
                filtrarUbicacion(valor);
                paginar(0);
              }}
            />
            <FiltrosCotizaciones activo={estado !== (soloRecuperacion ? "recuperacion" : "")} busqueda={busqueda} buscar={buscar} paginar={paginar}
              limpiar={() => { filtrarUbicacion(""); filtrar(soloRecuperacion ? "recuperacion" : ""); }}>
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
                  .filter(([id]) => !soloRecuperacion || id === "recuperacion")
                  .map(([id, texto]) => (
                    <option key={id} value={id}>
                      {texto}
                    </option>
                  ))}
              </select>
            </label>
            </FiltrosCotizaciones>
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
                      <td data-label="Etapa">{estados[o.estado]}</td>
                      <td data-label="Responsable">
                        {o.preparacion_compartida
                          ? "Sin asignar · compartida"
                          : nombre(o.responsable_id)}
                      </td>
                      <td data-label="Próxima acción · Córdoba">
                        {mostrarFecha(o.proxima_accion_en)}
                        {o.proxima_accion_en &&
                          new Date(o.proxima_accion_en) < new Date() && (
                            <span className="d-block text-danger">Vencida</span>
                          )}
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
              <p>No encontramos negociaciones. Revisá la etapa o limpiá los filtros.</p>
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
