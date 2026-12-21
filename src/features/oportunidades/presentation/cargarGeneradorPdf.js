let intento = 0;

export async function cargarGeneradorPdf() {
  if (!import.meta.env.PROD) return import("./descargarPresupuesto.js");
  // Una importación fallida puede quedar en memoria durante toda la sesión.
  // Reintentar con otra URL permite conservar el borrador en pantalla.
  for (let n = 0; n < 2; n++) {
    const ruta = "/assets/presupuesto-v1.js" + (intento ? "?reintento=" + intento : "");
    try {
      return await import(/* @vite-ignore */ ruta);
    } catch {
      intento++;
    }
  }
  throw new Error(
    "No se pudo cargar el generador de PDF. Revisá la conexión y volvé a descargar sin cerrar esta cotización.",
  );
}
