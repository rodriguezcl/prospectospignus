begin;

-- Un responsable nulo solicita la agenda completa. La autorización se comprueba
-- antes de paginar y se conservan las políticas de lectura de cada actividad.
create or replace function public.listar_agenda(
  p_vendedor uuid, p_desde date, p_hasta date, p_pagina integer default 0
) returns setof public.actividades_agenda
language plpgsql stable security invoker set search_path='' as $$
begin
  if p_desde is null or p_hasta is null or p_hasta<p_desde or p_hasta-p_desde>6
    or p_pagina is null or p_pagina<0 then
    raise exception 'AGENDA_DATOS';
  end if;
  if p_vendedor is null and privado.es_administrador() is not true then
    raise exception 'AGENDA_ACCESO';
  end if;
  return query
    select a.* from public.actividades_agenda a
    where (p_vendedor is null or a.vendedor_id=p_vendedor)
      and coalesce(a.inicio_real,a.inicio_previsto) <
          ((p_hasta+1)::timestamp at time zone 'America/Argentina/Cordoba')
      and (
        coalesce(a.fin_real,case when a.estado='en_curso' then now() end,
                 a.inicio_real,a.fin_previsto,a.inicio_previsto) >
          (p_desde::timestamp at time zone 'America/Argentina/Cordoba')
        or coalesce(a.inicio_real,a.inicio_previsto) >=
          (p_desde::timestamp at time zone 'America/Argentina/Cordoba')
      )
    order by coalesce(a.inicio_real,a.inicio_previsto),a.id
    limit 100 offset p_pagina::bigint*100;
end $$;

commit;
