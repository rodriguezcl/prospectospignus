# Supervisión de ventas desde Administración

## Diagnóstico inicial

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

Este diagnóstico se basa en el código y en casos locales de prueba. La propuesta de tablero todavía no está implementada. Para medir el tiempo hasta el primer contacto conviene acordar primero qué evento demuestra una respuesta real del cliente.
