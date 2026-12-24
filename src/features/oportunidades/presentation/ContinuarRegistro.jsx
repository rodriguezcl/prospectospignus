import { PanelContextual } from "../../../shared/ui/PanelContextual.jsx";
import { AtencionProspecto } from "./AtencionProspecto.jsx";
import { RegistrarContacto } from "./RegistrarContacto.jsx";
import { AccionListado } from "../../../shared/ui/AccionListado.jsx";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { estados, puedeAtender } from "../domain/circuito.js";

export function CasosDelRegistro({ casos }) {
  return (
    <ul className="negociaciones-selector">
      {casos.map((c) => (
        <li key={c.id}>
          {c.accesible !== false ? (
            <Link to={`/cotizaciones?id=${c.id}`}>
              Abrir negociación: {c.necesidad}
            </Link>
          ) : (
            <span>{c.necesidad}</span>
          )}{" "}
          · {estados[c.estado]} ·{" "}
          {c.preparacion_compartida
            ? "Primera oferta pendiente"
            : c.responsable_nombre || "Seguimiento asignado"}
        </li>
      ))}
    </ul>
  );
}
export function ContinuarRegistro({ registro, gestion, perfil, presentar }) {
  const [revisionAtencion, revisarAtencion] = useState(0);
  const [contexto, setContexto] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    let vigente = true;
    setContexto(null);
    setError("");
    gestion
      .contextoRegistro(registro.id)
      .then((r) => {
        if (vigente) setContexto(r);
      })
      .catch((e) => {
        if (vigente) setError(e.message);
      });
    return () => {
      vigente = false;
    };
  }, [gestion, registro.id, registro.version, revisionAtencion]);
  const contenido = error
    ? {
        atencion: (
          <p role="alert">
            No pudimos consultar las negociaciones asociadas. {error}
          </p>
        ),
      }
    : !contexto
      ? {
          atencion: <p role="status">Buscando negociaciones asociadas…</p>,
        }
      : {
          atencion: (
            <AtencionProspecto
              compacta={Boolean(presentar)}
              ultimaVisita={presentar ? registro : null}
              nombreProspecto={registro.nombre}
              atencion={contexto.atencion}
              perfil={perfil}
              gestion={gestion}
              actualizada={() => revisarAtencion((n) => n + 1)}
            />
          ),
          visita:
            perfil.rol === "vendedor" &&
            !registro.lote_demostracion &&
            contexto.atencion?.vendedor_id === perfil.id &&
            (contexto.atencion.visitas?.length ? (
              <AccionListado
                texto="Ver visita"
                etiqueta={`Ver visita de ${registro.nombre}`}
                to={`/agenda?id=${contexto.atencion.visitas[0].id}`}
              />
            ) : (
              <AccionListado
                texto="Agendar visita"
                etiqueta={`Agendar visita comercial para ${registro.nombre}`}
                to="/agenda?nueva=visita"
                state={{
                  contacto: {
                    id: registro.id,
                    nombre: registro.nombre,
                    telefono: registro.telefono,
                  },
                }}
              />
            )),
          acciones: (extras) => (
            <AccionesNegociaciones
              extras={extras}
              gestion={gestion}
              actualizada={
                presentar ? () => revisarAtencion((n) => n + 1) : undefined
              }
              registro={registro}
              contexto={contexto}
              perfil={perfil}
            />
          ),
        };
  return presentar ? (
    presentar(contenido)
  ) : (
    <div className="seguimiento-prospecto">
      {contenido.atencion}
      {contenido.acciones?.()}
    </div>
  );
}

export function AccionesNegociaciones({
  registro,
  contexto,
  perfil,
  extras,
  gestion,
  actualizada,
}) {
  const selector = useRef(null);
  const [contacto, registrar] = useState(false);
  const { atencion } = contexto;
  const permiteContacto =
    actualizada &&
    atencion?.vendedor_id &&
    (atencion.vendedor_id === perfil.id || perfil.rol === "administrador");
  const accesibles = contexto.casos.filter((c) => c.accesible !== false);
  const agrupar = extras || (permiteContacto && accesibles.length > 0);
  const botonContacto = permiteContacto && (
    <button
      type="button"
      className="btn btn-link btn-sm"
      onClick={() => registrar(true)}
    >
      Registrar contacto
    </button>
  );
  const nueva = perfil.rol !== "agente" &&
    !registro.lote_demostracion &&
    puedeAtender(contexto.atencion, perfil) && (
      <AccionListado
        texto="Nueva cotización"
        etiqueta="Nueva cotización"
        className={accesibles.length ? "btn-outline-primary" : "btn-primary"}
        to={`/cotizaciones?nueva=si&registro=${registro.id}`}
      />
    );
  if (!extras && perfil.rol === "agente" && !accesibles.length)
    return <small>Sin negociaciones para consultar</small>;
  if (!extras && !accesibles.length && !puedeAtender(contexto.atencion, perfil))
    return (
      <small>
        {perfil.rol === "vendedor" && !contexto.atencion?.vendedor_id
          ? "Tomá el prospecto para continuar."
          : "Sin cotizaciones accesibles"}
      </small>
    );
  return (
    <div className="acciones-registro acciones-comerciales">
      {accesibles.length === 1 && (
        <AccionListado
          texto="Ver última cotización"
          className="btn-primary"
          to={`/cotizaciones?id=${accesibles[0].id}`}
          etiqueta="Ver última cotización"
        />
      )}
      {accesibles.length > 1 && (
        <>
          <AccionListado
            texto={`Ver cotizaciones (${accesibles.length})`}
            etiqueta={`Ver negociaciones (${accesibles.length})`}
            aria-haspopup="dialog"
            className="btn-primary"
            onClick={() => selector.current.showModal()}
          />
          <dialog
            ref={selector}
            aria-label={`Negociaciones de ${registro.nombre}`}
            className="border rounded p-4"
            style={{ maxWidth: "min(720px, 95vw)", maxHeight: "80vh" }}
          >
            <h2 className="h5">Negociaciones de {registro.nombre}</h2>
            <CasosDelRegistro casos={accesibles} />
            <AccionListado
              etiqueta="Cerrar"
              className="btn-outline-secondary"
              onClick={() => selector.current.close()}
            />
          </dialog>
        </>
      )}
      {(!agrupar || !accesibles.length) && nueva}
      {perfil.rol === "agente" && extras ? extras : agrupar ? (
        <PanelContextual acciones titulo={registro.nombre}>
          {accesibles.length > 0 && nueva}
          {botonContacto}
          {extras}
        </PanelContextual>
      ) : (
        botonContacto
      )}
      {contacto && (
        <RegistrarContacto
          gestion={gestion}
          atencion={atencion}
          nombre={registro.nombre}
          cerrar={() => registrar(false)}
          listo={() => {
            registrar(false);
            actualizada();
          }}
        />
      )}
    </div>
  );
}
