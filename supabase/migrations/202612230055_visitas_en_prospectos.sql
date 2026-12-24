begin;

-- Una fila por contacto. El cierre administrativo no cambia al responsable de la visita.
create function privado.visitas_prospecto_055(p_registro uuid)
returns table(estados_visita text[], responsable_ultima_visita_id uuid, responsable_ultima_visita text)
language sql stable security definer set search_path='' rows 1 as $$
  with acceso as (
    select u.id, u.rol
    from public.perfiles u join public.registros_iniciales r on r.id=p_registro
    where u.id=auth.uid() and u.activo and r.eliminado_en is null
      and (u.rol in ('administrador','vendedor') or (u.rol='agente' and r.creado_por=u.id))
  ), visitas as (
    select v.id, v.estado, v.vendedor_id, v.fin_real, v.inicio_real, v.resultado_visita->>'estado' resultado
    from public.actividades_agenda v cross join acceso a
    where v.tipo in ('visita','visita_tecnica')
      and (a.rol<>'vendedor' or v.vendedor_id=a.id)
      and (v.registro_id=p_registro or (v.registro_id is null and v.oportunidad_id in (
        select o.id from public.prospectos p join public.oportunidades o on o.prospecto_id=p.id
        where p.registro_id=p_registro
      )))
  ), ultima as (
    select * from visitas where estado='realizada'
    order by fin_real desc nulls last, inicio_real desc nulls last, id desc limit 1
  )
  select case
    when not exists(select from visitas) then array['sin_visita']
    when not exists(select from visitas where estado<>'cancelada') then array['cancelada']
    else array_remove(array[
      case when exists(select from visitas where estado='en_curso') then 'en_curso' end,
      case when exists(select from visitas where estado='programada') then 'programada' end,
      case when u.id is not null then 'realizada' end,
      case when u.id is not null then coalesce(u.resultado,'sin_resultado') end
    ],null) end,
    u.vendedor_id, p.nombre
  from acceso left join ultima u on true left join public.perfiles p on p.id=u.vendedor_id
$$;
revoke all on function privado.visitas_prospecto_055(uuid) from public,anon;
grant execute on function privado.visitas_prospecto_055(uuid) to authenticated;

-- Las políticas de lectura del listado siguen vigentes. Filtrar antes de contar y paginar.
create view public.prospectos_visitas_055 with (security_invoker=true) as
  select r.*, a.vendedor_id atendido_por, public.situaciones_054(r.id) situaciones, v.*
  from public.registros_iniciales r
  left join public.atencion_prospectos a on a.registro_id=r.id
  left join lateral privado.visitas_prospecto_055(r.id) v on true
  where r.eliminado_en is null;
revoke all on public.prospectos_visitas_055 from public,anon,authenticated;
grant select on public.prospectos_visitas_055 to authenticated;

commit;
