import { useState } from "react";

export function ResultadoVisita() {
  const [estado, elegir] = useState("");
  return (
    <fieldset className="mb-3">
      <legend className="h5">Resultado de la visita</legend>
      <div className="d-flex flex-wrap gap-3 mb-3">
        {["vendida", "no_vendida"].map((valor) => (
          <label key={valor} className="form-check">
            <input type="radio" className="form-check-input" name="estado_venta"
              value={valor} checked={estado === valor} required onChange={() => elegir(valor)} />
            {valor === "vendida" ? "Vendida" : "No vendida"}
          </label>
        ))}
      </div>
      {estado === "vendida" && (
        <>
          <label className="d-block mb-3">
            ¿Qué se instaló?
            <textarea name="instalado" required minLength={3} maxLength={500}
              className="form-control" placeholder="Describí la instalación o indicá si está pendiente." />
          </label>
          <div className="row">
            <label className="col-md-6 mb-3">
              Equipos en comodato
              <textarea name="comodato" className="form-control" maxLength={400} required
                placeholder="Ej. Central y dos sensores, o ninguno" />
            </label>
            <label className="col-md-6 mb-3">
              Equipos vendidos
              <textarea name="vendido" className="form-control" maxLength={400} required
                placeholder="Ej. Sirena exterior, o ninguno" />
            </label>
            <label className="col-md-6 mb-3">
              Precio inicial ($)
              <input className="form-control" name="precio" inputMode="decimal" required placeholder="0,00" />
            </label>
            <label className="col-md-6 mb-3">
              Mensualidad ($)
              <input className="form-control" name="mensualidad" inputMode="decimal" required placeholder="0,00" />
            </label>
          </div>
          <p className="small">Ingresá 0 si el importe no corresponde. Al guardar, la venta quedará
            confirmada en Ventas concretadas e Informes, incluso sin cotización.</p>
        </>
      )}
      {estado === "no_vendida" && (
        <label className="d-block">
          Motivo de la venta no concretada
          <textarea name="motivo_no_venta" className="form-control" required minLength={3}
            maxLength={1000} placeholder="Ej. El cliente va a evaluar el presupuesto." />
        </label>
      )}
    </fieldset>
  );
}
