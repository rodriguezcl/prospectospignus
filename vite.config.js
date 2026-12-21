import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Una cotización puede quedar abierta durante un despliegue.
export default defineConfig({
  plugins: [
    react(),
    {
      name: "presupuestos-sesiones-anteriores",
      generateBundle() {
        // Los clientes anteriores importaban el namespace o el alias de Rollup.
        for (const hash of ["y4AJDAzS", "BZKC-R0j"]) {
          this.emitFile({
            type: "asset",
            fileName: `assets/descargarPresupuesto-${hash}.js`,
            source: 'export * from "./presupuesto-v1.js"; export * as d from "./presupuesto-v1.js";',
          });
        }
      },
    },
  ],
  build: {
    rollupOptions: {
      input: {
        index: "index.html",
        "presupuesto-v1": "src/features/oportunidades/presentation/descargarPresupuesto.js",
      },
      preserveEntrySignatures: "strict",
      output: {
        entryFileNames: ({ name }) =>
          name === "presupuesto-v1" ? "assets/[name].js" : "assets/[name]-[hash].js",
      },
    },
  },
});
