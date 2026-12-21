import { useEffect, useState } from "react";
import { FiltrosListado } from "../../../shared/ui/FiltrosListado.jsx";

export function FiltrosCotizaciones({
  busqueda,
  buscar,
  paginar,
  limpiar,
  activo,
  children,
}) {
  const [texto, escribir] = useState(busqueda);
  useEffect(() => {
    if (texto === busqueda) return;
    const espera = setTimeout(() => {
      buscar(texto);
      paginar(0);
    }, 300);
    return () => clearTimeout(espera);
  }, [texto, busqueda, buscar, paginar]);
  return (
    <FiltrosListado
      activos={activo ? 1 : 0}
      busqueda={
        <label>
          Buscar por nombre
          <input
            type="search"
            maxLength={150}
            className="form-control"
            value={texto}
            onChange={(e) => escribir(e.target.value)}
          />
        </label>
      }
    >
      {children}
      <button
        className="btn btn-outline-secondary"
        type="button"
        onClick={() => {
          escribir("");
          buscar("");
          paginar(0);
          limpiar();
        }}
      >
        Limpiar filtros
      </button>
    </FiltrosListado>
  );
}
