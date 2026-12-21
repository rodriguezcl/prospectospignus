begin;
select pg_advisory_xact_lock(740127);

-- Una asignación reemplaza el aviso de disponibilidad del mismo contacto.
alter table public.avisos_prospectos add column asignado boolean not null default false;
create function privado.cerrar_aviso_asignacion_050() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.avisos_prospectos set leida_en=now()
    where registro_id=old.registro_id and destinatario_id=old.vendedor_id
      and asignado and leida_en is null;
  return new;
end $$;
revoke all on function privado.cerrar_aviso_asignacion_050() from public,anon,authenticated;
create trigger cerrar_aviso_asignacion_050 after update of vendedor_id on public.atencion_prospectos
  for each row when (old.vendedor_id is distinct from new.vendedor_id and old.vendedor_id is not null)
  execute function privado.cerrar_aviso_asignacion_050();

create function public.asignar_prospecto_050(p_registro uuid,p_version integer,p_vendedor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare atencion public.atencion_prospectos; contacto text;
begin
  perform pg_advisory_xact_lock(740127);
  if privado.es_administrador() is not true then raise exception 'COMERCIAL_ACCESO'; end if;
  select nombre into contacto from public.registros_iniciales
    where id=p_registro and eliminado_en is null and lote_demostracion is null for update;
  if not found then raise exception 'PROSPECTO_NO_DISPONIBLE'; end if;
  select * into atencion from public.atencion_prospectos where registro_id=p_registro for update;
  if not found then raise exception 'PROSPECTO_NO_DISPONIBLE'; end if;
  if not exists(select 1 from public.perfiles where id=p_vendedor and activo and rol='vendedor'
                and lote_demostracion is null) then raise exception 'COMERCIAL_DESTINO'; end if;
  if atencion.vendedor_id=p_vendedor then return public.atencion_prospecto_039(p_registro); end if;
  if atencion.vendedor_id is not null then raise exception 'PROSPECTO_OCUPADO'; end if;
  if atencion.version is distinct from p_version then raise exception 'COMERCIAL_CONFLICTO'; end if;

  -- Reutilizar la reserva exclusiva, su control de negociaciones y su auditoría.
  perform privado.reservar_por_visita_048(p_registro,p_vendedor,auth.uid());
  if not exists(select 1 from public.atencion_prospectos where registro_id=p_registro
                and vendedor_id=p_vendedor) then raise exception 'PROSPECTO_SEGUIMIENTO'; end if;
  insert into public.avisos_prospectos(registro_id,destinatario_id,mensaje,asignado)
    values(p_registro,p_vendedor,'Te asignaron un prospecto para contactar: '||contacto,true)
    on conflict (registro_id,destinatario_id) do update
      set mensaje=excluded.mensaje,asignado=true,creado_en=now(),leida_en=null;
  return public.atencion_prospecto_039(p_registro);
end $$;
revoke all on function public.asignar_prospecto_050(uuid,integer,uuid) from public,anon;
grant execute on function public.asignar_prospecto_050(uuid,integer,uuid) to authenticated;

-- Extender la transición existente, conservando bloqueo, permisos personales,
-- validación de horarios reales, control de versión, reintentos y auditoría.
do $migration$
declare d text; previo text;
begin
  d:=pg_get_functiondef('public.gestionar_actividad(uuid,integer,uuid,text,jsonb)'::regprocedure);
  previo:=$old$if actor.rol='administrador' and p_accion<>'cancelar' and not (anterior.vendedor_id=actor.id and p_accion in ('iniciar','finalizar')) then$old$;
  if strpos(d,previo)=0 then raise exception 'MIGRACION_050_PERMISOS'; end if;
  d:=replace(d,previo,$patch$if actor.rol='administrador' and p_accion<>'cancelar'
      and not (anterior.vendedor_id=actor.id and p_accion in ('iniciar','finalizar'))
      and not (anterior.tipo in ('visita','visita_tecnica') and p_accion in ('adelantar','finalizar')) then$patch$);
  previo:=$old$elsif p_accion='iniciar' and anterior.estado='programada' then$old$;
  if strpos(d,previo)=0 then raise exception 'MIGRACION_050_ADELANTO'; end if;
  execute replace(d,previo,$patch$elsif p_accion='adelantar' and anterior.estado='programada' then
   if actor.rol<>'administrador' or anterior.tipo not in ('visita','visita_tecnica') then
     raise exception 'AGENDA_ACCESO';
   end if;
   if char_length(motivo) not between 5 and 2000 then raise exception 'AGENDA_DATOS'; end if;
   nueva.inicio_previsto:=nullif(p_datos->>'inicio_previsto','')::timestamptz;
   if nueva.inicio_previsto is null or nueva.inicio_previsto<=now()
      or nueva.inicio_previsto>=anterior.inicio_previsto then raise exception 'AGENDA_ADELANTO'; end if;
   nueva.fin_previsto:=nueva.inicio_previsto+(anterior.fin_previsto-anterior.inicio_previsto);
   if anterior.tipo='visita_tecnica' and exists(
     select 1 from public.actividades_agenda where registro_id=anterior.registro_id
       and tipo='visita_tecnica' and estado in ('programada','en_curso')
       and inicio_previsto=nueva.inicio_previsto and id<>p_id
   ) then raise exception 'AGENDA_DUPLICADA'; end if;
   if anterior.origen='visita' then
     -- El circuito comercial sustituye el turno y crea su reemplazo en Agenda.
     -- No volver a escribir el turno cancelado con el estado anterior.
     declare caso public.oportunidades;
     begin
       select * into caso from public.oportunidades where id=anterior.oportunidad_id
         and estado='visita' and vendedor_visita_id=anterior.vendedor_id
         and visita_en=anterior.inicio_previsto for update;
       if not found then raise exception 'AGENDA_CONFLICTO'; end if;
       perform public.gestionar_oportunidad(caso.id,caso.version,p_operacion,'reprogramar',
         jsonb_build_object('plazo',nueva.inicio_previsto,'resumen',motivo));
       select * into nueva from public.actividades_agenda where id=p_id;
       if nueva.estado<>'cancelada' then raise exception 'AGENDA_CONFLICTO'; end if;
       insert into public.eventos_agenda(id,actividad_id,actor_id,tipo,solicitud,anterior,nuevo)
         values(p_operacion,p_id,actor.id,p_accion,solicitud,to_jsonb(anterior),to_jsonb(nueva));
       return p_id;
     end;
   end if;
 $patch$||previo);
end $migration$;

-- Avisos anticipados por versión (0, -1, ...), separados del aviso de 30 minutos.
-- Una lectura tardía del horario anterior nunca oculta el nuevo.
do $migration$
declare d text;
begin
  d:=pg_get_functiondef('public.recordatorios_agenda()'::regprocedure);
  if strpos(d,'then 0 else a.version')=0 then raise exception 'MIGRACION_050_AVISOS'; end if;
  d:=replace(d,'then 0 else a.version','then 1-a.version else a.version');
  d:=replace(d,'a.lectura=0 then a.creado_en','a.lectura<=0 then a.actualizado_en');
  d:=replace(d,'case when a.lectura=0 then ''Te asignaron',
    'case when a.lectura<0 then ''Se adelantó tu visita técnica: '' when a.lectura=0 then ''Te asignaron');
  execute replace(d,'a.lectura=0 then coalesce','a.lectura<=0 then coalesce');
  d:=pg_get_functiondef('public.leer_recordatorio_agenda(uuid,integer)'::regprocedure);
  if strpos(d,'p_version=0')=0 then raise exception 'MIGRACION_050_LECTURA'; end if;
  execute replace(d,'p_version=0','p_version=1-a.version');
end $migration$;
commit;
