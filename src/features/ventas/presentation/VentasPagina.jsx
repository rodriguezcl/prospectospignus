import { useEffect, useState } from "react";
import { AccionListado } from "../../../shared/ui/AccionListado.jsx";
import { useLocation } from "react-router-dom";
import { DetalleVenta } from "./DetalleVenta.jsx";
import { monedaArgentina } from "../../../shared/ui/importe.js";

const fecha = (valor) =>
  valor
    ? new Intl.DateTimeFormat("es-AR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Argentina/Cordoba",
      }).format(new Date(valor))
    : "No informada";
const periodo = (valor) =>
  valor
    ? new Intl.DateTimeFormat("es-AR", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${valor.slice(0, 10)}T12:00:00Z`))
    : "Mes no informado";

export function FilasVentas({ filas, gestion, perfil }) {
  return filas.map((v) => (
    <tr key={v.id}>
      <td data-label="Prospecto / necesidad">
        {v.nombre}
        {v.necesidad !== v.nombre && <small className="d-block">{v.necesidad}</small>}
        <small className="d-block">{v.resultado_visita?.estado==="no_vendida"?"Visita sin venta":v.directa?"Venta directa en Agenda":"Venta con negociación"}</small>
      </td>
      <td data-label="Responsable al cierre">
        {v.responsable_nombre || "No informado"}
        {v.ejecutor&&v.ejecutor!==v.responsable_nombre&&<small className="d-block">Visita · {v.ejecutor}</small>}
        {v.registrado_por&&<small className="d-block">Registró · {v.registrado_por}</small>}
      </td>
      <td data-label="Cierre · Córdoba">
        {v.cerrado_en ? (
          fecha(v.cerrado_en)
        ) : (
          <>
            {periodo(v.mes_cierre)}
            <small className="d-block">Fecha exacta no informada</small>
          </>
        )}
      </td>
      <td data-label="Información comercial">
        {v.resultado_visita?.estado === "no_vendida" ? (
          <p className="texto-con-saltos mb-0">{v.resultado_visita.motivo}</p>
        ) : v.resultado_visita && (
          <div>
            <strong>Inicial {monedaArgentina(v.resultado_visita.precio)}</strong>
            <div>Mensualidad {monedaArgentina(v.resultado_visita.mensualidad)}</div>
            <details className="detalle-secundario">
              <summary>Detalle de la visita</summary>
              <p>Instalación · {v.resultado_visita.instalado}</p>
              <p>Comodato · {v.resultado_visita.comodato}</p>
              <p>Equipos vendidos · {v.resultado_visita.vendido}</p>
            </details>
          </div>
        )}
        {!v.directa && <details className="detalle-secundario">
          <summary>Condiciones y confirmación</summary>
          <p>
            Vendedor de visita: {v.vendedor_visita_nombre || "No informado"}
          </p>
          <p className="texto-con-saltos">
            {!v.resultado_visita && (v.condiciones || "Condiciones no informadas")}
          </p>
          {v.canal_confirmacion || "Canal no informado"}
          <small className="d-block">{fecha(v.confirmado_en)}</small>
        </details>}
      </td>
      <td data-label="Detalle">
        <AccionListado
          texto={v.directa ? "Ver visita" : "Historial"}
          etiqueta={v.directa ? "Ver visita en Agenda" : "Ver ficha e historial"}
          className="btn-outline-primary mb-2"
          to={v.directa ? `/agenda?id=${v.actividad_id}` : `/cotizaciones?id=${v.id}`}
        />
        {gestion && !v.directa && (
          <DetalleVenta id={v.id} gestion={gestion} perfil={perfil} />
        )}
      </td>
    </tr>
  ));
}

export function VentasPagina({ gestion, perfil }) {
  const { search } = useLocation();
  const parametros = new URLSearchParams(search);
  const [mes, cambiarMes] = useState(() =>
    /^20\d{2}-(0[1-9]|1[0-2])$/.test(parametros.get("mes") || "")
      ? parametros.get("mes")
      : "",
  );
  const [responsable, cambiarResponsable] = useState(() =>
    perfil.rol === "administrador" &&
    /^[0-9a-f-]{36}$/i.test(parametros.get("responsable") || "")
      ? parametros.get("responsable")
      : "",
  );
  const [pagina, paginar] = useState(0);
  const [sinVenta, cambiarVista] = useState(false);
  const [revision, revisar] = useState(0);
  const [resultado, guardarResultado] = useState({
    filas: [],
    total: 0,
    responsables: [],
  });
  const [cargando, cargar] = useState(true);
  const [error, fallar] = useState("");
  useEffect(() => {
    let vigente = true;
    cargar(true);
    fallar("");
    gestion
      .listar({ mes, responsable, pagina, sinVenta })
      .then((datos) => {
        if (vigente) guardarResultado(datos);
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
  }, [gestion, mes, responsable, pagina, revision, sinVenta]);
  return (
    <section aria-labelledby="titulo-ventas">
      <h1 id="titulo-ventas">Ventas concretadas</h1>
      <p>
        Ventas confirmadas en Cotizaciones o Agenda. No acredita instalación,
        contrato ni cobro.
      </p>
      <p>
        Las visitas marcadas como vendidas cuentan aunque no haya cotización.{" "}
        {perfil.rol === "administrador"
          ? "La instalación se registra por separado con su respaldo."
          : "Administración confirma la instalación por separado."}
      </p>
      <details className="detalle-secundario mb-3">
        <summary>
          {perfil.rol === "administrador"
            ? "Cierres de todo el equipo"
            : "Mis cierres"}{" "}
          · criterio de consulta
        </summary>
        <p>
          {perfil.rol === "administrador"
            ? "Ves los cierres de todo el equipo."
            : "Ves únicamente los cierres atribuidos a vos, aunque hayas participado en otros casos."}{" "}
          Cada caso se cuenta una sola vez.
        </p>
      </details>
      {perfil.rol !== "agente" && <div className="vistas-listado" role="group" aria-label="Resultados comerciales">
        {[false, true].map((valor) => (
          <button type="button" key={String(valor)} aria-pressed={sinVenta === valor}
            onClick={() => { cambiarVista(valor); cambiarResponsable(""); paginar(0); }}>
            {valor ? "Visitas sin venta" : "Ventas confirmadas"}
          </button>
        ))}
      </div>}
      <div className="card">
        <div className="card-body">
          <div className="filtros-listado">
            <label>
              {sinVenta ? "Mes de la visita · Córdoba" : "Mes de cierre · Córdoba"}
              <input
                className="form-control"
                type="month"
                value={mes}
                onChange={(e) => {
                  cambiarMes(e.target.value);
                  paginar(0);
                }}
              />
            </label>
            {perfil.rol === "administrador" && (
              <label>
                {sinVenta ? "Responsable de la visita" : "Responsable al cierre"}
                <select
                  className="form-select"
                  value={responsable}
                  onChange={(e) => {
                    cambiarResponsable(e.target.value);
                    paginar(0);
                  }}
                >
                  <option value="">Todo el equipo</option>
                  {resultado.responsables.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              className="btn btn-outline-secondary"
              onClick={() => {
                cambiarMes("");
                cambiarResponsable("");
                paginar(0);
              }}
            >
              Limpiar filtros
            </button>
            <button
              className="btn btn-outline-primary"
              disabled={cargando}
              onClick={() => revisar((n) => n + 1)}
            >
              Actualizar
            </button>
          </div>
          <p className="text-muted">
            {mes ? `Período: ${periodo(`${mes}-01`)}` : "Todos los meses"}. En
            el histórico se muestra el mes informado cuando no hay fecha exacta
            de cierre.
          </p>
          {error && (
            <p role="alert" className="alert alert-danger">
              {error}
            </p>
          )}
          {cargando && <p role="status">Cargando ventas…</p>}
          {!cargando && !error && (
            <>
              <h2 className="h4">{resultado.total} {sinVenta ? "visitas sin venta" : "ventas concretadas"}</h2>
              <div className="table-responsive">
                <table className="table tabla-adaptable">
                  <thead>
                    <tr>
                      <th>Prospecto / necesidad</th>
                      <th>{sinVenta ? "Responsable de la visita" : "Responsable al cierre"}</th>
                      <th>{sinVenta ? "Visita · Córdoba" : "Cierre · Córdoba"}</th>
                      <th>{sinVenta ? "Motivo" : "Información comercial"}</th>
                      <th>Detalle</th>
                    </tr>
                  </thead>
                  <tbody>
                    <FilasVentas
                      filas={resultado.filas}
                      gestion={gestion}
                      perfil={perfil}
                    />
                  </tbody>
                </table>
              </div>
              {!resultado.filas.length && (
                <p>No hay {sinVenta ? "visitas sin venta" : "ventas concretadas"} para estos filtros.</p>
              )}
              <div className="d-flex flex-wrap gap-3 align-items-center">
                <button
                  className="btn btn-outline-secondary"
                  disabled={!pagina}
                  onClick={() => paginar(pagina - 1)}
                >
                  Anterior
                </button>
                <span>Página {pagina + 1}</span>
                <button
                  className="btn btn-outline-secondary"
                  disabled={(pagina + 1) * 20 >= resultado.total}
                  onClick={() => paginar(pagina + 1)}
                >
                  Siguiente
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
