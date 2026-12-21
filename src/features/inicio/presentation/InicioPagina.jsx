import { TableroInicio } from "./TableroInicio.jsx";

export function InicioPagina({ gestion, perfil, renderRendimiento, accesos }) {
  return (
    <TableroInicio
      key={perfil.id}
      gestion={gestion}
      accesos={accesos}
      perfil={perfil}
      renderRendimiento={renderRendimiento}
    />
  );
}
