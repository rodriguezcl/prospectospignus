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
      limpiar={() => {
        paginar(0);
        limpiar();
      }}
      busqueda={
        <label>
          <span className="visually-hidden">Buscar por nombre</span>
          <input
            placeholder="Buscar por nombre"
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
    </FiltrosListado>
  );
}
