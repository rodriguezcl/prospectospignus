import { monedaArgentina } from "./importe.js";

export function resumenPago(pago) {
  if (!pago) return "Ver propuesta";
  const partes = [];
  if (Number(pago.efectivo_a_abonar) > 0)
    partes.push("Efectivo " + monedaArgentina(pago.efectivo_a_abonar));
  if (Number(pago.saldo) > 0) {
    const medio =
      { debito: "Débito", credito: "Crédito", transferencia: "Transferencia" }[
        pago.medio_saldo
      ] || pago.medio_saldo;
    const cuotas = Number(pago.cantidad_cuotas);
    let texto = medio + " " + monedaArgentina(pago.saldo);
    if (cuotas > 1) {
      const distinta =
        pago.ultima_cuota != null &&
        Number(pago.ultima_cuota) !== Number(pago.cuota);
      texto +=
        " · " +
        (distinta ? cuotas - 1 : cuotas) +
        (distinta && cuotas === 2 ? " cuota de " : " cuotas de ") +
        monedaArgentina(pago.cuota);
      if (distinta) texto += " y una de " + monedaArgentina(pago.ultima_cuota);
    }
    partes.push(texto);
  }
  return (
    partes.join(" + ") ||
    (pago.saldo == null
      ? pago.medio_saldo || "Ver propuesta"
      : "Sin pago inicial")
  );
}
