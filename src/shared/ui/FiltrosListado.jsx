import { Children, useId, useState } from "react";

export function FiltrosListado({ busqueda, activos, children, limpiar }) {
  const [abierto, mostrar] = useState(false);
  const id = useId();
  return (
    <div className="filtros-listado filtros-plegables">
      {busqueda}
      {Children.toArray(children).length > 0 && (
        <button
          type="button"
          className="btn btn-outline-primary alternar-filtros"
          aria-expanded={abierto}
          aria-controls={id}
          onClick={() => mostrar(!abierto)}
        >
          <i aria-hidden="true" className="bi bi-sliders" />
          {abierto ? "Ocultar" : "Filtros"}
          {activos ? ` (${activos})` : ""}
        </button>
      )}
      {activos > 0 && limpiar && (
        <button type="button" className="limpiar-seleccion" onClick={limpiar}>
          Limpiar filtros
        </button>
      )}
      <div id={id} className="filtros-extra" hidden={!abierto}>
        {children}
      </div>
    </div>
  );
}
