import { centavos, decimalCentavos, importeExacto } from "../domain/dinero.js";
import { monedaArgentina } from "../../../shared/ui/importe.js";

function importe(valor) {
  return valor == null ? "No corresponde" : monedaArgentina(valor);
}
function diferencia(antes, despues, mes) {
  if (antes == null || despues == null) return "—";
  const delta =
    centavos(importeExacto(String(despues))) -
    centavos(importeExacto(String(antes)));
  if (delta === 0n) return "Sin cambios";
  return (
    (delta < 0n ? "Ahorro " : "Aumento ") +
    importe(decimalCentavos(delta < 0n ? -delta : delta)) +
    (mes ? " por mes" : "")
  );
}
export function ComparacionAgente({ anterior, conceptos, pago }) {
  const abonos = conceptos.filter((c) => c.abono != null);
  const mensual = abonos.length
    ? decimalCentavos(
        centavos(
          abonos.reduce((t, c) => t + importeExacto(String(c.abono)), 0n),
        ),
      )
    : null;
  const filas = [
    ["Pago inicial", anterior.total, pago.total],
    ["Abono mensual", anterior.abono, mensual],
  ];
  return (
    <details className="border rounded p-3 my-3">
      <summary className="fw-bold">
        Comparar con la última oferta · uso interno
      </summary>
      <p className="small mt-2">
        Importes finales según la forma de pago de cada propuesta. Esta
        comparación queda fuera del PDF.
      </p>
      {anterior.conceptos.length !== conceptos.length && (
        <p className="alert alert-warning">
          Cambió la cantidad de planes o kits. Revisá la composición antes de
          ofrecerla.
        </p>
      )}
      <table className="table tabla-adaptable">
        <thead>
          <tr>
            <th>Concepto</th>
            <th>Anterior</th>
            <th>Actual</th>
            <th>Diferencia</th>
          </tr>
        </thead>
        <tbody>
          {filas.map(([titulo, a, b], i) => (
            <tr key={titulo}>
              <th scope="row">{titulo}</th>
              <td data-label="Anterior">{importe(a)}</td>
              <td data-label="Actual">{importe(b)}</td>
              <td data-label="Diferencia">{diferencia(a, b, i === 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
