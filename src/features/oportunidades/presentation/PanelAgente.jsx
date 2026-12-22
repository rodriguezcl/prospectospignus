import { useEffect, useState } from "react";
import { ResultadosAgente } from "./ResultadosAgente.jsx";
import { Link, useSearchParams } from "react-router-dom";
import { fechaCordoba } from "../../../shared/domain/fechaCordoba.js";
import { FiltroUbicacionComercial } from "../../../shared/ui/UbicacionComercial.jsx";
import { mostrarFecha } from "../domain/circuito.js";
import {
  agruparRecuperaciones,
  resultadosContacto,
} from "../domain/recuperacion.js";

const grupos = {
  propias: "Mis recuperaciones",
  hoy: "Para hoy",
  vencidas: "Vencidas",
  libres: "Sin asignar",
  cerradas: "Finalizadas",
  nuevas: "Nuevas sin gestión",
  vencer: "Ofertas por vencer",
  ventas: "Ventas recuperadas",
  futuras: "Próximas",
  hechas: "Realizadas",
};
const indicadores = ["vencidas", "hoy", "nuevas", "vencer", "libres", "ventas"];
const bandeja = ["propias", "hoy", "vencidas", "libres", "cerradas"];
const llamadas = ["vencidas", "hoy", "futuras", "hechas"];

export function PanelAgente({
  gestion,
  perfil,
  modo = "bandeja",
  revision = 0,
}) {
  const [params, set] = useSearchParams();
  const inicio = modo === "inicio",
    agenda = modo === "agenda",
    admin = perfil.rol === "administrador";
  const [datos, cargar] = useState(null),
    [error, fallar] = useState(""),
    [version, refrescar] = useState(0);
  const [ocupado, ocupar] = useState(false),
    [aviso, informar] = useState("");
  const [ahora, reloj] = useState(Date.now);
  const [texto, buscar] = useState(""),
    [zona, filtrar] = useState(""),
    [limite, ampliar] = useState(20);
  const [persona, elegir] = useState(admin ? params.get("persona") || "" : "");
  const grupo = params.get("grupo");
  const opciones = agenda ? llamadas : bandeja;
  const actual =
    opciones.includes(grupo) || (!agenda && indicadores.includes(grupo))
      ? grupo
      : agenda
        ? "hoy"
        : "propias";
  const pedido = params.get("mes");
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido)
    ? pedido
    : fechaCordoba(ahora).slice(0, 7);
  useEffect(() => {
    let vigente = true;
    fallar("");
    gestion
      .cartera(mes)
      .then((d) => {
        if (vigente) {
          cargar(d);
          reloj(Date.now());
        }
      })
      .catch((e) => {
        if (vigente) fallar(e.message);
      });
    return () => {
      vigente = false;
    };
  }, [gestion, revision, version, mes]);
  useEffect(() => {
    const actualizar = () => {
      if (!document.hidden && !params.has("id") && !ocupado)
        refrescar((v) => v + 1);
    };
    const t = setInterval(actualizar, 60000);
    window.addEventListener("focus", actualizar);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", actualizar);
    };
  }, [params, ocupado]);
  useEffect(() => ampliar(20), [actual, texto, zona, persona, mes]);
  const filas = agruparRecuperaciones(datos, ahora, persona);
  async function disponibilidad() {
    ocupar(true);
    fallar("");
    informar("");
    try {
      await gestion.disponibilidad(!datos.disponible);
      informar(
        datos.disponible
          ? "Pausaste las asignaciones nuevas. Conservás tus casos."
          : "Ya podés recibir recuperaciones.",
      );
      refrescar((v) => v + 1);
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
    }
  }
  function cambiar(valores) {
    const q = new URLSearchParams(params);
    for (const [k, v] of Object.entries(valores)) q.set(k, v);
    set(q);
  }
  const visibles = filas[actual].filter(
    (c) =>
      (!zona || (c.ubicacion_comercial || "sin_clasificar") === zona) &&
      [c.nombre, c.telefono, c.necesidad, c.derivado, c.objecion]
        .join(" ")
        .toLowerCase()
        .includes(texto.trim().toLowerCase()),
  );
  const historial = actual === "hechas";
  const mensual = ["ventas", "cerradas", "hechas"].includes(actual);
  const pestañas = opciones.includes(actual) ? opciones : [...opciones, actual];
  return (
    <section className="mb-4">
      {(inicio || agenda) && (
        <header className="cabecera-tarea">
          <h1>{inicio ? "Mi jornada" : "Agenda de llamadas"}</h1>
          <div className="acciones-cabecera">
            {inicio ? (
              <>
                <Link className="btn btn-primary" to="/prospectos?nuevo=1">
                  Nuevo prospecto
                </Link>
                <Link className="btn btn-outline-primary" to="/recuperacion">
                  Mis recuperaciones
                </Link>
              </>
            ) : admin ? (
              <Link className="btn btn-outline-primary" to="/agenda">
                Agenda de visitas
              </Link>
            ) : (
              <Link className="btn btn-outline-primary" to="/recuperacion">
                Ver recuperaciones
              </Link>
            )}
            <button
              className="btn btn-outline-secondary"
              onClick={() => refrescar((v) => v + 1)}
            >
              Actualizar
            </button>
          </div>
        </header>
      )}
      {error && (
        <p className="alert alert-danger" role="alert">
          {error}
        </p>
      )}
      {!datos && !error && <p role="status">Consultando recuperaciones…</p>}
      {datos && !error && (
        <>
          {!agenda && (
            <div className="d-flex flex-wrap gap-3 align-items-center mb-3">
              <label className="form-check form-switch m-0">
                <input
                  type="checkbox"
                  role="switch"
                  className="form-check-input"
                  checked={datos.disponible}
                  onChange={disponibilidad}
                  disabled={ocupado}
                />{" "}
                Disponible para recibir recuperaciones
              </label>
              {datos.disponible && filas.libres.length > 0 && (
                <Link to="/recuperacion?grupo=libres">
                  Sin asignar ({filas.libres.length})
                </Link>
              )}
              {aviso && <span role="status">{aviso}</span>}
            </div>
          )}
          {inicio ? (
            <>
              <h2 className="h5">Para atender ahora</h2>
              <div className="row g-3 mb-4">
                {indicadores.map((k) => (
                  <div className="col-6 col-lg-4" key={k}>
                    <Link
                      className="card card-body mb-0 h-100 border"
                      to={"/recuperacion?grupo=" + k}
                    >
                      <strong
                        className={
                          "h3 mb-1 " +
                          (k === "vencidas" && filas[k].length
                            ? "text-danger"
                            : k === "ventas"
                              ? "text-success"
                              : "")
                        }
                      >
                        {filas[k].length}
                      </strong>
                      {k === "ventas"
                        ? "Ventas recuperadas del mes"
                        : k === "hoy"
                          ? "Contactar hoy"
                          : k === "vencidas"
                            ? "Llamadas vencidas"
                            : grupos[k]}
                    </Link>
                  </div>
                ))}
              </div>
              <Link to="/agenda" className="btn btn-outline-primary mb-3">
                Agenda de llamadas
              </Link>
              <ResultadosAgente
                gestion={gestion}
                mes={mes}
                revision={version}
              />
            </>
          ) : (
            <div className="card card-body">
              {admin && (
                <label className="mb-3">
                  Agente
                  <select
                    className="form-select"
                    value={persona}
                    onChange={(e) => elegir(e.target.value)}
                  >
                    <option value="">Todo el equipo</option>
                    {datos.agentes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div
                className="d-flex flex-wrap gap-2 mb-3"
                role="group"
                aria-label="Filtrar por estado"
              >
                {pestañas.map((k) => (
                  <button
                    key={k}
                    aria-pressed={actual === k}
                    className={
                      "btn " +
                      (actual === k ? "btn-primary" : "btn-outline-primary")
                    }
                    onClick={() => cambiar({ grupo: k })}
                  >
                    {grupos[k]} ({filas[k].length})
                  </button>
                ))}
              </div>
              {!agenda && (
                <FiltroUbicacionComercial valor={zona} cambiar={filtrar} />
              )}
              <div className="d-flex gap-2 flex-wrap mb-3 align-items-end">
                <label className="flex-grow-1">
                  Buscar por prospecto o necesidad
                  <input
                    type="search"
                    className="form-control"
                    value={texto}
                    onChange={(e) => buscar(e.target.value)}
                  />
                </label>
                {mensual && (
                  <label>
                    Mes{" "}
                    <input
                      type="month"
                      className="form-control"
                      value={mes}
                      onChange={(e) =>
                        e.target.value && cambiar({ mes: e.target.value })
                      }
                    />
                  </label>
                )}
                {(zona || texto) && (
                  <button
                    className="btn btn-outline-secondary"
                    onClick={() => {
                      buscar("");
                      filtrar("");
                    }}
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
              {actual === "libres" && (
                <p>
                  Distribuir envía el caso al agente disponible con menos
                  recuperaciones abiertas.
                </p>
              )}
              {!visibles.length ? (
                <p role="status">No hay casos para esta selección.</p>
              ) : (
                <div className="table-responsive">
                  <table className="table tabla-adaptable align-middle">
                    <thead>
                      <tr>
                        <th>Prospecto</th>
                        <th>{admin ? "Agente" : "Derivado por"}</th>
                        <th>{historial ? "Resultado" : "Objeción"}</th>
                        <th>{mensual ? "Fecha" : "Próximo contacto"}</th>
                        <th>Estado</th>
                        <th>Acción</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibles.slice(0, limite).map((c) => (
                        <tr key={c.evento || c.id}>
                          <td data-label="Prospecto">
                            <strong>{c.nombre}</strong>
                            <small className="d-block">{c.necesidad}</small>
                          </td>
                          <td data-label={admin ? "Agente" : "Derivado por"}>
                            {admin
                              ? datos.agentes.find((a) => a.id === c.persona)
                                  ?.nombre || "Sin identificar"
                              : c.derivado || "Sin identificar"}
                          </td>
                          <td data-label={historial ? "Resultado" : "Objeción"}>
                            {historial
                              ? resultadosContacto[c.resultado]
                              : c.objecion || "Sin registrar"}
                          </td>
                          <td data-label="Horario de Córdoba">
                            {mostrarFecha(c.cierre || c.fecha)}
                          </td>
                          <td data-label="Estado">
                            {historial ? (
                              "Realizada"
                            ) : c.cierre ? (
                              c.estado === "ganada" ? (
                                "Vendida"
                              ) : (
                                "Sin venta"
                              )
                            ) : !c.persona ? (
                              "Sin asignar"
                            ) : c.vencida ? (
                              <strong className="text-danger">Vencida</strong>
                            ) : c.fecha ? (
                              "Programada"
                            ) : (
                              "Sin fecha"
                            )}
                          </td>
                          <td data-label="Acción">
                            <Link
                              className="btn btn-outline-primary"
                              to={
                                "/recuperacion?" +
                                new URLSearchParams({
                                  id: c.id,
                                  grupo: actual,
                                  mes,
                                  ...(agenda
                                    ? { desde: "agenda", persona }
                                    : {}),
                                })
                              }
                            >
                              {mensual ? "Ver detalle" : "Gestionar"}
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {limite < visibles.length && (
                <button
                  className="btn btn-outline-primary"
                  onClick={() => ampliar((n) => n + 20)}
                >
                  Ver más
                </button>
              )}
            </div>
          )}
          <small>Actualizado el {mostrarFecha(datos.corte)} · Córdoba</small>
        </>
      )}
    </section>
  );
}
