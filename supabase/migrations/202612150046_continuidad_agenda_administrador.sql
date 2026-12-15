begin;

create or replace function privado.proteger_agenda()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if (not new.activo or (new.rol<>old.rol and not (
      old.activo and old.rol='vendedor' and new.rol='administrador'
    ))) and exists (
      select 1 from public.actividades_agenda
      where vendedor_id=old.id and estado in ('programada','en_curso')
    ) then
      raise exception 'CUENTA_AGENDA_PENDIENTE';
    end if;
    return new;
  end if;
  if exists(select 1 from public.actividades_agenda where vendedor_id=old.id or creado_por=old.id)
    or exists(select 1 from public.eventos_agenda where actor_id=old.id) then
    raise exception 'CUENTA_VINCULADA';
  end if;
  return old;
end $$;

-- La identidad que ejecuta una actividad propia se conserva al cambiar de rol.
do $migration$
declare definicion text; anterior text;
begin
  definicion:=pg_get_functiondef('public.gestionar_actividad(uuid,integer,uuid,text,jsonb)'::regprocedure);
  anterior:='if actor.rol=''administrador'' and p_accion<>''cancelar'' then';
  if strpos(definicion,anterior)=0 then raise exception 'MIGRACION_046_GESTION'; end if;
  execute replace(definicion,anterior,
    'if actor.rol=''administrador'' and p_accion<>''cancelar'' and not (anterior.vendedor_id=actor.id and p_accion in (''iniciar'',''finalizar'')) then');

  definicion:=pg_get_functiondef('public.recordatorios_agenda()'::regprocedure);
  anterior:='p.rol=''vendedor''';
  if strpos(definicion,anterior)=0 then raise exception 'MIGRACION_046_RECORDATORIOS'; end if;
  execute replace(definicion,anterior,'p.rol in (''vendedor'',''administrador'')');

  definicion:=pg_get_functiondef('public.leer_recordatorio_agenda(uuid,integer)'::regprocedure);
  if strpos(definicion,anterior)=0 then raise exception 'MIGRACION_046_LECTURA'; end if;
  execute replace(definicion,anterior,'p.rol in (''vendedor'',''administrador'')');

  -- La reasignación comercial explícita no traspasa una actividad directa
  -- que quedó a cargo de administración tras la promoción.
  definicion:=pg_get_functiondef('privado.sincronizar_atencion_039()'::regprocedure);
  anterior:='and vendedor_id<>new.responsable_id) then raise exception ''AGENDA_CONTACTO_PENDIENTE''';
  if strpos(definicion,anterior)=0 then raise exception 'MIGRACION_046_REASIGNACION'; end if;
  execute replace(definicion,anterior,$patch$and vendedor_id<>new.responsable_id
    and not (vendedor_id=old.responsable_id and exists (
      select 1 from public.perfiles p where p.id=vendedor_id and p.activo and p.rol='administrador'
    ))) then raise exception 'AGENDA_CONTACTO_PENDIENTE'$patch$);
end $migration$;

commit;
