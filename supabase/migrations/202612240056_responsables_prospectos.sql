begin;
select pg_advisory_xact_lock(740127);

-- El administrador puede recibir una asignación explícita. Una visita técnica
-- a su cargo sigue sin reservarle automáticamente el contacto comercial.
create function privado.reservar_atencion_056(registro uuid, responsable uuid, actor uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.atencion_prospectos a
    set vendedor_id=responsable, tomado_en=now(), version=a.version+1
    where a.registro_id=registro and a.vendedor_id is null
      and exists (select from public.perfiles p where p.id=responsable and p.activo
                  and p.rol in ('vendedor','administrador') and p.lote_demostracion is null)
      and not exists (
        select from public.prospectos p join public.oportunidades o on o.prospecto_id=p.id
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
revoke all on function privado.reservar_atencion_056(uuid,uuid,uuid) from public,anon,authenticated;

create or replace function privado.reservar_por_visita_048(registro uuid, responsable uuid, actor uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.perfiles where id=responsable and rol='vendedor') then
    perform privado.reservar_atencion_056(registro,responsable,actor);
  end if;
end $$;

-- Mantener la validación de versión, avisos, historial y permisos de las operaciones existentes.
do $migration$
declare cambio record; d text;
begin
  for cambio in select * from (values
    ('public.asignar_prospecto_050(uuid,integer,uuid)',
     $a$id=p_vendedor and activo and rol='vendedor'$a$,
     $b$id=p_vendedor and activo and rol in ('vendedor','administrador')$b$),
    ('public.asignar_prospecto_050(uuid,integer,uuid)',
     'privado.reservar_por_visita_048(', 'privado.reservar_atencion_056('),
    ('public.traspaso_053(uuid,integer,uuid,text,jsonb)',
     $a$id=p_vendedor and rol='vendedor' and activo$a$,
     $b$id=p_vendedor and rol in ('vendedor','administrador') and activo$b$),
    ('public.gestionar_oportunidad_base_v14(uuid,integer,uuid,text,jsonb)',
     $a$not recuperacion and rol='vendedor'$a$,
     $b$not recuperacion and rol in ('vendedor','administrador') and lote_demostracion is null$b$),
    ('privado.sincronizar_atencion_039()',
     $a$id=new.responsable_id and rol='vendedor'$a$,
     $b$id=new.responsable_id and rol in ('vendedor','administrador')$b$),
    -- La primera oferta admite un administrador solo si ya tiene la atención de ese contacto.
    ('public.guardar_propuesta(uuid,uuid,integer,integer,integer,jsonb)',
     $a$id=o.responsable_id and activo and rol='vendedor'$a$,
     $b$id=o.responsable_id and activo and lote_demostracion is null and
       (rol='vendedor' or (rol='administrador' and exists (
         select from public.atencion_prospectos a join public.prospectos pr on pr.registro_id=a.registro_id
         where pr.id=o.prospecto_id and a.vendedor_id=o.responsable_id
       )))$b$)
  ) as cambios(firma,anterior,nuevo)
  loop
    d:=pg_get_functiondef(cambio.firma::regprocedure);
    if strpos(d,cambio.anterior)=0 then raise exception 'MIGRACION_056_INCOMPATIBLE %',cambio.firma; end if;
    execute replace(d,cambio.anterior,cambio.nuevo);
  end loop;
end $migration$;
commit;
