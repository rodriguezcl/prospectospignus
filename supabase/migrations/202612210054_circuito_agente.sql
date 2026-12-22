begin;
-- Avance agregado de los contactos captados por el agente, sin exponer la cartera de ventas.
create function public.situaciones_054(p_id uuid) returns text[]
language sql stable security definer set search_path='' as $$
 with casos as (select o.* from public.prospectos p join public.oportunidades o on o.prospecto_id=p.id
   where p.registro_id=p_id and o.estado<>'anulada'),
 turnos as (select t.* from public.actividades_agenda t where t.registro_id=p_id or t.oportunidad_id in (select id from casos)),
 ventas as (select from casos where estado='ganada' union all select from privado.ventas_agenda_051 v join turnos t on t.id=v.actividad_id)
 select array_remove(array[
  case when a.vendedor_id is not null then 'asignado'
       when not exists(select from casos where estado='recuperacion') and not exists(select from ventas) then 'pendiente' end,
  case when exists(select from turnos where tipo in ('visita','visita_tecnica') and estado in ('programada','en_curso')) then 'visita' end,
  case when exists(select from casos where estado not in ('ganada','perdida') and not preparacion_compartida) then 'negociacion' end,
  case when exists(select from ventas) then 'venta' end
 ],null)
 from public.registros_iniciales r join public.perfiles u on u.id=r.creado_por
 left join public.atencion_prospectos a on a.registro_id=r.id
 where r.id=p_id and u.id=auth.uid() and u.activo and u.rol='agente' and r.eliminado_en is null
$$;
revoke all on function public.situaciones_054(uuid) from public,anon;
grant execute on function public.situaciones_054(uuid) to authenticated;
create view public.mis_cargas_054 with (security_invoker=true) as
 select r.*,public.situaciones_054(r.id) situaciones from public.registros_iniciales r
 where r.creado_por=auth.uid() and r.eliminado_en is null;
revoke all on public.mis_cargas_054 from public,anon,authenticated;
grant select on public.mis_cargas_054 to authenticated;

alter table privado.reglas_053
 add column llamada integer not null default 30 check(llamada between 1 and 1440),
 add column sin_gestion integer not null default 24 check(sin_gestion between 1 and 720);

-- Una fila por negociación. Las reasignaciones reinician el plazo de atención del nuevo titular.
create view privado.recuperaciones_054 as
select o.id,o.ciclo,o.estado,o.responsable_id persona,p.nombre,p.telefono,o.necesidad,r.ubicacion_comercial,
 o.proxima_accion_en fecha,o.cerrado_en cierre,o.motivo_perdida motivo,
 d.solicitud#>>'{datos,objecion}' objecion,u.nombre derivado,
 coalesce(a.ocurrido_en,d.ocurrido_en) desde, coalesce(a.id,d.id) asignacion,
 pr.fecha+interval '120 hours' vence,
 exists(select from public.eventos_oportunidades e
  where e.oportunidad_id=o.id and e.tipo='seguimiento' and e.actor_id=o.responsable_id
  and e.ocurrido_en>=coalesce(a.ocurrido_en,d.ocurrido_en)
  and e.nuevo->>'ciclo'=o.ciclo::text and e.solicitud#>>'{datos,resultado_agente}' is distinct from 'reprogramada')
 or pr.ultima_propia>=coalesce(a.ocurrido_en,d.ocurrido_en) gestionada
from public.oportunidades o join public.prospectos p on p.id=o.prospecto_id
left join public.registros_iniciales r on r.id=p.registro_id
left join lateral (select * from public.eventos_oportunidades e where e.oportunidad_id=o.id
 and e.tipo='derivar' and coalesce(e.nuevo->>'ciclo','1')=o.ciclo::text order by e.ocurrido_en desc limit 1) d on true
left join public.perfiles u on u.id=d.actor_id
left join lateral (select e.id,e.ocurrido_en from public.eventos_oportunidades e where e.oportunidad_id=o.id
 and e.tipo in ('asignar','reasignar','reactivar') and e.nuevo->>'estado'='recuperacion'
 and e.nuevo->>'ciclo'=o.ciclo::text and e.nuevo->>'responsable_id'=o.responsable_id::text
 order by e.ocurrido_en desc limit 1) a on true
left join lateral (select max(creado_en) fecha,max(creado_en) filter(where actor_id=o.responsable_id) ultima_propia
 from public.propuestas_comerciales where oportunidad_id=o.id and ciclo=o.ciclo) pr on true
where o.estado='recuperacion' or (o.estado in ('ganada','perdida') and (d.id is not null or a.id is not null));
revoke all on privado.recuperaciones_054 from public,anon,authenticated;

create function public.cartera_agente_054(p_mes date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor public.perfiles;
begin
 select * into actor from public.perfiles where id=auth.uid() and activo and rol in ('administrador','agente');
 if not found then raise exception 'COMERCIAL_ACCESO'; end if;
 if p_mes is null or extract(day from p_mes)<>1 then raise exception 'COMERCIAL_DATOS'; end if;
 return jsonb_build_object('disponible',actor.disponible,'corte',now(),
  'agentes',case when actor.rol='administrador' then array(select jsonb_build_object('id',id,'nombre',nombre)
    from public.perfiles where rol='agente' and lote_demostracion is null order by nombre) end,
  'anticipacion',(select vencimiento from privado.reglas_053),
  'casos',array(select to_jsonb(c) from privado.recuperaciones_054 c
   where (c.estado='recuperacion' or date_trunc('month',c.cierre at time zone 'America/Argentina/Cordoba')::date=p_mes)
    and (c.persona=actor.id or (actor.rol='administrador' and c.persona is not null)
         or (actor.rol='agente' and c.persona is null and c.estado='recuperacion'))),
  'llamadas',array(select jsonb_build_object('id',o.id,'evento',e.id,'persona',e.actor_id,'nombre',p.nombre,
    'fecha',e.ocurrido_en,'resultado',e.solicitud#>>'{datos,resultado_agente}','necesidad',o.necesidad)
   from public.eventos_oportunidades e join public.oportunidades o on o.id=e.oportunidad_id
   join public.prospectos p on p.id=o.prospecto_id
   where e.anterior->>'estado'='recuperacion' and e.tipo in ('seguimiento','ganar','perder')
    and e.solicitud#>>'{datos,resultado_agente}' is not null and e.solicitud#>>'{datos,resultado_agente}'<>'reprogramada'
    and (actor.rol='administrador' or e.actor_id=actor.id)
    and date_trunc('month',e.ocurrido_en at time zone 'America/Argentina/Cordoba')::date=p_mes
   order by e.ocurrido_en desc));
end $$;
revoke all on function public.cartera_agente_054(date) from public,anon;
grant execute on function public.cartera_agente_054(date) to authenticated;

-- El resultado integra el evento idempotente de la operación. Sin una llamada no se reconoce un contacto.
create function privado.validar_resultado_054() returns trigger language plpgsql security definer set search_path='' as $$
declare resultado text:=new.solicitud#>>'{datos,resultado_agente}';
begin
 if resultado is null then return new; end if;
 if new.anterior->>'estado' is distinct from 'recuperacion'
   or new.anterior->>'responsable_id' is distinct from new.actor_id::text
   or not exists(select from public.perfiles where id=new.actor_id and activo and rol='agente')
   or not ((new.tipo='seguimiento' and resultado in ('sin_respuesta','llamar','evaluando','mejora','incorrecto','reprogramada'))
        or (new.tipo='ganar' and resultado='acepta') or (new.tipo='perder' and resultado='rechaza'))
 then raise exception 'COMERCIAL_DATOS'; end if;
 return new;
end $$;
revoke all on function privado.validar_resultado_054() from public,anon,authenticated;
create trigger validar_resultado_054 before insert on public.eventos_oportunidades for each row execute function privado.validar_resultado_054();

-- Los avisos transaccionales conservan su evento. Las alertas horarias se calculan al consultar.
alter table public.notificaciones add column destino text;
create function privado.destino_recuperacion_054() returns trigger language plpgsql security definer set search_path='' as $$
declare contacto text; tipo text;
begin
 select p.nombre,e.tipo into contacto,tipo from public.oportunidades o
 join public.prospectos p on p.id=o.prospecto_id
 join public.eventos_oportunidades e on e.id=new.evento_id
 where o.id=new.oportunidad_id and o.estado='recuperacion';
 if found then
   new.destino:='/recuperacion?id='||new.oportunidad_id;
   if new.mensaje='Recuperación comercial asignada' then
    new.mensaje:=case when tipo='reasignar' then 'Recuperación reasignada · ' else 'Nueva recuperación · ' end||contacto;
   end if;
 end if;
 return new;
end $$;
revoke all on function privado.destino_recuperacion_054() from public,anon,authenticated;
create trigger destino_recuperacion_054 before insert on public.notificaciones for each row execute function privado.destino_recuperacion_054();

create function public.configurar_supervision_054(p_datos jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.configurar_supervision_053(p_datos);
 update privado.reglas_053 set llamada=(p_datos->>'llamada')::int,sin_gestion=(p_datos->>'sin_gestion')::int;
end $$;

create function public.alertas_054() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare admin boolean:=privado.es_administrador(); reglas privado.reglas_053;
begin
 if admin is not true and not exists(select from public.perfiles where id=auth.uid() and activo and rol='agente') then return '[]'; end if;
 select * into reglas from privado.reglas_053;
 return (with propios as materialized (
    select * from privado.recuperaciones_054 where estado='recuperacion' and persona=auth.uid()
 ), alertas as (
   select concat('llamada-',id,'-',extract(epoch from fecha),'-',fecha<=now()) clave,id,
     case when fecha<=now() then 'Llamada vencida · ' else 'Próxima llamada · ' end||nombre||' · '||
       to_char(fecha at time zone 'America/Argentina/Cordoba','DD/MM HH24:MI') mensaje,
     case when fecha<=now() then fecha else fecha-make_interval(mins=>reglas.llamada) end momento from propios
   union all
   select concat('oferta-',id,'-',extract(epoch from vence)),id,'Presupuesto por vencer · '||nombre,
     vence-make_interval(hours=>reglas.vencimiento) from propios where vence>now()
   union all
   select 'sin-gestion-'||asignacion,id,'Recuperación sin gestión · '||nombre,desde+make_interval(hours=>reglas.sin_gestion)
     from propios where gestionada is not true and asignacion is not null
   union all
   select 'numero-'||e.id,e.oportunidad_id,'Número incorrecto · '||p.nombre,e.ocurrido_en from public.eventos_oportunidades e
     join public.oportunidades o on o.id=e.oportunidad_id join public.prospectos p on p.id=o.prospecto_id
     where admin and e.solicitud#>>'{datos,resultado_agente}'='incorrecto' and o.estado='recuperacion'
     and o.ciclo::text=e.nuevo->>'ciclo'
 ), visibles as (select clave id,mensaje,momento creado_en,'/recuperacion?id='||id destino from alertas a
    where momento<=now() and not exists(select from privado.lecturas_053 l where l.usuario=auth.uid() and l.clave=a.clave)
    order by momento desc,clave limit 50)
 select coalesce(jsonb_agg(to_jsonb(v)),'[]') from visibles v);
end $$;
create function public.leer_alerta_054(p_clave text) returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select from jsonb_array_elements(public.alertas_054()) n where n->>'id'=p_clave) then
   insert into privado.lecturas_053(usuario,clave) values(auth.uid(),p_clave) on conflict do nothing;
 end if;
end $$;
revoke all on function public.configurar_supervision_054(jsonb),public.alertas_054(),public.leer_alerta_054(text) from public,anon;
grant execute on function public.configurar_supervision_054(jsonb),public.alertas_054(),public.leer_alerta_054(text) to authenticated;

-- Resultados por mes de Córdoba. La efectividad usa cierres del período, no altas.
create function public.metricas_agente_054(p_mes date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare admin boolean:=privado.es_administrador(); inicio timestamptz; fin timestamptz;
begin
 if admin is not true and not exists(select from public.perfiles where id=auth.uid() and rol='agente' and activo)
 then raise exception 'COMERCIAL_ACCESO'; end if;
 if p_mes is null or extract(day from p_mes)<>1 then raise exception 'COMERCIAL_DATOS'; end if;
 inicio:=p_mes::timestamp at time zone 'America/Argentina/Cordoba';
 fin:=(p_mes+interval '1 month') at time zone 'America/Argentina/Cordoba';
 return (with agentes as materialized (
   select id,nombre from public.perfiles where rol='agente' and lote_demostracion is null and (admin or id=auth.uid())
 ), eventos as materialized (
   select e.*,e.solicitud#>>'{datos,resultado_agente}' resultado from public.eventos_oportunidades e
   where e.ocurrido_en>=inicio and e.ocurrido_en<fin and e.anterior->>'estado'='recuperacion'
 ), asignadas as (
   select a.id persona,e.oportunidad_id caso,e.nuevo->>'ciclo' ciclo,e.ocurrido_en desde,
     (select min(x.ocurrido_en) from public.eventos_oportunidades x where x.oportunidad_id=e.oportunidad_id
      and x.ocurrido_en>e.ocurrido_en and x.tipo in ('reasignar','ganar','perder','reactivar')) hasta
   from public.eventos_oportunidades e join agentes a on e.nuevo->>'responsable_id'=a.id::text
   where e.ocurrido_en>=inicio and e.ocurrido_en<fin and e.nuevo->>'estado'='recuperacion'
    and e.tipo in ('derivar','asignar','reasignar','reactivar')
 ), tiempos as (
   select x.*, (select min(e.ocurrido_en) from public.eventos_oportunidades e
     where e.oportunidad_id=x.caso and e.nuevo->>'ciclo'=x.ciclo and e.actor_id=x.persona
      and e.ocurrido_en>=x.desde and (x.hasta is null or e.ocurrido_en<=x.hasta)
      and e.solicitud#>>'{datos,resultado_agente}' in ('llamar','evaluando','mejora','acepta','rechaza')) primero
   from asignadas x
 ), cierres as materialized (
    select c.*,v.inicial,v.abono from privado.recuperaciones_054 c
     left join privado.ventas_medibles v on v.id=c.id and v.ciclo=c.ciclo and v.responsable_id=c.persona
     where c.cierre>=inicio and c.cierre<fin and c.estado in ('ganada','perdida')
 ), filas as (
  select a.*,t.*,g.*,v.*,pr.* from agentes a
   cross join lateral (select count(*) recibidas,
     round(avg(extract(epoch from (primero-desde))/60)) minutos from tiempos where persona=a.id) t
   cross join lateral (select count(distinct o.prospecto_id) filter(where e.resultado in ('llamar','evaluando','mejora','acepta','rechaza')) contactados,
      count(*) filter(where e.resultado='sin_respuesta') intentos
      from eventos e join public.oportunidades o on o.id=e.oportunidad_id where e.actor_id=a.id) g
   cross join lateral (select count(*) filter(where estado='ganada') ventas,count(*) finalizadas,
     sum(inicial)::text inicial,sum(abono)::text mensual,
     round(100.0*count(*) filter(where estado='ganada')/nullif(count(*),0),1) porcentaje,
     (select jsonb_object_agg(motivo,n) from (select motivo,count(*) n from cierres
       where persona=a.id and motivo is not null and estado='perdida' group by motivo) motivos) rechazos
     from cierres where persona=a.id) v
   cross join lateral (select count(*) propuestas from public.propuestas_comerciales p where p.actor_id=a.id
    and p.creado_en>=inicio and p.creado_en<fin and exists(select from public.propuestas_comerciales anterior
      where anterior.oportunidad_id=p.oportunidad_id and anterior.ciclo=p.ciclo and anterior.version_oportunidad<p.version_oportunidad)) pr
 )
 select coalesce(jsonb_agg(to_jsonb(f) order by f.nombre),'[]') from filas f);
end $$;
revoke all on function public.metricas_agente_054(date) from public,anon;
grant execute on function public.metricas_agente_054(date) to authenticated;
commit;
