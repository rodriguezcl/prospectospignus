begin;

-- Una visita técnica pertenece a Agenda, sin reservar la atención comercial.
alter table public.actividades_agenda
  drop constraint actividades_agenda_origen_check,
  drop constraint actividades_agenda_tipo_check,
  add constraint actividades_agenda_origen_check check (origen in ('manual','visita','prospecto')),
  add constraint actividades_agenda_tipo_check check (tipo in ('visita','llamada','puerta_a_puerta','reunion','traslado','administrativa','otra','visita_tecnica')),
  add constraint agenda_visita_tecnica check (
    (origen='prospecto') = (tipo='visita_tecnica')
    and (origen<>'prospecto' or registro_id is not null)
  );

-- Conservar las protecciones 040 y 046 para las actividades comerciales.
do $migration$
declare d text; anterior text;
begin
  d:=pg_get_functiondef('public.tomar_prospecto_039(uuid,integer,boolean)'::regprocedure);
  anterior:='from public.actividades_agenda where registro_id=p_registro and estado';
  if strpos(d,anterior)=0 then raise exception 'MIGRACION_047_LIBERACION'; end if;
  execute replace(d,anterior,'from public.actividades_agenda where registro_id=p_registro and origen<>''prospecto'' and estado');

  d:=pg_get_functiondef('privado.sincronizar_atencion_039()'::regprocedure);
  anterior:='from public.actividades_agenda where registro_id=registro and estado';
  if strpos(d,anterior)=0 then raise exception 'MIGRACION_047_REASIGNACION'; end if;
  execute replace(d,anterior,'from public.actividades_agenda where registro_id=registro and origen<>''prospecto'' and estado');
end $migration$;

create function public.agendar_visita_tecnica_047(
  p_id uuid, p_registro uuid, p_responsable uuid, p_visita jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  solicitud jsonb;
  evento public.eventos_agenda;
  actividad public.actividades_agenda;
  nombre_prospecto text;
  inicio timestamptz;
  fin timestamptz;
  nota_visita text;
begin
  perform pg_advisory_xact_lock(740127);
  if not exists(select 1 from public.perfiles where id=actor and activo and rol='administrador') then
    raise exception 'VISITA_ADMIN';
  end if;
  if p_id is null or jsonb_typeof(p_visita) is distinct from 'object' then raise exception 'AGENDA_DATOS'; end if;
  solicitud:=jsonb_build_object('registro',p_registro,'responsable',p_responsable,'visita',p_visita);
  select * into evento from public.eventos_agenda where id=p_id;
  if found then
    if evento.actor_id=actor and evento.tipo='visita_tecnica_asignada' and evento.solicitud=solicitud then
      return evento.actividad_id;
    end if;
    raise exception 'AGENDA_CONFLICTO';
  end if;

  select nombre into nombre_prospecto from public.registros_iniciales
    where id=p_registro and eliminado_en is null and lote_demostracion is null for update;
  if not found then raise exception 'PROSPECTO_NO_DISPONIBLE'; end if;
  if not exists(select 1 from public.perfiles where id=p_responsable and activo
    and rol in ('vendedor','administrador') and lote_demostracion is null) then
    raise exception 'VISITA_RESPONSABLE';
  end if;
  inicio:=nullif(p_visita->>'inicio_previsto','')::timestamptz;
  fin:=nullif(p_visita->>'fin_previsto','')::timestamptz;
  if inicio is null or not isfinite(inicio) or inicio<=now()
    or (fin is not null and (not isfinite(fin) or fin<=inicio)) then raise exception 'AGENDA_FECHA'; end if;
  nota_visita:=trim(coalesce(p_visita->>'nota',''));
  if char_length(nota_visita)>2000 then raise exception 'AGENDA_DATOS'; end if;
  if exists(select 1 from public.actividades_agenda where registro_id=p_registro
    and tipo='visita_tecnica' and estado in ('programada','en_curso') and inicio_previsto=inicio) then
    raise exception 'VISITA_DUPLICADA';
  end if;

  insert into public.actividades_agenda
    (id,vendedor_id,registro_id,origen,tipo,titulo,nota,estado,inicio_previsto,fin_previsto,creado_por)
  values (p_id,p_responsable,p_registro,'prospecto','visita_tecnica',
    left('Visita técnica · '||nombre_prospecto,160),nota_visita,'programada',inicio,fin,actor)
  returning * into actividad;
  insert into public.eventos_agenda(id,actividad_id,actor_id,tipo,solicitud,nuevo)
    values(p_id,p_id,actor,'visita_tecnica_asignada',solicitud,to_jsonb(actividad));
  return p_id;
end $$;
revoke all on function public.agendar_visita_tecnica_047(uuid,uuid,uuid,jsonb) from public,anon;
grant execute on function public.agendar_visita_tecnica_047(uuid,uuid,uuid,jsonb) to authenticated;
commit;
