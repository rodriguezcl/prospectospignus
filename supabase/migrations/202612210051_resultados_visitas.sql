begin;
select pg_advisory_xact_lock(740127);

-- Una actividad sin fin real no se proyecta hasta hoy. Los intervalos
-- efectivamente declarados o programados todavía pueden cruzar medianoche.
do $migration$
declare d text; previo text:=$old$case when a.estado='en_curso' then now() end,$old$;
begin
  d:=pg_get_functiondef('public.listar_agenda(uuid,date,date,integer)'::regprocedure);
  if strpos(d,previo)=0 then raise exception 'MIGRACION_051_FECHAS'; end if;
  execute replace(d,previo,'');
end $migration$;

alter table public.actividades_agenda add column resultado_visita jsonb;
create index resultados_agenda_051 on public.actividades_agenda(fin_real,vendedor_id)
  where resultado_visita is not null;

-- No se infiere una venta a partir del texto de visitas históricas.
create function privado.resultado_visita_051(datos jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare
  instalado text:=trim(coalesce(datos->>'instalado',''));
  comodato text:=trim(coalesce(datos->>'comodato',''));
  vendido text:=trim(coalesce(datos->>'vendido',''));
  motivo text:=trim(coalesce(datos->>'motivo_no_venta',''));
begin
  if datos->>'estado_venta'='no_vendida' and char_length(motivo) between 3 and 1000 then
    return jsonb_build_object('estado','no_vendida','motivo',motivo);
  end if;
  if datos->>'estado_venta'='vendida' and char_length(instalado) between 3 and 500
    and char_length(comodato) between 1 and 400 and char_length(vendido) between 1 and 400
    and datos->>'precio' ~ '^[0-9]{1,12}([.][0-9]{1,2})?$'
    and datos->>'mensualidad' ~ '^[0-9]{1,12}([.][0-9]{1,2})?$' then
    return jsonb_build_object('estado','vendida','instalado',instalado,'comodato',comodato,
      'vendido',vendido,'precio',datos->>'precio','mensualidad',datos->>'mensualidad');
  end if;
  raise exception 'AGENDA_RESULTADO';
end $$;
revoke all on function privado.resultado_visita_051(jsonb) from public,anon,authenticated;

-- Registrar el resultado en la misma versión auditada por gestionar_actividad.
do $migration$
declare d text; previo text;
begin
  d:=pg_get_functiondef('public.gestionar_actividad(uuid,integer,uuid,text,jsonb)'::regprocedure);
  previo:='nueva.actualizado_en:=now();';
  if strpos(d,previo)=0 then raise exception 'MIGRACION_051_RESULTADO'; end if;
  d:=replace(d,previo,$patch$
   if nueva.tipo in ('visita','visita_tecnica') and nueva.estado='realizada' then
     if p_accion in ('crear','finalizar') then
       nueva.resultado_visita:=privado.resultado_visita_051(p_datos);
       if nueva.resultado_visita->>'estado'='vendida' then
         nueva.resultado:=concat('Vendida · ',nueva.resultado_visita->>'instalado',
           chr(10),'Comodato: ',nueva.resultado_visita->>'comodato',
           chr(10),'Equipos vendidos: ',nueva.resultado_visita->>'vendido');
       else
         nueva.resultado:='No vendida · '||(nueva.resultado_visita->>'motivo');
       end if;
     elsif anterior.resultado_visita is not null then
       nueva.resultado:=anterior.resultado;
     end if;
   end if;
   if p_accion in ('crear','editar') and nueva.oportunidad_id is distinct from anterior.oportunidad_id then
     nueva.ciclo_comercial:=(select ciclo from public.oportunidades where id=nueva.oportunidad_id);
   end if;
   $patch$||previo);
  previo:='resultado=nueva.resultado,version=nueva.version';
  if strpos(d,previo)=0 then raise exception 'MIGRACION_051_GUARDAR'; end if;
  execute replace(d,previo,'resultado_visita=nueva.resultado_visita,ciclo_comercial=nueva.ciclo_comercial,'||previo);
end $migration$;

-- Una visita expresamente vinculada cierra su propio ciclo. Un contacto solo
-- no permite inferir cuál de sus posibles negociaciones debe cerrarse.
create function privado.cerrar_venta_agenda_051() returns trigger
language plpgsql security definer set search_path='' as $$
declare o public.oportunidades; ganada public.oportunidades;
begin
  if new.oportunidad_id is null or new.resultado_visita->>'estado' is distinct from 'vendida'
    or (tg_op='UPDATE' and old.resultado_visita is not null) then return new; end if;
  select * into o from public.oportunidades where id=new.oportunidad_id for update;
  if not found or o.ciclo is distinct from new.ciclo_comercial or o.estado in ('anulada','perdida')
    or (not privado.es_administrador() and o.responsable_id is distinct from auth.uid()) then
    raise exception 'AGENDA_NEGOCIACION';
  end if;
  if o.estado='ganada' then return new; end if;
  if o.preparacion_compartida or o.responsable_id is null then raise exception 'AGENDA_NEGOCIACION'; end if;
  update public.oportunidades set estado='ganada',cerrado_por=o.responsable_id,
    cerrado_en=new.fin_real,confirmado_en=new.fin_real,canal_confirmacion='presencial',
    proxima_accion_en=null,resumen='Venta confirmada en la visita',condiciones=new.resultado,
    actualizado_en=now(),version=o.version+1 where id=o.id returning * into ganada;
  insert into public.eventos_oportunidades(id,oportunidad_id,actor_id,tipo,solicitud,anterior,nuevo)
    values(gen_random_uuid(),o.id,auth.uid(),'ganar',
      jsonb_build_object('actividad_id',new.id,'datos',new.resultado_visita),
      to_jsonb(o),to_jsonb(ganada));
  return new;
end $$;
revoke all on function privado.cerrar_venta_agenda_051() from public,anon,authenticated;
create trigger cerrar_venta_agenda_051 after insert or update of resultado_visita on public.actividades_agenda
  for each row execute function privado.cerrar_venta_agenda_051();

create view privado.resultados_agenda_051 as
  select a.id actividad_id,a.oportunidad_id,a.ciclo_comercial,a.registro_id,
    coalesce(r.nombre,p.nombre,a.titulo) nombre,a.titulo,a.vendedor_id,v.nombre responsable,
    a.inicio_real,a.fin_real,a.resultado_visita detalle,a.resultado_visita->>'estado' estado,
    date_trunc('month',a.fin_real at time zone 'America/Argentina/Cordoba')::date mes
  from public.actividades_agenda a join public.perfiles v on v.id=a.vendedor_id
  left join public.registros_iniciales r on r.id=a.registro_id
  left join public.oportunidades o on o.id=a.oportunidad_id
  left join public.prospectos p on p.id=o.prospecto_id
  where a.resultado_visita is not null;
create view privado.ventas_agenda_051 as
  select distinct on (coalesce(oportunidad_id,actividad_id),ciclo_comercial) *
  from privado.resultados_agenda_051 where estado='vendida'
  order by coalesce(oportunidad_id,actividad_id),ciclo_comercial,fin_real,actividad_id;
revoke all on privado.resultados_agenda_051,privado.ventas_agenda_051 from public,anon,authenticated;

-- Importes de una propuesta aceptada prevalecen sobre los declarados.
-- Las ventas directas tienen como clave la visita, sin fabricar una cotización.
alter view privado.ventas_medibles rename to ventas_cotizaciones_051;
create view privado.ventas_medibles as
  select c.id,c.ciclo,c.responsable_id,c.nombre,c.necesidad,c.mes,c.origen,
    c.importes_conocidos or a.actividad_id is not null as importes_conocidos,
    case when c.importes_conocidos then c.inicial else (a.detalle->>'precio')::numeric end inicial,
    case when c.importes_conocidos then c.abono else (a.detalle->>'mensualidad')::numeric end abono,
    c.instalacion,c.detalle
  from privado.ventas_cotizaciones_051 c left join privado.ventas_agenda_051 a
    on a.oportunidad_id=c.id and a.ciclo_comercial=c.ciclo
  union all
  select actividad_id,1,vendedor_id,nombre,titulo,mes,'sin_identificar',true,
    (detalle->>'precio')::numeric,(detalle->>'mensualidad')::numeric,null,null
  from privado.ventas_agenda_051 where oportunidad_id is null;

alter view privado.visitas_medibles rename to visitas_cotizaciones_051;
create view privado.visitas_medibles as
  select * from privado.visitas_cotizaciones_051
  union all
  select actividad_id,1,vendedor_id,inicio_real,inicio_real,null::uuid,nombre,titulo,'sin_identificar',
    date_trunc('month',inicio_real at time zone 'America/Argentina/Cordoba')::date,
    case when estado='vendida' then 'ganar' else 'no_vendida' end,
    case when estado='vendida' then vendedor_id end,false,false
  from privado.resultados_agenda_051 where oportunidad_id is null;
revoke all on privado.ventas_medibles,privado.visitas_medibles from public,anon,authenticated;

-- Ventas y visitas sin venta comparten paginación, acceso y filtros de Córdoba.
create function privado.listado_resultados_051(p_mes date,p_responsable uuid,p_pagina integer,sin_venta boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare resultado jsonb; admin boolean:=privado.es_administrador();
begin
  if privado.usuario_activo() is not true then raise exception 'VENTAS_ACCESO' using errcode='42501'; end if;
  if p_pagina is null or p_pagina<0 or p_pagina>1000000
    or (p_mes is not null and extract(day from p_mes)<>1) then
    raise exception 'VENTAS_FILTROS' using errcode='22023';
  end if;
  with accesibles as materialized (
    select o.id,p.nombre,o.necesidad,o.cerrado_por,cierre.nombre responsable_nombre,
      visita.nombre vendedor_visita_nombre,o.cerrado_en,o.confirmado_en,o.condiciones,o.canal_confirmacion,
      coalesce(date_trunc('month',o.cerrado_en at time zone 'America/Argentina/Cordoba')::date,
        o.periodo_historico) mes_cierre,a.detalle resultado_visita,a.actividad_id,false directa
    from public.oportunidades o join public.prospectos p on p.id=o.prospecto_id
    left join public.perfiles cierre on cierre.id=o.cerrado_por
    left join public.perfiles visita on visita.id=o.vendedor_visita_id
    left join privado.ventas_agenda_051 a on a.oportunidad_id=o.id and a.ciclo_comercial=o.ciclo
    where not sin_venta and o.estado='ganada' and (admin or o.cerrado_por=auth.uid())
    union all
    select actividad_id,nombre,titulo,vendedor_id,responsable,responsable,fin_real,fin_real,
      null,'presencial',mes,detalle,actividad_id,true
    from privado.resultados_agenda_051
    where (admin or vendedor_id=auth.uid()) and
      ((sin_venta and estado='no_vendida') or (not sin_venta and estado='vendida' and oportunidad_id is null))
  ), filtradas as (
    select * from accesibles where (p_mes is null or mes_cierre=p_mes)
      and (p_responsable is null or cerrado_por=p_responsable)
  ), pagina as (
    select * from filtradas order by nombre,id limit 20 offset p_pagina*20
  )
  select jsonb_build_object(
    'total',(select count(*) from filtradas),
    'filas',coalesce((select jsonb_agg(to_jsonb(p) order by p.nombre,p.id) from pagina p),'[]'::jsonb),
    'responsables',coalesce((select jsonb_agg(to_jsonb(r) order by r.nombre,r.id) from
      (select distinct cerrado_por as id,responsable_nombre as nombre from accesibles where cerrado_por is not null) r),'[]'::jsonb)
  ) into resultado;
  return resultado;
end $$;
revoke all on function privado.listado_resultados_051(date,uuid,integer,boolean) from public,anon,authenticated;
create or replace function public.listar_ventas_concretadas(
  p_mes date default null,p_responsable uuid default null,p_pagina integer default 0
) returns jsonb language sql stable security definer set search_path='' as $$
  select privado.listado_resultados_051(p_mes,p_responsable,p_pagina,false);
$$;
create function public.listar_visitas_sin_venta_051(
  p_mes date default null,p_responsable uuid default null,p_pagina integer default 0
) returns jsonb language sql stable security definer set search_path='' as $$
  select privado.listado_resultados_051(p_mes,p_responsable,p_pagina,true);
$$;
revoke all on function public.listar_visitas_sin_venta_051(date,uuid,integer) from public,anon;
grant execute on function public.listar_visitas_sin_venta_051(date,uuid,integer) to authenticated;

-- Los enlaces del detalle de Informes distinguen una venta directa de una oportunidad.
do $migration$
declare d text; previo text:='jsonb_agg(to_jsonb(p) order by p.nombre,p.id,p.ciclo)';
begin
  d:=pg_get_functiondef('public.detalle_rendimiento(date,uuid,text,text,integer)'::regprocedure);
  if strpos(d,previo)=0 then raise exception 'MIGRACION_051_INFORMES'; end if;
  execute replace(d,previo,$patch$jsonb_agg(to_jsonb(p)||jsonb_build_object('directa',exists(
    select 1 from privado.resultados_agenda_051 a where a.oportunidad_id is null and a.actividad_id=p.id
  )) order by p.nombre,p.id,p.ciclo)$patch$);
end $migration$;
commit;
