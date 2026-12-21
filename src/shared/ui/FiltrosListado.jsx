import { useId, useState } from "react";

// La búsqueda queda siempre a mano. En pantallas angostas se pliegan los filtros secundarios.
export function FiltrosListado({ busqueda, activos, children }) {
  const [abierto, mostrar] = useState(false);
  const id = useId();
  return (
    <div className="filtros-listado">
      {busqueda}
      <button
        type="button"
        className="btn btn-outline-primary alternar-filtros"
        aria-expanded={abierto}
        aria-controls={id}
        onClick={() => mostrar(!abierto)}
      >
        {abierto ? "Ocultar" : "Filtros"}
        {activos ? ` (${activos})` : ""}
      </button>
      <div id={id} className={"filtros-extra" + (abierto ? " visibles" : "")}>
        {children}
      </div>
    </div>
  );
}
