begin;

-- La visita reservada en el alta conserva su turno, autor, responsable e historial.
-- Solo se vincula por elección explícita, nunca por coincidencia de nombre o fecha.
create or replace function public.atencion_prospecto_039(p_registro uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('registro_id',a.registro_id,'vendedor_id',a.vendedor_id,
   'vendedor_nombre',p.nombre,'tomado_en',a.tomado_en,'version',a.version,
   'visitas_tecnicas',array(
     select distinct responsable.nombre from public.actividades_agenda v
     join public.perfiles responsable on responsable.id=v.vendedor_id
     where v.registro_id=a.registro_id and v.tipo='visita_tecnica'
       and v.estado in ('programada','en_curso') order by responsable.nombre
   ),
   'visitas',array(
     select jsonb_build_object('id',v.id,'version',v.version,'tipo',v.tipo,'origen',v.origen,
       'inicio',v.inicio_previsto,'estado',v.estado,'oportunidad_id',v.oportunidad_id,
       'ciclo',v.ciclo_comercial,'responsable',responsable.nombre,'vendedor_id',v.vendedor_id)
     from public.actividades_agenda v join public.perfiles responsable on responsable.id=v.vendedor_id
     left join public.oportunidades o on o.id=v.oportunidad_id
     left join public.prospectos s on s.id=o.prospecto_id
     where coalesce(v.registro_id,s.registro_id)=a.registro_id
       and v.tipo in ('visita','visita_tecnica') and v.estado in ('programada','en_curso')
       and (v.vendedor_id=auth.uid() or privado.es_administrador())
     order by v.inicio_previsto,v.id
   ))
 from public.atencion_prospectos a join public.registros_iniciales r on r.id=a.registro_id
 left join public.perfiles p on p.id=a.vendedor_id
 where a.registro_id=p_registro and privado.usuario_activo() and r.eliminado_en is null
$$;

create function privado.evitar_doble_turno_052() returns trigger
language plpgsql security definer set search_path='' as $$
declare contacto uuid;
begin
 if new.tipo<>'visita' or new.estado not in ('programada','en_curso') then return new; end if;
 perform pg_advisory_xact_lock(740127);
 contacto:=coalesce(new.registro_id,(select p.registro_id from public.oportunidades o
   join public.prospectos p on p.id=o.prospecto_id where o.id=new.oportunidad_id));
 if contacto is not null and exists(
   select 1 from public.actividades_agenda a
   left join public.oportunidades o on o.id=a.oportunidad_id
   left join public.prospectos p on p.id=o.prospecto_id
   where a.id<>new.id and a.tipo='visita' and a.estado in ('programada','en_curso')
     and a.inicio_previsto=new.inicio_previsto and a.vendedor_id=new.vendedor_id
     and coalesce(a.registro_id,p.registro_id)=contacto
 ) then raise exception 'AGENDA_DUPLICADA'; end if;
 return new;
end $$;
revoke all on function privado.evitar_doble_turno_052() from public,anon,authenticated;
create trigger evitar_doble_turno_052 before insert or update of inicio_previsto,vendedor_id,registro_id,oportunidad_id
 on public.actividades_agenda for each row execute function privado.evitar_doble_turno_052();

create function public.vincular_visita_052(p_visita uuid,p_version integer,p_oportunidad uuid,p_ciclo integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare v public.actividades_agenda; nuevo public.actividades_agenda; o public.oportunidades;
begin
 perform pg_advisory_xact_lock(740127);
 select * into o from public.oportunidades where id=p_oportunidad for update;
 select * into v from public.actividades_agenda where id=p_visita for update;
 if not privado.usuario_activo() or o.id is null or v.id is null
   or o.ciclo is distinct from p_ciclo or o.preparacion_compartida
   or (not privado.es_administrador() and (v.vendedor_id<>auth.uid() or o.responsable_id is distinct from auth.uid()))
 then raise exception 'AGENDA_NEGOCIACION'; end if;
 if v.oportunidad_id=o.id and v.ciclo_comercial=o.ciclo then return v.id; end if;
 if v.version is distinct from p_version or v.estado not in ('programada','en_curso')
   or v.tipo<>'visita' or v.origen<>'manual' or v.oportunidad_id is not null
   or o.estado in ('perdida','anulada','ganada') or o.responsable_id is distinct from v.vendedor_id
   or not exists(select 1 from public.prospectos p where p.id=o.prospecto_id and p.registro_id=v.registro_id)
   or exists(select 1 from public.actividades_agenda a where a.oportunidad_id=o.id
     and a.ciclo_comercial=o.ciclo and a.tipo='visita' and a.estado in ('programada','en_curso'))
 then raise exception 'AGENDA_NEGOCIACION'; end if;
 update public.actividades_agenda set registro_id=null,oportunidad_id=o.id,ciclo_comercial=o.ciclo,
   version=version+1,actualizado_en=now() where id=v.id returning * into nuevo;
 insert into public.eventos_agenda(id,actividad_id,actor_id,tipo,solicitud,anterior,nuevo)
   values(gen_random_uuid(),v.id,auth.uid(),'vincular_visita',jsonb_build_object('oportunidad_id',o.id),
     to_jsonb(v),to_jsonb(nuevo));
 return v.id;
end $$;
revoke all on function public.vincular_visita_052(uuid,integer,uuid,integer) from public,anon;
grant execute on function public.vincular_visita_052(uuid,integer,uuid,integer) to authenticated;

-- La confirmación del ofrecimiento y la vinculación se confirman o revierten juntas.
create or replace function public.guardar_propuesta_030(p_id uuid,p_oportunidad uuid,p_version integer,
 p_catalogo integer,p_condiciones integer,p_datos jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare resultado uuid;
begin
 resultado:=public.guardar_propuesta(p_id,p_oportunidad,p_version,p_catalogo,p_condiciones,p_datos);
 if p_datos->>'visita_id' is not null then
   perform public.vincular_visita_052((p_datos->>'visita_id')::uuid,(p_datos->>'visita_version')::integer,
     p_oportunidad,(p_datos->>'visita_ciclo')::integer);
 end if;
 return resultado;
end $$;

-- En Agenda, ofrecer las negociaciones del mismo contacto que el actor puede cerrar.
-- Se incluyen cierres ya confirmados para completar una visita sin duplicar la venta.
create function public.casos_visita_052(p_registro uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'ciclo',o.ciclo,'estado',o.estado,
   'necesidad',o.necesidad,'fecha',o.actualizado_en,'codigo',c.codigo_interno)
   order by o.actualizado_en desc),'[]'::jsonb)
 from public.oportunidades o join public.prospectos p on p.id=o.prospecto_id
 left join lateral (select codigo_interno from public.propuestas_comerciales
   where oportunidad_id=o.id and ciclo=o.ciclo order by creado_en desc limit 1) c on true
 where p.registro_id=p_registro and not o.preparacion_compartida and o.responsable_id is not null
   and o.estado not in ('anulada','perdida') and (o.responsable_id=auth.uid() or exists(
     select 1 from public.perfiles where id=auth.uid() and activo and rol='administrador'))
$$;
revoke all on function public.casos_visita_052(uuid) from public,anon;
grant execute on function public.casos_visita_052(uuid) to authenticated;

-- Las técnicas conservan su contacto hasta finalizar. No se reasigna la atención.
alter table public.actividades_agenda drop constraint agenda_visita_tecnica,
 add constraint agenda_visita_tecnica check (
   (origen='prospecto')=(tipo='visita_tecnica')
   and (origen<>'prospecto' or registro_id is not null or
     (estado='realizada' and oportunidad_id is not null and resultado_visita is not null)));

do $$
declare d text:=pg_get_functiondef('public.gestionar_actividad(uuid,integer,uuid,text,jsonb)'::regprocedure);
 punto text:='nueva.resultado_visita:=privado.resultado_visita_051(p_datos);';
begin
 if strpos(d,punto)=0 then raise exception 'MIGRACION_052_INCOMPATIBLE'; end if;
 execute replace(d,punto,punto||$sql$
       if nueva.registro_id is not null and nueva.resultado_visita->>'estado'='vendida' then
         if nullif(p_datos->>'caso_venta','') is null then
           if jsonb_array_length(public.casos_visita_052(nueva.registro_id))>0 then
             raise exception 'AGENDA_ELEGIR_CASO';
           end if;
         elsif p_datos->>'caso_venta'<>'independiente' then
           select o.id,o.ciclo into nueva.oportunidad_id,nueva.ciclo_comercial
           from public.oportunidades o join public.prospectos p on p.id=o.prospecto_id
           where p.registro_id=nueva.registro_id and o.id=(p_datos->>'caso_venta')::uuid
             and o.ciclo=(p_datos->>'ciclo_venta')::integer and not o.preparacion_compartida
             and o.estado not in ('anulada','perdida') and o.responsable_id is not null
             and (o.responsable_id=actor.id or actor.rol='administrador') for update of o;
           if not found then raise exception 'AGENDA_NEGOCIACION'; end if;
           nueva.registro_id:=null;
         end if;
       end if;
 $sql$);
end $$;

-- Las visitas técnicas ahora también pueden tener oportunidad al finalizar.
-- Conservar la agrupación por vendedor y ciclo que aplica el informe desde 017.
do $$
declare vista text:=pg_get_viewdef('privado.visitas_cotizaciones_051'::regclass,true);
 condicion text:='tipo = ''visita''::text';
begin
 if strpos(vista,condicion)=0 then raise exception 'MIGRACION_052_VISITAS'; end if;
 execute 'create or replace view privado.visitas_cotizaciones_051 as '||
   replace(vista,condicion,'tipo in (''visita'',''visita_tecnica'')');
end $$;

-- Una nueva alta del vendedor queda a su cargo incluso sin reservar horario.
create or replace function public.guardar_registro_inicial_041(p_id uuid,p_version integer,p_datos jsonb)
returns public.registros_iniciales language plpgsql security definer set search_path='' as $$
declare registro public.registros_iniciales;
begin
 perform pg_advisory_xact_lock(740127);
 registro:=public.guardar_registro_inicial(p_id,p_version,p_datos);
 if p_version=0 and registro.creado_por=auth.uid() and exists(
   select 1 from public.perfiles where id=auth.uid() and activo and rol='vendedor'
 ) then perform privado.exigir_atencion_039(registro.id,auth.uid()); end if;
 return registro;
end $$;
-- Antes de calcular no hay oportunidad. Reutilizar el motor y las restricciones por rol
-- de 044, comprobando la reserva del contacto en lugar del dueño de la negociación.
do $$
declare d text:=pg_get_functiondef('public.evaluar_selecciones_044(uuid,integer,jsonb)'::regprocedure);
 inicio integer:=strpos(d,'select * into o from public.oportunidades');
 fin integer:=strpos(d,'select * into c from public.versiones_catalogo');
begin
 if inicio=0 or fin<=inicio then raise exception 'MIGRACION_052_EVALUACION'; end if;
 d:=left(d,inicio-1)||$sql$
   if actor.rol is distinct from 'vendedor' or not exists(
     select 1 from public.atencion_prospectos a join public.registros_iniciales r on r.id=a.registro_id
     where a.registro_id=p_registro and a.vendedor_id=actor.id and r.eliminado_en is null
       and r.lote_demostracion is null
   ) then raise exception 'PROPUESTA_ACCESO'; end if;
 $sql$||substr(d,fin);
 execute replace(replace(d,'public.evaluar_selecciones_044','public.evaluar_preparacion_052'),
   'p_oportunidad uuid','p_registro uuid');
end $$;
revoke all on function public.evaluar_preparacion_052(uuid,integer,jsonb) from public,anon;
grant execute on function public.evaluar_preparacion_052(uuid,integer,jsonb) to authenticated;

-- El próximo contacto del vendedor también aparece en su Agenda. Solo se sustituyen
-- recordatorios programados por este circuito, nunca actividades manuales o en curso.
alter table public.actividades_agenda drop constraint actividades_agenda_origen_check,
 add constraint actividades_agenda_origen_check check(origen in ('manual','visita','prospecto','seguimiento'));
create function privado.agendar_seguimiento_052() returns trigger
language plpgsql security definer set search_path='' as $$
declare anterior public.actividades_agenda; nueva public.actividades_agenda; o public.oportunidades;
begin
 if new.tipo not in ('seguimiento','reasignar','ganar','perder','derivar','anular','reprogramar') then return new; end if;
 select * into o from public.oportunidades where id=new.oportunidad_id;
 for anterior in select * from public.actividades_agenda where origen='seguimiento'
   and oportunidad_id=o.id and estado='programada' for update loop
   update public.actividades_agenda set estado='cancelada',resultado='Seguimiento actualizado desde Cotizaciones',
     version=version+1,actualizado_en=now() where id=anterior.id returning * into nueva;
   insert into public.eventos_agenda values(gen_random_uuid(),nueva.id,new.actor_id,'seguimiento_actualizado',
     jsonb_build_object('evento_comercial',new.id),to_jsonb(anterior),to_jsonb(nueva),now());
 end loop;
 if o.estado='seguimiento' and (new.tipo='seguimiento' or (new.tipo='reasignar' and anterior.id is not null))
   and o.proxima_accion_en is not null then
   insert into public.actividades_agenda(id,vendedor_id,oportunidad_id,origen,tipo,titulo,nota,estado,inicio_previsto,creado_por)
    select gen_random_uuid(),o.responsable_id,o.id,'seguimiento','otra',left('Seguimiento · '||p.nombre,160),
      o.resumen,'programada',o.proxima_accion_en,new.actor_id from public.prospectos p where p.id=o.prospecto_id
    returning * into nueva;
   insert into public.eventos_agenda values(gen_random_uuid(),nueva.id,new.actor_id,'seguimiento_agendado',
     jsonb_build_object('evento_comercial',new.id),null,to_jsonb(nueva),now());
 end if;
 return new;
end $$;
revoke all on function privado.agendar_seguimiento_052() from public,anon,authenticated;
create trigger agendar_seguimiento_052 after insert on public.eventos_oportunidades
 for each row execute function privado.agendar_seguimiento_052();
commit;
