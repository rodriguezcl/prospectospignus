# Supervisión de ventas desde Administración

## Implementación 053

El administrador entra por Inicio o por Administración → Supervisión. Puede seleccionar Todo el equipo, Mi trabajo o una persona. El filtro de mes delimita los cierres. Las tareas abiertas se consultan a la fecha de corte. Cada indicador abre los registros de su grupo. Los indicadores pueden superponerse, por ejemplo una oferta puede estar vencida y carecer de seguimiento.

Agenda distingue turnos en curso, pendientes de días anteriores, turnos de hoy sin inicio, lo que resta del día y las siete fechas siguientes en Córdoba. El identificador del turno permite abrirlo sin tener que buscar la semana. La hora pasada por sí sola no prueba un incumplimiento. Para asociar una visita manual se elige un contacto que ya esté a cargo del responsable. No se deducen vínculos a partir del nombre del cliente.

En Prospectos, Atendido por identifica al titular actual y Cargado por al autor. Registrar contacto conserva el resultado, el momento declarado, quién lo cargó y a quién pertenecía el contacto. Sin respuesta acredita solo un intento. Una visita realizada o una oferta presentada por el responsable también evita pedirle otro primer intento. Una llamada futura se crea en Agenda y no se vincula automáticamente a una negociación. Para programar el seguimiento de una necesidad específica se utiliza Cotizaciones.

Al pulsar En atención por se puede cambiar al vendedor sin liberar el contacto. La vista previa incluye las negociaciones comerciales y actividades involucradas. Se conservan las visitas técnicas y las recuperaciones. Si hay más de una negociación comercial no compartida, otros responsables incompatibles o actividad comercial en curso, se debe revisar el caso antes de transferir. Un cambio de versión invalida la confirmación anterior.

Las alertas aparecen en la campana de la aplicación. Se calculan al consultar, sin servicios externos de mensajería. Los plazos iniciales son dos horas laborales para asignar y cuatro para el primer intento. La jornada inicial es de lunes a viernes de 8 a 17, sin descontar feriados. Seguimiento de ofertas y anticipación del vencimiento usan 24 horas corridas. Los horarios y plazos se editan desde Configurar alertas. Se avisa de visitas abiertas al terminar la jornada o el turno, lo que sea posterior, y de recuperaciones sin agente al detectarse. Leer un aviso no modifica el caso.

En Informes, el selector Comparar filtra personas y gráficos. El total empresa conserva el alcance del mes y origen. El detalle de actividades ejecutadas se muestra con todos los orígenes. Distingue las revisitas de los casos de primera visita. El historial sin resultado clasificado se conserva sin imputar una pérdida.

## Diagnóstico previo a la migración 053

La primera tarea del supervisor es decidir qué contacto necesita atención hoy, quién debe intervenir y qué acción sigue. La cuenta de administrador ya permite consultar al equipo y gestionar asignaciones. Para esta revisión se conserva ese rol y se utilizan las pantallas existentes como punto de partida.

| Pregunta del supervisor | Qué ofrece la plataforma | Dónde se pierde información |
| --- | --- | --- |
| ¿Qué prospectos todavía esperan contacto? | Prospectos permite consultar la atención y asignar un vendedor. | La reserva del vendedor no acredita que haya hablado con el cliente. La fecha de alta y la de toma tampoco prueban un contacto. |
| ¿Quién debe visitar hoy a cada cliente? | Agenda reúne las actividades de todo el equipo y permite filtrar por responsable. | Inicio consulta oportunidades en etapa de visita. Puede omitir visitas reservadas desde Prospectos y mostrar como pendientes turnos ya finalizados o cancelados en Agenda. |
| ¿Qué propuestas necesitan seguimiento? | Cotizaciones permite distinguir etapa, propuesta y responsable. Inicio lista seguimientos vencidos. | Una propuesta presentada sin próximo contacto no figura entre los vencidos. Las preparaciones compartidas tienen el responsable comercial pendiente aunque el contacto ya tenga vendedor. |
| ¿Qué puede reasignar el supervisor? | Prospectos permite asignar atención. Cotizaciones permite reasignar negociaciones. Agenda identifica quién ejecuta cada visita. | Una sola etiqueta de responsable resulta ambigua cuando quien atiende, quien visita y quien cierra son personas distintas. |
| ¿Cuánto vendió el equipo? | Ventas e Informes incluyen cierres por cotización y ventas directas desde Agenda. Inicio muestra también las oportunidades creadas en el mes y su evolución. | El total de cierres del mes y las oportunidades ganadas de esa generación de casos responden preguntas distintas. Una venta directa puede carecer de cotización. |

## Primera entrega recomendada

1. **Pendientes de hoy en Inicio.** Priorizar actividades en curso, visitas vencidas, próximos contactos vencidos y prospectos sin atención. Usar la fecha de Córdoba, el estado de Agenda y el identificador de actividad. Abrir el turno exacto y conservar el filtro de persona al volver. Separar los casos sin próximo paso de los atrasados.
2. **Cartera por vendedor.** Al elegir una persona, listar prospectos a su cargo, ofertas en preparación, ofrecimientos sin respuesta y recuperaciones. Mostrar la última acción con fecha, el próximo paso y su responsable. Dar acceso directo a asignar, abrir la negociación o ver la visita según el estado. La ausencia de un registro de contacto debe decir «Sin contacto registrado».
3. **Resultados comparables.** Separar cierres por fecha de venta, visitas por fecha de ejecución y evolución de las oportunidades creadas en el mes. Desglosar ventas directas y con cotización. Mantener el importe inicial y el abono mensual por separado. Abrir el detalle que explica cada cifra.

## Comprobaciones antes de publicar un tablero

- Una visita cargada sin cotización aparece en la agenda del responsable y en el resumen de su supervisor. Vincular la cotización conserva un único turno.
- Si un vendedor tiene la atención y otro ejecuta la visita técnica, cada uno figura en su función. Un cambio de horario conserva ambas asignaciones.
- Si se completa o cancela un turno, sale de los pendientes de Agenda. Si la oportunidad sigue abierta y sin nueva fecha, aparece una sola vez entre los casos sin próximo paso.
- Una visita vendida y su cotización vinculada suman un cierre por ciclo. Dos necesidades independientes conservan sus resultados.
- Una oportunidad creada en noviembre y vendida en diciembre pertenece al grupo de noviembre y al total de cierres de diciembre. Los desgloses deben explicar esa diferencia.
- Los filtros y enlaces respetan los permisos actuales. El vendedor sigue viendo solo su agenda. No se necesita dar acceso a cuentas, configuración ni catálogo para consultar estos indicadores si en el futuro se define un rol de supervisión aparte.

## Referencias de implementación

- [Selección de datos de Inicio](../src/features/inicio/infrastructure/crearRepositorioResumen.js) y [cálculos del tablero](../src/features/inicio/domain/tablero.js).
- [Agenda del equipo](../src/features/agenda/application/crearGestionAgenda.js) y [permisos del circuito comercial](../src/features/oportunidades/domain/circuito.js).
- [Informes comerciales](../src/features/informes/presentation/InformesPagina.jsx) y [resultados de visitas y ventas](../supabase/migrations/202612210051_resultados_visitas.sql).

Las pruebas de integración de la migración 053 se encuentran en `supabase/tests/circuito-vendedor.test.js`. Los criterios de agrupación de pendientes tienen pruebas en `src/features/supervision/domain/cartera.test.js`.
