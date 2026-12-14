begin;

-- La promoción conserva el titular de las oportunidades y sus eventos.
create or replace function privado.proteger_participacion_comercial()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if (not new.activo or (new.rol<>old.rol and not (
      old.activo and old.rol='vendedor' and new.rol='administrador'
    ))) and exists (
      select 1 from public.oportunidades
      where responsable_id=old.id and estado not in ('ganada','perdida','anulada')
    ) then
      raise exception 'CUENTA_TRABAJO_PENDIENTE';
    end if;
    return new;
  end if;
  if exists(select 1 from public.eventos_oportunidades where actor_id=old.id or anterior->>'responsable_id'=old.id::text or nuevo->>'responsable_id'=old.id::text)
    or exists(select 1 from public.prospectos where calificado_por=old.id or captado_por=old.id)
    or exists(select 1 from public.oportunidades where responsable_id=old.id or vendedor_visita_id=old.id or creado_por=old.id or cerrado_por=old.id) then
    raise exception 'CUENTA_VINCULADA';
  end if;
  return old;
end $$;

create or replace function privado.proteger_agenda()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if (new.rol<>old.rol or not new.activo) and exists (
      select 1 from public.actividades_agenda a
      where a.vendedor_id=old.id and a.estado in ('programada','en_curso')
        -- Una visita programada desde la oportunidad se transfiere mediante
        -- la reasignación comercial y su trigger de agenda.
        and not (old.activo and new.activo and old.rol='vendedor'
          and new.rol='administrador' and a.origen='visita' and a.estado='programada'
          and exists (
            select 1 from public.oportunidades o
            where o.id=a.oportunidad_id and o.responsable_id=old.id and o.estado='visita'
          ))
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

commit;
