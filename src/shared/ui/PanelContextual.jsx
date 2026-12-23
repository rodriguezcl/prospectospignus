import { useState } from "react";
import { Modal } from "./Modal.jsx";

/** Las acciones abren su propio flujo. En las consultas se puede interactuar sin cerrar. */
export function PanelContextual({
  titulo,
  texto = "Más acciones",
  acciones = false,
  children,
  clase = "",
}) {
  const [abierto, mostrar] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`abrir-panel ${clase}`}
        aria-haspopup="dialog"
        aria-label={`${texto} · ${titulo}`}
        onClick={() => mostrar(true)}
      >
        <i
          aria-hidden="true"
          className={acciones ? "bi bi-three-dots" : "bi bi-info-circle"}
        />
        {texto}
      </button>
      <Modal titulo={titulo} abierto={abierto} cerrar={() => mostrar(false)}>
        <div
          className={acciones ? "panel-acciones" : "panel-consulta"}
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            const destino = e.target.closest(
              acciones ? "a[href],button:enabled" : "a[href]:not([target])",
            );
            if (destino && e.currentTarget.contains(destino)) mostrar(false);
          }}
        >
          {children}
        </div>
      </Modal>
    </>
  );
}
