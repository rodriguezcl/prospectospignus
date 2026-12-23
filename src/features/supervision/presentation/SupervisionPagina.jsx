import { PanelContextual } from "../../../shared/ui/PanelContextual.jsx";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { agrupar } from "../domain/cartera.js";
import {
  fechaCordoba,
  zonaAgenda,
} from "../../../shared/domain/fechaCordoba.js";
import { Modal } from "../../../shared/ui/Modal.jsx";
import { Reglas } from "./Reglas.jsx";
import "./supervision.css";

const titulos = {
  curso: "Visitas en curso",
  anteriores: "Días anteriores sin inicio",
  demoradas: "Hoy sin inicio registrado",
  hoy: "Resto de hoy",
  proximas: "Próximos 7 días · desde mañana",
  libres: "Sin vendedor",
  sinIntento: "Sin intento registrado",
  retomar: "Ofertas por retomar",
  vencidas: "Ofertas vencidas",
  atrasados: "Seguimientos vencidos",
  contactos: "Prospectos",
  visitas: "Visitas pendientes",
  casos: "Negociaciones abiertas",
  preparacion: "En preparación",
  ofertas: "Presentadas",
  sinPaso: "Sin próximo paso",
  recuperacion: "Recuperación",
  sinAgente: "Sin agente",
  sinGestion: "Asignadas sin fecha",
  recuperacionVencida: "Recuperaciones vencidas",
  ventas: "Ventas del mes",
};
const turnos = ["curso", "anteriores", "demoradas", "hoy", "proximas"];
const urgentes = [
  "libres",
  "sinIntento",
  "retomar",
  "vencidas",
  "atrasados",
  "sinAgente",
];
const detalle = [
  "contactos",
  "visitas",
  "casos",
  "preparacion",
  "ofertas",
  "sinPaso",
  "recuperacion",
  "sinGestion",
  "recuperacionVencida",
  "ventas",
];
const mostrar = (v) =>
  v
    ? new Intl.DateTimeFormat("es-AR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: zonaAgenda,
      }).format(new Date(v))
    : "Sin fecha";
const vacio = { casos: [], ventas: [], contactos: [], equipo: [] };
const destino = (vista, persona, mes) =>
  "/supervision?" + new URLSearchParams({ vista, persona, mes });
const origen = (c) =>
  c.estado === "recuperacion"
    ? "/recuperacion?id="
    : "/cotizaciones?vista=negociaciones&id=";
const nombreResultado = {
  sin_respuesta: "Sin respuesta",
  contactado: "Contacto efectivo",
  interesado: "Interesado",
  llamar: "Pidió otra llamada",
};

export function SupervisionPagina({
  gestion,
  perfil,
  compacto = false,
  persona = "",
  mes,
  revision,
  renderAtencion,
  renderAgentes,
}) {
  const [params, set] = useSearchParams();
  const admin = perfil.rol === "administrador";
  const periodo = mes || params.get("mes") || fechaCordoba().slice(0, 7);
  const quien = compacto ? persona : params.get("persona") || "";
  const [seleccion, cambiar] = useState("");
  const filtro = params.get("vista");
  const vista = compacto
    ? seleccion
    : Object.hasOwn(titulos, filtro)
      ? filtro
      : "contactos";
  const [datos, guardar] = useState(null),
    [error, fallar] = useState(""),
    [contador, actualizar] = useState(0);
  const [buscar, escribir] = useState(""),
    [limite, ampliar] = useState(25);
  const [vinculo, vincular] = useState(null);
  const recargar = () => actualizar((i) => i + 1);
  useEffect(() => {
    let vivo = true;
    guardar(null);
    fallar("");
    (admin
      ? gestion.cargar(periodo)
      : gestion
          .pendientes()
          .then((pendientes) => ({ ...vacio, pendientes, corte: new Date() }))
    )
      .then((d) => {
        if (vivo) guardar(d);
      })
      .catch((e) => {
        if (vivo) fallar(e.message);
      });
    return () => {
      vivo = false;
    };
  }, [gestion, admin, periodo, revision, contador]);
  useEffect(() => {
    escribir("");
    ampliar(25);
  }, [vista, quien]);
  if (error)
    return (
      <p role="alert">
        {error}{" "}
        <button className="btn btn-outline-primary" onClick={recargar}>
          Reintentar
        </button>
      </p>
    );
  if (!datos) return <p role="status">Consultando pendientes…</p>;
  const grupos = agrupar(datos, quien);
  const personaDe = (id) =>
    datos.equipo.find((p) => p.id === id)?.nombre ||
    (id ? "Responsable anterior" : "Sin asignar");
  const filas = (Object.hasOwn(titulos, vista) ? grupos[vista] : []).filter(
    (f) =>
      (f.nombre + " " + (f.necesidad || ""))
        .toLowerCase()
        .includes(buscar.toLowerCase().trim()),
  );
  function abrir(clave) {
    const contenido = <>{indicador(clave)}<i aria-hidden="true" className="bi bi-chevron-right" /></>;
    return admin ? <Link key={clave} to={destino(clave, quien, periodo)}>{contenido}</Link>
      : <button key={clave} onClick={() => cambiar(clave)}>{contenido}</button>;
  }
  function grupo(titulo, claves) {
    const pendientes = claves.filter(k=>grupos[k].length);
    return <section className="bloque-pendientes">
      <h3>{titulo}</h3>
      {pendientes.length ? pendientes.map(abrir) : <p>Sin pendientes</p>}
    </section>;
  }
  function indicador(k) {
    return (
      <>
        <strong
          className={
            grupos[k].length &&
            ["anteriores", "vencidas", "atrasados", "sinAgente"].includes(k)
              ? "text-danger"
              : ""
          }
        >
          {grupos[k].length}
        </strong>
        <span>{titulos[k]}</span>
      </>
    );
  }
  const lista = (
    <>
      <h2 className="h5 mt-3">
        {titulos[vista]} · {filas.length}
      </h2>
      <input
        type="search"
        className="form-control mb-2"
        placeholder="Buscar por nombre o necesidad"
        aria-label="Buscar en esta lista"
        value={buscar}
        onChange={(e) => escribir(e.target.value)}
      />
      {!filas.length && <p>Sin resultados para esta selección.</p>}
      {filas.slice(0, limite).map((f) => {
        const registro = f.tipo ? f.registro : f.necesidad ? f.registro : f.id;
        const contacto = datos.contactos.find((c) => c.id === registro);
        const pendientes = datos.pendientes.filter(
          (a) => registro && a.registro === registro,
        );
        const casos = datos.casos.filter(
          (c) => registro && c.registro === registro,
        );
        const caso = !!f.necesidad;
        const atencion = contacto && {
          registro_id: registro,
          vendedor_id: contacto.persona,
          vendedor_nombre: personaDe(contacto.persona),
          version: contacto.version,
          visitas: pendientes
            .filter((a) => a.tipo === "visita_tecnica" || a.tipo === "visita")
            .map((a) => ({
              id: a.id,
              inicio: a.fecha,
              responsable: personaDe(a.persona),
            })),
          visitas_tecnicas: pendientes
            .filter((a) => a.tipo === "visita_tecnica")
            .map((a) => personaDe(a.persona)),
        };
        return (
          <article className="sup-fila" key={f.id + "-" + (f.ciclo || 0)}>
            <div>
              <strong>{f.nombre}</strong>
              {admin && (f.tipo || caso || vista === "ventas") && (
                <div>
                  {f.tipo
                    ? "Actividad"
                    : caso
                      ? f.compartida
                        ? "Atención del contacto"
                        : "Negociación"
                      : "Cierre"}{" "}
                  · {personaDe(f.persona)}
                </div>
              )}
              {caso && contacto && contacto.persona !== f.persona && (
                <small>
                  Atención del contacto · {personaDe(contacto.persona)}
                </small>
              )}
              {f.tipo && (
                <div>
                  {mostrar(f.fecha)} ·{" "}
                  {f.estado === "en_curso" ? "En curso" : "Programada"}
                </div>
              )}
              {caso && (
                <>
                  <div>{f.necesidad}</div>
                  <small>
                    Última actualización {mostrar(f.ultima)} · Próxima acción{" "}
                    {mostrar(f.proxima)}
                  </small>
                  {f.resumen && (
                  <p className="texto-con-saltos mb-0">{f.resumen}</p>
                  )}
                  {f.oferta && (
                    <div>
                      Presentada {mostrar(f.oferta)} ·{" "}
                      {Date.parse(f.vence) <= Date.parse(datos.corte)
                        ? "Venció"
                        : "Vence"}{" "}
                      {mostrar(f.vence)}
                    </div>
                  )}
                  {f.estado === "recuperacion" && (
                    <div>En recuperación desde {mostrar(f.desde)}</div>
                  )}
                </>
              )}
              {!caso && !f.tipo && vista !== "ventas" && (
                <>
                  <small>
                    {f.tomado_en
                      ? "Asignado " + mostrar(f.tomado_en)
                      : "Sin vendedor desde " + mostrar(f.desde)}
                    {f.lectura && " · Aviso leído " + mostrar(f.lectura)}
                  </small>
                  <div>
                    {f.ultima
                      ? nombreResultado[f.resultado] +
                        " · " +
                        f.canal +
                        " · " +
                        mostrar(f.ultima) +
                        " · " +
                        personaDe(f.actor_id)
                      : f.intento
                        ? "Actividad comercial registrada"
                        : "Sin contacto registrado"}
                  </div>
                  {casos.map((c) => (
                    <div key={c.id}>
                      <Link to={origen(c) + c.id}>{c.necesidad}</Link> ·{" "}
                      {c.compartida
                        ? "Primera oferta pendiente"
                        : personaDe(c.persona)}{" "}
                      · {mostrar(c.proxima)}
                    </div>
                  ))}
                </>
              )}
              {vista === "ventas" && (
                <div>
                  {f.directa ? "Venta directa en Agenda" : "Con negociación"}
                </div>
              )}
              {!f.tipo &&
                vista !== "ventas" &&
                pendientes.map((a) => (
                  <div key={a.id}>
                    <Link to={"/agenda?id=" + a.id}>
                      {a.nombre} · {mostrar(a.fecha)}
                    </Link>{" "}
                    · {personaDe(a.persona)}
                  </div>
                ))}
            </div>
            <div className="d-flex flex-wrap align-items-center gap-2">
              {f.tipo ? (
                <>
                  <Link
                    className="btn btn-outline-primary"
                    to={"/agenda?id=" + f.id}
                  >
                    Ver visita
                  </Link>
                  {!f.registro && !f.caso && admin && (
                    <button
                      className="btn btn-outline-primary"
                      onClick={() => vincular(f)}
                    >
                      Vincular contacto
                    </button>
                  )}
                </>
              ) : caso || vista === "ventas" ? (
                <Link
                  className="btn btn-outline-primary"
                  to={f.directa ? "/agenda?id=" + f.id : origen(f) + f.id}
                >
                  {caso ? "Revisar" : "Ver detalle"}
                </Link>
              ) : (
                <>
                  {renderAtencion?.({ ...f, atencion }, recargar)}
                  <Link
                    className="btn btn-outline-primary"
                    to={"/prospectos?registro=" + f.id}
                  >
                    Ficha
                  </Link>
                </>
              )}
            </div>
          </article>
        );
      })}
      {limite < filas.length && (
        <button
          className="btn btn-outline-primary"
          onClick={() => ampliar(limite + 25)}
        >
          Ver más
        </button>
      )}
    </>
  );
  return (
    <section className={compacto ? "supervision resumen-hoy card card-body" : "supervision card card-body mb-3"}>
      {!compacto ? (
        <>
          <h1>Supervisión</h1>
          <div className="d-flex flex-wrap gap-2 align-items-end">
            <label>
              Responsable
              <select
                className="form-select"
                value={quien}
                onChange={(e) =>
                  set({ vista, persona: e.target.value, mes: periodo })
                }
              >
                <option value="">Todo el equipo</option>
                <option value={perfil.id}>Mi trabajo</option>
                {datos.equipo
                  .filter((p) => p.id !== perfil.id)
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.nombre}
                      {!p.activo && " · Inactivo"}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Mes de ventas
              <input
                className="form-control"
                type="month"
                value={periodo}
                onChange={(e) =>
                  e.target.value &&
                  set({ vista, persona: quien, mes: e.target.value })
                }
              />
            </label>
            <button className="btn btn-outline-primary" onClick={recargar}>
              Actualizar
            </button>
            <Link className="btn btn-outline-primary" to="/agenda?llamadas=1">Agenda de llamadas</Link>
            <Reglas
              gestion={gestion}
              reglas={datos.reglas}
              recargar={recargar}
            />
          </div>
          {renderAgentes && <PanelContextual texto="Rendimiento de agentes" titulo="Resultados de recuperación">
            {renderAgentes(periodo,quien)}
          </PanelContextual>}
        </>
      ) : (
        <div className="d-flex justify-content-between flex-wrap">
          <h2 className="h5">
            {admin
              ? quien
                ? "Pendientes · " + personaDe(quien)
                : "Pendientes del equipo"
              : "Mis visitas"}
          </h2>
          {admin && (
            <Link to={destino("contactos", quien, periodo)}>
              Abrir Supervisión →
            </Link>
          )}
        </div>
      )}
      <small className="text-muted">Al {mostrar(datos.corte)} · Hora de Córdoba</small>
      {compacto && <div className="grupos-pendientes">
        {grupo("Visitas", turnos)}
        {admin && grupo("Atención de prospectos", quien ? ["sinIntento"] : ["libres","sinIntento","sinAgente"])}
        {admin && grupo("Seguimiento comercial", ["atrasados","vencidas","retomar"])}
      </div>}
      {!compacto && (
        <>
          <PanelContextual texto="Cartera por responsable" titulo="Cartera por responsable">
            <div className="table-responsive">
              <table className="table">
                <thead>
                  <tr>
                    <th>Responsable</th>
                    {[
                      "contactos",
                      "visitas",
                      "ofertas",
                      "vencidas",
                      "ventas",
                    ].map((k) => (
                      <th key={k}>{titulos[k]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {datos.equipo.map((p) => {
                    const g = agrupar(datos, p.id);
                    if (
                      !p.activo &&
                      !(
                        g.contactos.length +
                        g.visitas.length +
                        g.casos.length +
                        g.ventas.length
                      )
                    )
                      return null;
                    return (
                      <tr key={p.id}>
                        <td>
                          <Link to={destino("contactos", p.id, periodo)}>
                            {p.nombre}
                          </Link>
                          <small className="d-block">
                            {p.rol}
                            {p.rol === "agente" &&
                              (p.disponible
                                ? " · Disponible"
                                : " · No disponible")}
                          </small>
                        </td>
                        {[
                          "contactos",
                          "visitas",
                          "ofertas",
                          "vencidas",
                          "ventas",
                        ].map((k) => (
                          <td key={k}>
                            <Link
                              aria-label={
                                p.nombre +
                                " · " +
                                titulos[k] +
                                " " +
                                g[k].length
                              }
                              to={destino(k, p.id, periodo)}
                            >
                              {g[k].length}
                            </Link>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </PanelContextual>
          <label>
            Ver cartera
            <select
              className="form-select"
              value={vista}
              onChange={(e) =>
                set({ vista: e.target.value, persona: quien, mes: periodo })
              }
            >
              {[...detalle, ...turnos, ...urgentes].map((k) => (
                <option key={k} value={k}>
                  {titulos[k]} ({grupos[k].length})
                </option>
              ))}
            </select>
          </label>
          {lista}
          {vinculo && (
            <Vincular
              visita={vinculo}
              contactos={datos.contactos.filter(
                (c) => c.persona === vinculo.persona,
              )}
              cerrar={() => vincular(null)}
              guardar={async (id) => {
                await gestion.vincular(vinculo, id);
                vincular(null);
                recargar();
              }}
            />
          )}
        </>
      )}
      {compacto && vista && (
        <Modal titulo="Mis visitas" cerrar={() => cambiar("")}>
          {lista}
        </Modal>
      )}
    </section>
  );
}

function Vincular({ visita, contactos, cerrar, guardar }) {
  const [error, fallar] = useState(""),
    [ocupado, ocupar] = useState(false);
  return (
    <Modal
      titulo="Vincular visita"
      cerrar={cerrar}
      error={error}
      ocupado={ocupado}
    >
      <p>
        {visita.nombre} · {mostrar(visita.fecha)}. Elegí un prospecto atendido
        por el responsable de la visita. Si falta, asignalo primero en
        Prospectos.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          ocupar(true);
          try {
            await guardar(e.target.elements.contacto.value);
          } catch (err) {
            fallar(
              "Verificá la atención, el horario y la versión del turno antes de vincularlo.",
            );
            ocupar(false);
          }
        }}
      >
        <label>
          Prospecto
          <select required className="form-select" name="contacto">
            <option value="">Elegí el contacto</option>
            {contactos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} · Alta {mostrar(c.creado_en)}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary ms-2" disabled={ocupado}>
          Confirmar vínculo
        </button>
      </form>
    </Modal>
  );
}
