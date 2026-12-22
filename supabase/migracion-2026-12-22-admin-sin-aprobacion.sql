-- ============================================================
-- Migración 2026-12-22: administradores sin aprobación pendiente
-- Regla decidida por Chris: el súper administrador y los
-- administradores NO piden aprobación de primer acceso ni
-- autorización (igual que fuera de horario). Gerencia y
-- Servicio conservan aprobación de primer acceso y la
-- autorización fuera de horario, sin cambios.
--
-- Aditiva e idempotente: se puede correr más de una vez.
-- No borra usuarios, PIN, sesiones ni datos.
--
-- Cómo funciona sin reescribir pos_login/pos_create_pin/
-- pos_action/pos_proto_action: triggers que auto-aprueban el
-- dispositivo de super_administrador/administrador al
-- vincularlo, al crear sesión y al promover a alguien a
-- administrador. Así ninguna ruta deja a un administrador
-- con device_approved=false, y abrir caja ya no responde
-- "Tu primer acceso está pendiente de aprobación".
-- ============================================================

-- 1) Desbloqueo inmediato: Chris y cualquier administrador /
--    súper administrador pendiente quedan aprobados.
update public.staff_users
   set role='super_administrador', active=true,
       failed_attempts=0, locked_until=null
 where email='christov.proyectos@gmail.com';

update public.staff_users
   set failed_attempts=0, locked_until=null
 where role in ('super_administrador','administrador') and active;

update public.devices d
   set approved=true, last_seen_at=now()
  from public.staff_users u
 where u.id=d.user_id
   and u.role in ('super_administrador','administrador')
   and u.active
   and not d.approved;

-- Solicitudes fuera de horario pendientes de administradores:
-- ya no aplican; quedan aprobadas (nunca se les exigirá).
update public.access_requests ar
   set status='aprobada', decided_at=now(),
       expires_at=now()+interval '12 hours'
  from public.staff_users u
 where u.id=ar.user_id
   and u.role in ('super_administrador','administrador')
   and ar.status='pendiente'
   and ar.used_at is null;

-- Sesiones de configuración (2 minutos) de administradores:
-- pasan a sesión normal, no se les cierra a los 2 minutos.
do $$
begin
  if exists(select 1 from information_schema.columns
             where table_schema='public' and table_name='sessions'
               and column_name='setup_only') then
    update public.sessions s
       set setup_only=false,
           expires_at=greatest(s.expires_at, now()+interval '30 days')
      from public.staff_users u
     where u.id=s.user_id
       and u.role in ('super_administrador','administrador')
       and coalesce(s.setup_only,false);
  end if;
end $$;

-- 2) Auto-aprobación permanente del dispositivo admin/súper.
create or replace function public._pos_auto_approve_admin_device()
returns trigger language plpgsql security definer
set search_path=public, extensions as $$
begin
  if exists(select 1 from public.staff_users u
             where u.id=new.user_id
               and u.role in ('super_administrador','administrador')
               and u.active) then
    new.approved:=true;
  end if;
  return new;
end $$;

drop trigger if exists trg_pos_auto_approve_admin_device
  on public.devices;
create trigger trg_pos_auto_approve_admin_device
  before insert or update on public.devices
  for each row
  execute function public._pos_auto_approve_admin_device();

-- Al promover a alguien a administrador/súper (o reactivarlo
-- siéndolo), su dispositivo ya vinculado queda aprobado.
create or replace function public._pos_approve_device_on_promotion()
returns trigger language plpgsql security definer
set search_path=public, extensions as $$
begin
  if new.role in ('super_administrador','administrador')
     and coalesce(new.active,false) then
    update public.devices set approved=true
     where user_id=new.id and not approved;
    update public.access_requests
       set status='aprobada', decided_at=now(),
           expires_at=now()+interval '12 hours'
     where user_id=new.id and status='pendiente' and used_at is null;
  end if;
  return new;
end $$;

drop trigger if exists trg_pos_approve_device_on_promotion
  on public.staff_users;
create trigger trg_pos_approve_device_on_promotion
  after insert or update of role, active on public.staff_users
  for each row
  execute function public._pos_approve_device_on_promotion();

-- Al crear sesión de un administrador/súper, su dispositivo
-- queda aprobado aunque la fila se hubiera creado antes de
-- esta migración o por otra ruta.
create or replace function public._pos_approve_admin_on_session()
returns trigger language plpgsql security definer
set search_path=public, extensions as $$
begin
  if exists(select 1 from public.staff_users u
             where u.id=new.user_id
               and u.role in ('super_administrador','administrador')
               and u.active) then
    update public.devices set approved=true
     where id=new.device_id and user_id=new.user_id
       and not approved;
  end if;
  return new;
end $$;

drop trigger if exists trg_pos_approve_admin_on_session
  on public.sessions;
create trigger trg_pos_approve_admin_on_session
  after insert on public.sessions
  for each row
  execute function public._pos_approve_admin_on_session();

revoke all on function
  public._pos_auto_approve_admin_device(),
  public._pos_approve_device_on_promotion(),
  public._pos_approve_admin_on_session()
  from public, anon, authenticated;

-- 3) Registro en Informe de registros (solo si _pos_log existe;
--    re-correr la migración no duplica porque ya no hay
--    pendientes que desbloquear la segunda vez).
do $$
declare r record;
begin
  if to_regprocedure(
       'public._pos_log(uuid,text,text,text,text,text,text,jsonb,text)')
     is null then
    return;
  end if;
  for r in
    select u.id,u.name,u.email,u.role
      from public.staff_users u
     where u.email='christov.proyectos@gmail.com'
  loop
    perform public._pos_log(r.id,r.name,r.email,r.role,
      'acceso_admin_sin_aprobacion','acceso',
      'Súper administrador sin aprobación pendiente: dispositivo auto-aprobado',
      jsonb_build_object('migracion','2026-12-22-admin-sin-aprobacion'),
      '');
  end loop;
exception when others then
  null; -- el registro nunca tumba la migración
end $$;

-- 4) Autocomprobación: ningún administrador/súper activo queda
--    con dispositivo sin aprobar, y Chris es súper activo.
do $$
begin
  if exists(select 1 from public.devices d
             join public.staff_users u on u.id=d.user_id
            where u.role in ('super_administrador','administrador')
              and u.active and not d.approved) then
    raise exception 'Quedó un administrador con primer acceso pendiente.';
  end if;
  if exists(select 1 from public.staff_users
             where email='christov.proyectos@gmail.com')
     and not exists(select 1 from public.staff_users
                     where email='christov.proyectos@gmail.com'
                       and role='super_administrador' and active) then
    raise exception 'Chris no quedó como súper administrador activo.';
  end if;
end $$;
