import { PanelContextual } from "../../../shared/ui/PanelContextual.jsx";
import { enfocarPanel } from "../../../shared/ui/enfocarPanel.js";
import { IconoAccion } from "../../../shared/ui/IconoAccion.jsx";
import { ordenarAlfabeticamente } from "../../../shared/ui/ordenAlfabetico.js";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  actividadesDelDia,
  visitasPendientesDe,
  diasVista,
  estadosActividad,
  estadoVisible,
  fechaCordoba,
  fechaHoraLocal,
  franjaActividad,
  inicioActividad,
  instanteCordoba,
  sumarDias,
  tiposActividad,
  zonaAgenda,
} from "../domain/actividad.js";
import "./agenda.css";
import { ResultadoVisita } from "./ResultadoVisita.jsx";
import { leerImporteArgentino, monedaArgentina } from "../../../shared/ui/importe.js";

const mostrar = (valor) =>
  valor
    ? new Intl.DateTimeFormat("es-AR", {
        timeZone: zonaAgenda,
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(valor))
    : "Sin indicar";
const hora = (valor) =>
  new Intl.DateTimeFormat("es-AR", {
    timeZone: zonaAgenda,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(valor));

export function FormularioActividad({ seleccion, guardar, cerrar, gestion, finalizarExistente }) {
  const { actividad: a, accion } = seleccion;
  const [tipo, setTipo] = useState(a?.tipo || "visita");
  const [consultandoCasos,consultarCasos]=useState(false);
  const visita = ["visita", "visita_tecnica"].includes(tipo);
  const inicioAnterior = accion === "finalizar" && inicioActividad(a) &&
    fechaCordoba(inicioActividad(a)) < fechaCordoba();
  const [finAhora, setFinAhora] = useState(accion === "finalizar" && !!a?.inicio_real && !inicioAnterior);
  const [modo, setModo] = useState(a?.estado || "programada");
  const [ocupado, setOcupado] = useState(false),
    [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState(""),
    [coincidencias, setCoincidencias] = useState([]),
    [buscando, setBuscando] = useState(false);
  const [vinculo, setVinculo] = useState(
    a?.registro_id || a?.oportunidad_id || seleccion.contacto?.id || "",
  );
  const [tipoVinculo, setTipoVinculo] = useState(
    a?.oportunidad_id
      ? "negociacion"
      : a?.registro_id || !a
        ? "prospecto"
        : "ninguno",
  );
  const conProspecto = tipoVinculo !== "ninguno";
  const [elegido, setElegido] = useState(seleccion.contacto || null);
  const [tituloManual, escribirTitulo] = useState(a?.titulo);
  const [busco, setBusco] = useState(false);
  const identidad = useRef(null),
    intento = useRef(null);
  const general = ["crear", "editar"].includes(accion);
  const realizadas =
    ["finalizar", "corregir"].includes(accion) ||
    (accion === "crear" && modo === "realizada");
  const comprobarTurnos = accion === "crear" && realizadas && visita && conProspecto && !!vinculo;
  const claveVinculo = comprobarTurnos ? tipoVinculo + "/" + vinculo : "";
  const [revisionTurnos, revisar] = useState(0);
  const [consulta, setConsulta] = useState(null);
  const consultaActual = consulta?.clave === claveVinculo ? consulta : null;
  const requiereElegir = comprobarTurnos && (!consultaActual ||
    consultaActual.error || (consultaActual.turnos.length && !consultaActual.distinta));
  useEffect(() => {
    setConsulta(null);
    if (!comprobarTurnos) return;
    let vigente = true;
    gestion.pendientes().then(pendientes => {
      if (vigente) setConsulta({ clave: claveVinculo, turnos: visitasPendientesDe(pendientes, vinculo, tipoVinculo) });
    }).catch(() => {
      if (vigente) setConsulta({ clave: claveVinculo, error: true, turnos: [] });
    });
    return () => { vigente = false; };
  }, [gestion, comprobarTurnos, claveVinculo, vinculo, tipoVinculo, revisionTurnos]);

  async function cerrarTurno(id) {
    setOcupado(true);
    try {
      const turno = await gestion.actividad(id);
      if (!turno || !["programada", "en_curso"].includes(turno.estado) ||
          !consultaActual.turnos.some(t => t.id === turno.id && t.version === turno.version))
        throw new Error("El turno cambió. Volvé a consultar la agenda.");
      finalizarExistente(turno);
    } catch (e) {
      setError(e.message);
      revisar(n => n + 1);
    } finally {
      setOcupado(false);
    }
  }
  async function buscar() {
    setBuscando(true);
    setError("");
    try {
      setCoincidencias(await gestion.prospectos(busqueda, tipoVinculo));
      setBusco(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBuscando(false);
    }
  }
  async function enviar(e) {
    e.preventDefault();
    if (ocupado || consultandoCasos || requiereElegir) return;
    setOcupado(true);
    setError("");
    try {
      const datos = Object.fromEntries(new FormData(e.currentTarget));
      if (datos.estado_venta === "vendida") {
        datos.precio = leerImporteArgentino(datos.precio, 2);
        datos.mensualidad = leerImporteArgentino(datos.mensualidad, 2);
      }
      if (general) {
        datos.estado = modo;
        if (conProspecto && !vinculo)
          throw new Error(
            "Elegí el prospecto o la negociación antes de guardar.",
          );
        datos.oportunidad_id = tipoVinculo === "negociacion" ? vinculo : "";
        datos.registro_id = tipoVinculo === "prospecto" ? vinculo : "";
      }
      for (const campo of [
        "inicio_previsto",
        "fin_previsto",
        "inicio_real",
        "fin_real",
      ])
        if (campo in datos) datos[campo] = instanteCordoba(datos[campo]);
      if (accion === "finalizar" && a.inicio_real)
        datos.inicio_real = a.inicio_real;
      if (accion === "adelantar" && new Date(datos.inicio_previsto) >= new Date(a.inicio_previsto))
        throw new Error("El nuevo horario debe ser anterior al turno actual.");
      identidad.current ||= a?.id || crypto.randomUUID();
      const firma = JSON.stringify(datos);
      if (intento.current?.firma !== firma)
        intento.current = { firma, operacion: crypto.randomUUID(), instante: new Date().toISOString() };
      // Mantener segundos y milisegundos al finalizar una visita recién iniciada.
      // Un reintento con los mismos datos conserva el instante y la operación.
      if (finAhora) datos.fin_real = intento.current.instante;
      await guardar({
        id: identidad.current,
        version: a?.version || 0,
        operacion: intento.current.operacion,
        accion,
        datos,
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  const nombres = {
    crear: "Registrar actividad",
    editar: "Editar o reprogramar",
    iniciar: "Iniciar actividad ahora",
    adelantar: "Adelantar visita",
    finalizar: visita ? "Finalizar visita" : "Finalizar actividad",
    corregir: "Corregir actividad realizada",
    cancelar: "Cancelar actividad",
  };
  return (
    <Modal
      titulo={seleccion.contacto && visita && modo === "programada" ? "Agendar visita comercial" : nombres[accion]}
      cerrar={cerrar}
      ocupado={ocupado}
      error={error}
    >
      <div className="card-body">
        {a && (
          <p>
            {a.responsableNombre && (
              <strong className="d-block">{a.responsableNombre}</strong>
            )}
            {a.titulo} · {mostrar(a.inicio_previsto || a.inicio_real)}
          </p>
        )}
        <p>
          Horarios de Córdoba. Sin restricciones de 08:00 a 17:00. La
          información es compartida con administración.
        </p>
        <form onSubmit={enviar}>
          <fieldset disabled={ocupado}>
            {accion === "crear" && (
              <label className="d-block mb-3">
                ¿Qué querés registrar?
                <select
                  className="form-select"
                  value={modo}
                  onChange={(e) => setModo(e.target.value)}
                >
                  <option value="programada">
                    Programar una actividad futura
                  </option>
                  <option value="realizada">
                    Registrar una actividad ya realizada
                  </option>
                </select>
              </label>
            )}
            {general && (
              <>
                <label className="d-block mb-3">
                  Tipo
                  <select
                    className="form-select"
                    name="tipo"
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value)}
                  >
                    {Object.entries(tiposActividad).map(([valor, etiqueta]) => (
                      <option key={valor} value={valor}>
                        {etiqueta}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="d-block mb-3">
                  Título
                  <input
                    className="form-control"
                    name="titulo"
                    minLength={3}
                    maxLength={160}
                    required
                    value={tituloManual ?? (visita && elegido?.nombre ? ("Visita comercial · " + elegido.nombre).slice(0, 160) : "")}
                    onChange={(e) => escribirTitulo(e.target.value)}
                  />
                </label>
                <label className="d-block mb-3">
                  Lugar y detalle de la actividad
                  <textarea
                    className="form-control"
                    name="nota"
                    aria-describedby="ayuda-detalle-actividad"
                    placeholder="Ej.: Recorrer comercios de calle Lima, barrio General Paz."
                    maxLength={2000}
                    defaultValue={a?.nota || ""}
                  />
                </label>
                <p id="ayuda-detalle-actividad" className="small text-muted">
                  Indicá dónde y para qué es la actividad. No hace falta repetir
                  los datos del prospecto.
                </p>
                <div className="mb-3">
                  <label className="d-block mb-2">
                    Asociar actividad a
                    <select
                      className="form-select"
                      value={tipoVinculo}
                      disabled={buscando}
                      onChange={(e) => {
                        setTipoVinculo(e.target.value);
                        setVinculo("");
                        setElegido(null);
                        setCoincidencias([]);
                        setBusco(false);
                        setBusqueda("");
                      }}
                    >
                      <option value="ninguno">
                        Actividad general sin contacto
                      </option>
                      <option value="prospecto">
                        Prospecto (no requiere cotización)
                      </option>
                      <option value="negociacion">
                        Negociación existente (opcional)
                      </option>
                    </select>
                  </label>
                  {conProspecto && vinculo ? (
                    <div className="border rounded p-3">
                      <strong>
                        {elegido
                          ? `${elegido.nombre || elegido.prospectos?.nombre} · ${elegido.telefono || elegido.necesidad || ""}`
                          : tipoVinculo === "prospecto"
                            ? "Prospecto asociado a esta actividad"
                            : "Negociación asociada a esta actividad"}
                      </strong>
                      <p className="small mb-2">
                        La actividad se guardará en relación con esta ficha.
                      </p>
                      <div className="d-flex gap-2 flex-wrap">
                        <button
                          type="button"
                          className="btn btn-outline-primary btn-sm"
                          onClick={() => {
                            setVinculo("");
                            setElegido(null);
                          }}
                        >
                          Cambiar
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm"
                          onClick={() => {
                            setVinculo("");
                            setElegido(null);
                            setTipoVinculo("ninguno");
                          }}
                        >
                          Quitar
                        </button>
                      </div>
                    </div>
                  ) : (
                    conProspecto && (
                      <>
                        <label className="d-block">
                          Buscar prospecto por nombre o teléfono
                          <input
                            className="form-control"
                            value={busqueda}
                            disabled={buscando}
                            onChange={(e) => {
                              setBusqueda(e.target.value);
                              setCoincidencias([]);
                              setBusco(false);
                            }}
                            placeholder="Nombre (mínimo 2 caracteres) o teléfono"
                          />
                        </label>
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm mt-1"
                          disabled={buscando || busqueda.trim().length < 2}
                          onClick={buscar}
                        >
                          {buscando
                            ? "Buscando…"
                            : tipoVinculo === "prospecto"
                              ? "Buscar prospecto"
                              : "Buscar negociación"}
                        </button>
                        <label className="d-block mt-2">
                          Elegí una ficha de los resultados
                          <select
                            className="form-select"
                            value={vinculo}
                            required
                            onChange={(e) => {
                              setVinculo(e.target.value);
                              setElegido(
                                coincidencias.find(
                                  (c) => c.id === e.target.value,
                                ),
                              );
                            }}
                          >
                            <option value="">
                              {tipoVinculo === "prospecto"
                                ? "Seleccionar prospecto"
                                : "Seleccionar negociación"}
                            </option>
                            {coincidencias.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.nombre || c.prospectos?.nombre} ·{" "}
                                {c.telefono || c.necesidad}
                                {c.atencion?.vendedor_nombre
                                  ? ` · En atención por ${c.atencion.vendedor_nombre}`
                                  : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        {busco && !buscando && (
                          <p className="small" role="status">
                            {coincidencias.length
                              ? `${coincidencias.length} resultados (máximo 20). Si no aparece, afiná el nombre.`
                              : "No encontramos resultados. Revisá el nombre o teléfono y el tipo de vínculo seleccionado."}
                          </p>
                        )}
                      </>
                    )
                  )}
                  {conProspecto && modo === "programada" && (
                    <p className="small text-muted mt-2">
                      {tipoVinculo === "prospecto" &&
                        "Al agendar sobre un prospecto disponible, queda reservado para vos. "}
                      No crea una cotización ni cambia su estado comercial.
                    </p>
                  )}
                </div>
              </>
            )}
            {general && modo === "programada" && (
              <div className="row">
                <label className="col-md-6 mb-3">
                  Inicio previsto
                  <input
                    className="form-control"
                    type="datetime-local"
                    name="inicio_previsto"
                    required
                    defaultValue={fechaHoraLocal(a?.inicio_previsto)}
                  />
                </label>
                <label className="col-md-6 mb-3">
                  Fin previsto (opcional)
                  <input
                    className="form-control"
                    type="datetime-local"
                    name="fin_previsto"
                    defaultValue={fechaHoraLocal(a?.fin_previsto)}
                  />
                </label>
              </div>
            )}
            {accion === "adelantar" && (
              <>
                <p>Se mantienen el responsable, la duración prevista y la atención del prospecto.</p>
                <label className="d-block mb-3">
                  Nueva fecha y hora de inicio
                  <input
                    className="form-control"
                    type="datetime-local"
                    name="inicio_previsto"
                    required
                    max={fechaHoraLocal(new Date(Date.parse(a.inicio_previsto) - 1))}
                  />
                </label>
              </>
            )}
            {requiereElegir ? (
              <section className="border rounded p-3 mb-3">
                {!consultaActual ? <p role="status">Buscando visitas pendientes…</p>
                  : consultaActual.error ? <>
                    <p role="alert">No pudimos verificar si ya hay una visita.</p>
                    <button type="button" className="btn btn-outline-primary" onClick={() => revisar(n => n + 1)}>Reintentar</button>
                  </> : <>
                    <h3 className="h5">Visitas pendientes</h3>
                    <p>Elegí el turno que querés finalizar para conservar su historial.</p>
                    {consultaActual.turnos.map(t => (
                      <div key={t.id} className="d-flex flex-wrap align-items-center gap-2 mb-2">
                        <span>{t.nombre} · {mostrar(t.fecha)} · {estadosActividad[t.estado]}</span>
                        <button type="button" className="btn btn-primary" onClick={() => cerrarTurno(t.id)}>Finalizar esta visita</button>
                      </div>
                    ))}
                    <button type="button" className="btn btn-link" onClick={() => setConsulta({ ...consultaActual, distinta: true })}>
                      Registrar otra visita distinta
                    </button>
                  </>}
              </section>
            ) : realizadas && (
              <>
                <div className="row">
                  <label className="col-md-6 mb-3">
                    Inicio declarado
                    <input
                      className="form-control"
                      type="datetime-local"
                      name="inicio_real"
                      required
                      readOnly={accion === "finalizar" && !!a.inicio_real}
                      defaultValue={fechaHoraLocal(
                        a?.inicio_real || (Date.parse(a?.inicio_previsto) < Date.now() ? a.inicio_previsto : null),
                      )}
                    />
                  </label>
                  <div className="col-md-6 mb-3">
                    <label className="d-block">
                      Fin declarado
                      <input
                        className="form-control"
                        type="datetime-local"
                        name="fin_real"
                        required
                        disabled={finAhora}
                        defaultValue={inicioAnterior ? "" : fechaHoraLocal(a?.fin_real || new Date())}
                      />
                    </label>
                    {accion === "finalizar" && a.inicio_real && (
                      <label className="d-block mt-2">
                        <input type="checkbox" className="form-check-input me-2"
                          checked={finAhora} onChange={(e) => setFinAhora(e.target.checked)} />
                        Usar la hora actual al guardar
                      </label>
                    )}
                  </div>
                </div>
                {inicioAnterior && <p className="small">El turno es de otro día. Verificá el inicio e indicá cuándo terminó realmente.</p>}
                {visita && accion !== "corregir" ? <ResultadoVisita consultar={consultarCasos} gestion={gestion} registro={tipoVinculo === "prospecto" ? vinculo : null} /> : (
                <>
                <label className="d-block mb-3">
                  Resultado de la actividad
                  <textarea
                    className="form-control"
                    name="resultado"
                    readOnly={!!a?.resultado_visita}
                    aria-describedby="ayuda-resultado-actividad"
                    placeholder="Ej.: Presenté el presupuesto. Solicitó que lo llame el viernes."
                    minLength={3}
                    maxLength={2000}
                    required
                    defaultValue={a?.resultado || ""}
                  />
                </label>
                <p id="ayuda-resultado-actividad" className="small text-muted">
                  {a?.resultado_visita ? "La corrección de horarios conserva el resultado comercial." : <>
                  Contá qué ocurrió, qué se consiguió y qué quedó pendiente.
                  Para registrar una venta o cambiar el estado comercial, usá
                  Cotizaciones.
                  </>}
                </p>
                </>
                )}
              </>
            )}
            {["editar", "adelantar", "cancelar", "corregir"].includes(accion) && (
              <label className="d-block mb-3">
                Motivo del cambio
                <textarea
                  className="form-control"
                  name="motivo"
                  minLength={accion === "adelantar" ? 5 : 3}
                  maxLength={2000}
                  required
                />
              </label>
            )}
            {accion === "iniciar" && (
              <p>
                Se registrará el horario actual como inicio declarado. Esto no
                comprueba presencia ni ubicación.
              </p>
            )}
            {accion === "cancelar" && a?.origen === "visita" && (
              <p>
                Cancelar esta actividad no cambia el estado comercial de
                Cotizaciones. Revisá también esa ficha si corresponde.
              </p>
            )}
            <div className="acciones-registro pie-acciones">
              {!requiereElegir && <button disabled={consultandoCasos} className={accion === "cancelar" ? "btn btn-danger" : "btn btn-primary"} type="submit">
                {ocupado ? "Guardando…" : accion === "adelantar" ? "Adelantar visita"
                  : accion === "cancelar" ? "Confirmar cancelación"
                  : accion === "iniciar" ? "Iniciar ahora"
                  : accion === "finalizar" ? (visita ? "Finalizar visita" : "Finalizar actividad")
                  : accion === "crear" && visita && modo === "programada" ? "Agendar visita"
                  : "Guardar actividad"}
              </button>}
              <button
                className="btn btn-outline-secondary"
                type="button"
                onClick={cerrar}
              >
                Cerrar sin guardar
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

// Usar el directorio completo para mantener los colores entre días y semanas.
export function coloresEquipo(equipo) {
  const paleta = ["#2674d3", "#d46a09", "#099078", "#9653cd", "#ce396a", "#69912c", "#168ba8", "#a66b47"];
  return new Map(equipo.map((p) => p.id).sort().map((id, i) => [
    id, paleta[i] ?? `hsl(${(i * 137.508) % 360} 65% 45%)`,
  ]));
}

export function TimelineDia({
  filas,
  colores,
  dia,
  ahora,
  vendedor,
  usuarioId, destacado,
  seleccionar,
  historial,
}) {
  const actividades = actividadesDelDia(filas, dia, ahora);
  const gestionaVisita = (a) =>
    !vendedor && usuarioId && ["visita", "visita_tecnica"].includes(a.tipo);
  function pasosDisponibles(a) {
    const propia = vendedor || (usuarioId && usuarioId === a.vendedor_id);
    const visita = gestionaVisita(a);
    const pasos = [];
    if (a.estado === "programada") {
      if (propia) pasos.push(["iniciar", "Iniciar"]);
      if (visita && new Date(a.inicio_previsto) > ahora)
        pasos.push(["adelantar", "Adelantar"]);
    }
    if ((propia || visita) && ["programada", "en_curso"].includes(a.estado))
      pasos.push(["finalizar", "Finalizar"]);
    if (a.estado === "programada" && ["visita", "visita_tecnica"].includes(a.tipo) &&
        new Date(a.fin_previsto || a.inicio_previsto) < ahora && pasos.length > 1)
      pasos.reverse();
    return pasos.map(([accion, texto]) => (
      <button key={accion} className="btn btn-primary btn-sm"
        onClick={() => seleccionar(a, accion)}>
        {texto}
      </button>
    ));
  }
  const realizadas = actividades.filter((a) => a.estado === "realizada");
  const nodos = actividades.map((a) => ({
    pasos: pasosDisponibles(a),
    instante: inicioActividad(a),
    actividad: a,
  }));
  if (fechaCordoba(ahora) === dia)
    nodos.push({ instante: ahora.toISOString(), actual: true });
  nodos.sort((a, b) => new Date(a.instante) - new Date(b.instante));
  return (
    <section className="agenda-dia" aria-label={`Actividades del ${dia}`}>
      <h2 className="h4">
        {new Intl.DateTimeFormat("es-AR", {
          timeZone: zonaAgenda,
          weekday: "long",
          day: "numeric",
          month: "long",
        }).format(new Date(`${dia}T12:00:00-03:00`))}
      </h2>
      <p className="agenda-referencia">
        Referencia laboral 08:00–17:00 ·{" "}
        {actividades.filter((a) => a.estado === "realizada").length} realizadas
        · {actividades.filter((a) => a.estado === "programada").length}{" "}
        programadas
      </p>
      {realizadas.length > 0 && <PanelContextual texto="Distribución horaria" titulo={`Distribución del ${dia}`}>
        <p className="small">
          Realizadas:{" "}
          {
            realizadas.filter(
              (a) => franjaActividad(a, dia, ahora) === "Dentro de referencia",
            ).length
          }{" "}
          dentro de referencia ·{" "}
          {
            realizadas.filter(
              (a) => franjaActividad(a, dia, ahora) === "Fuera de referencia",
            ).length
          }{" "}
          fuera ·{" "}
          {
            realizadas.filter(
              (a) => franjaActividad(a, dia, ahora) === "Abarca ambos períodos",
            ).length
          }{" "}
          abarcan ambos períodos. Cada actividad se cuenta una sola vez por día;
          no se calculan horas trabajadas.
        </p>
        <p className="small">
          Orden cronológico, sin escala proporcional. Las franjas se calculan
          sobre horarios declarados si existen; en caso contrario, sobre los
          previstos.
        </p>
      </PanelContextual>}
      {!actividades.length && (
        <p className="alert alert-light">
          Sin actividad registrada para este día. Esto no acredita inactividad
          laboral.
        </p>
      )}
      <ol className="agenda-timeline">
        {nodos.map((n) =>
          n.actual ? (
            <li key="ahora" className="agenda-ahora">
              Ahora · {hora(ahora)}
            </li>
          ) : (
            <li
              key={n.actividad.id}
              id={"turno-"+n.actividad.id}
              tabIndex={destacado===n.actividad.id?-1:undefined}
              aria-current={destacado===n.actividad.id?"true":undefined}
              className={`agenda-hito agenda-${n.actividad.estado}${n.actividad.responsableNombre ? " agenda-equipo" : ""}`}
              style={n.actividad.responsableNombre ? {
                "--color-responsable": colores?.get(n.actividad.vendedor_id),
              } : undefined}
            >
              <article className={destacado===n.actividad.id?"card border-primary border-2":"card"}>
                <div className="card-body">
                  <div className="d-flex flex-wrap gap-2 justify-content-between">
                    <strong>{hora(n.instante)}</strong>
                    <span className="badge bg-light-primary">
                      {estadoVisible(n.actividad, ahora)}
                    </span>
                  </div>
                  {n.actividad.responsableNombre && (
                    <p className="agenda-responsable">
                      <span className="visually-hidden">Responsable: </span>
                      {n.actividad.responsableNombre}
                    </p>
                  )}
                  <h3 className="h5 mt-2">{n.actividad.titulo}</h3>
                  <p className="mb-1">
                    {n.actividad.origen==="seguimiento" ? "Próximo contacto" : n.actividad.tipo === "visita_tecnica"
                      ? "Visita técnica"
                      : tiposActividad[n.actividad.tipo]} ·{" "}
                    {franjaActividad(n.actividad, dia, ahora)}
                  </p>
                    {n.actividad.fin_real
                      ? <small>Finalizó el {mostrar(n.actividad.fin_real)}</small>
                      : n.actividad.fin_previsto && <small>Hasta las {hora(n.actividad.fin_previsto)} (previsto)</small>}
                  {n.actividad.nota && (
                    <p className="agenda-texto">{n.actividad.nota}</p>
                  )}
                  {n.actividad.resultado_visita?.estado === "vendida" && (
                    <p className="mb-1">
                      Precio inicial {monedaArgentina(n.actividad.resultado_visita.precio)}
                      {" · "}Mensualidad {monedaArgentina(n.actividad.resultado_visita.mensualidad)}
                    </p>
                  )}
                  {n.actividad.resultado && (
                    <p className="agenda-texto">
                      <strong>Resultado o motivo: </strong>
                      {n.actividad.resultado}
                    </p>
                  )}
                    <div className="acciones-registro pie-acciones">
                      {n.pasos[0]}
                      <PanelContextual acciones titulo={n.actividad.titulo}
                        texto={n.pasos.length ? "Más acciones" : "Ver detalles"}>
                        {n.pasos.slice(1)}
                    {n.actividad.registro_id && (
                      <Link
                        className="btn btn-outline-primary btn-sm"
                        to={`/prospectos?registro=${n.actividad.registro_id}`}
                      >
                        Abrir prospecto
                      </Link>
                    )}
                    {n.actividad.oportunidad_id && (
                      <Link
                        className="btn btn-outline-primary btn-sm"
                        to={`/cotizaciones?id=${n.actividad.oportunidad_id}`}
                      >
                        Abrir negociación
                        {n.actividad.origen === "visita" && n.actividad.estado==="programada" ? " / datos de seguimiento" : ""}
                      </Link>
                    )}
                        {vendedor && n.actividad.estado === "programada" && n.actividad.origen === "manual" && (
                          <button
                            className="btn btn-outline-primary btn-sm"
                            title="Editar o reprogramar actividad"
                            aria-label="Editar o reprogramar actividad"
                            onClick={() => seleccionar(n.actividad, "editar")}
                          >
                            <IconoAccion accion="editar" /> Editar / reprogramar
                          </button>
                        )}
                    {vendedor && n.actividad.estado === "realizada" && (
                      <button
                        className="btn btn-outline-secondary btn-sm"
                        onClick={() => seleccionar(n.actividad, "corregir")}
                      >
                        Corregir con motivo
                      </button>
                    )}
                    {["programada", "en_curso"].includes(
                      n.actividad.estado,
                    ) && (
                      <button
                        className="btn btn-outline-danger btn-sm"
                        onClick={() => seleccionar(n.actividad, "cancelar")}
                      >
                        Cancelar con motivo
                      </button>
                    )}
                    <button
                      className="btn btn-link btn-sm"
                      onClick={() => historial(n.actividad)}
                    >
                      Historial
                    </button>
                  <small className="d-block">
                    {["visita","seguimiento"].includes(n.actividad.origen)
                      ? "Coordinada desde Cotizaciones"
                      : n.actividad.origen === "prospecto"
                        ? "Asignada desde Prospectos"
                        : "Anotación del vendedor"}
                  </small>
                  <dl className="small mt-2 mb-2">
                    <dt>Horario previsto</dt>
                    <dd>
                      {mostrar(n.actividad.inicio_previsto)}
                      {n.actividad.fin_previsto &&
                        ` → ${mostrar(n.actividad.fin_previsto)}`}
                    </dd>
                    <dt>Horario declarado</dt>
                    <dd>
                      {mostrar(n.actividad.inicio_real)}
                      {n.actividad.fin_real &&
                        ` → ${mostrar(n.actividad.fin_real)}`}
                    </dd>
                    <dt>Carga / última modificación</dt>
                    <dd>
                      {mostrar(n.actividad.creado_en)} /{" "}
                      {mostrar(n.actividad.actualizado_en)}
                    </dd>
                  </dl>
                      </PanelContextual>
                  </div>
                </div>
              </article>
            </li>
          ),
        )}
      </ol>
    </section>
  );
}

function HistorialActividad({ actividad, gestion, cerrar }) {
  const [eventos, setEventos] = useState([]),
    [pagina, setPagina] = useState(0),
    [error, setError] = useState(""),
    [cargando, setCargando] = useState(true);
  const titulo = useRef(null);
  useEffect(() => {
    enfocarPanel(titulo.current);
  }, []);
  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setError("");
    gestion
      .historial(actividad.id, pagina)
      .then((r) => {
        if (vigente) setEventos(r);
      })
      .catch((e) => {
        if (vigente) setError(e.message);
      })
      .finally(() => {
        if (vigente) setCargando(false);
      });
    return () => {
      vigente = false;
    };
  }, [actividad.id, gestion, pagina]);
  return (
    <section className="card">
      <div className="card-body">
        <h2 className="h4" tabIndex={-1} ref={titulo}>
          Historial · {actividad.titulo}
        </h2>
        {actividad.responsableNombre && <p>{actividad.responsableNombre}</p>}
        <button className="btn btn-outline-secondary mb-3" onClick={cerrar}>
          Cerrar historial
        </button>
        {error && <p role="alert">{error}</p>}
        {cargando ? (
          <p role="status">Cargando historial…</p>
        ) : (
          eventos.map((e) => (
            <details key={e.id} className="border-bottom py-2">
              <summary>
                {mostrar(e.ocurrido_en)} · {e.tipo.replaceAll("_", " ")} ·
                versión {e.nuevo.version}
              </summary>
              <p>Actor: {e.actor_id}</p>
              {e.solicitud.datos?.motivo && (
                <p>Motivo: {e.solicitud.datos.motivo}</p>
              )}
              {[
                ["Anterior", e.anterior],
                ["Registrado", e.nuevo],
              ].map(
                ([nombre, s]) =>
                  s && (
                    <div key={nombre}>
                      <strong>{nombre}</strong>
                      <p>
                        {s.titulo} · {estadosActividad[s.estado]}
                        <br />
                        Previsto: {mostrar(s.inicio_previsto)} →{" "}
                        {mostrar(s.fin_previsto)}
                        <br />
                        Declarado: {mostrar(s.inicio_real)} →{" "}
                        {mostrar(s.fin_real)}
                      </p>
                      <p className="agenda-texto">{s.nota}</p>
                      <p className="agenda-texto">{s.resultado}</p>
                    </div>
                  ),
              )}
            </details>
          ))
        )}
        <div className="d-flex flex-wrap gap-2 mt-3">
          <button
            className="btn btn-outline-secondary"
            disabled={cargando || pagina === 0}
            onClick={() => setPagina(pagina - 1)}
          >
            Anteriores
          </button>
          <button
            className="btn btn-outline-secondary"
            disabled={cargando || eventos.length < 20}
            onClick={() => setPagina(pagina + 1)}
          >
            Más antiguos
          </button>
        </div>
      </div>
    </section>
  );
}

export function AgendaPagina({ gestion, perfil }) {
  const permitido =
    perfil?.activo === true &&
    ["administrador", "vendedor"].includes(perfil.rol);
  return permitido ? (
    <AgendaAutorizada key={`${perfil.id}-${perfil.rol}`} gestion={gestion} perfil={perfil} />
  ) : (
    <div className="alert alert-warning">
      Agenda está disponible para vendedores y administración. Podés programar
      visitas directamente sobre un prospecto, sin cotización.
    </div>
  );
}
function AgendaAutorizada({ gestion, perfil }) {
  const esVendedor = perfil.rol === "vendedor";
  const { state } = useLocation();
  const [parametros, cambiarParametros] = useSearchParams(),
    enlace = parametros.get("id");
  const [fecha, setFecha] = useState(fechaCordoba()),
    [semanal, setSemanal] = useState(false),
    [responsable, setResponsable] = useState("");
  const [equipo, setEquipo] = useState([]),
    [filas, setFilas] = useState([]),
    [error, setError] = useState("");
  const [cargando, setCargando] = useState(false),
    [actualizacion, setActualizacion] = useState(null),
    [revision, setRevision] = useState(0),
    [ahora, setAhora] = useState(new Date());
  const [seleccion, setSeleccion] = useState(null),
    [historial, setHistorial] = useState(null),
    [siguiente,setSiguiente]=useState(null),
    [mensaje, setMensaje] = useState("");
  const dias = diasVista(fecha, semanal),
    desde = dias[0],
    hasta = dias.at(-1);
  useEffect(() => {
    if (!esVendedor || parametros.get("nueva") !== "visita") return;
    setMensaje("");
    setSeleccion({ accion: "crear", contacto: state?.contacto });
    cambiarParametros({}, { replace: true });
  }, [esVendedor, parametros, state, cambiarParametros]);
  useEffect(() => {
    if (!enlace) return;
    let vigente = true;
    gestion
      .actividad(enlace)
      .then((a) => {
        if (!vigente) return;
        if (!a || (esVendedor && a.vendedor_id !== perfil.id)) {
          setMensaje("La actividad no está disponible para tu cuenta.");
          return;
        }
        setFecha(fechaCordoba(inicioActividad(a)));
        setSemanal(false);
        if (!esVendedor) setResponsable(a.vendedor_id);
        setMensaje(`Actividad: ${a.titulo}`);
      })
      .catch((e) => {
        if (vigente) setMensaje(e.message);
      });
    return () => {
      vigente = false;
    };
  }, [gestion, enlace, esVendedor, perfil.id]);
  useEffect(() => {
    let vigente = true,
      solicitando = false;
    setFilas([]);
    setActualizacion(null);
    setError("");
    async function cargar() {
      if (solicitando) return;
      solicitando = true;
      setCargando(true);
      try {
        const vista = await gestion.consultarVista({ perfil, responsable, desde, hasta });
        if (vigente) {
          setEquipo(vista.equipo);
          setFilas(vista.filas);
          setError("");
          setActualizacion(new Date());
        }
      } catch (e) {
        if (vigente) setError(e.message);
      } finally {
        solicitando = false;
        if (vigente) {
          setCargando(false);
          setAhora(new Date());
        }
      }
    }
    cargar();
    const intervalo = setInterval(cargar, 30000);
    window.addEventListener("focus", cargar);
    return () => {
      vigente = false;
      clearInterval(intervalo);
      window.removeEventListener("focus", cargar);
    };
  }, [gestion, perfil, responsable, desde, hasta, revision]);
  const [pendientes,setPendientes]=useState([]);
  const [errorPendientes,setErrorPendientes]=useState("");
  useEffect(()=>{
    let vivo=true;
    if(actualizacion && gestion.pendientes) gestion.pendientes().then(lista=>{
      if(vivo){setPendientes(lista);setErrorPendientes("")}
    }).catch(e=>{if(vivo)setErrorPendientes(e.message)});
    return ()=>{vivo=false}
  },[actualizacion,gestion]);
  const anteriores=pendientes.filter(a=>(!responsable||a.persona===responsable)&&fechaCordoba(a.fecha)<fechaCordoba(ahora));
  const enfocado=!!enlace && filas.some(a=>a.id===enlace);
  useEffect(()=>{
    if(enfocado) document.getElementById("turno-"+enlace)?.focus();
  },[enfocado,enlace,fecha]);
  function seleccionar(actividad, accion) {
    setHistorial(null);
    setSiguiente(null);
    setSeleccion({ actividad, accion });
    setMensaje("");
  }
  async function guardar(entrada) {
    const idGuardado = await gestion.guardar(entrada);
    if (entrada.accion === "finalizar") {
      if (idGuardado !== entrada.id) throw new Error("No se confirmó el cierre de esta actividad. Actualizá la agenda.");
      setPendientes(lista => lista.filter(t => t.id !== entrada.id));
    }
    const tarea=seleccion?.actividad;
    const caso=tarea?.oportunidad_id||entrada.datos.oportunidad_id;
    const contacto=tarea?.registro_id||entrada.datos.registro_id;
    setSiguiente(entrada.datos.estado_venta==="no_vendida"?(caso?{ruta:"/cotizaciones?vista=negociaciones&id="+caso,texto:"Revisar cotización y próximo paso"}:contacto?{ruta:"/prospectos?contacto="+contacto,texto:"Abrir contacto para programar seguimiento"}:null):null);
    const inicio = entrada.datos.inicio_real || entrada.datos.inicio_previsto;
    if (inicio) setFecha(fechaCordoba(inicio));
    setSeleccion(null);
    setMensaje(entrada.accion === "adelantar" ? "Visita adelantada. Se conservó el responsable."
      : entrada.datos.estado_venta === "vendida" ? "Visita finalizada. Podés consultar la venta en Ventas concretadas."
      : entrada.datos.estado_venta === "no_vendida" ? "Visita finalizada. Consultá el motivo en Ventas concretadas, en la sección de visitas sin venta."
      : entrada.accion === "crear" && entrada.datos.estado === "programada" ? "Actividad agendada para el " + mostrar(inicio) + "."
      : "Actividad guardada.");
    setRevision((r) => r + 1);
  }
  function cambiarContexto(fn) {
    setSeleccion(null);
    setHistorial(null);
    setMensaje("");
    setSiguiente(null);
    fn();
  }
  const colores = coloresEquipo(equipo);
  return (
    <div className="agenda-pagina">
      <header className="cabecera-tarea">
        <div>
          <h1>{esVendedor ? "Mi agenda" : "Agenda del equipo"}</h1>
        </div>
        {esVendedor ? (
          <button className="btn btn-primary" onClick={() => seleccionar(null, "crear")}>
            Registrar actividad
          </button>
        ) : (
          <div className="acciones-cabecera">
            <Link className="btn btn-primary" to="/prospectos?agendar=1">Agendar visita técnica</Link>
            <Link className="link-informe" to="/agenda?llamadas=1">Llamadas de agentes</Link>
          </div>
        )}
      </header>
      <section className="card consulta-agenda">
        <div className="card-body">
          <div className="agenda-controles">
            {!esVendedor && (
              <label>
                <span className="visually-hidden">Responsable</span>
                <select
                  className="form-select"
                  value={responsable}
                  onChange={(e) =>
                    cambiarContexto(() => setResponsable(e.target.value))
                  }
                >
                  <option value="">Todo el equipo</option>
                  {ordenarAlfabeticamente(equipo).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                      {!p.activo ? " · Inactivo" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span className="visually-hidden">Fecha</span>
              <input
                className="form-control"
                type="date"
                required
                value={fecha}
                onChange={(e) => {
                  if (e.target.value)
                    cambiarContexto(() => setFecha(e.target.value));
                }}
              />
            </label>
            <div className="vistas-listado periodo-agenda" role="group" aria-label="Vista de la agenda">
              {[false,true].map(semana => <button key={String(semana)} aria-pressed={semanal===semana} onClick={()=>cambiarContexto(()=>setSemanal(semana))}>{semana?"Semana":"Día"}</button>)}
            </div>
            <div className="agenda-periodo" role="group" aria-label="Navegar por la agenda">
              <button className="btn btn-outline-secondary"
                onClick={() => cambiarContexto(() => setFecha(sumarDias(fecha, semanal ? -7 : -1)))}>
                Anterior
              </button>
              <button className="btn btn-outline-secondary"
                onClick={() => cambiarContexto(() => setFecha(fechaCordoba()))}>
                Hoy
              </button>
              <button className="btn btn-outline-secondary"
                onClick={() => cambiarContexto(() => setFecha(sumarDias(fecha, semanal ? 7 : 1)))}>
                Siguiente
              </button>
            </div>
          </div>
          <div className="agenda-ayuda">
            <button
              className="btn btn-outline-primary"
              onClick={() => setRevision((r) => r + 1)}
              disabled={cargando}
            >
              Actualizar
            </button>
          <PanelContextual texto="Guía de agenda" titulo="Agenda y recordatorios">
            {esVendedor && <>
          <p>
            Agenda organiza lo que vas a hacer y registra lo que hiciste. No es
            un paso obligatorio para crear un contacto.
          </p>
          <p>
            Para agendar una visita no necesitás una cotización: elegí Registrar
            actividad, Visita comercial y buscá el prospecto por nombre o
            teléfono. Si todavía no existe,{" "}
            <Link to="/prospectos?nuevo=1">cargá un prospecto</Link>. Si ya
            existe, <Link to="/prospectos">buscá el prospecto</Link>.
          </p>
          <p>
            Al finalizar una visita, indicá si se vendió y completá los datos
            del resultado. Podés consultarlo en <Link to="/ventas">Ventas concretadas</Link>.
            Las visitas coordinadas desde Cotizaciones ya figuran en Agenda.
          </p>
            </>}
            <p>La agenda se comparte con administración. Las actividades declaradas no acreditan presencia ni ubicación.</p>
            <p className="small mt-3 mb-0">
              Actualización cada 30 segundos y al volver a la ventana.{" "}
              {actualizacion && `Última consulta: ${mostrar(actualizacion)}.`}{" "}
              La campana avisa al asignar o adelantar una visita técnica.
              Los recordatorios aparecen desde 30 minutos antes y hasta 24 horas
              después. No se envían avisos externos.
            </p>
          </PanelContextual>
          </div>
        </div>
      </section>
      {errorPendientes?<p role="alert">{errorPendientes}</p>:anteriores.length>0&&<PanelContextual clase="pendientes-anteriores" texto={`Pendientes de días anteriores (${anteriores.length})`} titulo="Pendientes de días anteriores">
        <ul className="mt-2 mb-0">{anteriores.map(a=><li key={a.id}>
          <Link to={"/agenda?id="+a.id}>{mostrar(a.fecha)} · {a.nombre}</Link> · {a.estado==="en_curso"?"Sin finalizar":"Sin inicio registrado"}
          {!esVendedor && " · "+(equipo.find(p=>p.id===a.persona)?.nombre||"Sin identificar")}
        </li>)}</ul>
      </PanelContextual>}
      {mensaje && (
        <p className="alert alert-info" role="status">
          {mensaje} {siguiente&&<Link to={siguiente.ruta}>{siguiente.texto}</Link>}
        </p>
      )}
      {error && (
        <p className="alert alert-danger" role="alert">
          {error} La información puede no estar actualizada.
        </p>
      )}
      {seleccion && (
        <FormularioActividad
          key={`${seleccion.actividad?.id || "nueva"}-${seleccion.accion}`}
          seleccion={seleccion}
          gestion={gestion}
          finalizarExistente={turno => seleccionar(turno, "finalizar")}
          guardar={guardar}
          cerrar={() => setSeleccion(null)}
        />
      )}
      {historial && (
        <Modal
          titulo="Historial de actividad"
          cerrar={() => setHistorial(null)}
        >
          <HistorialActividad
            key={historial.id}
            actividad={historial}
            gestion={gestion}
            cerrar={() => setHistorial(null)}
          />
        </Modal>
      )}
      {cargando && !actualizacion && <p role="status">Cargando agenda…</p>}
      {actualizacion && (
        <div className={semanal ? "agenda-semana" : ""}>
          {dias.map((dia) => (
            <TimelineDia
              key={dia}
              colores={colores}
              filas={filas}
              dia={dia}
              ahora={ahora}
              vendedor={esVendedor}
              usuarioId={perfil.id} destacado={enlace}
              seleccionar={seleccionar}
              historial={(a) => {
                setSeleccion(null);
                setHistorial(a);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
import { Modal } from "../../../shared/ui/Modal.jsx";
