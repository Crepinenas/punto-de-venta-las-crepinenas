-- ============================================================
-- Las Crepinenas — Migración 2026-12-22: prototipo React
-- conectado a Supabase existente.
--
-- ADITIVA E IDEMPOTENTE. Se puede correr más de una vez.
-- Requiere el schema.sql actual ya aplicado (staff_users,
-- devices, sessions, settings con hours/holidays/test_mode,
-- products, orders, order_items, payments, expenses,
-- staff_consumptions, inventory_items, cash_openings,
-- access_requests, activity_log y los helpers _pos_*).
--
-- Qué agrega, sin borrar ni reescribir datos existentes y sin
-- tocar PINes (pin_hash solo cambia en reject_pin, que es su
-- función: rechazar un PIN registrado):
--   products.image_data            text
--   settings.proto                 jsonb default '{}'
--   expenses.method                text default 'efectivo'
--   expenses.inventory_item_id     uuid -> inventory_items
--   expenses.qty                   numeric
--   expenses.shift_id              bigint -> pos_shifts
--   staff_consumptions.service_type text default 'comer_aqui'
--   orders.delivery_tip_method     text
--   tabla pos_shifts (turnos/cortes de caja del prototipo)
--   RPC pos_proto_auth_state(text,text)          -> jsonb
--   RPC pos_proto_access_admin(text,jsonb)       -> jsonb
--   RPC pos_proto_action(text,text,jsonb)        -> jsonb
--
-- Seguridad: igual que el resto del sistema. RLS cerrado sin
-- políticas; todo pasa por RPC SECURITY DEFINER con
-- search_path=public,extensions que validan sesión, rol y
-- dispositivo. Los errores de negocio se devuelven como
-- {ok:false,error:"..."} (no excepción), para que el cliente
-- los muestre y para que el registro de actividad y el
-- bloqueo por PIN incorrecto no se reviertan.
-- Nunca se devuelve pin_hash ni se registran PINes/tokens.
-- ============================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
set search_path = public, extensions;

-- ------------------------------------------------------------
-- 1) Columnas y tabla nuevas (solo agregan; no rompen datos)
-- ------------------------------------------------------------

-- Imagen del producto (data URL) que sube el administrador.
alter table public.products add column if not exists image_data text;
update public.products set image_data='' where image_data is null;
alter table public.products alter column image_data set default '';
alter table public.products alter column image_data set not null;

-- Bolsa JSON del prototipo (ajustes que no tienen columna
-- propia, p. ej. mesas libres juntadas). Siempre objeto.
alter table public.settings add column if not exists proto jsonb;
update public.settings set proto=case
    when proto is null then '{}'::jsonb
    when jsonb_typeof(proto)='array'
      then jsonb_build_object('joinFreeTables',proto)
    when jsonb_typeof(proto)<>'object' then '{}'::jsonb
    else proto end
 where id=1;
alter table public.settings alter column proto set default '{}'::jsonb;
alter table public.settings alter column proto set not null;
alter table public.settings drop constraint if exists settings_proto_check;
alter table public.settings add constraint settings_proto_check
  check(jsonb_typeof(proto)='object');

-- Turnos / cortes de caja del prototipo. cash_openings sigue
-- siendo la apertura del día del sistema actual; pos_shifts
-- guarda apertura y cierre con esperado y diferencia.
create table if not exists public.pos_shifts(
  id bigint generated always as identity primary key,
  user_id uuid references public.staff_users(id) on delete set null,
  user_name text not null default '',
  opening_cash numeric(10,2) not null default 0 check(opening_cash>=0),
  closing_cash numeric(10,2) check(closing_cash is null or closing_cash>=0),
  expected_cash numeric(10,2),
  note text not null default '',
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  is_test boolean not null default false
);
-- Por si una corrida parcial dejó la tabla a medias.
alter table public.pos_shifts add column if not exists user_id uuid;
alter table public.pos_shifts add column if not exists user_name text;
alter table public.pos_shifts add column if not exists opening_cash numeric(10,2);
alter table public.pos_shifts add column if not exists closing_cash numeric(10,2);
alter table public.pos_shifts add column if not exists expected_cash numeric(10,2);
alter table public.pos_shifts add column if not exists note text;
alter table public.pos_shifts add column if not exists opened_at timestamptz;
alter table public.pos_shifts add column if not exists closed_at timestamptz;
alter table public.pos_shifts add column if not exists is_test boolean;
update public.pos_shifts set
  user_name=coalesce(user_name,''),
  opening_cash=case when opening_cash>=0 then opening_cash else 0 end,
  closing_cash=case when closing_cash>=0 then closing_cash end,
  note=coalesce(note,''),
  opened_at=coalesce(opened_at,now()),
  is_test=coalesce(is_test,false)
 where user_name is null or opening_cash is null or opening_cash<0
    or closing_cash<0 or note is null or opened_at is null
    or is_test is null;
alter table public.pos_shifts alter column user_name set default '';
alter table public.pos_shifts alter column user_name set not null;
alter table public.pos_shifts alter column opening_cash set default 0;
alter table public.pos_shifts alter column opening_cash set not null;
alter table public.pos_shifts alter column note set default '';
alter table public.pos_shifts alter column note set not null;
alter table public.pos_shifts alter column opened_at set default now();
alter table public.pos_shifts alter column opened_at set not null;
alter table public.pos_shifts alter column is_test set default false;
alter table public.pos_shifts alter column is_test set not null;
alter table public.pos_shifts drop constraint if exists pos_shifts_opening_cash_check;
alter table public.pos_shifts add constraint pos_shifts_opening_cash_check
  check(opening_cash>=0);
alter table public.pos_shifts drop constraint if exists pos_shifts_closing_cash_check;
alter table public.pos_shifts add constraint pos_shifts_closing_cash_check
  check(closing_cash is null or closing_cash>=0);
do $$
begin
  if not exists(select 1 from pg_constraint
                 where conname='pos_shifts_user_id_fkey'
                   and conrelid='public.pos_shifts'::regclass) then
    update public.pos_shifts s set user_id=null
     where s.user_id is not null
       and not exists(select 1 from public.staff_users u where u.id=s.user_id);
    alter table public.pos_shifts
      add constraint pos_shifts_user_id_fkey
      foreign key(user_id) references public.staff_users(id)
      on delete set null;
  end if;
end $$;
create index if not exists pos_shifts_opened_idx
  on public.pos_shifts(opened_at desc, id desc);
create index if not exists pos_shifts_open_idx
  on public.pos_shifts(opened_at desc) where closed_at is null;
alter table public.pos_shifts enable row level security;
revoke all on public.pos_shifts from anon, authenticated;
-- En modo prueba el turno nace marcado is_test, igual que
-- pedidos/gastos/consumos/aperturas (helper ya existente).
do $$
begin
  if to_regprocedure('public._pos_mark_test()') is not null then
    execute 'drop trigger if exists pos_shifts_mark_test on public.pos_shifts';
    execute 'create trigger pos_shifts_mark_test before insert '
         || 'on public.pos_shifts for each row '
         || 'execute function public._pos_mark_test()';
  end if;
end $$;

-- Gastos completos: método de pago, insumo y cantidad cuando
-- el gasto es compra de almacén, y turno al que pertenece.
alter table public.expenses add column if not exists method text;
alter table public.expenses add column if not exists inventory_item_id uuid;
alter table public.expenses add column if not exists qty numeric;
alter table public.expenses add column if not exists shift_id bigint;
update public.expenses set method=case
    when method in ('efectivo','tarjeta','transferencia') then method
    else 'efectivo' end
 where method is null
    or method not in ('efectivo','tarjeta','transferencia');
update public.expenses set qty=null where qty is not null and qty<=0;
alter table public.expenses alter column method set default 'efectivo';
alter table public.expenses alter column method set not null;
alter table public.expenses drop constraint if exists expenses_method_check;
alter table public.expenses add constraint expenses_method_check
  check(method in ('efectivo','tarjeta','transferencia'));
alter table public.expenses drop constraint if exists expenses_qty_check;
alter table public.expenses add constraint expenses_qty_check
  check(qty is null or qty>0);
do $$
begin
  if not exists(select 1 from pg_constraint
                 where conname='expenses_inventory_item_id_fkey'
                   and conrelid='public.expenses'::regclass) then
    update public.expenses e set inventory_item_id=null
     where e.inventory_item_id is not null
       and not exists(select 1 from public.inventory_items i
                       where i.id=e.inventory_item_id);
    alter table public.expenses
      add constraint expenses_inventory_item_id_fkey
      foreign key(inventory_item_id)
      references public.inventory_items(id) on delete set null;
  end if;
  if not exists(select 1 from pg_constraint
                 where conname='expenses_shift_id_fkey'
                   and conrelid='public.expenses'::regclass) then
    update public.expenses e set shift_id=null
     where e.shift_id is not null
       and not exists(select 1 from public.pos_shifts s where s.id=e.shift_id);
    alter table public.expenses
      add constraint expenses_shift_id_fkey
      foreign key(shift_id) references public.pos_shifts(id)
      on delete set null;
  end if;
end $$;
create index if not exists expenses_shift_idx
  on public.expenses(shift_id) where shift_id is not null;

-- Tipo de servicio del consumo del equipo.
alter table public.staff_consumptions
  add column if not exists service_type text;
update public.staff_consumptions set service_type=case
    when service_type in ('comer_aqui','para_llevar','a_domicilio')
      then service_type else 'comer_aqui' end
 where service_type is null
    or service_type not in ('comer_aqui','para_llevar','a_domicilio');
alter table public.staff_consumptions
  alter column service_type set default 'comer_aqui';
alter table public.staff_consumptions
  alter column service_type set not null;
alter table public.staff_consumptions
  drop constraint if exists staff_consumptions_service_type_check;
alter table public.staff_consumptions
  add constraint staff_consumptions_service_type_check
  check(service_type in ('comer_aqui','para_llevar','a_domicilio'));

-- Cómo se pagó la propina del repartidor (delivery_tip ya
-- existe; esto guarda el método: efectivo/tarjeta/transferencia).
alter table public.orders add column if not exists delivery_tip_method text;
update public.orders set delivery_tip_method=null
 where delivery_tip_method is not null
   and delivery_tip_method not in ('efectivo','tarjeta','transferencia');
alter table public.orders
  drop constraint if exists orders_delivery_tip_method_check;
alter table public.orders
  add constraint orders_delivery_tip_method_check
  check(delivery_tip_method is null
        or delivery_tip_method in ('efectivo','tarjeta','transferencia'));

-- ------------------------------------------------------------
-- 2) Helpers internos del prototipo (no expuestos)
-- ------------------------------------------------------------

-- Usuario en el formato que espera el prototipo, con su
-- dispositivo vinculado. Si p_device no es el vinculado,
-- device_id es p_device con device_approved=false (ese
-- equipo no es el suyo). Nunca incluye pin_hash.
create or replace function public._pos_proto_user_json(
  p_user_id uuid, p_device text default null)
returns jsonb language plpgsql security definer
set search_path=public, extensions as $$
declare
  v_u public.staff_users; v_d public.devices;
  v_device_id text; v_label text; v_approved boolean;
begin
  if p_user_id is null then return null; end if;
  select * into v_u from public.staff_users where id=p_user_id;
  if not found then return null; end if;
  select * into v_d from public.devices where user_id=v_u.id;
  if nullif(trim(coalesce(p_device,'')),'') is not null
     and (v_d.id is null or v_d.id<>p_device) then
    v_device_id:=p_device; v_label:=''; v_approved:=false;
  elsif v_d.id is not null then
    v_device_id:=v_d.id;
    v_label:=coalesce(v_d.label,'');
    v_approved:=coalesce(v_d.approved,false);
  else
    v_device_id:=null; v_label:=''; v_approved:=false;
  end if;
  return jsonb_build_object(
    'id',v_u.id,'name',v_u.name,'email',v_u.email,'role',v_u.role,
    'can_deliver',coalesce(v_u.can_deliver,false),
    'avatar',coalesce(to_jsonb(v_u)->>'avatar',''),
    'active',coalesce(v_u.active,false),
    'has_pin',v_u.pin_hash is not null,
    'device_id',v_device_id,'device_label',v_label,
    'device_approved',v_approved);
end $$;

-- Registra en Informe de registros si _pos_log existe.
-- Firma existente:
--   _pos_log(p_user_id uuid,p_user_name text,p_user_email text,
--            p_role text,p_event text,p_category text,
--            p_description text,p_details jsonb,p_device text)
-- El registro nunca tumba la operación y jamás lleva PINes:
-- aquí solo se pasan detalles ya filtrados por cada acción.
create or replace function public._pos_proto_log(
  p_user_id uuid,p_user_name text,p_user_email text,p_role text,
  p_event text,p_category text,p_description text,
  p_details jsonb default '{}'::jsonb,p_device text default '')
returns void language plpgsql security definer
set search_path=public, extensions as $$
begin
  if to_regprocedure(
       'public._pos_log(uuid,text,text,text,text,text,text,jsonb,text)')
     is null then
    return;
  end if;
  begin
    perform public._pos_log(p_user_id,p_user_name,p_user_email,p_role,
      p_event,p_category,p_description,
      coalesce(p_details,'{}'::jsonb)
        - 'pin' - 'admin_pin' - 'pin_hash' - 'password'
        - 'token' - 'setup_token' - 'image_data' - 'proto',
      coalesce(p_device,''));
  exception when others then
    return;
  end;
end $$;

-- Verifica correo+PIN con el mismo bloqueo que pos_login
-- (5 intentos = 10 minutos). NO lanza excepción por PIN
-- incorrecto: devuelve {ok:false,error,user_id} para que el
-- incremento de intentos se guarde. user_id es interno para
-- registrar el intento; el RPC lo quita antes de responder.
-- Con PIN correcto limpia intentos/bloqueo, igual que entrar.
create or replace function public._pos_proto_pin_check(
  p_email text, p_pin text)
returns jsonb language plpgsql security definer
set search_path=public, extensions as $$
declare v_u public.staff_users; v_email text;
begin
  v_email:=lower(trim(coalesce(p_email,'')));
  select * into v_u from public.staff_users
   where email=v_email and active;
  if not found then
    return jsonb_build_object('ok',false,'user_id',null,
      'error','Correo no invitado o usuario desactivado.');
  end if;
  if v_u.pin_hash is null then
    return jsonb_build_object('ok',false,'user_id',v_u.id,
      'error','Primero crea tu PIN en “Primera vez aquí”.');
  end if;
  if v_u.locked_until is not null and v_u.locked_until>now() then
    return jsonb_build_object('ok',false,'user_id',v_u.id,
      'error','Demasiados intentos. Espera 10 minutos.');
  end if;
  if v_u.pin_hash <> crypt(coalesce(p_pin,''),v_u.pin_hash) then
    update public.staff_users set failed_attempts=failed_attempts+1,
      locked_until=case when failed_attempts+1>=5
        then now()+interval '10 minutes' else locked_until end
     where id=v_u.id returning * into v_u;
    return jsonb_build_object('ok',false,'user_id',v_u.id,
      'failed_attempts',v_u.failed_attempts,
      'error','PIN incorrecto.');
  end if;
  update public.staff_users set failed_attempts=0,locked_until=null
   where id=v_u.id;
  return jsonb_build_object('ok',true,'user_id',v_u.id);
end $$;

revoke all on function
  public._pos_proto_user_json(uuid,text),
  public._pos_proto_log(uuid,text,text,text,text,text,text,jsonb,text),
  public._pos_proto_pin_check(text,text)
  from public, anon, authenticated;

-- ------------------------------------------------------------
-- 3) pos_proto_auth_state(p_device text, p_token text)
-- Estado de acceso para arrancar el prototipo sin sesión
-- válida obligatoria. p_token puede venir vacío/nulo.
-- Devuelve:
-- {ok:true, needs_setup, bound_user|null, session_user|null,
--  setup_only, setup_expires_at, setup_finished,
--  authorization_required, business_email, whatsapp,
--  hours, holidays, pending_request_id, authorized_until}
-- bound_user/session_user:
-- {id,name,email,role,can_deliver,avatar,active,has_pin,
--  device_id,device_label,device_approved}
-- - needs_setup: aún no hay ningún usuario (crear súper admin).
-- - bound_user: usuario vinculado a p_device, si existe.
-- - session_user: usuario de p_token si la sesión sigue
--   válida Y es de este dispositivo; si no, null.
-- - setup_only/setup_expires_at: sesión de 2 minutos de
--   configuración inicial vigente. setup_finished: esa
--   sesión ya venció (debe volver a iniciar sesión).
-- - authorization_required: el usuario vinculado (o en
--   configuración) no es administrador/súper, está fuera de
--   horario y no tiene autorización aprobada vigente sin
--   usar. Con sesión normal ya abierta es false: el horario
--   se exige al entrar, no a media sesión (igual que hoy).
-- ------------------------------------------------------------
create or replace function public.pos_proto_auth_state(
  p_device text, p_token text)
returns jsonb language plpgsql security definer
set search_path=public, extensions as $$
declare
  v_st public.settings;
  v_sess public.sessions; v_has_sess boolean:=false;
  v_sess_user public.staff_users; v_has_sess_user boolean:=false;
  v_bound_id uuid; v_candidate public.staff_users;
  v_device text; v_needs_setup boolean;
  v_setup_only boolean:=false; v_setup_expires timestamptz;
  v_setup_finished boolean:=false;
  v_within boolean:=true; v_auth_required boolean:=false;
  v_pending_id uuid; v_authorized_until timestamptz;
  v_err text;
begin
  select * into v_st from public.settings where id=1;
  v_needs_setup:=not exists(select 1 from public.staff_users);
  v_device:=nullif(trim(coalesce(p_device,'')),'');

  -- Sesión guardada (si hay token): se lee la fila antes de
  -- validar para poder reportar setup vencido, porque
  -- _pos_session_user lanza excepción (y borra la sesión de
  -- configuración vencida).
  if nullif(trim(coalesce(p_token,'')),'') is not null then
    select * into v_sess from public.sessions
     where token_hash=public._pos_token_hash(p_token);
    v_has_sess:=found;
    if v_has_sess then
      if v_device is null then v_device:=v_sess.device_id; end if;
      if coalesce(v_sess.setup_only,false) then
        v_setup_expires:=v_sess.expires_at;
        v_setup_finished:=v_sess.expires_at<=now();
      end if;
      -- La sesión solo vale en su propio dispositivo.
      if v_sess.device_id=v_device then
        begin
          v_sess_user:=public._pos_session_user(p_token);
          v_has_sess_user:=true;
        exception when others then
          v_err:=SQLERRM;
          v_has_sess_user:=false;
          if v_err like '%configuración terminó%' then
            v_setup_finished:=true;
          end if;
        end;
      end if;
      v_setup_only:=v_has_sess_user
        and coalesce(v_sess.setup_only,false)
        and not v_setup_finished;
      if not v_setup_only and not v_setup_finished then
        v_setup_expires:=null;
      end if;
    end if;
  end if;

  -- Usuario vinculado a este dispositivo.
  if v_device is not null then
    select d.user_id into v_bound_id
      from public.devices d where d.id=v_device;
  end if;

  -- ¿Necesita autorización de administrador para entrar?
  if v_has_sess_user and not v_setup_only then
    v_auth_required:=false; -- ya entró; no se le saca a media sesión
    v_candidate:=v_sess_user;
  else
    if v_has_sess_user then
      v_candidate:=v_sess_user; -- en configuración inicial
    elsif v_bound_id is not null then
      select * into v_candidate
        from public.staff_users where id=v_bound_id;
    end if;
    if v_candidate.id is not null and coalesce(v_candidate.active,false)
       and v_candidate.role not in ('super_administrador','administrador')
    then
      begin
        v_within:=public._pos_within_hours(v_st.hours,v_st.holidays);
      exception when others then
        v_within:=true; -- sin helper de horarios no se bloquea
      end;
      if not v_within then
        select ar.expires_at into v_authorized_until
          from public.access_requests ar
         where ar.user_id=v_candidate.id
           and ar.device_id=v_device
           and ar.status='aprobada' and ar.used_at is null
           and ar.expires_at>now()
         order by ar.decided_at desc limit 1;
        v_auth_required:=v_authorized_until is null;
        if v_auth_required then
          select ar.id into v_pending_id
            from public.access_requests ar
           where ar.user_id=v_candidate.id
             and ar.device_id=v_device
             and ar.status='pendiente'
             and ar.requested_at>now()-interval '2 hours'
           order by ar.requested_at desc limit 1;
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok',true,
    'needs_setup',v_needs_setup,
    'bound_user',case when v_bound_id is null then null
      else public._pos_proto_user_json(v_bound_id,v_device) end,
    'session_user',case when not v_has_sess_user then null
      else public._pos_proto_user_json(v_sess_user.id,v_device) end,
    'setup_only',v_setup_only,
    'setup_expires_at',v_setup_expires,
    'setup_finished',v_setup_finished,
    'authorization_required',v_auth_required,
    'business_email',v_st.email,
    'whatsapp',v_st.whatsapp,
    'hours',coalesce(v_st.hours,'{}'::jsonb),
    'holidays',coalesce(v_st.holidays,'[]'::jsonb),
    'pending_request_id',v_pending_id,
    'authorized_until',v_authorized_until);
end $$;

-- ------------------------------------------------------------
-- 4) pos_proto_access_admin(p_action text, p_payload jsonb)
-- Acciones de acceso SIN sesión, verificadas con PIN en el
-- momento (mismo bloqueo por intentos que pos_login).
-- Errores: {ok:false,error:"..."}.
--
-- release_device_admin {email,pin,device_id}
--   email/pin son del administrador o súper administrador.
--   Libera el dispositivo device_id (borra su vínculo y sus
--   sesiones) para que otra persona lo vincule. Si ya estaba
--   libre responde ok con released:false. Un administrador
--   no libera el dispositivo de otro administrador/súper
--   (solo el súper, o el propio), igual que release_device.
--   -> {ok:true,released,released_user|null,message}
--
-- authorize_admin {email,pin,admin_email,admin_pin,
--                  device_id,device_label}
--   Verifica PIN del usuario y PIN del administrador/súper,
--   vincula y aprueba el dispositivo (el administrador está
--   presente poniendo su PIN), crea access_request aprobada
--   por 12 horas ya consumida por este ingreso (used_at,
--   igual que una aprobación que se usa al entrar) y hace
--   login. -> {ok:true,token,user,authorized_until,
--              authorized_by_name,request_id,device_approved}
--
-- cancel_request {email,pin,device_id,request_id}
--   El propio usuario cancela su solicitud pendiente (o
--   aprobada sin usar). El check de status solo permite
--   pendiente/aprobada/rechazada, así que queda 'rechazada'
--   con decided_by=el propio usuario.
--   -> {ok:true,request_id,status:'rechazada',message}
-- ------------------------------------------------------------
create or replace function public.pos_proto_access_admin(
  p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer
set search_path=public, extensions as $$
declare
  v_check jsonb; v_admin public.staff_users;
  v_user public.staff_users; v_target public.staff_users;
  v_dev public.devices; v_req public.access_requests;
  v_device text; v_label text; v_token text; v_err text;
  v_request_id uuid;
begin
  p_payload:=coalesce(p_payload,'{}'::jsonb);
  if jsonb_typeof(p_payload)<>'object' then
    return jsonb_build_object('ok',false,'error','Datos no válidos.');
  end if;
  v_device:=nullif(trim(coalesce(p_payload->>'device_id','')),'');

  -- ---------- liberar dispositivo con PIN de administrador ----------
  if p_action='release_device_admin' then
    if v_device is null or length(v_device)<8 then
      return jsonb_build_object('ok',false,
        'error','Dispositivo no válido.');
    end if;
    v_check:=public._pos_proto_pin_check(
      p_payload->>'email',p_payload->>'pin');
    if not coalesce((v_check->>'ok')::boolean,false) then
      select * into v_admin from public.staff_users
       where id=nullif(v_check->>'user_id','')::uuid;
      perform public._pos_proto_log(v_admin.id,
        coalesce(v_admin.name,''),
        lower(trim(coalesce(p_payload->>'email',''))),
        coalesce(v_admin.role,''),'intento_liberar_dispositivo',
        'acceso','Intento de liberar dispositivo rechazado: '
          ||coalesce(v_check->>'error',''),
        jsonb_build_object('device_id',v_device),v_device);
      return jsonb_build_object('ok',false,'error',v_check->>'error');
    end if;
    select * into v_admin from public.staff_users
     where id=(v_check->>'user_id')::uuid;
    if v_admin.role not in ('super_administrador','administrador') then
      perform public._pos_proto_log(v_admin.id,v_admin.name,
        v_admin.email,v_admin.role,'intento_liberar_dispositivo',
        'acceso','Intento de liberar dispositivo sin ser administrador',
        jsonb_build_object('device_id',v_device),v_device);
      return jsonb_build_object('ok',false,'error',
        'Solo un administrador o el súper administrador libera dispositivos.');
    end if;
    select * into v_dev from public.devices where id=v_device;
    if not found then
      return jsonb_build_object('ok',true,'released',false,
        'released_user',null,
        'message','Ese dispositivo ya estaba libre.');
    end if;
    select * into v_target from public.staff_users where id=v_dev.user_id;
    if v_target.role in ('super_administrador','administrador')
       and v_admin.role<>'super_administrador'
       and v_target.id<>v_admin.id then
      return jsonb_build_object('ok',false,'error',
        'Solo el súper administrador modifica administradores.');
    end if;
    delete from public.sessions where device_id=v_device;
    delete from public.devices where id=v_device;
    perform public._pos_proto_log(v_admin.id,v_admin.name,
      v_admin.email,v_admin.role,'dispositivo_liberado','usuarios',
      'Liberó el dispositivo de '||coalesce(v_target.name,'')
        ||' con PIN de administrador',
      jsonb_build_object('device_id',v_device,
        'usuario_afectado',v_target.name,
        'usuario_afectado_id',v_target.id),v_device);
    return jsonb_build_object('ok',true,'released',true,
      'released_user',jsonb_build_object('id',v_target.id,
        'name',v_target.name,'email',v_target.email,
        'role',v_target.role),
      'message','Dispositivo liberado. Ya se puede vincular a otro usuario.');

  -- ---------- autorizar acceso con PIN de administrador ----------
  elsif p_action='authorize_admin' then
    if v_device is null or length(v_device)<8 then
      return jsonb_build_object('ok',false,
        'error','Dispositivo no válido.');
    end if;
    v_label:=left(coalesce(p_payload->>'device_label',''),120);
    -- PIN del usuario.
    v_check:=public._pos_proto_pin_check(
      p_payload->>'email',p_payload->>'pin');
    if not coalesce((v_check->>'ok')::boolean,false) then
      select * into v_user from public.staff_users
       where id=nullif(v_check->>'user_id','')::uuid;
      perform public._pos_proto_log(v_user.id,coalesce(v_user.name,''),
        lower(trim(coalesce(p_payload->>'email',''))),
        coalesce(v_user.role,''),'intento_entrada','acceso',
        'Intento de acceso autorizado por administrador rechazado: '
          ||coalesce(v_check->>'error',''),'{}'::jsonb,v_device);
      return jsonb_build_object('ok',false,'error',v_check->>'error');
    end if;
    select * into v_user from public.staff_users
     where id=(v_check->>'user_id')::uuid;
    -- PIN del administrador.
    v_check:=public._pos_proto_pin_check(
      p_payload->>'admin_email',p_payload->>'admin_pin');
    if not coalesce((v_check->>'ok')::boolean,false) then
      select * into v_admin from public.staff_users
       where id=nullif(v_check->>'user_id','')::uuid;
      perform public._pos_proto_log(v_user.id,v_user.name,v_user.email,
        v_user.role,'intento_entrada','acceso',
        'Autorización de administrador rechazada: '
          ||coalesce(v_check->>'error',''),
        jsonb_build_object('admin_email',
          lower(trim(coalesce(p_payload->>'admin_email','')))),v_device);
      return jsonb_build_object('ok',false,'error',
        case when v_check->>'error'='PIN incorrecto.'
          then 'PIN del administrador incorrecto.'
          else v_check->>'error' end);
    end if;
    select * into v_admin from public.staff_users
     where id=(v_check->>'user_id')::uuid;
    if v_admin.role not in ('super_administrador','administrador') then
      perform public._pos_proto_log(v_user.id,v_user.name,v_user.email,
        v_user.role,'intento_entrada','acceso',
        'Autorización rechazada: quien autorizó no es administrador',
        jsonb_build_object('autorizado_por',v_admin.name),v_device);
      return jsonb_build_object('ok',false,'error',
        'Solo un administrador o el súper administrador autoriza el acceso.');
    end if;
    -- Vincular el dispositivo al usuario y aprobarlo: el
    -- administrador está presente poniendo su PIN.
    begin
      perform public._pos_bind_device(v_user.id,v_device,v_label,false);
    exception when others then
      v_err:=SQLERRM;
      perform public._pos_proto_log(v_user.id,v_user.name,v_user.email,
        v_user.role,'intento_entrada','acceso',
        'Acceso autorizado por administrador rechazado: '||v_err,
        jsonb_build_object('autorizado_por',v_admin.name),v_device);
      return jsonb_build_object('ok',false,'error',v_err);
    end;
    update public.devices set approved=true,
      label=case when trim(v_label)<>'' then v_label else label end,
      last_seen_at=now()
     where id=v_device;
    insert into public.access_requests(user_id,device_id,status,
        requested_at,decided_by,decided_at,expires_at,used_at)
    values(v_user.id,v_device,'aprobada',now(),v_admin.id,now(),
      now()+interval '12 hours',now())
    returning * into v_req;
    v_token:=public._pos_new_session(v_user.id,v_device);
    perform public._pos_proto_log(v_user.id,v_user.name,v_user.email,
      v_user.role,'entrada','acceso',
      'Entró autorizado por el administrador '||v_admin.name
        ||' (PIN de administrador)',
      jsonb_build_object('request_id',v_req.id,
        'autorizado_por',v_admin.name,
        'autorizado_por_id',v_admin.id,
        'authorized_until',v_req.expires_at),v_device);
    return jsonb_build_object('ok',true,'token',v_token,
      'user',public._pos_proto_user_json(v_user.id,v_device),
      'authorized_until',v_req.expires_at,
      'authorized_by_name',v_admin.name,
      'request_id',v_req.id,'device_approved',true,
      'message','Acceso autorizado por '||v_admin.name||'.');

  -- ---------- cancelar la propia solicitud ----------
  elsif p_action='cancel_request' then
    if v_device is null or length(v_device)<8 then
      return jsonb_build_object('ok',false,
        'error','Dispositivo no válido.');
    end if;
    if coalesce(p_payload->>'request_id','')
         !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      return jsonb_build_object('ok',false,
        'error','Solicitud no válida.');
    end if;
    v_request_id:=(p_payload->>'request_id')::uuid;
    v_check:=public._pos_proto_pin_check(
      p_payload->>'email',p_payload->>'pin');
    if not coalesce((v_check->>'ok')::boolean,false) then
      return jsonb_build_object('ok',false,'error',v_check->>'error');
    end if;
    select * into v_user from public.staff_users
     where id=(v_check->>'user_id')::uuid;
    update public.access_requests set status='rechazada',
      decided_by=v_user.id,decided_at=now(),expires_at=null
     where id=v_request_id and user_id=v_user.id
       and device_id=v_device and used_at is null
       and status in ('pendiente','aprobada')
    returning * into v_req;
    if not found then
      select * into v_req from public.access_requests
       where id=v_request_id and user_id=v_user.id
         and device_id=v_device;
      if found and v_req.status='rechazada' then
        return jsonb_build_object('ok',true,'request_id',v_req.id,
          'status','rechazada',
          'message','Esa solicitud ya estaba cancelada.');
      end if;
      if found and v_req.used_at is not null then
        return jsonb_build_object('ok',false,
          'error','Esa solicitud ya fue usada para entrar.');
      end if;
      return jsonb_build_object('ok',false,
        'error','Solicitud no encontrada.');
    end if;
    perform public._pos_proto_log(v_user.id,v_user.name,v_user.email,
      v_user.role,'solicitud_acceso_cancelada','acceso',
      'Canceló su solicitud de acceso fuera de horario',
      jsonb_build_object('request_id',v_req.id),v_device);
    return jsonb_build_object('ok',true,'request_id',v_req.id,
      'status','rechazada','message','Solicitud cancelada.');
  end if;

  return jsonb_build_object('ok',false,'error','Acción no válida.');
end $$;

-- ------------------------------------------------------------
-- 5) pos_proto_action(p_token text, p_action text,
--                     p_payload jsonb)
-- Acciones del prototipo con sesión válida. El dispositivo
-- de la sesión debe estar aprobado, salvo set_avatar (ya
-- existente en pos_action; aquí también se acepta para que
-- el prototipo no cambie de RPC). En sesión de configuración
-- inicial (2 minutos) solo set_avatar, igual que pos_action.
-- Errores: {ok:false,error:"..."} y la acción se revierte
-- completa (nada queda a medias). Si el payload trae
-- client_ref (uuid) se respeta la idempotencia del modo sin
-- internet con processed_actions, igual que pos_action.
-- Roles: admin = administrador o súper administrador;
-- gerencia+ = gerencia, administrador o súper administrador.
--
-- set_avatar            {avatar}                         (propio)
-- edit_order_items      {order_id,items:[{item_id,qty,note}]}
--                                                          gerencia+
-- add_product           {category,name,price}              admin
-- product_image         {name,image_data}                  admin
-- proto_settings        {proto:{...}}  merge settings.proto admin
-- expense_create_full   {concept,amount,method,category,
--                        inventory_id,qty}               gerencia+
-- shift_open_record     {opening_cash}                   gerencia+
-- shift_close           {shift_id?,closing_cash,note}    gerencia+
-- get_shifts            {}                               gerencia+
-- consumption_service   {consumption_id,service_type}      admin
-- delivery_tip_method   {order_id,method}  gerencia+/reparto
-- reject_pin            {user_id}                          admin
-- join_free_tables      {proto}              admin/gerencia
-- ------------------------------------------------------------
create or replace function public.pos_proto_action(
  p_token text, p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer
set search_path=public, extensions as $$
declare
  v_u public.staff_users; v_sess public.sessions;
  v_device text:=''; v_approved boolean:=false;
  v_is_admin boolean:=false; v_is_super boolean:=false;
  v_can_manage boolean:=false;
  v_ref uuid; v_result jsonb;
  v_log_event text; v_log_cat text:='sistema';
  v_log_desc text; v_log_details jsonb:='{}'::jsonb;
  v_o public.orders; v_order_id uuid; v_it jsonb;
  v_item public.order_items; v_qty int; v_delta int;
  v_seen uuid[]:='{}'; v_paid numeric;
  v_product public.products; v_name text; v_category text;
  v_price numeric; v_image text; v_proto jsonb; v_proto_out jsonb;
  v_concept text; v_amount numeric; v_method text;
  v_inventory_id uuid; v_qty_num numeric; v_inv public.inventory_items;
  v_expense public.expenses; v_shift public.pos_shifts;
  v_shift_id bigint; v_opening numeric; v_closing numeric;
  v_expected numeric; v_cash public.cash_openings;
  v_today_start timestamptz; v_tomorrow_start timestamptz;
  v_cash_payments numeric; v_cash_expenses numeric;
  v_is_test boolean:=false; v_already boolean:=false;
  v_consumption public.staff_consumptions; v_service text;
  v_target public.staff_users; v_err text;
begin
  begin
    v_u:=public._pos_session_user(p_token);
    select * into v_sess from public.sessions
     where token_hash=public._pos_token_hash(p_token);
    v_device:=coalesce(v_sess.device_id,'');
    select coalesce(d.approved,false) into v_approved
      from public.devices d
     where d.id=v_device and d.user_id=v_u.id;
    v_approved:=coalesce(v_approved,false);
    if coalesce(v_sess.setup_only,false) and p_action<>'set_avatar' then
      raise exception 'Estás en tus 2 minutos de configuración: solo puedes elegir tu avatar y datos iniciales.';
    end if;
    if p_action<>'set_avatar' and not v_approved then
      raise exception 'Tu primer acceso está pendiente de aprobación del administrador.';
    end if;
    v_is_super:=v_u.role='super_administrador';
    v_is_admin:=v_u.role in ('super_administrador','administrador');
    v_can_manage:=v_u.role in
      ('super_administrador','administrador','gerencia');
    p_payload:=coalesce(p_payload,'{}'::jsonb);
    if jsonb_typeof(p_payload)<>'object' then
      raise exception 'Datos no válidos.';
    end if;
    if coalesce(p_payload->>'client_ref','')<>'' then
      if (p_payload->>'client_ref')
           !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
        raise exception 'Referencia no válida.';
      end if;
      v_ref:=(p_payload->>'client_ref')::uuid;
      select result into v_result from public.processed_actions
       where client_ref=v_ref;
      if found then return v_result; end if; -- ya se hizo, no se repite
    end if;
    v_log_event:=left(coalesce(p_action,'accion'),60);
    v_log_desc:='Acción del prototipo: '||coalesce(p_action,'');

    -- ---------- avatar (ya existente en pos_action) ----------
    if p_action='set_avatar' then
      if coalesce(p_payload->>'avatar','') not in
          ('princesa','jinete','chef','patineta-nina','goku','patineta-nino') then
        raise exception 'Avatar no válido.';
      end if;
      update public.staff_users set avatar=p_payload->>'avatar'
       where id=v_u.id;
      v_result:=jsonb_build_object('ok',true,
        'avatar',p_payload->>'avatar','message','Avatar guardado 🦄');
      v_log_event:='avatar_elegido'; v_log_cat:='usuarios';
      v_log_desc:='Eligió su avatar ('||(p_payload->>'avatar')||')';
      v_log_details:=jsonb_build_object('avatar',p_payload->>'avatar');

    -- ---------- editar cantidades/notas de una comanda ----------
    elsif p_action='edit_order_items' then
      if not v_can_manage then
        raise exception 'Solo gerencia o administración edita los productos de una comanda.';
      end if;
      if coalesce(p_payload->>'order_id','')
           !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
        raise exception 'Pedido no válido.';
      end if;
      v_order_id:=(p_payload->>'order_id')::uuid;
      select * into v_o from public.orders
       where id=v_order_id for update;
      if not found then raise exception 'Pedido no encontrado.'; end if;
      if v_o.status in ('pagada','cancelada') then
        raise exception 'No se puede editar una comanda pagada o cancelada.';
      end if;
      if jsonb_typeof(p_payload->'items')<>'array'
         or jsonb_array_length(p_payload->'items')=0 then
        raise exception 'Manda los productos a editar.';
      end if;
      for v_it in select * from jsonb_array_elements(p_payload->'items') loop
        if coalesce(v_it->>'item_id','')
             !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
          raise exception 'Producto de la comanda no válido.';
        end if;
        if (v_it->>'item_id')::uuid = any(v_seen) then
          raise exception 'Un producto viene repetido en la edición.';
        end if;
        v_seen:=v_seen||(v_it->>'item_id')::uuid;
        if coalesce(v_it->>'qty','') !~ '^[0-9]+$' then
          raise exception 'Cantidad no válida.';
        end if;
        v_qty:=(v_it->>'qty')::int;
        if v_qty>999 then raise exception 'Cantidad no válida.'; end if;
        select * into v_item from public.order_items
         where id=(v_it->>'item_id')::uuid and order_id=v_order_id
         for update;
        if not found then
          raise exception 'Ese producto ya no está en la comanda.';
        end if;
        -- Cambiar la cantidad de un combo exige revisar sus
        -- componentes; la validación existente lo rechaza si
        -- las opciones ya no cuadran con la nueva cantidad.
        if v_qty>0 and v_qty<>v_item.qty then
          perform public._pos_validate_item_options(
            v_item.product_name,v_qty,v_item.options);
        end if;
        v_delta:=v_qty-v_item.qty;
        -- Si el inventario ya se descontó, se ajusta la
        -- diferencia según receta (qty 0 devuelve el stock).
        if coalesce(v_o.inventory_deducted,false) and v_delta<>0 then
          update public.inventory_items inv
             set stock=inv.stock - r.qty_per_unit*v_delta
            from public.recipes r
           where r.inventory_id=inv.id
             and r.product_name=v_item.product_name;
        end if;
        if v_qty=0 then
          delete from public.order_items where id=v_item.id;
        else
          update public.order_items set qty=v_qty,
            note=case when v_it ? 'note'
              then left(coalesce(v_it->>'note',''),500) else note end
           where id=v_item.id;
        end if;
      end loop;
      if not exists(select 1 from public.order_items
                     where order_id=v_order_id) then
        raise exception 'La comanda no puede quedar sin productos.';
      end if;
      perform public._pos_recalc_order(v_order_id);
      select * into v_o from public.orders where id=v_order_id;
      select coalesce(sum(amount),0) into v_paid
        from public.payments where order_id=v_order_id;
      if v_paid>v_o.total+0.005 then
        raise exception 'Ya se pagaron $% y el nuevo total es $%: no se puede bajar la comanda por debajo de lo pagado.',
          trim(to_char(v_paid,'FM999999990.00')),
          trim(to_char(v_o.total,'FM999999990.00'));
      end if;
      v_result:=jsonb_build_object('ok',true,'order_id',v_o.id,
        'folio',v_o.folio,'total',v_o.total,
        'reference_total',v_o.reference_total,'paid_total',v_paid,
        'remaining',round(greatest(v_o.total-v_paid,0),2),
        'items',coalesce((select jsonb_agg(to_jsonb(oi)
            order by oi.created_at)
          from public.order_items oi where oi.order_id=v_order_id),
          '[]'::jsonb),
        'message','Comanda actualizada.');
      v_log_event:='comanda_productos_editados'; v_log_cat:='pedidos';
      v_log_desc:='Editó cantidades/notas de una comanda · Pedido #'
        ||v_o.folio;
      v_log_details:=jsonb_build_object('folio',v_o.folio,
        'total',v_o.total,'paid_total',v_paid,
        'items',coalesce((select jsonb_agg(jsonb_build_object(
            'item_id',x->>'item_id','qty',x->>'qty'))
          from jsonb_array_elements(p_payload->'items') x),'[]'::jsonb));

    -- ---------- agregar producto al menú ----------
    elsif p_action='add_product' then
      if not v_is_admin then
        raise exception 'Solo el administrador o súper administrador agrega productos.';
      end if;
      v_name:=left(trim(coalesce(p_payload->>'name','')),120);
      v_category:=left(trim(coalesce(p_payload->>'category','')),120);
      if v_name='' then raise exception 'Escribe el nombre del producto.'; end if;
      if v_category='' then raise exception 'Escribe la categoría del producto.'; end if;
      if coalesce(p_payload->>'price','')
           !~ '^[0-9]+(\.[0-9]{1,2})?$' then
        raise exception 'Precio no válido.';
      end if;
      v_price:=round((p_payload->>'price')::numeric,2);
      if v_price>100000 then raise exception 'Precio no válido.'; end if;
      insert into public.products(name,category,price,description,
          sort,active,available,image_data)
      values(v_name,v_category,v_price,'',
        (select coalesce(max(sort),0)+1 from public.products),
        true,true,'')
      on conflict(name) do nothing
      returning * into v_product;
      if not found then
        raise exception 'Ya existe un producto con ese nombre.';
      end if;
      v_result:=jsonb_build_object('ok',true,
        'product',to_jsonb(v_product),
        'message','Producto agregado al menú.');
      v_log_event:='producto_agregado'; v_log_cat:='almacen';
      v_log_desc:='Agregó un producto al menú: '||v_name;
      v_log_details:=jsonb_build_object('name',v_name,
        'category',v_category,'price',v_price);

    -- ---------- imagen del producto ----------
    elsif p_action='product_image' then
      if not v_is_admin then
        raise exception 'Solo el administrador o súper administrador cambia imágenes de productos.';
      end if;
      v_name:=trim(coalesce(p_payload->>'name',''));
      if v_name='' then raise exception 'Producto no válido.'; end if;
      if not (p_payload ? 'image_data') then
        raise exception 'Manda la imagen del producto.';
      end if;
      v_image:=coalesce(p_payload->>'image_data','');
      if length(v_image)>2000000 then
        raise exception 'La imagen es demasiado grande. Usa una más ligera.';
      end if;
      update public.products set image_data=v_image
       where name=v_name returning * into v_product;
      if not found then raise exception 'Producto no encontrado.'; end if;
      v_result:=jsonb_build_object('ok',true,'name',v_product.name,
        'has_image',v_image<>'',
        'message',case when v_image=''
          then 'Imagen del producto quitada.'
          else 'Imagen del producto guardada.' end);
      v_log_event:='producto_imagen'; v_log_cat:='almacen';
      v_log_desc:='Cambió la imagen del producto: '||v_product.name;
      v_log_details:=jsonb_build_object('name',v_product.name,
        'has_image',v_image<>'','image_chars',length(v_image));

    -- ---------- ajustes del prototipo (merge) ----------
    elsif p_action='proto_settings' then
      if not v_is_admin then
        raise exception 'Solo el administrador o súper administrador cambia la configuración.';
      end if;
      v_proto:=p_payload->'proto';
      if v_proto is null or jsonb_typeof(v_proto)<>'object' then
        raise exception 'Configuración del prototipo no válida.';
      end if;
      update public.settings
         set proto=coalesce(proto,'{}'::jsonb)||v_proto,
             updated_at=now()
       where id=1 returning proto into v_proto_out;
      v_result:=jsonb_build_object('ok',true,'proto',v_proto_out,
        'message','Configuración guardada.');
      v_log_event:='configuracion_prototipo';
      v_log_cat:='configuracion';
      v_log_desc:='Editó la configuración del prototipo';
      v_log_details:=jsonb_build_object('campos',
        coalesce((select jsonb_agg(k) from jsonb_object_keys(v_proto) k),
          '[]'::jsonb));

    -- ---------- gasto completo (con compra de insumo) ----------
    elsif p_action='expense_create_full' then
      if not v_can_manage then
        raise exception 'Tu rol no registra gastos.';
      end if;
      v_concept:=left(trim(coalesce(p_payload->>'concept','')),200);
      if v_concept='' then raise exception 'Escribe el concepto del gasto.'; end if;
      if coalesce(p_payload->>'amount','')
           !~ '^[0-9]+(\.[0-9]{1,2})?$' then
        raise exception 'Monto del gasto no válido.';
      end if;
      v_amount:=round((p_payload->>'amount')::numeric,2);
      if v_amount>1000000 then
        raise exception 'Monto del gasto no válido.';
      end if;
      v_method:=coalesce(nullif(trim(coalesce(
        p_payload->>'method','')),''),'efectivo');
      if v_method not in ('efectivo','tarjeta','transferencia') then
        raise exception 'Método de pago del gasto no válido.';
      end if;
      v_category:=left(coalesce(nullif(trim(coalesce(
        p_payload->>'category','')),''),'gasto'),60);
      -- inventory_id es el nombre que ya usa purchase;
      -- también se acepta inventory_item_id (nombre columna).
      if coalesce(p_payload->>'inventory_id',
                  p_payload->>'inventory_item_id','')<>'' then
        if coalesce(p_payload->>'inventory_id',
                    p_payload->>'inventory_item_id','')
             !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
          raise exception 'Insumo no válido.';
        end if;
        v_inventory_id:=coalesce(p_payload->>'inventory_id',
          p_payload->>'inventory_item_id')::uuid;
      end if;
      if coalesce(p_payload->>'qty','')<>'' then
        if (p_payload->>'qty') !~ '^[0-9]+(\.[0-9]{1,3})?$' then
          raise exception 'Cantidad del insumo no válida.';
        end if;
        v_qty_num:=(p_payload->>'qty')::numeric;
        if v_qty_num<=0 or v_qty_num>100000 then
          raise exception 'Cantidad del insumo no válida.';
        end if;
      end if;
      if v_inventory_id is not null then
        select * into v_inv from public.inventory_items
         where id=v_inventory_id for update;
        if not found then raise exception 'Insumo no encontrado.'; end if;
        -- Con insumo y cantidad: suma stock y actualiza el
        -- costo unitario (monto/cantidad), como purchase.
        if v_qty_num is not null then
          update public.inventory_items set stock=stock+v_qty_num,
            cost=round(v_amount/v_qty_num,2)
           where id=v_inventory_id returning * into v_inv;
        end if;
      end if;
      -- Turno: el del payload si viene; si no, el turno
      -- abierto más reciente (si hay).
      if coalesce(p_payload->>'shift_id','')<>'' then
        if (p_payload->>'shift_id') !~ '^[0-9]+$' then
          raise exception 'Turno no válido.';
        end if;
        v_shift_id:=(p_payload->>'shift_id')::bigint;
        if not exists(select 1 from public.pos_shifts
                       where id=v_shift_id) then
          raise exception 'Turno no encontrado.';
        end if;
      else
        select id into v_shift_id from public.pos_shifts
         where closed_at is null
         order by opened_at desc,id desc limit 1;
      end if;
      insert into public.expenses(concept,category,amount,created_by,
          method,inventory_item_id,qty,shift_id)
      values(v_concept,v_category,v_amount,v_u.id,v_method,
        v_inventory_id,v_qty_num,v_shift_id)
      returning * into v_expense;
      v_result:=jsonb_build_object('ok',true,
        'expense',to_jsonb(v_expense),
        'inventory',case when v_inv.id is null then null
          else to_jsonb(v_inv) end,
        'message','Gasto registrado.');
      v_log_event:='gasto_registrado'; v_log_cat:='caja';
      v_log_desc:='Registró un gasto: '||v_concept||' $'
        ||trim(to_char(v_amount,'FM999999990.00'));
      v_log_details:=jsonb_build_object('concept',v_concept,
        'amount',v_amount,'method',v_method,'category',v_category,
        'inventory_id',v_inventory_id,'qty',v_qty_num,
        'shift_id',v_shift_id);

    -- ---------- registrar apertura de turno ----------
    elsif p_action='shift_open_record' then
      if not v_can_manage then
        raise exception 'Solo gerencia o administración abre turno/caja.';
      end if;
      if coalesce(p_payload->>'opening_cash','')
           !~ '^[0-9]+(\.[0-9]{1,2})?$' then
        raise exception 'Escribe con cuánto se inicia la caja (puede ser $0).';
      end if;
      v_opening:=round((p_payload->>'opening_cash')::numeric,2);
      perform pg_advisory_xact_lock(hashtext('las_crepinenas_pos_shift'));
      select * into v_shift from public.pos_shifts
       where closed_at is null
       order by opened_at desc,id desc limit 1;
      v_already:=found;
      if not v_already then
        insert into public.pos_shifts(user_id,user_name,opening_cash)
        values(v_u.id,v_u.name,v_opening)
        returning * into v_shift;
      end if;
      -- Sincroniza la apertura del día del sistema actual:
      -- sin cash_openings de hoy, pos_action bloquea operar
      -- a gerencia/administración. No pisa una ya existente.
      insert into public.cash_openings(business_date,opening_amount,
          opened_by)
      values((now() at time zone 'America/Mexico_City')::date,
        v_opening,v_u.id)
      on conflict(business_date) do nothing;
      select * into v_cash from public.cash_openings
       where business_date=(now() at time zone 'America/Mexico_City')::date;
      v_result:=jsonb_build_object('ok',true,
        'already_open',v_already,'shift',to_jsonb(v_shift),
        'cash_opening',jsonb_build_object(
          'business_date',v_cash.business_date,
          'opening_amount',v_cash.opening_amount,
          'opened_by',v_cash.opened_by,'opened_at',v_cash.opened_at),
        'message',case when v_already
          then 'Ya hay un turno abierto.'
          else 'Turno abierto con $'
            ||trim(to_char(v_opening,'FM999999990.00'))||'.' end);
      v_log_event:='turno_abierto'; v_log_cat:='caja';
      v_log_desc:=case when v_already
        then 'Consultó la apertura: ya había turno abierto'
        else 'Abrió turno/caja con $'
          ||trim(to_char(v_opening,'FM999999990.00')) end;
      v_log_details:=jsonb_build_object('shift_id',v_shift.id,
        'opening_cash',v_shift.opening_cash,'already_open',v_already);

    -- ---------- cerrar turno / corte ----------
    elsif p_action='shift_close' then
      if not v_can_manage then
        raise exception 'Solo gerencia o administración cierra turno/caja.';
      end if;
      if coalesce(p_payload->>'closing_cash','')
           !~ '^[0-9]+(\.[0-9]{1,2})?$' then
        raise exception 'Escribe cuánto efectivo quedó en caja.';
      end if;
      v_closing:=round((p_payload->>'closing_cash')::numeric,2);
      perform pg_advisory_xact_lock(hashtext('las_crepinenas_pos_shift'));
      if coalesce(p_payload->>'shift_id','')<>'' then
        if (p_payload->>'shift_id') !~ '^[0-9]+$' then
          raise exception 'Turno no válido.';
        end if;
        select * into v_shift from public.pos_shifts
         where id=(p_payload->>'shift_id')::bigint for update;
        if not found then raise exception 'Turno no encontrado.'; end if;
      else
        select * into v_shift from public.pos_shifts
         where closed_at is null
         order by opened_at desc,id desc limit 1 for update;
      end if;
      if v_shift.id is not null and v_shift.closed_at is not null then
        -- Reintento de un cierre ya hecho: no se pisa.
        v_result:=jsonb_build_object('ok',true,'already_closed',true,
          'shift',to_jsonb(v_shift),
          'expected_cash',v_shift.expected_cash,
          'closing_cash',v_shift.closing_cash,
          'difference',case when v_shift.closing_cash is null
              or v_shift.expected_cash is null then null
            else round(v_shift.closing_cash-v_shift.expected_cash,2) end,
          'message','Ese turno ya estaba cerrado.');
        v_log_event:='turno_cerrado'; v_log_cat:='caja';
        v_log_desc:='Consultó un turno ya cerrado';
        v_log_details:=jsonb_build_object('shift_id',v_shift.id,
          'already_closed',true);
      else
        -- Esperado = apertura de hoy + pagos en efectivo de
        -- hoy - gastos en efectivo de hoy (día local). En
        -- modo prueba solo cuentan los datos de prueba; en
        -- operación real, solo los reales.
        v_is_test:=coalesce((select (to_jsonb(s)->>'test_mode')::boolean
                                from public.settings s where id=1),false);
        v_today_start:=date_trunc('day',
          now() at time zone 'America/Mexico_City')
          at time zone 'America/Mexico_City';
        v_tomorrow_start:=v_today_start+interval '1 day';
        select * into v_cash from public.cash_openings
         where business_date=(now() at time zone 'America/Mexico_City')::date;
        v_opening:=coalesce(v_cash.opening_amount,
          v_shift.opening_cash,0);
        select coalesce(sum(pay.amount),0) into v_cash_payments
          from public.payments pay
          join public.orders o on o.id=pay.order_id
         where pay.method='efectivo'
           and pay.created_at>=v_today_start
           and pay.created_at<v_tomorrow_start
           and coalesce(o.is_test,false)=v_is_test;
        select coalesce(sum(e.amount),0) into v_cash_expenses
          from public.expenses e
         where e.method='efectivo'
           and e.created_at>=v_today_start
           and e.created_at<v_tomorrow_start
           and coalesce(e.is_test,false)=v_is_test;
        v_expected:=round(v_opening+v_cash_payments-v_cash_expenses,2);
        if v_shift.id is null then
          -- Cierre sin turno abierto registrado: se guarda
          -- el corte igual, con la apertura de hoy.
          insert into public.pos_shifts(user_id,user_name,opening_cash,
              closing_cash,expected_cash,note,opened_at,closed_at)
          values(v_u.id,v_u.name,v_opening,v_closing,v_expected,
            left(coalesce(p_payload->>'note',''),500),
            coalesce(v_cash.opened_at,now()),now())
          returning * into v_shift;
        else
          update public.pos_shifts set closing_cash=v_closing,
            expected_cash=v_expected,
            note=case when nullif(trim(coalesce(
                  p_payload->>'note','')),'') is not null
              then left(trim(p_payload->>'note'),500) else note end,
            closed_at=now()
           where id=v_shift.id returning * into v_shift;
        end if;
        -- Liga al turno los gastos de su ventana sin turno.
        update public.expenses set shift_id=v_shift.id
         where shift_id is null
           and created_at>=v_shift.opened_at
           and created_at<=v_shift.closed_at
           and coalesce(is_test,false)=coalesce(v_shift.is_test,false);
        v_result:=jsonb_build_object('ok',true,'already_closed',false,
          'shift',to_jsonb(v_shift),
          'opening_cash',v_opening,
          'cash_payments_today',round(v_cash_payments,2),
          'cash_expenses_today',round(v_cash_expenses,2),
          'expected_cash',v_expected,'closing_cash',v_closing,
          'difference',round(v_closing-v_expected,2),
          'closed_by_name',v_u.name,
          'message','Turno cerrado. Esperado $'
            ||trim(to_char(v_expected,'FM999999990.00'))
            ||', contado $'
            ||trim(to_char(v_closing,'FM999999990.00'))||'.');
        v_log_event:='turno_cerrado'; v_log_cat:='caja';
        v_log_desc:='Cerró turno/caja: esperado $'
          ||trim(to_char(v_expected,'FM999999990.00'))
          ||', contado $'
          ||trim(to_char(v_closing,'FM999999990.00'));
        v_log_details:=jsonb_build_object('shift_id',v_shift.id,
          'opening_cash',v_opening,
          'cash_payments_today',round(v_cash_payments,2),
          'cash_expenses_today',round(v_cash_expenses,2),
          'expected_cash',v_expected,'closing_cash',v_closing,
          'difference',round(v_closing-v_expected,2));
      end if;

    -- ---------- últimos turnos ----------
    elsif p_action='get_shifts' then
      if not v_can_manage then
        raise exception 'Solo gerencia o administración ve los turnos/cortes.';
      end if;
      v_result:=jsonb_build_object('ok',true,
        'shifts',coalesce((select jsonb_agg(x order by x.opened_at desc,
              x.id desc)
          from (select s.*,
                  case when s.closing_cash is null
                        or s.expected_cash is null then null
                    else round(s.closing_cash-s.expected_cash,2)
                  end as difference
                  from public.pos_shifts s
                 order by s.opened_at desc,s.id desc limit 20) x),
          '[]'::jsonb));
      v_log_event:=null; -- lectura: no se registra

    -- ---------- tipo de servicio del consumo ----------
    elsif p_action='consumption_service' then
      if not v_is_admin then
        raise exception 'Solo el administrador o súper administrador cambia el consumo del equipo.';
      end if;
      if coalesce(p_payload->>'consumption_id','')
           !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
        raise exception 'Consumo no válido.';
      end if;
      v_service:=coalesce(p_payload->>'service_type','');
      if v_service not in ('comer_aqui','para_llevar','a_domicilio') then
        raise exception 'Tipo de servicio no válido.';
      end if;
      -- Solo la fila del consumo: la comanda ligada no se
      -- pasa a domicilio (exigiría nombre/teléfono/dirección).
      update public.staff_consumptions set service_type=v_service
       where id=(p_payload->>'consumption_id')::uuid
      returning * into v_consumption;
      if not found then raise exception 'Consumo no encontrado.'; end if;
      v_result:=jsonb_build_object('ok',true,
        'consumption_id',v_consumption.id,
        'service_type',v_consumption.service_type,
        'status',v_consumption.status,
        'order_id',v_consumption.order_id,
        'message','Tipo de servicio del consumo guardado.');
      v_log_event:='consumo_equipo_servicio'; v_log_cat:='pedidos';
      v_log_desc:='Cambió el tipo de servicio de un consumo del equipo a '
        ||v_service;
      v_log_details:=jsonb_build_object(
        'consumption_id',v_consumption.id,'service_type',v_service);

    -- ---------- método de la propina del repartidor ----------
    elsif p_action='delivery_tip_method' then
      if coalesce(p_payload->>'order_id','')
           !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
        raise exception 'Pedido no válido.';
      end if;
      v_order_id:=(p_payload->>'order_id')::uuid;
      v_method:=nullif(trim(coalesce(p_payload->>'method','')),'');
      if v_method is not null
         and v_method not in ('efectivo','tarjeta','transferencia') then
        raise exception 'Método de la propina no válido.';
      end if;
      select * into v_o from public.orders
       where id=v_order_id for update;
      if not found then raise exception 'Pedido no encontrado.'; end if;
      if v_o.order_type<>'a_domicilio' then
        raise exception 'La propina del repartidor solo aplica a pedidos a domicilio.';
      end if;
      if not (v_can_manage or coalesce(v_u.can_deliver,false)
              or v_o.created_by=v_u.id or v_o.charged_by=v_u.id
              or v_o.delivery_assigned_to=v_u.id
              or v_o.delivery_delivered_by=v_u.id
              or v_o.delivery_tip_by=v_u.id) then
        raise exception 'Tu rol no registra la propina del repartidor.';
      end if;
      update public.orders set delivery_tip_method=v_method,
        updated_at=now()
       where id=v_order_id returning * into v_o;
      v_result:=jsonb_build_object('ok',true,'order_id',v_o.id,
        'folio',v_o.folio,'delivery_tip',v_o.delivery_tip,
        'delivery_tip_method',v_o.delivery_tip_method,
        'message','Método de la propina del repartidor guardado.');
      v_log_event:='propina_repartidor_metodo'; v_log_cat:='reparto';
      v_log_desc:='Registró el método de la propina del repartidor ('
        ||coalesce(v_method,'sin método')||') · Pedido #'||v_o.folio;
      v_log_details:=jsonb_build_object('folio',v_o.folio,
        'method',v_method,'delivery_tip',v_o.delivery_tip);

    -- ---------- rechazar PIN registrado ----------
    elsif p_action='reject_pin' then
      if not v_is_admin then
        raise exception 'Solo el administrador o súper administrador rechaza PINes.';
      end if;
      if coalesce(p_payload->>'user_id','')
           !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
        raise exception 'Usuario no válido.';
      end if;
      select * into v_target from public.staff_users
       where id=(p_payload->>'user_id')::uuid for update;
      if not found then raise exception 'Usuario no encontrado.'; end if;
      if v_target.role in ('super_administrador','administrador')
         and not v_is_super and v_target.id<>v_u.id then
        raise exception 'Solo el súper administrador modifica administradores.';
      end if;
      delete from public.sessions where user_id=v_target.id;
      update public.staff_users set pin_hash=null,
        failed_attempts=0,locked_until=null
       where id=v_target.id;
      delete from public.devices where user_id=v_target.id;
      -- Sin PIN ni dispositivo, sus solicitudes fuera de
      -- horario pendientes/aprobadas sin usar ya no sirven.
      update public.access_requests set status='rechazada',
        decided_by=v_u.id,decided_at=now(),expires_at=null
       where user_id=v_target.id and used_at is null
         and status in ('pendiente','aprobada');
      v_result:=jsonb_build_object('ok',true,'user_id',v_target.id,
        'message','PIN rechazado: se cerraron sus sesiones y se liberó su dispositivo. Debe crear un PIN nuevo.');
      v_log_event:='pin_rechazado'; v_log_cat:='usuarios';
      v_log_desc:='Rechazó el PIN de '||v_target.name
        ||' (sesiones cerradas y dispositivo liberado)';
      v_log_details:=jsonb_build_object('user_id',v_target.id,
        'usuario_afectado',v_target.name);

    -- ---------- mesas libres juntadas ----------
    elsif p_action='join_free_tables' then
      if not v_can_manage then
        raise exception 'Solo gerencia o administración junta mesas.';
      end if;
      v_proto:=p_payload->'proto';
      if v_proto is null then
        raise exception 'Datos de mesas no válidos.';
      end if;
      -- Acepta {proto:{joinFreeTables:[...]}} (merge) o
      -- {proto:[...]} (se guarda como joinFreeTables).
      if jsonb_typeof(v_proto)='array' then
        v_proto:=jsonb_build_object('joinFreeTables',v_proto);
      elsif jsonb_typeof(v_proto)<>'object' then
        raise exception 'Datos de mesas no válidos.';
      end if;
      update public.settings
         set proto=coalesce(proto,'{}'::jsonb)||v_proto,
             updated_at=now()
       where id=1 returning proto into v_proto_out;
      v_result:=jsonb_build_object('ok',true,'proto',v_proto_out,
        'message','Mesas juntadas guardadas.');
      v_log_event:='mesas_libres_juntadas'; v_log_cat:='mesas';
      v_log_desc:='Actualizó las mesas libres juntadas';
      v_log_details:=jsonb_build_object('campos',
        coalesce((select jsonb_agg(k) from jsonb_object_keys(v_proto) k),
          '[]'::jsonb),
        'join_free_tables_count',
        case when jsonb_typeof(v_proto->'joinFreeTables')='array'
          then jsonb_array_length(v_proto->'joinFreeTables') end);

    else
      raise exception 'Acción no válida.';
    end if;

    if v_ref is not null and p_action<>'get_shifts' then
      insert into public.processed_actions(client_ref,action,result)
      values(v_ref,p_action,v_result)
      on conflict(client_ref) do nothing;
    end if;
  exception when others then
    -- La acción se revirtió completa; el rechazo sí se registra.
    v_err:=SQLERRM;
    perform public._pos_proto_log(v_u.id,coalesce(v_u.name,''),
      coalesce(v_u.email,''),coalesce(v_u.role,''),
      'accion_rechazada','sistema',
      'Acción rechazada ('||coalesce(p_action,'')||'): '||v_err,
      jsonb_build_object('accion',p_action),v_device);
    return jsonb_build_object('ok',false,'error',v_err);
  end;

  if v_log_event is not null then
    perform public._pos_proto_log(v_u.id,v_u.name,v_u.email,v_u.role,
      v_log_event,v_log_cat,v_log_desc,v_log_details,v_device);
  end if;
  return v_result;
end $$;

-- ------------------------------------------------------------
-- 6) Permisos: solo los 3 RPC del prototipo quedan expuestos
-- ------------------------------------------------------------
revoke all on function
  public.pos_proto_auth_state(text,text),
  public.pos_proto_access_admin(text,jsonb),
  public.pos_proto_action(text,text,jsonb)
  from public;
grant execute on function
  public.pos_proto_auth_state(text,text),
  public.pos_proto_access_admin(text,jsonb),
  public.pos_proto_action(text,text,jsonb)
  to anon, authenticated;
revoke all on function
  public._pos_proto_user_json(uuid,text),
  public._pos_proto_log(uuid,text,text,text,text,text,text,jsonb,text),
  public._pos_proto_pin_check(text,text)
  from public, anon, authenticated;
revoke all on public.pos_shifts from anon, authenticated;

-- ------------------------------------------------------------
-- 7) Autocomprobación (no inserta ni cambia datos)
-- ------------------------------------------------------------
do $$
declare v_missing text;
begin
  select string_agg(x,', ') into v_missing from (
    select 'products.image_data' as x where not exists(
      select 1 from information_schema.columns
       where table_schema='public' and table_name='products'
         and column_name='image_data')
    union all select 'settings.proto' where not exists(
      select 1 from information_schema.columns
       where table_schema='public' and table_name='settings'
         and column_name='proto')
    union all select 'expenses.method/inventory_item_id/qty/shift_id'
      where (select count(*) from information_schema.columns
              where table_schema='public' and table_name='expenses'
                and column_name in
                  ('method','inventory_item_id','qty','shift_id'))<>4
    union all select 'staff_consumptions.service_type' where not exists(
      select 1 from information_schema.columns
       where table_schema='public'
         and table_name='staff_consumptions'
         and column_name='service_type')
    union all select 'orders.delivery_tip_method' where not exists(
      select 1 from information_schema.columns
       where table_schema='public' and table_name='orders'
         and column_name='delivery_tip_method')
    union all select 'pos_shifts' where
      to_regclass('public.pos_shifts') is null
    union all select 'pos_proto_auth_state(text,text)' where
      to_regprocedure('public.pos_proto_auth_state(text,text)') is null
    union all select 'pos_proto_access_admin(text,jsonb)' where
      to_regprocedure('public.pos_proto_access_admin(text,jsonb)') is null
    union all select 'pos_proto_action(text,text,jsonb)' where
      to_regprocedure('public.pos_proto_action(text,text,jsonb)') is null
  ) m;
  if v_missing is not null then
    raise exception 'Migración prototipo incompleta, falta: %',v_missing;
  end if;
end $$;
