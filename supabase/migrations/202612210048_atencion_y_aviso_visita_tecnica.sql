begin;
select pg_advisory_xact_lock(740127);

-- La primera visita asignada a un vendedor reserva solo una atención libre.
-- La RPC 047 ya serializa la operación con las tomas y cambios de cuenta.
create function privado.reservar_por_visita_048(registro uuid, responsable uuid, actor uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.atencion_prospectos a
    set vendedor_id=responsable, tomado_en=now(), version=a.version+1
    where a.registro_id=registro and a.vendedor_id is null
      and exists (select 1 from public.perfiles p
                  where p.id=responsable and p.activo and p.rol='vendedor')
      and not exists (
        select 1 from public.prospectos p join public.oportunidades o on o.prospecto_id=p.id
        where p.registro_id=registro and not o.preparacion_compartida
          and o.estado not in ('anulada','ganada','perdida')
          and o.responsable_id is distinct from responsable
      );
  if not found then return; end if;

  insert into public.eventos_atencion_prospectos(registro_id,actor_id,vendedor_nuevo)
    values(registro,actor,responsable);
  update public.avisos_prospectos set leida_en=now()
    where registro_id=registro and leida_en is null;
end $$;
revoke all on function privado.reservar_por_visita_048(uuid,uuid,uuid) from public,anon,authenticated;

create function privado.atencion_visita_tecnica_048()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform privado.reservar_por_visita_048(new.registro_id,new.vendedor_id,new.creado_por);
  return new;
end $$;
revoke all on function privado.atencion_visita_tecnica_048() from public,anon,authenticated;
create trigger atencion_visita_tecnica_048 after insert on public.actividades_agenda
  for each row when (new.tipo='visita_tecnica' and new.estado='programada')
  execute function privado.atencion_visita_tecnica_048();

-- Corregir pendientes de 047 sin deshacer liberaciones posteriores ni
-- elegir arbitrariamente entre varios responsables de visitas.
do $$
declare visita record;
begin
  for visita in
    select distinct on (a.registro_id) a.registro_id,a.vendedor_id,a.creado_por
    from public.actividades_agenda a
    join public.atencion_prospectos t on t.registro_id=a.registro_id and t.vendedor_id is null
    where a.tipo='visita_tecnica' and a.estado in ('programada','en_curso')
      and not exists (select 1 from public.eventos_atencion_prospectos e
                      where e.registro_id=a.registro_id and e.creado_en>=a.creado_en)
      and not exists (select 1 from public.actividades_agenda otra
                      where otra.registro_id=a.registro_id and otra.tipo='visita_tecnica'
                        and otra.estado in ('programada','en_curso') and otra.vendedor_id<>a.vendedor_id)
    order by a.registro_id,a.creado_en desc,a.id
  loop
    perform privado.reservar_por_visita_048(visita.registro_id,visita.vendedor_id,visita.creado_por);
  end loop;
end $$;

-- En la base compartida solo se muestran nombres, sin exponer notas u horarios.
create or replace function public.atencion_prospecto_039(p_registro uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('registro_id',a.registro_id,'vendedor_id',a.vendedor_id,
    'vendedor_nombre',p.nombre,'tomado_en',a.tomado_en,'version',a.version,
    'visitas_tecnicas',array(
      select distinct responsable.nombre from public.actividades_agenda v
      join public.perfiles responsable on responsable.id=v.vendedor_id
      where v.registro_id=a.registro_id and v.tipo='visita_tecnica'
        and v.estado in ('programada','en_curso')
      order by responsable.nombre
    ))
  from public.atencion_prospectos a join public.registros_iniciales r on r.id=a.registro_id
    left join public.perfiles p on p.id=a.vendedor_id
  where a.registro_id=p_registro and privado.usuario_activo() and r.eliminado_en is null;
$$;

-- Las actividades empiezan en versión 1. La lectura 0 identifica el aviso
-- inicial y no silencia el recordatorio de los últimos 30 minutos.
create or replace function public.recordatorios_agenda()
returns table(id text,actividad_id uuid,mensaje text,creado_en timestamptz)
language sql stable security definer set search_path='' as $$
  with avisos as (
    select a.*,case when a.inicio_previsto>now()+interval '30 minutes' then 0 else a.version end as lectura
    from public.actividades_agenda a join public.perfiles p on p.id=a.vendedor_id
    where p.id=auth.uid() and p.activo and p.rol in ('vendedor','administrador')
      and a.estado='programada' and a.inicio_previsto>=now()-interval '24 hours'
      and (a.tipo='visita_tecnica' or a.inicio_previsto<=now()+interval '30 minutes')
  )
  select a.id::text||'/'||a.lectura::text,a.id,
    case when a.lectura=0 then 'Te asignaron una visita técnica: '
         when a.inicio_previsto<=now() then 'Agenda pendiente de actualizar: '
         else 'Agenda en los próximos 30 minutos: ' end
    ||case when a.lectura=0 then coalesce(r.nombre,a.titulo) else a.titulo end
    ||case when a.tipo='visita_tecnica' then ' · '||
      to_char(a.inicio_previsto at time zone 'America/Argentina/Cordoba','DD/MM/YYYY "a las" HH24:MI')||' hs (AR)'
      else '' end,
    case when a.lectura=0 then a.creado_en else a.inicio_previsto end
  from avisos a left join public.registros_iniciales r on r.id=a.registro_id
  where not exists (select 1 from public.recordatorios_agenda_leidos l
                    where l.actividad_id=a.id and l.version=a.lectura and l.vendedor_id=a.vendedor_id)
  order by a.inicio_previsto,a.id limit 50;
$$;

create or replace function public.leer_recordatorio_agenda(p_id uuid,p_version integer)
returns void language sql security definer set search_path='' as $$
  insert into public.recordatorios_agenda_leidos(actividad_id,version,vendedor_id)
  select a.id,p_version,p.id from public.actividades_agenda a join public.perfiles p on p.id=a.vendedor_id
  where a.id=p_id and p.id=auth.uid() and p.activo and p.rol in ('vendedor','administrador')
    and (a.version=p_version or (p_version=0 and a.tipo='visita_tecnica'))
  on conflict do nothing;
$$;
commit;
