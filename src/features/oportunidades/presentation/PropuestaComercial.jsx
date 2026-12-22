import { resumenPago } from "../../../shared/ui/resumenPago.js";
import { mostrarFecha } from "../domain/circuito.js";
import { prepararPresupuesto } from "./presupuestoPdf.js";
import { cargarGeneradorPdf } from "./cargarGeneradorPdf.js";
import { ubicacionesMarca, ofertaEnUbicacion } from "../../productos/reglas.js";
import {
  disponibilidadAdicional,
  extrasParaCalculo,
} from "./disponibilidadAdicional.js";
import {
  nivelesCotizacion,
  requiereEvaluacionRemota,
  condicionesHabilitadas,
  validarNivelesSeleccion,
} from "../domain/nivelesCotizacion.js";
import {
  seleccionParaEvaluar,
  evaluarLotes,
  alternativaEvaluada,
} from "./evaluacionCotizacion.js";
import { useDisponibilidadRemota } from "./useDisponibilidadRemota.js";
import { unidadesAdicional, condicionesExtra } from "./unidadesAdicional.js";
import { ordenarItemsCotizacion } from "./ordenarItemsCotizacion.js";
import { propuestaVencida, vencimientoPropuesta } from "../domain/vigencia.js";
import { OfertaComercial } from "./OfertaComercial.jsx";
import { enfocarPanel } from "../../../shared/ui/enfocarPanel.js";
import { ordenarAlfabeticamente } from "../../../shared/ui/ordenAlfabetico.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { PagoOferta } from "./PagoOferta.jsx";
import { monedaArgentina } from "../../../shared/ui/importe.js";
import {
  generarAlternativas,
  subcategorias,
  adicionalCompatible,
} from "../domain/alternativas.js";
import { ComparacionAgente } from "./ComparacionAgente.jsx";
import { calcularPago } from "../domain/pago.js";
import { totalConceptos } from "../domain/propuesta.js";
import { serviciosInteres } from "../domain/interesComercial.js";
import { puedeCotizar } from "../domain/circuito.js";
import {
  claveBorrador,
  leerBorrador,
  seleccionBorrador,
  reconstruirConceptos,
} from "./borradorCotizacion.js";

const moneda = (valor) => monedaArgentina(valor, "No corresponde");
const activo = (item) => !item.estado || item.estado === "activo";

export function PropuestaComercial({
  gestion,
  oportunidad,
  perfil,
  equipo = [],
  actualizada,
  abierto = false,
  apertura = 0,
  derivar,
  registrarVenta,
  preparar,
  bloquear,
  accionesSeguimiento,
}) {
  const [otroServicio, agregarServicio] = useState(false);
  const [canal, cambiarCanal] = useState("");
  const [notas, cambiarNotas] = useState("");
  const [visitaId, elegirVisita] = useState("");
  const [revisando, revisar] = useState(false);
  const registro = preparar ? oportunidad.prospectos.id : null;
  const evaluador = useMemo(
    () =>
      registro
        ? {
            evaluarSelecciones: (datos) =>
              gestion.evaluarPreparacion(registro, datos),
          }
        : gestion,
    [gestion, registro],
  );
  const [responsableSeguimiento, elegirResponsableSeguimiento] = useState("");
  useEffect(() => {
    if (oportunidad.atencion?.vendedor_id)
      elegirResponsableSeguimiento(oportunidad.atencion.vendedor_id);
  }, [oportunidad.atencion?.vendedor_id]);
  const [descargandoPdf, descargarPdf] = useState(false);
  const [errorPdf, mostrarErrorPdf] = useState("");
  const panel = useRef(null);
  const panelPago = useRef(null);
  const panelResumen = useRef(null);
  const armado = useRef(null);
  const [mostrarArmado, mostrarConfiguracion] = useState(true);
  const [registrando, mostrarRegistro] = useState(false);
  function volverAlArmado() {
    mostrarRegistro(false);
    mostrarConfiguracion(true);
    confirmarOfrecida(false);
    requestAnimationFrame(() => enfocarPanel(armado.current));
  }
  function cambiarOferta() {
    mostrarRegistro(false);
    confirmarOfrecida(false);
    mostrarConfiguracion(!alternativas.length);
    requestAnimationFrame(() =>
      enfocarPanel(conceptos.length ? panelPago.current : armado.current),
    );
  }
  const [ofrecidaConfirmada, confirmarOfrecida] = useState(false);
  const [aperturaPago, abrirPago] = useState(0);
  useEffect(() => {
    if (aperturaPago) enfocarPanel(panelPago.current);
  }, [aperturaPago]);
  const [avisoBorrador, avisarBorrador] = useState("");
  const [borradorListo, prepararBorrador] = useState(false);
  const guardada = useRef(false);
  const [referencias, cargarReferencias] = useState(null);
  const [revisionReferencias, recargarReferencias] = useState(0);
  useEffect(() => {
    if (
      (apertura > 0 || (abierto && oportunidad.estado !== "recuperacion")) &&
      referencias &&
      panel.current
    ) {
      panel.current.open = true;
      if (apertura > 0) enfocarPanel(panel.current);
    }
  }, [abierto, apertura, referencias]);
  const [historial, guardarHistorial] = useState([]);
  const [error, fallar] = useState("");
  const [ocupado, ocupar] = useState(false);
  const interes = oportunidad.interes_comercial;
  const [servicio, elegirServicio] = useState(
    interes?.servicios?.find((s) => ["alarma", "camaras"].includes(s)) ||
      "alarma",
  );
  const [familiaId, elegirFamilia] = useState("");
  const [modalidadEquipo, elegirModalidadEquipo] = useState("plan");
  const [kitId, elegirKit] = useState("");
  const [subcategoria, elegirSubcategoria] = useState(
    interes?.servicios?.includes("alarma")
      ? interes.tipo_alarma === "a_definir"
        ? ""
        : interes.tipo_alarma
      : interes
        ? ""
        : "sin_monitoreo",
  );
  const [extras, elegirExtras] = useState({});
  const [nivel, elegirNivel] = useState("catalogo");
  const [alternativas, generar] = useState([]);

  const [conceptos, agregarConceptos] = useState([]);
  const [nivelAbono, elegirAbono] = useState("alto");
  const [meses, elegirMeses] = useState(0);
  const [baseEfectivo, elegirEfectivo] = useState("0");
  const [redondeoManual, elegirRedondeo] = useState("0");
  const [medioSaldo, elegirMedio] = useState("debito");
  const [cuotas, elegirCuotas] = useState(1);
  const intento = useRef(null);
  const revision = useRef(crypto.randomUUID());
  const puedeEditar = puedeCotizar(oportunidad, perfil);
  const telefonicoAnterior =
    oportunidad.estado === "recuperacion" &&
    ["administrador", "agente"].includes(perfil.rol);
  const telefonico = nivelesCotizacion(
    referencias?.catalogo.datos,
    telefonicoAnterior,
  ).includes("telefonico");
  const disponibilidadRemota = useDisponibilidadRemota(
    evaluador,
    oportunidad.id,
    referencias?.catalogo,
    { familiaId, kitId, subcategoria, nivel, nivelAbono, telefonico },
    extras,
  );

  useEffect(() => {
    let vigente = true;
    Promise.all([
      gestion.catalogo(registro ? null : oportunidad.id),
      gestion.condiciones(),
      registro ? [] : gestion.propuestas(oportunidad.id),
    ])
      .then(([catalogo, condiciones, propuestas]) => {
        if (vigente) {
          cargarReferencias({ catalogo, condiciones });
          guardarHistorial(propuestas);
          const habilitados = nivelesCotizacion(
            catalogo.datos,
            telefonicoAnterior,
          );
          const telefonoCatalogo = habilitados.includes("telefonico");
          elegirNivel((actual) =>
            habilitados.includes(actual) ? actual : habilitados[0] || "",
          );
          elegirAbono((actual) =>
            habilitados.includes(actual)
              ? actual
              : habilitados.find((n) => n !== "catalogo") || "",
          );
          if (puedeEditar && !registro) {
            try {
              const b = leerBorrador(
                window.localStorage,
                claveBorrador(perfil, oportunidad),
                { catalogo, condiciones },
              );
              if (b && b.seleccion.kitId) {
                mostrarRegistro(false);
                const remoto = requiereEvaluacionRemota(
                  catalogo.datos,
                  b.seleccion.kitId,
                );
                mostrarConfiguracion(!b.vigente || !b.calculado || remoto);
                restaurarSeleccion(b.seleccion, catalogo.datos);
                if (b.vigente && !remoto) {
                  agregarConceptos(
                    reconstruirConceptos(
                      b.conceptos,
                      catalogo.datos,
                      telefonoCatalogo,
                    ),
                  );
                  elegirEfectivo(b.pago.baseEfectivo);
                  elegirRedondeo(b.pago.redondeoManual || "0");
                  elegirMedio(b.pago.medioSaldo);
                  elegirCuotas(b.pago.cuotas);
                  if (b.calculado)
                    generar(
                      generarAlternativas({
                        distribucionManual: true,
                        catalogo: catalogo.datos,
                        familiaId: b.seleccion.familiaId,
                        kitId: b.seleccion.kitId,
                        nivel: b.seleccion.nivel,
                        subcategoria: b.seleccion.subcategoria,
                        telefonico: telefonoCatalogo,
                        extras: Object.entries(b.seleccion.extras)
                          .filter(([, v]) => v.activo)
                          .map(([item_id, v]) => ({
                            item_id,
                            cantidad: v.cantidad,
                            ...condicionesExtra(v),
                          })),
                      }),
                    );
                  avisarBorrador(
                    "Retomaste el borrador de esta negociación. Las ofertas calculadas y el pago se recuperaron.",
                  );
                } else
                  avisarBorrador(
                    b.vigente
                      ? "Recuperamos tu selección. Calculá nuevamente para validar las condiciones disponibles antes de continuar."
                      : "El catálogo o las condiciones cambiaron. Recuperamos tu selección; revisala y calculá los precios vigentes antes de elegir una oferta.",
                  );
              }
            } catch (e) {
              mostrarConfiguracion(true);
              agregarConceptos([]);
              generar([]);
              avisarBorrador(
                "No se pudo recuperar todo el borrador. " + e.message,
              );
            }
          }
          prepararBorrador(true);
        }
      })
      .catch((e) => {
        if (vigente) fallar(e.message);
      });
    return () => {
      vigente = false;
    };
  }, [gestion, oportunidad.id, revisionReferencias]);

  function restaurarSeleccion(s, datos = referencias?.catalogo.datos) {
    const habilitados = nivelesCotizacion(datos, telefonicoAnterior);
    const permitidas = condicionesHabilitadas(
      datos,
      s.nivel,
      s.subcategoria,
      telefonicoAnterior,
    );
    const ventaRestaurada =
      datos?.items.find((i) => i.id === s.kitId)?.modalidad === "kit";
    elegirServicio(s.servicio);
    elegirFamilia(s.familiaId);
    elegirModalidadEquipo(s.modalidadEquipo);
    elegirKit(s.kitId);
    elegirSubcategoria(s.subcategoria);
    elegirExtras(
      ventaRestaurada
        ? s.extras
        : Object.fromEntries(
            Object.entries(s.extras).map(([id, extra]) => [
              id,
              {
                ...extra,
                unidades: unidadesAdicional(extra).map((c) =>
                  permitidas.includes(c) ? c : "",
                ),
              },
            ]),
          ),
    );
    elegirNivel(
      ventaRestaurada || habilitados.includes(s.nivel) ? s.nivel : "",
    );
    elegirAbono(habilitados.includes(s.nivelAbono) ? s.nivelAbono : "");
    elegirMeses(s.meses);
  }
  const borrador = JSON.stringify({
    esquema: 1,
    catalogo: referencias?.catalogo.version,
    tipo_cambio_id: referencias?.catalogo.datos.tipo_cambio?.id || null,
    condiciones: referencias?.condiciones.version,
    seleccion: {
      servicio,
      familiaId,
      modalidadEquipo,
      kitId,
      subcategoria,
      extras,
      nivel,
      nivelAbono,
      meses,
    },
    calculado: alternativas.length > 0,
    conceptos: conceptos.map(seleccionBorrador),
    pago: { baseEfectivo, medioSaldo, cuotas, redondeoManual },
  });
  useEffect(() => confirmarOfrecida(false), [borrador]);
  useEffect(() => {
    if (
      !borradorListo ||
      !puedeEditar ||
      guardada.current ||
      registro ||
      (!revisando && historial[0]?.ciclo === oportunidad.ciclo)
    )
      return;
    if (!kitId) {
      try {
        window.localStorage.removeItem(claveBorrador(perfil, oportunidad));
      } catch {
        /* Sin almacenamiento local. */
      }
      return;
    }
    try {
      window.localStorage.setItem(claveBorrador(perfil, oportunidad), borrador);
    } catch {
      avisarBorrador(
        "Este navegador no permite guardar el borrador. Guardá la propuesta ofrecida antes de salir para conservarla.",
      );
    }
  }, [
    borrador,
    borradorListo,
    puedeEditar,
    perfil.id,
    oportunidad.id,
    registro,
    revisando,
    historial,
  ]);

  useEffect(() => {
    if (
      referencias &&
      alternativas.length &&
      !conceptos.length &&
      !mostrarArmado
    ) {
      agregar(alternativas[0]);
    }
  }, [referencias, alternativas, conceptos.length, mostrarArmado]);

  function invalidar() {
    elegirRedondeo("0");
    mostrarRegistro(false);
    agregarConceptos([]);
    confirmarOfrecida(false);
    generar([]);

    revision.current = crypto.randomUUID();
    fallar("");
  }
  function cambiarFamilia(valor) {
    elegirFamilia(valor);
    elegirKit("");
    elegirExtras({});
    const habilitados = nivelesCotizacion(
      referencias?.catalogo.datos,
      telefonicoAnterior,
    );
    elegirNivel(habilitados[0] || "");
    elegirAbono(habilitados.find((n) => n !== "catalogo") || "");
    elegirMeses(0);
    invalidar();
  }
  const gestionAgente =
    perfil.rol === "agente" && oportunidad.estado === "recuperacion";
  const ultimoPedido = useRef(0);
  useEffect(() => {
    if (
      !gestionAgente ||
      !referencias ||
      !puedeEditar ||
      !apertura ||
      ultimoPedido.current === apertura
    )
      return;
    ultimoPedido.current = apertura;
    if (historial[0]?.ciclo === oportunidad.ciclo && !revisando)
      mejorarOferta();
    requestAnimationFrame(() => enfocarPanel(armado.current || panel.current));
  }, [apertura, referencias, gestionAgente, puedeEditar, historial, revisando]);
  if (!referencias)
    return (
      <div className="my-3">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button
              className="btn btn-outline-primary"
              onClick={() => {
                fallar("");
                recargarReferencias((n) => n + 1);
              }}
            >
              Reintentar carga
            </button>
          </>
        ) : (
          <p role="status">Cargando propuesta comercial…</p>
        )}
      </div>
    );
  const catalogo = referencias.catalogo.datos;
  const nivelesHabilitados = nivelesCotizacion(catalogo, telefonicoAnterior);
  const condiciones = referencias.condiciones.datos;
  const familias = ordenarAlfabeticamente(
    catalogo.familias,
    (f) => f.marca || f.nombre,
  ).filter(
    (f) =>
      activo(f) &&
      f.servicio === servicio &&
      f.marca !== "COMPONENTES" &&
      (servicio !== "alarma" ||
        ubicacionesMarca(
          catalogo.marcas?.find((m) => m.id === f.marca_id),
        ).includes(subcategoria)),
  );
  const kits = ordenarAlfabeticamente(catalogo.items).filter(
    (i) =>
      activo(i) &&
      i.familia_id === familiaId &&
      i.tipo === "kit" &&
      ofertaEnUbicacion(catalogo, i, subcategoria) &&
      (!(catalogo.esquema >= 2) ||
        i.modalidad === (servicio === "alarma" ? modalidadEquipo : "kit")),
  );
  const kit = kits.find((i) => i.id === kitId);
  const venta =
    catalogo.esquema >= 4 &&
    (servicio === "camaras" || modalidadEquipo === "kit");
  const disponibilidad =
    !venta && servicio === "alarma" && kit
      ? disponibilidadRemota ||
        disponibilidadAdicional(
          { catalogo, familiaId, kitId, subcategoria, nivel, telefonico },
          extras,
        )
      : null;
  const adicionales = ordenarItemsCotizacion(catalogo.items, catalogo).filter(
    (i) =>
      activo(i) &&
      adicionalCompatible(catalogo, i, familiaId) &&
      i.tipo !== "kit" &&
      (!(catalogo.esquema >= 2) || i.adicional_habilitado) &&
      (!i.kits_compatibles.length || i.kits_compatibles.includes(kitId)),
  );
  const conAbono =
    !venta && servicio === "alarma" && subcategoria === "con_monitoreo";
  const permiteCongelar =
    perfil.rol === "administrador" ||
    condiciones[`congelamiento_${perfil.rol}`];
  let pago = null,
    errorPago = "";
  if (conceptos.length)
    try {
      pago = calcularPago({
        total: totalConceptos(conceptos),
        baseEfectivo,
        medioSaldo,
        cuotas,
        redondeoManual,
        porcentajeRedondeo: condiciones.redondeo_maximo_porcentaje ?? "1",
      });
    } catch (e) {
      errorPago = e.message;
    }

  function mejorarOferta() {
    revisar(true);
    if (!gestionAgente && avisoBorrador && kitId) {
      requestAnimationFrame(() => enfocarPanel(armado.current));
      return;
    }
    try {
      const ultima = historial[0],
        c = ultima.detalle.conceptos[0],
        s = c.seleccion;
      const item = catalogo.items.find((i) => i.id === s.kit_id);
      if (!item) throw new Error("El plan o kit ya no está disponible.");
      restaurarSeleccion({
        servicio: item.servicio,
        familiaId: s.familia_id,
        modalidadEquipo: item.modalidad,
        kitId: s.kit_id,
        subcategoria: s.ubicacion_alarma || s.subcategoria || "sin_monitoreo",
        extras: Object.fromEntries(
          s.extras.map((e) => [
            e.item_id,
            {
              activo: true,
              cantidad: e.cantidad,
              bajos: e.bajos,
              bonificados: e.bonificados,
              telefonicos: e.telefonicos,
            },
          ]),
        ),
        nivel: s.nivel,
        nivelAbono: c.nivel_abono || "alto",
        meses: c.meses_congelamiento || 0,
      });
      invalidar();
      agregarConceptos([]);
      elegirEfectivo("0");
      elegirMedio("debito");
      elegirCuotas(1);
      if (
        !gestionAgente &&
        !propuestaVencida(ultima) &&
        !requiereEvaluacionRemota(catalogo, s.kit_id) &&
        ultima.catalogo_version === referencias.catalogo.version &&
        ultima.condiciones_version === referencias.condiciones.version
      ) {
        validarNivelesSeleccion(
          catalogo,
          { ...s, nivel_abono: c.nivel_abono },
          telefonico,
        );
        generar(
          generarAlternativas({
            distribucionManual: true,
            catalogo,
            familiaId: s.familia_id,
            kitId: s.kit_id,
            nivel: s.nivel,
            subcategoria: s.ubicacion_alarma || s.subcategoria,
            telefonico,
            extras: s.extras,
          }),
        );
        mostrarConfiguracion(false);
        avisarBorrador(
          "Propuesta recuperada para preparar una nueva revisión. La propuesta original se conserva.",
        );
      } else {
        mostrarConfiguracion(true);
        avisarBorrador(
          ultima.detalle.conceptos.length > 1
            ? "La oferta incluía varios conceptos. Recuperamos el primero. Revisá todos los equipos antes de continuar."
            : "Recuperamos el plan o kit y los adicionales. Revisá precios, abono y forma de pago antes de ofrecer la nueva versión.",
        );
      }
    } catch (e) {
      fallar(e.message);
    }
  }
  async function confirmar() {
    fallar("");
    ocupar(true);
    bloquear?.(true);
    invalidar();
    try {
      const [actualizado, condicionesActuales] = await Promise.all([
        gestion.catalogo(registro ? null : oportunidad.id),
        gestion.condiciones(),
      ]);
      cargarReferencias({
        catalogo: actualizado,
        condiciones: condicionesActuales,
      });
      const parametros = {
        catalogo: actualizado.datos,
        familiaId,
        kitId,
        subcategoria,
        nivel,
        nivelAbono,
        telefonico: nivelesCotizacion(
          actualizado.datos,
          telefonicoAnterior,
        ).includes("telefonico"),
      };
      if (
        conAbono &&
        (!nivelAbono ||
          !nivelesCotizacion(actualizado.datos, telefonicoAnterior).includes(
            nivelAbono,
          ))
      )
        throw new Error(
          "Seleccioná un nivel del abono habilitado para tu rol.",
        );
      let opciones;
      if (requiereEvaluacionRemota(actualizado.datos, kitId)) {
        const seleccion = seleccionParaEvaluar(parametros, extras);
        const [resultado] = await evaluarLotes(
          evaluador,
          oportunidad.id,
          actualizado.version,
          [seleccion],
        );
        opciones = [alternativaEvaluada(resultado, seleccion)];
      } else {
        opciones = generarAlternativas({
          ...parametros,
          distribucionManual: true,
          extras: extrasParaCalculo(extras),
        });
      }
      if (preparar) {
        await preparar({
          interes_comercial: {
            servicios: otroServicio
              ? [servicio, servicio === "alarma" ? "camaras" : "alarma"]
              : [servicio],
            tipo_alarma:
              servicio === "alarma"
                ? subcategoria
                : otroServicio
                  ? "a_definir"
                  : null,
          },
          canal_contacto: canal,
          observaciones: notas,
        });
      }
      generar(opciones);
      mostrarConfiguracion(false);
      mostrarRegistro(false);
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
      bloquear?.(false);
    }
  }
  function agregar(opcion) {
    elegirRedondeo("0");
    if (conAbono && kit?.abonos[nivelAbono] == null) {
      fallar("Falta el precio del abono. Administración debe completarlo.");
      return;
    }
    agregarConceptos([
      {
        ...opcion,
        etiqueta: `${familias.find((f) => f.id === familiaId)?.nombre} · ${kit?.nombre || "Cerco"}`,
        codigo: `SIM-${revision.current}-${opcion.ordinal}`,
        nivel_abono: conAbono ? nivelAbono : null,
        abono: conAbono ? kit.abonos[nivelAbono] : null,
        meses_congelamiento: conAbono ? meses : 0,
      },
    ]);
    confirmarOfrecida(false);
    elegirEfectivo("0");
    mostrarConfiguracion(false);
    mostrarRegistro(false);
    abrirPago((n) => n + 1);
  }
  async function exportarPdf(incluirPagoElegido = true) {
    descargarPdf(true);
    mostrarErrorPdf("");
    try {
      const datos = prepararPresupuesto({
        final: incluirPagoElegido,
        oportunidad,
        conceptos,
        catalogo,
        pago: incluirPagoElegido
          ? pago
          : calcularPago({
              total: totalConceptos(conceptos),
              medioSaldo: "debito",
            }),
        referencia: revision.current.slice(0, 8).toUpperCase(),
      });
      const { descargarPresupuesto } = await cargarGeneradorPdf();
      await descargarPresupuesto(datos);
    } catch (e) {
      mostrarErrorPdf(e.message || "No se pudo generar el PDF. Reintentá.");
    } finally {
      descargarPdf(false);
    }
  }
  const hayOferta = historial[0]?.ciclo === (oportunidad.ciclo || 1);
  const mostrarCotizador =
    puedeEditar &&
    (!hayOferta || revisando || (!gestionAgente && apertura > 0));
  const visitas = oportunidad.atencion?.visitas || [];
  const vinculables = visitas.some(
    (v) => v.oportunidad_id === oportunidad.id && v.ciclo === oportunidad.ciclo,
  )
    ? []
    : visitas.filter(
        (v) =>
          v.tipo === "visita" &&
          !v.oportunidad_id &&
          v.vendedor_id ===
            (oportunidad.responsable_id ||
              (perfil.rol === "vendedor" ? perfil.id : responsableSeguimiento)),
      );
  const visita = vinculables.find((v) => v.id === visitaId);
  async function guardar() {
    if (!pago || !ofrecidaConfirmada) return;
    const entrada = {
      oportunidad: oportunidad.id,
      version: oportunidad.version,
      catalogo: referencias.catalogo.version,
      condiciones: referencias.condiciones.version,
      datos: {
        ...(visita
          ? {
              visita_id: visita.id,
              visita_version: visita.version,
              visita_ciclo: oportunidad.ciclo,
            }
          : {}),
        ...(oportunidad.preparacion_compartida && perfil.rol === "administrador"
          ? { responsable_seguimiento_id: responsableSeguimiento }
          : {}),
        conceptos: conceptos.map(
          ({ seleccion, ordinal, nivel_abono, meses_congelamiento }) => ({
            seleccion,
            ordinal,
            nivel_abono,
            meses_congelamiento,
          }),
        ),
        pago: {
          base_efectivo: baseEfectivo,
          medio_saldo: medioSaldo,
          cuotas,
          redondeo_manual: redondeoManual,
        },
      },
    };
    const clave = JSON.stringify(entrada);
    if (intento.current?.clave !== clave)
      intento.current = { clave, id: crypto.randomUUID() };
    ocupar(true);
    bloquear?.(true);
    fallar("");
    try {
      await gestion.guardarPropuesta({ ...entrada, id: intento.current.id });
      guardada.current = true;
      try {
        window.localStorage.removeItem(claveBorrador(perfil, oportunidad));
      } catch {
        /* El guardado del servidor ya fue confirmado. */
      }
      actualizada();
    } catch (e) {
      fallar(e.message);
    } finally {
      ocupar(false);
      bloquear?.(false);
    }
  }
  return (
    <details
      ref={panel}
      aria-busy={ocupado}
      tabIndex={-1}
      className="detalle-secundario my-4"
      open={abierto || undefined}
    >
      <summary>
        {hayOferta
          ? "Propuesta y próximos pasos"
          : puedeEditar
            ? "Cotización"
            : "Consultar cotizaciones"}
      </summary>
      {historial.length > 0 && !revisando && (
        <section
          className="border rounded p-3 my-3"
          aria-label="Última propuesta guardada"
        >
          <h3 className="h5">
            Última propuesta ofrecida
            {historial[0].ciclo !== (oportunidad.ciclo || 1)
              ? " · ciclo anterior"
              : ""}
          </h3>
          <p className="small mb-2">
            Referencia interna:{" "}
            <strong>
              {historial[0].codigo_interno || historial[0].detalle.codigo}
            </strong>
          </p>
          <p className="mb-1">
            <strong>Pago inicial: {moneda(historial[0].detalle.total)}</strong>{" "}
            · Abono mensual: {moneda(historial[0].detalle.abono)}
          </p>
          <p
            className={
              propuestaVencida(historial[0]) ? "text-danger fw-bold" : "small"
            }
          >
            {propuestaVencida(historial[0])
              ? "Cotización vencida · recalculá y registrá una nueva oferta para confirmar la venta."
              : `Válida hasta ${new Date(vencimientoPropuesta(historial[0])).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })} (AR).`}
          </p>
          {Number(historial[0].detalle.redondeo_manual) > 0 && (
            <p className="small">
              Redondeo comercial aplicado:{" "}
              {moneda(historial[0].detalle.redondeo_manual)}.
            </p>
          )}
          <ul>
            {historial[0].detalle.conceptos.map((c, i) => (
              <li key={i}>
                {c.kit?.nombre || c.familia} ·{" "}
                {ordenarItemsCotizacion(c.extras, catalogo)
                  .map(
                    (e) =>
                      `${e.cantidad} × ${e.nombre}${e.packs?.length ? " · precio especial por cantidad" : ""}`,
                  )
                  .join(", ") || "Sin adicionales"}
              </li>
            ))}
          </ul>
          <p>Forma de pago: {resumenPago(historial[0].detalle.pago)}</p>
          <div className="acciones-registro pie-acciones acciones-ofrecimiento">
            {registrarVenta &&
              hayOferta &&
              historial.some(
                (p) => p.ciclo === oportunidad.ciclo && !propuestaVencida(p),
              ) && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={registrarVenta}
                >
                  Registrar venta
                </button>
              )}
            {!gestionAgente && puedeEditar && (
              <button
                type="button"
                className="btn btn-outline-primary"
                onClick={mejorarOferta}
              >
                {propuestaVencida(historial[0])
                  ? "Recalcular cotización vencida"
                  : "Seguir negociando"}
              </button>
            )}
            {hayOferta && accionesSeguimiento}
            {hayOferta && derivar && (
              <button
                type="button"
                className="btn btn-outline-primary"
                onClick={derivar}
              >
                Derivar a recuperación
              </button>
            )}
          </div>
        </section>
      )}
      {revisando && (
        <button
          type="button"
          className="btn btn-outline-secondary mb-2"
          onClick={() => {
            revisar(false);
            confirmarOfrecida(false);
          }}
        >
          Volver al ofrecimiento guardado
        </button>
      )}
      {mostrarCotizador && avisoBorrador && (
        <p className="small" role="status">
          {avisoBorrador}
        </p>
      )}
      {mostrarCotizador && (
        <details className="my-3">
          <summary>Ayuda para cotizar</summary>
          <p>
            Calculá el presupuesto, elegí el pago y registrá lo ofrecido. Cuando
            el cliente acepte, usá Registrar venta.
          </p>
          {!preparar && interes?.servicios?.length > 0 && (
            <p className="small">
              Servicios de interés:{" "}
              {interes.servicios
                .map(
                  (s) =>
                    serviciosInteres[s] ||
                    (s === "cerco" ? "Cerco eléctrico (histórico)" : s),
                )
                .join(" + ")}
              . Podés ajustar la cotización según el relevamiento.
            </p>
          )}
        </details>
      )}
      {error && (
        <p role="alert" className="alert alert-danger">
          {error}
        </p>
      )}
      {mostrarCotizador && (
        <fieldset disabled={ocupado}>
          {catalogo.tipo_cambio && mostrarArmado && (
            <p className="small">
              Adicionales calculados en pesos con dólar oficial venta:{" "}
              <strong>{moneda(catalogo.tipo_cambio.venta)}</strong>. Fuente:
              Cotización actualizada ·{" "}
              {new Date(catalogo.tipo_cambio.fechaActualizacion).toLocaleString(
                "es-AR",
                { timeZone: "America/Argentina/Buenos_Aires" },
              )}{" "}
              (AR). Al calcular se verifica nuevamente la cotización.
            </p>
          )}
          {![4, 5, 6, 7].includes(catalogo.esquema) ||
          !catalogo.items.length ? (
            <p>
              Administración debe revisar y guardar el catálogo actualizado y
              habilitar sus productos y precios.
            </p>
          ) : (
            <>
              <details
                ref={armado}
                tabIndex={-1}
                className="border rounded p-3 mb-3"
                open={mostrarArmado}
              >
                <summary
                  className="fw-bold"
                  onClick={(e) => {
                    e.preventDefault();
                    volverAlArmado();
                  }}
                >
                  1. Preparar cotización ·{" "}
                  {kit?.nombre || "Elegí un plan o kit"}
                  {!mostrarArmado && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm ms-3 my-1"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        volverAlArmado();
                      }}
                    >
                      Modificar cotización
                    </button>
                  )}
                </summary>
                <div className="row g-3 mt-1">
                  <label className="col-md-6">
                    Servicio
                    <select
                      className="form-select"
                      value={servicio}
                      onChange={(e) => {
                        elegirServicio(e.target.value);
                        cambiarFamilia("");
                      }}
                    >
                      <option value="alarma">Instalación de Alarma</option>
                      <option value="camaras">Instalación de Cámaras</option>
                    </select>
                  </label>
                  {catalogo.esquema >= 2 && servicio === "alarma" && (
                    <label className="col-md-6">
                      Modalidad de equipos
                      <select
                        className="form-select"
                        value={modalidadEquipo}
                        onChange={(e) => {
                          elegirModalidadEquipo(e.target.value);
                          cambiarFamilia("");
                        }}
                      >
                        <option value="plan">Plan · comodato</option>
                        <option value="kit">Kit · venta directa</option>
                      </select>
                    </label>
                  )}
                  {servicio === "alarma" && (
                    <label className="col-md-6">
                      Ubicación de la alarma
                      <select
                        className="form-select"
                        value={subcategoria}
                        onChange={(e) => {
                          elegirSubcategoria(e.target.value);
                          cambiarFamilia("");
                          elegirMeses(0);
                          invalidar();
                        }}
                      >
                        <option value="">
                          Seleccioná la ubicación para cotizar…
                        </option>
                        {Object.entries(subcategorias).map(([id, nombre]) => (
                          <option key={id} value={id}>
                            {nombre}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {preparar && (
                    <details className="col-12">
                      <summary>
                        Otro servicio de interés, canal y observaciones
                        (opcional)
                      </summary>
                      <label className="d-block my-2">
                        <input
                          type="checkbox"
                          checked={otroServicio}
                          onChange={(e) => agregarServicio(e.target.checked)}
                        />{" "}
                        También le interesa{" "}
                        {servicio === "alarma"
                          ? "instalar cámaras"
                          : "instalar una alarma"}
                      </label>
                      <label className="d-block mb-2">
                        Medio de contacto
                        <select
                          className="form-select"
                          value={canal}
                          onChange={(e) => cambiarCanal(e.target.value)}
                        >
                          <option value="">Sin indicar</option>
                          <option value="whatsapp">WhatsApp</option>
                          <option value="llamada">Llamada</option>
                          <option value="presencial">Presencial</option>
                          <option value="correo">Correo electrónico</option>
                          <option value="otro">Otro</option>
                        </select>
                      </label>
                      <label className="d-block">
                        Observaciones
                        <textarea
                          className="form-control"
                          maxLength={2000}
                          value={notas}
                          onChange={(e) => cambiarNotas(e.target.value)}
                        />
                      </label>
                    </details>
                  )}
                  <label className="col-md-6">
                    Marca
                    <select
                      className="form-select"
                      value={familiaId}
                      onChange={(e) => cambiarFamilia(e.target.value)}
                    >
                      <option value="">Seleccioná…</option>
                      {familias.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.marca}
                        </option>
                      ))}
                    </select>
                  </label>
                  {
                    <label className="col-md-6">
                      Plan o kit
                      <select
                        className="form-select"
                        value={kitId}
                        onChange={(e) => {
                          elegirKit(e.target.value);
                          elegirExtras({});
                          invalidar();
                        }}
                      >
                        <option value="">Seleccioná…</option>
                        {kits.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.nombre}
                          </option>
                        ))}
                      </select>
                    </label>
                  }
                  {servicio === "alarma" && !venta && (
                    <label className="col-md-6">
                      Nivel del plan o kit
                      <select
                        className="form-select"
                        value={nivel}
                        onChange={(e) => {
                          elegirNivel(e.target.value);
                          elegirExtras((actuales) =>
                            Object.fromEntries(
                              Object.entries(actuales).map(([id, extra]) => [
                                id,
                                {
                                  activo: extra.activo,
                                  cantidad: extra.cantidad,
                                  unidades: unidadesAdicional(extra).map(
                                    () => "",
                                  ),
                                },
                              ]),
                            ),
                          );
                          invalidar();
                        }}
                      >
                        <option value="">Seleccioná un nivel</option>
                        {nivelesHabilitados.map((n) => (
                          <option key={n} value={n}>
                            {n === "catalogo"
                              ? "Catálogo"
                              : n === "telefonico"
                                ? "Telefónico"
                                : n[0].toUpperCase() + n.slice(1)}
                          </option>
                        ))}
                      </select>
                      {!nivelesHabilitados.length && (
                        <span className="small d-block mt-1" role="status">
                          No tenés niveles de precio habilitados para planes.
                          Solicitá a administración que revise tus permisos.
                        </span>
                      )}
                    </label>
                  )}
                </div>
                {kit && (
                  <p className="small mt-2">
                    Incluido en el kit:{" "}
                    {ordenarItemsCotizacion(kit.incluidos, catalogo)
                      .map(
                        (i) =>
                          `${i.cantidad} × ${catalogo.items.find((x) => x.id === i.item_id)?.nombre || "Componente"}`,
                      )
                      .join(", ")}
                    . Cargá abajo solo cantidades adicionales.
                  </p>
                )}
                {venta && (
                  <p className="small text-muted">
                    Precio del kit: Telefónico. Los adicionales se suman también
                    a precio Telefónico. Los componentes incluidos no se cobran
                    nuevamente.
                  </p>
                )}
                {conAbono && (
                  <fieldset className="my-3">
                    <legend className="h6">Abono mensual</legend>
                    <div className="row g-3">
                      <label className="col-md-6">
                        Nivel del abono (independiente)
                        <select
                          className="form-select"
                          value={nivelAbono}
                          onChange={(e) => {
                            elegirAbono(e.target.value);
                            invalidar();
                          }}
                        >
                          <option value="">Seleccioná una condición</option>
                          {nivelesHabilitados
                            .filter((n) => n !== "catalogo")
                            .map((n) => (
                              <option key={n} value={n}>
                                {n === "telefonico"
                                  ? "Telefónico"
                                  : n[0].toUpperCase() + n.slice(1)}{" "}
                                ·{" "}
                                {kit?.abonos[n] == null
                                  ? "Precio sin cargar"
                                  : moneda(kit.abonos[n])}
                              </option>
                            ))}
                        </select>
                        {!nivelesHabilitados.some((n) => n !== "catalogo") && (
                          <span className="small d-block mt-1" role="status">
                            No tenés niveles de abono habilitados. Solicitá a
                            administración que revise tus permisos.
                          </span>
                        )}
                      </label>
                      <label className="col-md-6">
                        Abono congelado
                        <select
                          className="form-select"
                          value={meses}
                          onChange={(e) => {
                            elegirMeses(Number(e.target.value));
                            invalidar();
                          }}
                        >
                          <option value={0}>Sin congelamiento</option>
                          {permiteCongelar &&
                            condiciones.meses_congelamiento.map((n) => (
                              <option key={n} value={n}>
                                {n} meses desde activación (no gratis)
                              </option>
                            ))}
                        </select>
                      </label>
                    </div>
                  </fieldset>
                )}
                <fieldset className="my-3">
                  <legend className="h6">Adicionales (opcional)</legend>
                  {disponibilidad && (
                    <p className="small text-muted">
                      Las opciones se actualizan según el margen disponible y
                      las condiciones de todos los adicionales.
                    </p>
                  )}
                  {disponibilidad?.pendiente && (
                    <p className="small text-muted" role="status">
                      Actualizando condiciones disponibles…
                    </p>
                  )}
                  {disponibilidad?.errorActual && (
                    <p role="alert" className="text-danger">
                      {disponibilidad.errorActual} Revisá las condiciones
                      habilitadas o quitá adicionales para ajustar la selección.
                    </p>
                  )}
                  {adicionales.map((i) => (
                    <div
                      key={i.id}
                      className="d-flex flex-wrap align-items-center gap-3 my-2"
                    >
                      <label>
                        <input
                          type="checkbox"
                          checked={extras[i.id]?.activo || false}
                          onChange={(e) => {
                            elegirExtras({
                              ...extras,
                              [i.id]: {
                                ...extras[i.id],
                                cantidad: extras[i.id]?.cantidad || "1",
                                ...(!venta
                                  ? {
                                      unidades: unidadesAdicional(
                                        extras[i.id] || { cantidad: 1 },
                                      ),
                                    }
                                  : {}),
                                activo: e.target.checked,
                              },
                            });
                            invalidar();
                          }}
                        />{" "}
                        {i.nombre}
                      </label>
                      {extras[i.id]?.activo && (
                        <label className="d-inline-flex align-items-center gap-2 mb-0">
                          <input
                            className="form-control"
                            style={{ width: "6rem" }}
                            aria-label={`Cantidad de ${i.nombre}`}
                            type="number"
                            min={i.unidad === "metro" ? "0.001" : "1"}
                            max="9999"
                            step={i.unidad === "metro" ? "0.001" : "1"}
                            value={extras[i.id].cantidad}
                            onChange={(e) => {
                              elegirExtras({
                                ...extras,
                                [i.id]: {
                                  ...extras[i.id],
                                  cantidad: e.target.value,
                                  ...(!venta
                                    ? {
                                        unidades: unidadesAdicional(
                                          extras[i.id],
                                          e.target.value,
                                        ),
                                      }
                                    : {}),
                                  ...(venta ? { telefonicos: undefined } : {}),
                                },
                              });
                              invalidar();
                            }}
                          />
                          <span>
                            {i.unidad === "metro"
                              ? Number(extras[i.id].cantidad) === 1
                                ? "Metro"
                                : "Metros"
                              : Number(extras[i.id].cantidad) === 1
                                ? "Unidad"
                                : "Unidades"}
                          </span>
                        </label>
                      )}
                      {extras[i.id]?.activo &&
                        !venta &&
                        servicio === "alarma" && (
                          <div className="w-100 ps-3">
                            {unidadesAdicional(extras[i.id]).map(
                              (condicion, indice) => {
                                const opciones = [
                                  [
                                    "bonificados",
                                    "Bonificado · $ 0,00",
                                    !["docta", "nobu"].includes(subcategoria) &&
                                      nivel !== "telefonico",
                                  ],
                                  [
                                    "altos",
                                    "Precio Alto" +
                                      (nivelesHabilitados.includes("alto")
                                        ? " · " + moneda(i.precios.alto)
                                        : ""),
                                    nivelesHabilitados.includes("alto"),
                                  ],
                                  [
                                    "bajos",
                                    "Precio Bajo" +
                                      (nivelesHabilitados.includes("bajo")
                                        ? " · " + moneda(i.precios.bajo)
                                        : ""),
                                    nivelesHabilitados.includes("bajo"),
                                  ],
                                  [
                                    "telefonicos",
                                    "Precio Telefónico" +
                                      (telefonico
                                        ? " · " + moneda(i.precios.telefonico)
                                        : ""),
                                    telefonico && nivel === "telefonico",
                                  ],
                                ];
                                return (
                                  <label
                                    key={indice}
                                    className="row align-items-center g-2 mb-2"
                                  >
                                    <span className="col-md-5">
                                      {i.nombre} {indice + 1}
                                    </span>
                                    <span className="col-md-7">
                                      <select
                                        className="form-select"
                                        aria-label={
                                          "Condición de " +
                                          i.nombre +
                                          " " +
                                          (indice + 1)
                                        }
                                        value={condicion}
                                        onChange={(e) => {
                                          const unidades = unidadesAdicional(
                                            extras[i.id],
                                          );
                                          unidades[indice] = e.target.value;
                                          elegirExtras({
                                            ...extras,
                                            [i.id]: {
                                              ...extras[i.id],
                                              unidades,
                                            },
                                          });
                                          invalidar();
                                        }}
                                      >
                                        <option value="">
                                          Seleccioná una condición
                                        </option>
                                        {opciones
                                          .filter(
                                            ([valor, , habilitado]) =>
                                              habilitado || valor === condicion,
                                          )
                                          .map(([valor, texto, habilitado]) => (
                                            <option
                                              key={valor}
                                              value={valor}
                                              disabled={
                                                !habilitado ||
                                                !!disponibilidad?.motivo(
                                                  i.id,
                                                  indice,
                                                  valor,
                                                )
                                              }
                                            >
                                              {texto}
                                              {!habilitado
                                                ? " · No disponible: cambiar"
                                                : disponibilidad?.motivo(
                                                      i.id,
                                                      indice,
                                                      valor,
                                                    )
                                                  ? " · No disponible con la selección actual"
                                                  : ""}
                                            </option>
                                          ))}
                                      </select>
                                    </span>
                                  </label>
                                );
                              },
                            )}
                            {i.precios_pack_2 &&
                              Object.keys(i.precios_pack_2).length > 0 && (
                                <p className="small text-muted mb-1">
                                  Precios por unidad. Al calcular se aplican los
                                  packs disponibles a las unidades de la misma
                                  tarifa.
                                </p>
                              )}
                          </div>
                        )}
                    </div>
                  ))}
                </fieldset>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={confirmar}
                >
                  Calcular y continuar al paso 2
                </button>
              </details>
              <details
                className="border rounded p-3 my-3"
                ref={panelPago}
                tabIndex={-1}
                open={!mostrarArmado && !registrando && !!conceptos.length}
              >
                <summary
                  className="fw-bold"
                  aria-disabled={!conceptos.length}
                  onClick={(e) => {
                    e.preventDefault();
                    if (conceptos.length) cambiarOferta();
                  }}
                >
                  2. Presupuesto y forma de pago
                  {!!conceptos.length && (mostrarArmado || registrando) && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm ms-3 my-1"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        cambiarOferta();
                      }}
                    >
                      Modificar pago
                    </button>
                  )}
                  {!conceptos.length && (
                    <span className="small fw-normal ms-2">
                      Calculá la cotización en el paso 1
                    </span>
                  )}
                </summary>
                {!!conceptos.length && (
                  <div className="mt-3">
                    {conceptos.map((c, i) => (
                      <OfertaComercial
                        key={i}
                        alternativa={c}
                        catalogo={catalogo}
                        kit={catalogo.items.find(
                          (item) => item.id === c.seleccion.kit_id,
                        )}
                        revision={revision.current}
                        conAbono={c.nivel_abono != null}
                        nivelAbono={c.nivel_abono}
                        meses={c.meses_congelamiento}
                      />
                    ))}
                    <div className="my-3">
                      <button
                        type="button"
                        className="btn btn-outline-primary"
                        disabled={descargandoPdf}
                        onClick={() => exportarPdf(false)}
                      >
                        {descargandoPdf
                          ? "Generando PDF…"
                          : "Descargar presupuesto"}
                      </button>
                      {errorPdf && (
                        <p role="alert" className="text-danger mt-2">
                          {errorPdf}
                        </p>
                      )}
                    </div>
                    <h3 className="h5 mt-4">Elegir forma de pago</h3>
                    {gestionAgente && hayOferta && pago && (
                      <ComparacionAgente
                        anterior={historial[0].detalle}
                        conceptos={conceptos}
                        pago={pago}
                      />
                    )}
                    <PagoOferta
                      total={totalConceptos(conceptos)}
                      pago={pago}
                      error={errorPago}
                      baseEfectivo={baseEfectivo}
                      medioSaldo={medioSaldo}
                      cuotas={cuotas}
                      redondeoManual={redondeoManual}
                      porcentajeRedondeo={
                        condiciones.redondeo_maximo_porcentaje ?? "1"
                      }
                      cambiarRedondeo={(valor) => {
                        elegirRedondeo(valor);
                        confirmarOfrecida(false);
                      }}
                      cambiar={({ base, medio, cantidad }) => {
                        elegirEfectivo(base);
                        elegirMedio(medio);
                        elegirCuotas(cantidad);
                        confirmarOfrecida(false);
                      }}
                    />
                    <div className="d-flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-outline-primary"
                        onClick={volverAlArmado}
                      >
                        Volver al paso 1: preparar cotización
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!pago}
                        onClick={() => {
                          mostrarRegistro(true);
                          requestAnimationFrame(() =>
                            enfocarPanel(panelResumen.current),
                          );
                        }}
                      >
                        Continuar al paso 3
                      </button>
                    </div>
                  </div>
                )}
              </details>
            </>
          )}
          <details
            open={registrando && !mostrarArmado && !!conceptos.length}
            className="border rounded p-3 my-3"
            ref={panelResumen}
            tabIndex={-1}
          >
            <summary
              className="fw-bold"
              aria-disabled={!conceptos.length || !pago}
              onClick={(e) => {
                e.preventDefault();
                if (!conceptos.length || !pago) return;
                mostrarConfiguracion(false);
                mostrarRegistro(true);
              }}
            >
              3. Confirmar ofrecimiento
              {!conceptos.length && (
                <span className="small fw-normal ms-2">
                  Elegí la forma de pago en el paso 2
                </span>
              )}
            </summary>
            {!!conceptos.length && (
              <div className="mt-3">
                {conceptos.map((c, i) => (
                  <OfertaComercial
                    key={i}
                    alternativa={c}
                    catalogo={catalogo}
                    kit={catalogo.items.find(
                      (item) => item.id === c.seleccion.kit_id,
                    )}
                    revision={revision.current}
                    conAbono={c.nivel_abono != null}
                    nivelAbono={c.nivel_abono}
                    meses={c.meses_congelamiento}
                    pagoFinal={pago}
                    medioSaldo={medioSaldo}
                  />
                ))}
                <div className="mb-3">
                  <button
                    type="button"
                    className="btn btn-outline-primary"
                    disabled={!pago || descargandoPdf}
                    onClick={() => exportarPdf(true)}
                  >
                    {descargandoPdf
                      ? "Generando PDF…"
                      : "Descargar propuesta final"}
                  </button>
                  {errorPdf && (
                    <p role="alert" className="text-danger mt-2">
                      {errorPdf}
                    </p>
                  )}
                </div>
                {oportunidad.preparacion_compartida &&
                  (perfil.rol === "vendedor" ? (
                    <p>
                      Al registrar esta primera oferta quedarás como responsable
                      del seguimiento.
                    </p>
                  ) : (
                    <label className="d-block mb-3">
                      Vendedor responsable del seguimiento
                      <select
                        className="form-select"
                        value={responsableSeguimiento}
                        onChange={(e) => {
                          elegirResponsableSeguimiento(e.target.value);
                          confirmarOfrecida(false);
                        }}
                      >
                        <option value="">Seleccioná un vendedor…</option>
                        {equipo
                          .filter(
                            (p) =>
                              p.rol === "vendedor" &&
                              (!oportunidad.atencion?.vendedor_id ||
                                p.id === oportunidad.atencion.vendedor_id),
                          )
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.nombre}
                            </option>
                          ))}
                      </select>
                    </label>
                  ))}
                {vinculables.length > 0 && (
                  <label className="d-block mb-3">
                    ¿Qué visita corresponde a esta cotización?
                    <select
                      className="form-select"
                      value={visitaId}
                      onChange={(e) => {
                        elegirVisita(e.target.value);
                        confirmarOfrecida(false);
                      }}
                    >
                      <option value="">Elegí una opción</option>
                      {vinculables.map((v) => (
                        <option key={v.id} value={v.id}>
                          Vincular visita del {mostrarFecha(v.inicio)} ·{" "}
                          {v.responsable}
                        </option>
                      ))}
                      <option value="otra">Ninguna, es otra necesidad</option>
                    </select>
                  </label>
                )}
                <label className="d-block mb-3">
                  <input
                    type="checkbox"
                    checked={ofrecidaConfirmada}
                    onChange={(e) => confirmarOfrecida(e.target.checked)}
                  />{" "}
                  <strong>Ya se la presenté al cliente</strong> con estos
                  importes y forma de pago.
                </label>
                <div className="d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-outline-primary"
                    onClick={cambiarOferta}
                  >
                    Volver al paso 2: modificar pago
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={
                      !pago ||
                      !ofrecidaConfirmada ||
                      (vinculables.length > 0 &&
                        !visita &&
                        visitaId !== "otra") ||
                      (oportunidad.preparacion_compartida &&
                        perfil.rol === "administrador" &&
                        !responsableSeguimiento)
                    }
                    onClick={guardar}
                  >
                    {ocupado ? "Guardando…" : "Confirmar ofrecimiento"}
                  </button>
                </div>
                <details className="small mt-3">
                  <summary>Qué se registra</summary>
                  <p>
                    Esta oferta reemplaza a la anterior como referencia; no suma
                    sus importes. Las anteriores quedan en el historial.
                  </p>
                  <p className="small mt-2">
                    No registra una venta ni un cobro. El servidor valida
                    precios y permisos vigentes.
                  </p>
                  {derivar && (
                    <p>
                      Si no avanza, registrá primero lo ofrecido. Después usá{" "}
                      <strong>Derivar a Recuperación comercial</strong> para
                      enviar el contexto al agente.
                    </p>
                  )}
                </details>
              </div>
            )}
          </details>
        </fieldset>
      )}
      {historial.length > 0 && (
        <details className="mt-3">
          <summary>Historial de ofrecimientos</summary>

          {historial.map((p) => (
            <article key={p.id} className="border-bottom py-3">
              <span className="badge bg-secondary me-2">
                Ofrecimiento registrado
              </span>
              <strong>{p.codigo_interno || p.detalle.codigo}</strong>
              <p>
                Ciclo {p.ciclo} · catálogo {p.catalogo_version} · inicial{" "}
                {moneda(p.detalle.total)} · abono {moneda(p.detalle.abono)}
              </p>
              {Number(p.detalle.redondeo_manual) > 0 && (
                <p>Redondeo comercial: {moneda(p.detalle.redondeo_manual)}.</p>
              )}
              {p.detalle.conceptos.map((c, i) => (
                <p key={i}>
                  {c.tipo_cambio && (
                    <span className="d-block">
                      Adicionales: lista USD · dólar oficial venta{" "}
                      {moneda(c.tipo_cambio.venta)} ·{" "}
                      {new Date(
                        c.tipo_cambio.fechaActualizacion,
                      ).toLocaleString("es-AR", {
                        timeZone: "America/Argentina/Buenos_Aires",
                      })}{" "}
                      (AR).
                    </span>
                  )}
                  {c.marca || c.familia} ·{" "}
                  {c.modalidad === "plan"
                    ? "Plan (comodato)"
                    : c.modalidad === "kit"
                      ? "Kit (venta directa)"
                      : ""}{" "}
                  · {c.kit?.nombre || "Cerco"} · {c.seleccion.nivel} ·{" "}
                  {ordenarItemsCotizacion(c.extras, catalogo)
                    .map(
                      (e) =>
                        `${e.cantidad} × ${e.nombre} (${e.distribucion.bonificados || 0} bonificados)${e.propiedad ? ` · ${e.propiedad.comodato} en comodato / ${e.propiedad.cliente} del cliente (${e.propiedad.obsequio} de obsequio)` : ""}`,
                    )
                    .join(", ")}
                  {c.extras.flatMap((e) =>
                    (e.packs || []).map((p) => (
                      <span className="d-block" key={e.item_id + p.nivel}>
                        {e.nombre}: {p.packs} pack(s) de 2 · {p.nivel}
                        {p.individuales ? " + 1 individual" : ""} · Ahorro por
                        cantidad: {moneda(p.ahorro)}
                      </span>
                    )),
                  )}
                  {c.modalidad && (
                    <span className="d-block">
                      Incluidos:{" "}
                      {ordenarItemsCotizacion(c.kit?.incluidos || [], catalogo)
                        .map(
                          (i) =>
                            `${i.cantidad} × ${i.nombre || i.item_id} · ${i.propiedad === "comodato" ? "comodato" : "propiedad del cliente"}`,
                        )
                        .join(", ")}
                    </span>
                  )}
                </p>
              ))}
            </article>
          ))}
        </details>
      )}
    </details>
  );
}
