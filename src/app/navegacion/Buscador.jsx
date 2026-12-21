import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Modal } from "../../shared/ui/Modal.jsx";
import { buscarDestinos } from "./menu.js";

export function Buscador({ rol, buscar }) {
  const [abierto, mostrar] = useState(false);
  useEffect(() => {
    function atajo(e) {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k") return;
      if (document.querySelector("dialog[open], main[inert]")) return;
      e.preventDefault();
      mostrar(true);
    }
    document.addEventListener("keydown", atajo);
    return () => document.removeEventListener("keydown", atajo);
  }, []);
  return (
    <>
      <button
        className="abrir-buscador"
        type="button"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
        onClick={() => mostrar(true)}
      >
        <i className="bi bi-search" aria-hidden="true" />
        Buscar<span> o ir a…</span>
        <kbd>Ctrl K</kbd>
      </button>
      {abierto && (
        <Resultados rol={rol} buscar={buscar} cerrar={() => mostrar(false)} />
      )}
    </>
  );
}

function Resultados({ rol, buscar, cerrar }) {
  const campo = useRef(null);
  const [valor, escribir] = useState("");
  const [resultado, cambiar] = useState(null);
  const texto = valor.trim();
  const destinos = buscarDestinos(rol, texto);
  const telefono = /^[+()\s\d.-]+$/.test(texto);
  const consultar = telefono
    ? texto.replace(/\D/g, "").length >= 4
    : texto.length >= 2;
  useEffect(() => {
    campo.current.focus();
  }, []);
  useEffect(() => {
    if (!consultar) return;
    let vigente = true;
    const espera = setTimeout(async () => {
      try {
        const filas = await buscar(texto, "prospecto");
        if (vigente) cambiar({ texto, filas });
      } catch {
        if (vigente) cambiar({ texto, error: true });
      }
    }, 250);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [buscar, texto, consultar]);
  const actual = resultado?.texto === texto ? resultado : null;
  return (
    <Modal titulo="Buscar en Pignus" cerrar={cerrar}>
      <div className="resultados-busqueda">
        <label className="w-100">
          Prospecto, teléfono o tarea
          <input
            type="search"
            ref={campo}
            className="form-control mt-1"
            placeholder="Ej. García, 6676 o cotizar"
            maxLength={150}
            value={valor}
            onChange={(e) => escribir(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && texto && !e.nativeEvent.isComposing)
                e.currentTarget.closest("dialog").querySelector("a")?.click();
            }}
          />
        </label>
        {texto && (
          <div role="status" className="small mt-2">
            {!consultar
              ? "Ingresá al menos 2 letras o 4 dígitos del teléfono."
              : !actual
                ? "Buscando prospectos…"
                : actual.error
                  ? "No pudimos buscar prospectos. Volvé a intentarlo."
                  : !actual.filas.length
                    ? "Sin prospectos coincidentes."
                    : actual.filas.length === 20
                      ? "Primeros 20 prospectos. Escribí más para acotar la búsqueda."
                      : "Prospectos encontrados"}
          </div>
        )}
        {actual?.filas?.map((r) => (
          <Link key={r.id} to={"/prospectos?contacto=" + r.id} onClick={cerrar}>
            <span>
              <strong>{r.nombre}</strong>
              <small className="d-block">
                {[r.telefono, r.ubicacion].filter(Boolean).join(" · ")}
              </small>
            </span>
            <small>Ver acciones</small>
          </Link>
        ))}
        {destinos.length > 0 && <h3 className="h6 mt-3">Tareas y secciones</h3>}
        {destinos.map(({ ruta, titulo, icono }) => (
          <Link key={ruta} to={ruta} onClick={cerrar}>
            <i className={"bi " + icono} aria-hidden="true" />
            {titulo}
          </Link>
        ))}
      </div>
    </Modal>
  );
}
