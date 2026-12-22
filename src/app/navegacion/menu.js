// Configuración del producto; visibilidad no equivale a autorización.
export const rolesRecuperacion = ["agente", "administrador"];
export const menu = [
  {
    grupo: "ESPACIO COMERCIAL",
    elementos: [
      {
        ruta: "/inicio",
        titulo: "Inicio",
        icono: "bi-grid-fill",
      },
      {
        ruta: "/agenda",
        titulo: "Agenda",
        icono: "bi-calendar-week",
        roles: ["vendedor", "administrador", "agente"],
      },
      {
        ruta: "/prospectos",
        titulo: "Prospectos",
        icono: "bi-inbox-fill",
      },
      {
        ruta: "/cotizaciones",
        titulo: "Cotizaciones",
        roles: ["vendedor", "administrador"],
        icono: "bi-people-fill",
      },
      {
        ruta: "/recuperacion",
        titulo: "Recuperación comercial",
        icono: "bi-kanban-fill",
        roles: rolesRecuperacion,
      },
      {
        ruta: "/ventas",
        titulo: "Ventas concretadas",
        icono: "bi-check-circle-fill",
      },
      {
        ruta: "/promociones",
        titulo: "Promociones",
        icono: "bi-megaphone-fill",
      },
    ],
  },
  {
    grupo: "ADMINISTRACIÓN",
    soloAdministrador: true,
    elementos: [
      {
        ruta: "/supervision",
        titulo: "Supervisión",
        icono: "bi-person-check-fill",
      },
      { ruta: "/usuarios", titulo: "Usuarios", icono: "bi-person-plus-fill" },
      {
        ruta: "/productos",
        titulo: "Catálogo comercial",
        icono: "bi-box-seam",
      },
      { ruta: "/informes", titulo: "Informes", icono: "bi-bar-chart-fill" },
      {
        ruta: "/configuracion",
        titulo: "Configuración",
        icono: "bi-gear-fill",
      },
    ],
  },
  {
    grupo: "EN PREPARACIÓN",
    plegable: true,
    soloAdministrador: true,
    elementos: [
      {
        ruta: "/auditoria",
        titulo: "Auditoría",
        icono: "bi-clock-history",
      },
    ],
  },
];

export function menuPara(rol) {
  return menu
    .filter((grupo) => !grupo.soloAdministrador || rol === "administrador")
    .map((grupo) => ({
      ...grupo,
      elementos: grupo.elementos
        .filter((e) => !e.roles || e.roles.includes(rol))
        .map((e) =>
          rol === "agente" && e.ruta === "/agenda"
            ? { ...e, titulo: "Agenda de llamadas" }
            : e,
        ),
    }));
}

export function tareasPara(rol) {
  return [
    {
      titulo: "Nuevo prospecto",
      ruta: "/prospectos?nuevo=1",
      icono: "bi-person-plus-fill",
      claves: "crear cargar alta cliente contacto",
    },
    ...(rol === "agente"
      ? [
          {
            titulo: "Llamadas de hoy",
            ruta: "/agenda?grupo=hoy",
            icono: "bi-calendar-week",
            claves: "contactar seguimiento pendientes llamar",
          },
          {
            titulo: "Mis recuperaciones",
            ruta: "/recuperacion",
            icono: "bi-kanban-fill",
            claves:
              "recuperación comercial cotizar cotizaciones propuesta presupuesto negociación venta pdf",
          },
        ]
      : [
          ...(rol === "administrador"
            ? [
                {
                  titulo: "Agendar visita técnica",
                  ruta: "/prospectos?agendar=1",
                  icono: "bi-calendar-week",
                  claves: "asignar programar responsable",
                },
              ]
            : rol === "vendedor"
              ? [
                  {
                    titulo: "Agendar visita",
                    ruta: "/agenda?nueva=visita",
                    icono: "bi-calendar-week",
                    claves: "registrar actividad comercial programar",
                  },
                ]
              : []),
          {
            titulo: "Nueva cotización",
            ruta: "/cotizaciones?nueva=si",
            icono: "bi-calculator",
            claves: "cotizar preparar presupuesto oferta pdf",
          },
          {
            titulo: "Ver negociaciones",
            ruta: "/cotizaciones?vista=negociaciones",
            icono: "bi-people-fill",
            claves:
              "seguir seguimiento retomar cotizaciones registrar venta anular",
          },
        ]),
  ];
}

const sinonimos = {
  "/supervision": "cartera equipo pendientes asignar alertas vendedor",
  "/productos": "marcas productos planes kits precios permisos",
  "/prospectos": "contactos clientes buscar tomar editar",
  "/agenda": "visitas finalizar actividades calendario",
  "/ventas": "vendidas cierres",
  "/usuarios": "cuentas roles equipo",
  "/informes": "rendimiento reportes",
};
const normalizar = (s) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
export function buscarDestinos(rol, texto) {
  const palabras = normalizar(texto).split(/\s+/);
  const secciones = menuPara(rol)
    .filter((g) => !g.plegable)
    .flatMap((g) => g.elementos);
  const tareas = tareasPara(rol);
  return [
    ...tareas,
    ...secciones.filter((s) => !tareas.some((t) => t.ruta === s.ruta)),
  ].filter(({ titulo, claves, ruta }) => {
    const indice = normalizar(
      [
        titulo,
        claves,
        rol === "agente" && ruta === "/agenda"
          ? "llamadas contacto calendario"
          : sinonimos[ruta],
      ].join(" "),
    );
    return palabras.every((p) => indice.includes(p));
  });
}
