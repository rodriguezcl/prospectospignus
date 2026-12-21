begin;

-- El estado de la actividad es la fuente del pendiente, incluso sin negociación.
create function public.pendientes_agenda_053() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'nombre',a.titulo,'tipo',a.tipo,
   'fecha',coalesce(a.inicio_real,a.inicio_previsto),'estado',a.estado,'persona',a.vendedor_id,
   'registro',coalesce(a.registro_id,p.registro_id),'caso',a.oportunidad_id,
   'version',a.version,'origen',a.origen) order by coalesce(a.inicio_real,a.inicio_previsto),a.id),'[]')
 from public.actividades_agenda a
 left join public.oportunidades o on o.id=a.oportunidad_id
 left join public.prospectos p on p.id=o.prospecto_id
 where a.estado in ('programada','en_curso') and (privado.es_administrador() or
  (a.vendedor_id=auth.uid() and exists(select from public.perfiles where id=auth.uid() and activo and rol='vendedor')))
$$;
revoke all on function public.pendientes_agenda_053() from public,anon;
grant execute on function public.pendientes_agenda_053() to authenticated;

create table public.gestiones_contacto_053(
 id uuid primary key, registro_id uuid not null references public.registros_iniciales(id),
 actor_id uuid not null references public.perfiles(id), vendedor_id uuid not null references public.perfiles(id),
 canal text not null check(canal in ('WhatsApp','Llamada','Presencial')),
 resultado text not null check(resultado in ('sin_respuesta','contactado','interesado','llamar')),
 fecha timestamptz not null, nota text not null check(length(nota)<=1000),
 proxima timestamptz, creado_en timestamptz not null default now()
);
create index gestiones_contacto_fecha on public.gestiones_contacto_053(registro_id,fecha desc);
alter table public.gestiones_contacto_053 enable row level security;
revoke all on public.gestiones_contacto_053 from public,anon,authenticated;
grant select on public.gestiones_contacto_053 to authenticated;
create policy lectura_gestion on public.gestiones_contacto_053 for select to authenticated using (
 privado.es_administrador() or exists(select from public.atencion_prospectos a where a.registro_id=gestiones_contacto_053.registro_id and a.vendedor_id=auth.uid()));

create function public.registrar_contacto_053(p_id uuid,p_registro uuid,p_version integer,p_datos jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare a public.atencion_prospectos; r public.registros_iniciales; g public.gestiones_contacto_053;
 f timestamptz:=(p_datos->>'fecha')::timestamptz; sig timestamptz:=(p_datos->>'proxima')::timestamptz;
 t public.actividades_agenda;
begin
 perform pg_advisory_xact_lock(740127);
 select * into a from public.atencion_prospectos where registro_id=p_registro for update;
 if not found or a.vendedor_id is null or privado.usuario_activo() is not true
    or (a.vendedor_id<>auth.uid() and privado.es_administrador() is not true) then raise exception 'COMERCIAL_ACCESO'; end if;
 select * into g from public.gestiones_contacto_053 where id=p_id;
 if found then
   if g.actor_id=auth.uid() and g.registro_id=p_registro and g.canal=p_datos->>'canal' and g.resultado=p_datos->>'resultado'
      and g.fecha=f and g.proxima is not distinct from sig and g.nota=coalesce(p_datos->>'nota','') then return; end if;
   raise exception 'COMERCIAL_CONFLICTO';
 end if;
 select * into r from public.registros_iniciales where id=p_registro and eliminado_en is null and lote_demostracion is null;
 if not found or a.version is distinct from p_version then raise exception 'COMERCIAL_CONFLICTO'; end if;
 if f is null or not isfinite(f) or f>now() or f<date_trunc('minute',a.tomado_en) or
  (sig is not null and (not isfinite(sig) or sig<=now())) then raise exception 'CONTACTO_FECHA'; end if;
 insert into public.gestiones_contacto_053 values(p_id,p_registro,auth.uid(),a.vendedor_id,p_datos->>'canal',
   p_datos->>'resultado',f,coalesce(p_datos->>'nota',''),sig,now());
 if sig is not null then
   if exists(select from public.actividades_agenda x left join public.oportunidades o on o.id=x.oportunidad_id
      left join public.prospectos p on p.id=o.prospecto_id where coalesce(x.registro_id,p.registro_id)=p_registro
      and x.estado in ('programada','en_curso') and x.vendedor_id=a.vendedor_id and x.inicio_previsto=sig)
    then raise exception 'CONTACTO_DUPLICADO'; end if;
   insert into public.actividades_agenda(id,vendedor_id,registro_id,origen,tipo,titulo,estado,inicio_previsto,creado_por)
    values(gen_random_uuid(),a.vendedor_id,p_registro,'manual','llamada',left('Volver a contactar · '||r.nombre,160),'programada',sig,auth.uid()) returning * into t;
   insert into public.eventos_agenda values(gen_random_uuid(),t.id,auth.uid(),'contacto_programado',
    jsonb_build_object('gestion',p_id),null,to_jsonb(t),now());
 end if;
end $$;

-- Vista previa y confirmación usan el mismo estado versionado. Las visitas técnicas son independientes.
create function public.traspaso_053(p_registro uuid,p_version integer,p_vendedor uuid default null,
 p_motivo text default null,p_previa jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.atencion_prospectos; nombre_contacto text; prevista jsonb;
 o public.oportunidades; t public.actividades_agenda; nueva public.actividades_agenda; op uuid:=gen_random_uuid();
begin
 perform pg_advisory_xact_lock(740127);
 if privado.es_administrador() is not true then raise exception 'COMERCIAL_ACCESO'; end if;
 select nombre into nombre_contacto from public.registros_iniciales where id=p_registro and eliminado_en is null and lote_demostracion is null for update;
 select * into a from public.atencion_prospectos where registro_id=p_registro for update;
 if nombre_contacto is null or a.vendedor_id is null or a.version is distinct from p_version then raise exception 'COMERCIAL_CONFLICTO'; end if;
 with casos as (select x.* from public.oportunidades x join public.prospectos p on p.id=x.prospecto_id
    where p.registro_id=p_registro and not x.preparacion_compartida and x.estado not in ('ganada','anulada','perdida','recuperacion')),
 turnos as (select * from public.actividades_agenda where (registro_id=p_registro or oportunidad_id in (select id from casos)) and estado in ('programada','en_curso'))
 select jsonb_build_object('casos',array(select jsonb_build_object('id',id,'version',version,'nombre',necesidad) from casos order by id),
   'actividades',array(select jsonb_build_object('id',id,'version',version,'titulo',titulo,'tipo',tipo) from turnos order by id),
   'conflicto',(select count(*) from casos)>1 or exists(select from casos where responsable_id is distinct from a.vendedor_id)
   or exists(select from turnos where tipo<>'visita_tecnica' and (estado='en_curso' or vendedor_id<>a.vendedor_id))) into prevista;
 if p_vendedor is null then return prevista; end if;
 if p_previa is distinct from prevista then raise exception 'COMERCIAL_CONFLICTO'; end if;
 if (prevista->>'conflicto')::boolean then raise exception 'TRASPASO_CONFLICTO'; end if;
 if length(trim(coalesce(p_motivo,''))) not between 5 and 500 or a.vendedor_id=p_vendedor or
  not exists(select from public.perfiles where id=p_vendedor and rol='vendedor' and activo and lote_demostracion is null)
 then raise exception 'COMERCIAL_DESTINO'; end if;
 for t in select * from public.actividades_agenda where estado='programada' and tipo<>'visita_tecnica'
   and (registro_id=p_registro or (oportunidad_id=(prevista#>>'{casos,0,id}')::uuid and origen='manual')) for update loop
   update public.actividades_agenda set vendedor_id=p_vendedor,version=version+1,actualizado_en=now()
    where id=t.id returning * into nueva;
   insert into public.eventos_agenda values(gen_random_uuid(),t.id,auth.uid(),'reasignacion_contacto',
    jsonb_build_object('motivo',p_motivo),to_jsonb(t),to_jsonb(nueva),now());
 end loop;
 if jsonb_array_length(prevista->'casos')=1 then
   select * into o from public.oportunidades where id=(prevista#>>'{casos,0,id}')::uuid;
   perform public.gestionar_oportunidad(o.id,o.version,op,'reasignar',jsonb_build_object('responsable_id',p_vendedor,'resumen',p_motivo));
   update public.notificaciones set mensaje='Te reasignaron el seguimiento de '||nombre_contacto where evento_id=op and destinatario_id=p_vendedor;
 else
   update public.atencion_prospectos set vendedor_id=p_vendedor,tomado_en=now(),version=version+1 where registro_id=p_registro;
   insert into public.eventos_atencion_prospectos(registro_id,actor_id,vendedor_anterior,vendedor_nuevo,motivo)
    values(p_registro,auth.uid(),a.vendedor_id,p_vendedor,p_motivo);
   insert into public.avisos_prospectos(registro_id,destinatario_id,mensaje,asignado)
    values(p_registro,p_vendedor,'Te reasignaron el prospecto '||nombre_contacto,true)
    on conflict(registro_id,destinatario_id) do update set mensaje=excluded.mensaje,asignado=true,creado_en=now(),leida_en=null;
 end if;
 if not exists(select from public.atencion_prospectos where registro_id=p_registro and vendedor_id=p_vendedor)
 then raise exception 'TRASPASO_CONFLICTO'; end if;
 return prevista;
end $$;
alter table public.eventos_atencion_prospectos add column motivo text;
create function public.vincular_contacto_053(p_actividad uuid,p_version integer,p_registro uuid)
returns void language plpgsql security definer set search_path='' as $$
declare t public.actividades_agenda; nueva public.actividades_agenda;
begin
 perform pg_advisory_xact_lock(740127);
 if privado.es_administrador() is not true then raise exception 'COMERCIAL_ACCESO'; end if;
 select * into t from public.actividades_agenda where id=p_actividad and estado in ('programada','en_curso')
  and tipo='visita' and registro_id is null and oportunidad_id is null for update;
 if not found or t.version is distinct from p_version or not exists(
  select from public.atencion_prospectos a join public.registros_iniciales r on r.id=a.registro_id
  where a.registro_id=p_registro and r.eliminado_en is null and r.lote_demostracion is null and a.vendedor_id=t.vendedor_id)
 then raise exception 'COMERCIAL_CONFLICTO'; end if;
 update public.actividades_agenda set registro_id=p_registro,version=version+1,actualizado_en=now() where id=t.id returning * into nueva;
 insert into public.eventos_agenda values(gen_random_uuid(),t.id,auth.uid(),'vincular_contacto',jsonb_build_object('registro',p_registro),to_jsonb(t),to_jsonb(nueva),now());
end $$;
revoke all on function public.traspaso_053(uuid,integer,uuid,text,jsonb),public.registrar_contacto_053(uuid,uuid,integer,jsonb),public.vincular_contacto_053(uuid,integer,uuid) from public,anon;
grant execute on function public.traspaso_053(uuid,integer,uuid,text,jsonb),public.registrar_contacto_053(uuid,uuid,integer,jsonb),public.vincular_contacto_053(uuid,integer,uuid) to authenticated;

-- Mantener las políticas de lectura del listado original.
create function public.listar_casos_053(p_pagina integer default 0,p_estado text default '',p_busqueda text default '',p_ubicacion text default '') returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not privado.usuario_activo() then raise exception 'COMERCIAL_ACCESO'; end if;
 if p_pagina is null or p_pagina<0 or p_pagina>1000000 or p_ubicacion is null or p_ubicacion not in ('','docta','nobu','residencial','sin_clasificar') then raise exception 'COMERCIAL_DATOS'; end if;
 return (with casos as materialized (
 select o.*, (select max(pr.creado_en) from public.propuestas_comerciales pr where pr.oportunidad_id=o.id and pr.ciclo=o.ciclo) ultima_oferta,
 (select max(e.ocurrido_en) from public.eventos_oportunidades e where e.oportunidad_id=o.id and e.tipo='derivar') derivada_en,
 (select min(coalesce(t.inicio_real,t.inicio_previsto)) from public.actividades_agenda t where t.oportunidad_id=o.id and t.estado in ('programada','en_curso') and (t.ciclo_comercial is null or t.ciclo_comercial=o.ciclo)) turno,
 p.nombre nombre_orden,to_jsonb(p) prospectos,coalesce(r.ubicacion_comercial,'') ubicacion_comercial
 from public.oportunidades o join public.prospectos p on p.id=o.prospecto_id left join public.registros_iniciales r on r.id=p.registro_id
 where (case when p_estado='sin_asignar' then o.estado='recuperacion' and o.responsable_id is null when p_estado<>'' then o.estado=p_estado else o.estado<>'anulada' end)
 and (coalesce(p_busqueda,'')='' or position(lower(trim(p_busqueda)) in lower(p.nombre))>0)
 and (p_ubicacion='' or coalesce(r.ubicacion_comercial,'')=case when p_ubicacion='sin_clasificar' then '' else p_ubicacion end)
 ), pagina as (select * from casos order by nombre_orden,id limit 20 offset p_pagina*20)
 select jsonb_build_object('total',(select count(*) from casos),'filas',coalesce((select jsonb_agg(to_jsonb(pagina)-'nombre_orden' order by nombre_orden,id) from pagina),'[]')));
end $$;
revoke all on function public.listar_casos_053(integer,text,text,text) from public,anon;
grant execute on function public.listar_casos_053(integer,text,text,text) to authenticated;

create table privado.reglas_053(
 unica boolean primary key default true check(unica), version integer not null default 1,
 asignacion integer not null default 2 check(asignacion between 1 and 168),
 intento integer not null default 4 check(intento between 1 and 168),
 seguimiento integer not null default 24 check(seguimiento between 1 and 240),
 vencimiento integer not null default 24 check(vencimiento between 1 and 120),
 apertura integer not null default 8 check(apertura between 0 and 22),
 cierre integer not null default 17 check(cierre between 1 and 23 and cierre>apertura)
);
insert into privado.reglas_053 default values;
create table privado.lecturas_053(usuario uuid not null,clave text not null,leida_en timestamptz not null default now(),primary key(usuario,clave));
revoke all on privado.reglas_053,privado.lecturas_053 from public,anon,authenticated;
create function public.configurar_supervision_053(p_datos jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if privado.es_administrador() is not true then raise exception 'COMERCIAL_ACCESO'; end if;
 update privado.reglas_053 set apertura=(p_datos->>'apertura')::integer,cierre=(p_datos->>'cierre')::integer,
 asignacion=(p_datos->>'asignacion')::integer,intento=(p_datos->>'intento')::integer,
 seguimiento=(p_datos->>'seguimiento')::integer,vencimiento=(p_datos->>'vencimiento')::integer,version=version+1
 where version=(p_datos->>'version')::integer;
 if not found then raise exception 'COMERCIAL_CONFLICTO'; end if;
end $$;

-- Recorrer exclusivamente los días necesarios para consumir el plazo.
create function privado.plazo_laboral_053(inicio timestamptz,horas int,abre int,cierra int)
returns timestamptz language plpgsql stable strict set search_path='' as $$
declare instante timestamp:=inicio at time zone 'America/Argentina/Cordoba'; dia date:=instante::date;
 saldo interval:=make_interval(hours=>horas); fin timestamp;
begin
 if not isfinite(inicio) or cierra<=abre then return null; end if;
 loop
   if extract(isodow from dia)<=5 then
    instante:=greatest(instante,dia+make_interval(hours=>abre));
    fin:=dia+make_interval(hours=>cierra);
    if instante+saldo<=fin then return (instante+saldo) at time zone 'America/Argentina/Cordoba'; end if;
    saldo:=saldo-greatest(fin-instante,interval '0');
   end if;
   dia:=dia+1;
 end loop;
end $$;
revoke all on function privado.plazo_laboral_053(timestamptz,int,int,int) from public,anon,authenticated;
-- Los importes y la conversión siguen usando la proyección única de ventas.
create view privado.contactos_053 as
select r.id,r.nombre,a.vendedor_id persona,r.creado_en, a.tomado_en,
 greatest(r.creado_en,e.creado_en) desde,
 g.fecha ultima,g.resultado,g.canal, g.actor_id,
 (coalesce(g.vendedor_id=a.vendedor_id and g.creado_en>=a.tomado_en,false) or
  coalesce(greatest(v.fin,p.presentada)>=a.tomado_en,false)) intento,
 l.leida_en lectura, a.version
from public.registros_iniciales r join public.atencion_prospectos a on a.registro_id=r.id
left join lateral (select max(creado_en) creado_en from public.eventos_atencion_prospectos where registro_id=r.id) e on true
left join lateral (select * from public.gestiones_contacto_053 where registro_id=r.id order by fecha desc,creado_en desc limit 1) g on true
left join lateral (select max(t.fin_real) fin from public.actividades_agenda t
 left join public.oportunidades o on o.id=t.oportunidad_id left join public.prospectos s on s.id=o.prospecto_id
 where coalesce(t.registro_id,s.registro_id)=r.id and t.estado='realizada' and t.tipo in ('visita','visita_tecnica') and t.vendedor_id=a.vendedor_id) v on true
left join lateral (select max(pr.creado_en) presentada from public.prospectos s join public.oportunidades o on o.prospecto_id=s.id
 join public.propuestas_comerciales pr on pr.oportunidad_id=o.id where s.registro_id=r.id and o.responsable_id=a.vendedor_id) p on true
left join public.avisos_prospectos l on l.registro_id=r.id and l.destinatario_id=a.vendedor_id and l.asignado and l.creado_en>=a.tomado_en
where r.eliminado_en is null and r.lote_demostracion is null;

create view privado.casos_053 as
select o.id, p.registro_id registro, p.nombre,o.necesidad,o.estado,o.ciclo,
 case when o.preparacion_compartida then a.vendedor_id else o.responsable_id end persona,
 o.preparacion_compartida compartida, u.fecha oferta, u.fecha+interval '120 hours' vence,
 case when o.estado in ('seguimiento','recuperacion') then coalesce(o.proxima_accion_en,t.fecha) else t.fecha end proxima,
 o.actualizado_en ultima, o.resumen,coalesce(d.fecha,o.creado_en) desde
from public.oportunidades o join public.prospectos p on p.id=o.prospecto_id
left join public.atencion_prospectos a on a.registro_id=p.registro_id
left join lateral (select max(creado_en) fecha from public.propuestas_comerciales where oportunidad_id=o.id and ciclo=o.ciclo) u on true
left join lateral (select min(coalesce(inicio_real,inicio_previsto)) fecha from public.actividades_agenda
 where oportunidad_id=o.id and estado in ('programada','en_curso') and (ciclo_comercial is null or ciclo_comercial=o.ciclo)) t on true
left join lateral (select max(ocurrido_en) fecha from public.eventos_oportunidades where oportunidad_id=o.id and tipo='derivar') d on true
where o.estado not in ('ganada','perdida','anulada');
revoke all on privado.casos_053,privado.contactos_053 from public,anon,authenticated;

create function public.supervision_053(p_mes date) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if privado.es_administrador() is not true then raise exception 'COMERCIAL_ACCESO'; end if;
 return jsonb_build_object('corte',now(),'pendientes',public.pendientes_agenda_053(),
 'contactos',array(select to_jsonb(c) from privado.contactos_053 c order by c.desde,c.id),
 'casos',array(select to_jsonb(o) from privado.casos_053 o order by o.proxima nulls first,o.desde),
 'equipo',array(select jsonb_build_object('id',id,'nombre',nombre,'rol',rol,'activo',activo,'disponible',disponible)
 from public.perfiles where lote_demostracion is null order by nombre,id),
 'ventas',array(select jsonb_build_object('id',id,'persona',responsable_id,'nombre',nombre,'ciclo',ciclo,
 'directa',exists(select from privado.ventas_agenda_051 va where va.actividad_id=v.id and va.oportunidad_id is null))
 from privado.ventas_medibles v where mes=p_mes),
 'reglas',(select to_jsonb(s) from privado.reglas_053 s));
end $$;
revoke all on function public.supervision_053(date) from public,anon;
grant execute on function public.supervision_053(date) to authenticated;

-- La campana calcula incidentes actuales. Una misma versión no vuelve a avisar tras la lectura.
create function public.avisos_supervision_053() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s privado.reglas_053; salida jsonb;
begin
 if privado.es_administrador() is not true then return '[]'::jsonb; end if;
 select * into s from privado.reglas_053;
 with pendientes as (
   select concat('atencion-',id,'-',version) clave,
    case when persona is null then 'Prospecto sin vendedor · ' else 'Sin intento registrado · ' end||nombre mensaje,
    '/prospectos?contacto='||id destino,
    privado.plazo_laboral_053(case when persona is null then desde else tomado_en end,
     case when persona is null then s.asignacion else s.intento end,s.apertura,s.cierre) creado_en
   from privado.contactos_053 c where (persona is null or intento is not true)
    and (exists(select from privado.casos_053 x where x.registro=c.id and x.estado<>'recuperacion')
      or not exists(select from public.prospectos p join public.oportunidades o on o.prospecto_id=p.id
       where p.registro_id=c.id and o.estado in ('ganada','perdida','recuperacion') and o.actualizado_en>=c.desde))
   union all
   select concat('visita-',id,'-',version),'Visita sin finalizar · '||titulo,'/agenda?id='||id,
     greatest(coalesce(inicio_real,inicio_previsto),fin_previsto,
     ((coalesce(inicio_real,inicio_previsto) at time zone 'America/Argentina/Cordoba')::date+make_interval(hours=>s.cierre)) at time zone 'America/Argentina/Cordoba')
   from public.actividades_agenda where tipo in ('visita','visita_tecnica') and estado in ('programada','en_curso')
   union all
   select concat('accion-',id,'-',extract(epoch from proxima)),'Seguimiento vencido · '||nombre,
    case when estado='recuperacion' then '/recuperacion?id=' else '/cotizaciones?id=' end||id,proxima
   from privado.casos_053 where estado in ('seguimiento','recuperacion') and persona is not null
   union all
   select concat('sinpaso-',id,'-',extract(epoch from oferta)),'Oferta sin seguimiento · '||nombre,
    '/cotizaciones?id='||id,oferta+make_interval(hours=>s.seguimiento)
   from privado.casos_053 c where oferta is not null and proxima is null and not exists(
     select from public.gestiones_contacto_053 g where g.registro_id=c.registro and g.fecha>c.oferta)
   union all
   select concat('vence-',id,'-',extract(epoch from oferta)),'Presupuesto próximo a vencer · '||nombre,
     '/cotizaciones?id='||id,vence-make_interval(hours=>s.vencimiento) from privado.casos_053 where vence>now()
   union all
   select concat('agente-',id,'-',ciclo),'Recuperación sin agente · '||nombre,'/recuperacion?id='||id,desde
    from privado.casos_053 c where estado='recuperacion' and persona is null and not exists(
     select from public.notificaciones n where n.oportunidad_id=c.id and n.destinatario_id=auth.uid()
       and n.creado_en>=c.desde and n.mensaje like 'Recuperación pendiente%')
 ), visibles as (
   select clave as id,mensaje,destino,creado_en from pendientes p where creado_en<=now()
   and not exists(select from privado.lecturas_053 l where usuario=auth.uid() and l.clave=p.clave)
   order by creado_en desc,clave limit 50
 ) select coalesce(jsonb_agg(to_jsonb(v)),'[]') into salida from visibles v;
 return salida;
end $$;
create function public.leer_supervision_053(p_clave text) returns void language plpgsql security definer set search_path='' as $$
begin
 if privado.es_administrador() is not true then raise exception 'COMERCIAL_ACCESO'; end if;
 if exists(select from jsonb_array_elements(public.avisos_supervision_053()) n where n->>'id'=p_clave)
 then insert into privado.lecturas_053(usuario,clave) values(auth.uid(),p_clave) on conflict do nothing; end if;
end $$;
revoke all on function public.avisos_supervision_053(),public.leer_supervision_053(text),public.configurar_supervision_053(jsonb) from public,anon;
grant execute on function public.avisos_supervision_053(),public.leer_supervision_053(text),public.configurar_supervision_053(jsonb) to authenticated;

-- La ficha diferencia quién ejecutó la visita, registró el cierre y recibió la atribución.
create or replace function privado.listado_resultados_051(p_mes date,p_responsable uuid,p_pagina integer,sin_venta boolean)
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
        o.periodo_historico) mes_cierre,a.detalle resultado_visita,a.actividad_id,false directa, a.responsable ejecutor, (select u.nombre from public.eventos_oportunidades e join public.perfiles u on u.id=e.actor_id where e.oportunidad_id=o.id and e.tipo='ganar' order by e.ocurrido_en desc limit 1) registrado_por
    from public.oportunidades o join public.prospectos p on p.id=o.prospecto_id
    left join public.perfiles cierre on cierre.id=o.cerrado_por
    left join public.perfiles visita on visita.id=o.vendedor_visita_id
    left join privado.ventas_agenda_051 a on a.oportunidad_id=o.id and a.ciclo_comercial=o.ciclo
    where not sin_venta and o.estado='ganada' and (admin or o.cerrado_por=auth.uid())
    union all
    select actividad_id,nombre,titulo,vendedor_id,responsable,responsable,fin_real,fin_real,
      null,'presencial',mes,detalle,actividad_id,true,responsable, (select u.nombre from public.eventos_agenda e join public.perfiles u on u.id=e.actor_id where e.actividad_id=ra.actividad_id and e.nuevo->>'estado'='realizada' order by e.ocurrido_en limit 1)
    from privado.resultados_agenda_051 ra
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
create function public.resumen_rendimiento_053(p_mes date,p_origen text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare base jsonb; totales jsonb;
begin
 base:=public.resumen_rendimiento(p_mes,p_origen);
 with v as (select v.*,exists(select from privado.ventas_agenda_051 a where a.oportunidad_id is null and a.actividad_id=v.id) directa
   from privado.ventas_medibles v where mes=p_mes and (p_origen is null or origen=p_origen)
    and (privado.es_administrador() or responsable_id=auth.uid())),
 tot as (select responsable_id,sum(abono)::text mensual,count(*) filter(where directa) agenda,
   count(*) filter(where not directa) negociacion from v group by grouping sets ((responsable_id),()) having grouping(responsable_id)=1 or responsable_id is not null)
 select jsonb_object_agg(coalesce(responsable_id::text,'empresa'),to_jsonb(t)) into totales from tot t;
 if privado.es_administrador() and p_origen is null then
   base:=base||jsonb_build_object('actividad',array(
    select jsonb_build_object('id',a.id,'persona',a.vendedor_id,'titulo',a.titulo,'tipo',a.tipo,
     'fecha',a.inicio_real,'resultado',a.resultado_visita->>'estado','responsable',p.nombre)
    from public.actividades_agenda a join public.perfiles p on p.id=a.vendedor_id
    where a.tipo in ('visita','visita_tecnica') and a.estado='realizada'
     and date_trunc('month',a.inicio_real at time zone 'America/Argentina/Cordoba')::date=p_mes
    order by a.inicio_real desc,a.id));
 end if;
 return base||jsonb_build_object('desglose',totales);
end $$;
revoke all on function public.resumen_rendimiento_053(date,text) from public,anon;
grant execute on function public.resumen_rendimiento_053(date,text) to authenticated;
commit;
