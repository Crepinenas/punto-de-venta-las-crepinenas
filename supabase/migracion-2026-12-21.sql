-- ============================================================
-- Migración 2026-12-21: propina del repartidor, modo prueba del
-- súper administrador y avatares unicornio seleccionables.
-- Idempotente y segura sobre la base ya publicada: solo agrega
-- columnas con default, triggers y reemplaza pos_get_state /
-- pos_action conservando toda la lógica anterior en
-- _pos_action_impl. No borra datos reales.
-- ============================================================
alter table public.settings add column if not exists test_mode boolean;
alter table public.settings add column if not exists test_snapshot jsonb;
update public.settings set test_mode=coalesce(test_mode,false) where id=1;
alter table public.settings alter column test_mode set default false;
alter table public.settings alter column test_mode set not null;

alter table public.staff_users add column if not exists avatar text;
update public.staff_users set avatar='' where avatar is null
  or avatar not in ('princesa','jinete','chef','patineta-nina','goku','patineta-nino');
alter table public.staff_users alter column avatar set default '';
alter table public.staff_users alter column avatar set not null;
alter table public.staff_users drop constraint if exists staff_users_avatar_check;
alter table public.staff_users add constraint staff_users_avatar_check
  check(avatar in ('','princesa','jinete','chef','patineta-nina','goku','patineta-nino'));

alter table public.orders add column if not exists is_test boolean;
alter table public.orders add column if not exists delivery_tip numeric(10,2);
alter table public.orders add column if not exists delivery_tip_by uuid
  references public.staff_users(id) on delete set null;
alter table public.orders add column if not exists delivery_tip_at timestamptz;
update public.orders set is_test=coalesce(is_test,false),
  delivery_tip=case when delivery_tip>=0 then delivery_tip else 0 end;
alter table public.orders alter column is_test set default false;
alter table public.orders alter column is_test set not null;
alter table public.orders alter column delivery_tip set default 0;
alter table public.orders alter column delivery_tip set not null;
alter table public.orders drop constraint if exists orders_delivery_tip_check;
alter table public.orders add constraint orders_delivery_tip_check
  check(delivery_tip>=0 and delivery_tip<=10000);

alter table public.expenses add column if not exists is_test boolean;
alter table public.staff_consumptions add column if not exists is_test boolean;
alter table public.cash_openings add column if not exists is_test boolean;
update public.expenses set is_test=coalesce(is_test,false);
update public.staff_consumptions set is_test=coalesce(is_test,false);
update public.cash_openings set is_test=coalesce(is_test,false);
alter table public.expenses alter column is_test set default false;
alter table public.expenses alter column is_test set not null;
alter table public.staff_consumptions alter column is_test set default false;
alter table public.staff_consumptions alter column is_test set not null;
alter table public.cash_openings alter column is_test set default false;
alter table public.cash_openings alter column is_test set not null;

-- Todo lo que se cree con el modo prueba activado nace marcado
-- is_test, sin importar qué acción lo creó. Finanzas lo excluye y
-- al desactivar el modo prueba se borra.
create or replace function public._pos_mark_test() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  new.is_test:=coalesce((select test_mode from public.settings where id=1),false);
  return new;
end $$;
drop trigger if exists orders_mark_test on public.orders;
create trigger orders_mark_test before insert on public.orders
  for each row execute function public._pos_mark_test();
drop trigger if exists expenses_mark_test on public.expenses;
create trigger expenses_mark_test before insert on public.expenses
  for each row execute function public._pos_mark_test();
drop trigger if exists consumptions_mark_test on public.staff_consumptions;
create trigger consumptions_mark_test before insert on public.staff_consumptions
  for each row execute function public._pos_mark_test();
drop trigger if exists cash_openings_mark_test on public.cash_openings;
create trigger cash_openings_mark_test before insert on public.cash_openings
  for each row execute function public._pos_mark_test();
revoke all on function public._pos_mark_test() from public, anon, authenticated;

-- Modo prueba: solo súper administrador. Al activar guarda una foto
-- de almacén, recetas, precios/agotados y número de mesas. Al
-- desactivar borra lo de prueba (pedidos, gastos, consumos,
-- aperturas) y restaura la foto: almacén, agotados y mesas vuelven
-- a como estaban y el registro sigue normal.
create or replace function public._pos_test_mode_set(p_user public.staff_users, p_enabled boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare st public.settings; snap jsonb; item jsonb;
begin
  if p_user.role<>'super_administrador' then
    raise exception 'Solo el súper administrador activa el modo prueba.';
  end if;
  perform pg_advisory_xact_lock(hashtext('las_crepinenas_test_mode'));
  select * into st from public.settings where id=1 for update;
  if p_enabled and not st.test_mode then
    snap:=jsonb_build_object(
      'inventory',coalesce((select jsonb_agg(to_jsonb(i)) from public.inventory_items i),'[]'::jsonb),
      'recipes',coalesce((select jsonb_agg(to_jsonb(r)) from public.recipes r),'[]'::jsonb),
      'products',coalesce((select jsonb_agg(jsonb_build_object(
          'name',pr.name,'price',pr.price,'available',pr.available,'active',pr.active))
        from public.products pr),'[]'::jsonb),
      'table_count',st.table_count);
    update public.settings set test_mode=true,test_snapshot=snap,updated_at=now() where id=1;
    return jsonb_build_object('ok',true,'test_mode',true,
      'message','Modo prueba activado: lo que se haga no suma a finanzas.');
  elsif not p_enabled and st.test_mode then
    delete from public.orders where is_test;
    delete from public.expenses where is_test;
    delete from public.staff_consumptions where is_test;
    delete from public.cash_openings where is_test;
    snap:=st.test_snapshot;
    if snap is not null then
      delete from public.recipes;
      delete from public.inventory_items;
      for item in select * from jsonb_array_elements(coalesce(snap->'inventory','[]'::jsonb)) loop
        insert into public.inventory_items(id,name,unit,stock,min_stock,cost,created_at)
        values((item->>'id')::uuid,item->>'name',coalesce(item->>'unit','pz'),
          coalesce((item->>'stock')::numeric,0),coalesce((item->>'min_stock')::numeric,0),
          coalesce((item->>'cost')::numeric,0),
          coalesce((item->>'created_at')::timestamptz,now()))
        on conflict(id) do nothing;
      end loop;
      for item in select * from jsonb_array_elements(coalesce(snap->'recipes','[]'::jsonb)) loop
        insert into public.recipes(product_name,inventory_id,qty_per_unit)
        values(item->>'product_name',(item->>'inventory_id')::uuid,
          (item->>'qty_per_unit')::numeric)
        on conflict(product_name,inventory_id) do nothing;
      end loop;
      for item in select * from jsonb_array_elements(coalesce(snap->'products','[]'::jsonb)) loop
        update public.products set price=(item->>'price')::numeric,
          available=(item->>'available')::boolean,
          active=(item->>'active')::boolean
         where name=item->>'name';
      end loop;
      update public.settings set
        table_count=coalesce((snap->>'table_count')::int,table_count)
       where id=1;
    end if;
    update public.settings set test_mode=false,test_snapshot=null,updated_at=now() where id=1;
    return jsonb_build_object('ok',true,'test_mode',false,
      'message','Modo prueba desactivado: se borró lo de prueba y el registro vuelve a normal.');
  end if;
  return jsonb_build_object('ok',true,'test_mode',st.test_mode,
    'message',case when st.test_mode then 'El modo prueba ya estaba activado.'
                   else 'El modo prueba ya estaba desactivado.' end);
end $$;
revoke all on function public._pos_test_mode_set(public.staff_users,boolean)
  from public, anon, authenticated;

create or replace function public.pos_get_state(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare u public.staff_users; is_admin boolean; can_manage boolean;
begin
  u:=public._pos_session_user(p_token);
  is_admin:=u.role in ('super_administrador','administrador');
  can_manage:=u.role in ('super_administrador','administrador','gerencia');
  -- Permisos por rol también en los datos que salen del servidor:
  --  servicio: solo sus propias comandas activas (espera/aceptado/
  --    preparación/lista) y terminadas (cobrar/pagada/cancelada), para
  --    Venta, Mesas (solo ocupación, sin detalle ajeno), Comanda activa
--    y Comandas terminadas; sin datos de otros
  --    trabajadores, finanzas, almacén ni usuarios.
  --  gerencia: pedidos, cobros, historial y gastos de hoy (corte del día);
  --    sin finanzas completas, almacén, recetas ni datos de usuarios.
  --  administrador / súper administrador: todo.
  return jsonb_build_object(
   'me',jsonb_build_object('id',u.id,'name',u.name,'email',u.email,'role',u.role,'can_deliver',u.can_deliver,'avatar',coalesce(u.avatar,'')),
   'cash_opening',case when can_manage then (
      select jsonb_build_object('business_date',co.business_date,
        'opening_amount',co.opening_amount,'opened_by',co.opened_by,
        'opened_by_name',(select name from public.staff_users where id=co.opened_by),
        'opened_at',co.opened_at)
        from public.cash_openings co
       where co.business_date=(now() at time zone 'America/Mexico_City')::date)
     else null end,
   'settings',(select case when is_admin then to_jsonb(s)-'test_snapshot' else to_jsonb(s)-'qr_token'-'test_snapshot' end from public.settings s where id=1),
   'products',coalesce((select jsonb_agg(to_jsonb(p) order by p.sort) from public.products p where p.active),'[]'::jsonb),
   'orders',coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select o.*, coalesce((select jsonb_agg(to_jsonb(oi) order by oi.created_at) from public.order_items oi where oi.order_id=o.id),'[]'::jsonb) items,
             coalesce((select jsonb_agg(to_jsonb(pay) order by pay.created_at) from public.payments pay where pay.order_id=o.id),'[]'::jsonb) payments,
             (select name from public.staff_users where id=o.created_by) created_by_name,
             (select name from public.staff_users where id=o.charged_by) charged_by_name,
             (select name from public.staff_users where id=o.staff_user_id) staff_name,
             (select name from public.staff_users where id=o.delivery_assigned_to) delivery_assigned_name,
             (select name from public.staff_users where id=o.delivery_delivered_by) delivery_delivered_by_name,
             (select name from public.staff_users where id=o.delivery_payment_set_by) delivery_payment_set_by_name,
             (select name from public.staff_users where id=o.delivery_tip_by) delivery_tip_by_name
        from public.orders o
       where case
               when u.role='servicio' then (o.created_by=u.id
                    and o.status in ('espera','aceptado','preparacion','lista','cobrar','pagada','cancelada'))
                    or (u.can_deliver and o.order_type='a_domicilio'
                        and o.status<>'cancelada')
               else true end
       order by o.created_at desc limit 600) x),'[]'::jsonb),
   'occupied_tables',coalesce((select jsonb_agg(distinct t) from (
      select o.table_no as t from public.orders o
       where o.table_no is not null and o.status not in ('pagada','cancelada')
      union
      select unnest(o.joined_table_nos) from public.orders o
       where o.status not in ('pagada','cancelada')) occ),'[]'::jsonb),
   'users',case when is_admin then coalesce((select jsonb_agg(jsonb_build_object(
        'id',su.id,'name',su.name,'email',su.email,'role',su.role,'active',su.active,'can_deliver',su.can_deliver,'avatar',coalesce(su.avatar,''),
        'has_pin',su.pin_hash is not null,
        'device_id',(select id from public.devices where user_id=su.id),
        'device_approved',(select approved from public.devices where user_id=su.id),
        'device_label',(select label from public.devices where user_id=su.id)) order by su.created_at)
      from public.staff_users su),'[]'::jsonb)
     when u.role='gerencia' then coalesce((select jsonb_agg(jsonb_build_object('id',su.id,'name',su.name,'role',su.role,'can_deliver',su.can_deliver,'avatar',coalesce(su.avatar,''))) from public.staff_users su where su.active),'[]'::jsonb)
     else jsonb_build_array(jsonb_build_object('id',u.id,'name',u.name,'role',u.role,'can_deliver',u.can_deliver,'avatar',coalesce(u.avatar,''))) end,
   'inventory',case when is_admin then coalesce((select jsonb_agg(to_jsonb(i) order by i.name) from public.inventory_items i),'[]'::jsonb) else '[]'::jsonb end,
   'recipes',case when is_admin then coalesce((select jsonb_agg(to_jsonb(r)) from public.recipes r),'[]'::jsonb) else '[]'::jsonb end,
   'expenses',case
     when is_admin then coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from (select * from public.expenses order by created_at desc limit 600) e),'[]'::jsonb)
     when u.role='gerencia' then coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e
        where e.created_at >= date_trunc('day', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City'),'[]'::jsonb)
     else '[]'::jsonb end,
   'terminal_payments',case when can_manage then coalesce((select jsonb_agg(to_jsonb(tp) order by tp.created_at desc)
      from public.terminal_payments tp
      where tp.status in ('preparando','creada','en_terminal','requiere_revision')
         or tp.created_at>now()-interval '7 days'),'[]'::jsonb) else '[]'::jsonb end,
   'consumptions',coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select c.*, (select name from public.staff_users where id=c.worker_id) worker_name,
             (select name from public.staff_users where id=c.created_by) created_by_name
        from public.staff_consumptions c
       where is_admin or c.worker_id=u.id order by c.created_at desc limit 200) x),'[]'::jsonb)
  );
end $$;

-- Tiempo estimado según pedidos activos adelante (espera + aceptado + preparación).
-- 0 atrás = base (18); 1 = +2; 2-3 = +5; 4-5 = +8; 6-7 = +11; +3 cada dos.

-- pos_action: misma envoltura idempotente de antes, más avatar,
-- modo prueba y propina del repartidor. La propina se valida antes
-- (no se registra dos veces; el efectivo debe cubrir saldo +
-- propina) y se guarda a nombre del repartidor tras el cobro o la
-- confirmación de entrega de _pos_action_impl.
create or replace function public.pos_action(p_token text,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare u public.staff_users; v_ref uuid; v_result jsonb;
  v_tip numeric; o public.orders; v_remaining numeric; v_received numeric;
begin
  u:=public._pos_session_user(p_token);
  p_payload:=coalesce(p_payload,'{}'::jsonb);
  v_ref:=nullif(p_payload->>'client_ref','')::uuid;
  if v_ref is not null then
    select result into v_result from public.processed_actions where client_ref=v_ref;
    if found then return v_result; end if;
  end if;
  if p_action='set_avatar' then
    if coalesce(p_payload->>'avatar','') not in
        ('princesa','jinete','chef','patineta-nina','goku','patineta-nino') then
      raise exception 'Avatar no válido.';
    end if;
    update public.staff_users set avatar=p_payload->>'avatar' where id=u.id;
    v_result:=jsonb_build_object('ok',true,'avatar',p_payload->>'avatar',
      'message','Avatar guardado 🦄');
  elsif p_action='test_mode_set' then
    v_result:=public._pos_test_mode_set(u,coalesce((p_payload->>'enabled')::boolean,false));
  else
    v_tip:=0;
    if p_action in ('delivery_collect_done','delivery_done')
        and coalesce(p_payload->>'delivery_tip','')<>'' then
      if (p_payload->>'delivery_tip') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
        raise exception 'Propina del repartidor no válida.';
      end if;
      v_tip:=round((p_payload->>'delivery_tip')::numeric,2);
      if v_tip>10000 then raise exception 'Propina del repartidor no válida.'; end if;
      if v_tip>0 then
        select * into o from public.orders
         where id=(p_payload->>'order_id')::uuid;
        if not found then raise exception 'Pedido no encontrado.'; end if;
        if o.delivery_tip_at is not null then
          raise exception 'La propina del repartidor ya quedó registrada en este pedido.';
        end if;
        if p_action='delivery_collect_done' then
          select round(greatest(o.total-coalesce(sum(amount),0),0),2)
            into v_remaining from public.payments where order_id=o.id;
          if coalesce(p_payload->>'cash_received','') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
            raise exception 'Escribe el monto recibido en efectivo.';
          end if;
          v_received:=round((p_payload->>'cash_received')::numeric,2);
          if v_received<v_remaining+v_tip then
            raise exception 'El monto recibido es menor al saldo más la propina del repartidor. No se puede cobrar.';
          end if;
        end if;
      end if;
    end if;
    v_result:=public._pos_action_impl(p_token,p_action,p_payload);
    if v_tip>0 then
      update public.orders set delivery_tip=v_tip,delivery_tip_by=u.id,
        delivery_tip_at=now(),updated_at=now()
       where id=(p_payload->>'order_id')::uuid and delivery_tip_at is null;
      if not found then
        raise exception 'La propina del repartidor ya quedó registrada en este pedido.';
      end if;
      v_result:=v_result||jsonb_build_object('delivery_tip',v_tip);
      if p_action='delivery_collect_done' then
        v_result:=jsonb_set(v_result,'{change}',
          to_jsonb(round(v_received-v_remaining-v_tip,2)));
      end if;
    end if;
  end if;
  if v_ref is not null then
    insert into public.processed_actions(client_ref,action,result)
    values(v_ref,p_action,v_result) on conflict(client_ref) do nothing;
  end if;
  return v_result;
end $$;
revoke all on function public._pos_action_impl(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.pos_get_state(text),
  public.pos_action(text,text,jsonb) to anon, authenticated;

-- ============================================================
-- Migración 2026-12-21 (2): horarios de operación editables y
-- autorización de acceso fuera de horario.
-- Idempotente y aditiva sobre la base ya publicada.
-- Feriados en settings.holidays mandan sobre el horario semanal.
-- Horarios iniciales: mié/jue/dom 18:00-22:30, vie/sáb
-- 17:00-23:30, lun/mar cerrado. Solo administrador y súper
-- administrador editan horarios y entran a cualquier hora;
-- los demás roles, fuera de horario, piden autorización y un
-- administrador la aprueba o rechaza en Usuarios.
-- ============================================================
alter table public.settings add column if not exists hours jsonb;
update public.settings set hours=coalesce(hours,'{
  "lunes":{"open":false,"from":"18:00","to":"22:30"},
  "martes":{"open":false,"from":"18:00","to":"22:30"},
  "miercoles":{"open":true,"from":"18:00","to":"22:30"},
  "jueves":{"open":true,"from":"18:00","to":"22:30"},
  "viernes":{"open":true,"from":"17:00","to":"23:30"},
  "sabado":{"open":true,"from":"17:00","to":"23:30"},
  "domingo":{"open":true,"from":"18:00","to":"22:30"}}'::jsonb) where id=1;
alter table public.settings alter column hours set default '{
  "lunes":{"open":false,"from":"18:00","to":"22:30"},
  "martes":{"open":false,"from":"18:00","to":"22:30"},
  "miercoles":{"open":true,"from":"18:00","to":"22:30"},
  "jueves":{"open":true,"from":"18:00","to":"22:30"},
  "viernes":{"open":true,"from":"17:00","to":"23:30"},
  "sabado":{"open":true,"from":"17:00","to":"23:30"},
  "domingo":{"open":true,"from":"18:00","to":"22:30"}}'::jsonb;
alter table public.settings alter column hours set not null;
alter table public.settings add column if not exists holidays jsonb;
update public.settings set holidays=coalesce(holidays,'[]'::jsonb) where id=1;
alter table public.settings alter column holidays set default '[]'::jsonb;
alter table public.settings alter column holidays set not null;
alter table public.settings drop constraint if exists settings_holidays_check;
alter table public.settings add constraint settings_holidays_check
  check(jsonb_typeof(holidays)='array');
alter table public.settings drop constraint if exists settings_hours_check;
alter table public.settings add constraint settings_hours_check
  check(jsonb_typeof(hours)='object');

create table if not exists public.access_requests(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.staff_users(id) on delete cascade,
  device_id text not null,
  status text not null default 'pendiente'
    check(status in ('pendiente','aprobada','rechazada')),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.staff_users(id) on delete set null,
  decided_at timestamptz,
  expires_at timestamptz,
  used_at timestamptz
);
create index if not exists access_requests_user_idx
  on public.access_requests(user_id,device_id,status,requested_at desc);
alter table public.access_requests enable row level security;
revoke all on public.access_requests from anon, authenticated;

create or replace function public._pos_validate_hours(p_hours jsonb)
returns void language plpgsql as $$
declare d text; day jsonb;
begin
  if p_hours is null or jsonb_typeof(p_hours)<>'object' then
    raise exception 'Horarios no válidos.';
  end if;
  foreach d in array array['lunes','martes','miercoles','jueves','viernes','sabado','domingo'] loop
    day:=p_hours->d;
    if day is null or jsonb_typeof(day)<>'object'
       or jsonb_typeof(day->'open')<>'boolean'
       or coalesce(day->>'from','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(day->>'to','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'Horario de % no válido.', d;
    end if;
    if (day->>'open')::boolean and (day->>'from')>=(day->>'to') then
      raise exception 'Horario de %: el cierre debe ser después de la apertura.', d;
    end if;
  end loop;
end $$;

create or replace function public._pos_validate_holidays(p_holidays jsonb)
returns void language plpgsql as $$
declare h jsonb; seen text[]:='{}';
begin
  if p_holidays is null or jsonb_typeof(p_holidays)<>'array' then
    raise exception 'Feriados no válidos.';
  end if;
  for h in select * from jsonb_array_elements(p_holidays) loop
    if coalesce(h->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or jsonb_typeof(h->'open')<>'boolean'
       or coalesce(h->>'from','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(h->>'to','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'Feriado no válido.';
    end if;
    if (h->>'date') = any(seen) then
      raise exception 'Hay dos feriados en la misma fecha: %', h->>'date';
    end if;
    seen:=seen||(h->>'date');
    if (h->>'open')::boolean and (h->>'from')>=(h->>'to') then
      raise exception 'Feriado %: el cierre debe ser después de la apertura.', h->>'date';
    end if;
  end loop;
end $$;

create or replace function public._pos_within_hours(p_hours jsonb,p_holidays jsonb default '[]'::jsonb)
returns boolean language plpgsql stable as $$
declare local_ts timestamp; d text; day jsonb; cur text;
begin
  local_ts:=now() at time zone 'America/Mexico_City';
  -- Feriado/festivo de hoy manda sobre el horario semanal.
  select h into day from jsonb_array_elements(coalesce(p_holidays,'[]'::jsonb)) h
   where h->>'date'=to_char(local_ts,'YYYY-MM-DD') limit 1;
  if found then
    if not coalesce((day->>'open')::boolean,false) then return false; end if;
    cur:=to_char(local_ts,'HH24:MI');
    return cur>=(day->>'from') and cur<(day->>'to');
  end if;
  d:=(array['domingo','lunes','martes','miercoles','jueves','viernes','sabado'])
     [extract(dow from local_ts)::int+1];
  day:=coalesce(p_hours,'{}'::jsonb)->d;
  if day is null or not coalesce((day->>'open')::boolean,false) then
    return false;
  end if;
  cur:=to_char(local_ts,'HH24:MI');
  return cur>=(day->>'from') and cur<(day->>'to');
end $$;

-- pos_login con autorización fuera de horario: administrador y
-- súper administrador entran a cualquier hora; los demás roles,
-- fuera de horario, generan solicitud y esperan aprobación.
create or replace function public.pos_login(p_email text,p_pin text,p_device text,p_label text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare u public.staff_users; d public.devices; t text;
  req public.access_requests; st_hours jsonb; st_holidays jsonb;
begin
  select * into u from public.staff_users where email=lower(trim(p_email)) and active;
  if not found then raise exception 'Correo no invitado o usuario desactivado.'; end if;
  if u.pin_hash is null then raise exception 'Primero crea tu PIN en “Primera vez aquí”.'; end if;
  if u.locked_until is not null and u.locked_until>now() then raise exception 'Demasiados intentos. Espera 10 minutos.'; end if;
  if u.pin_hash <> crypt(coalesce(p_pin,''),u.pin_hash) then
    update public.staff_users set failed_attempts=failed_attempts+1,
      locked_until=case when failed_attempts+1>=5 then now()+interval '10 minutes' else locked_until end where id=u.id;
    raise exception 'PIN incorrecto.';
  end if;
  perform public._pos_bind_device(u.id,p_device,p_label,false);
  select * into d from public.devices where id=p_device;
  if not d.approved then raise exception 'Tu primer acceso está pendiente de aprobación del administrador.'; end if;
  if u.role not in ('super_administrador','administrador') then
    select hours,holidays into st_hours,st_holidays from public.settings where id=1;
    if not public._pos_within_hours(st_hours,st_holidays) then
      select * into req from public.access_requests
       where user_id=u.id and device_id=p_device and status='aprobada'
         and used_at is null and expires_at>now()
       order by decided_at desc limit 1;
      if found then
        update public.access_requests set used_at=now() where id=req.id;
      else
        if exists(select 1 from public.access_requests
                   where user_id=u.id and status='rechazada'
                     and decided_at>now()-interval '15 minutes') then
          raise exception 'Un administrador rechazó tu acceso fuera de horario. Espera unos minutos para volver a pedirlo.';
        end if;
        select * into req from public.access_requests
         where user_id=u.id and device_id=p_device and status='pendiente'
           and requested_at>now()-interval '2 hours'
         order by requested_at desc limit 1;
        if not found then
          insert into public.access_requests(user_id,device_id)
          values(u.id,p_device) returning * into req;
        end if;
        return jsonb_build_object('needs_authorization',true,'request_id',req.id,
          'message','Estás fuera del horario de operación. Tu solicitud de acceso fue enviada a un administrador.');
      end if;
    end if;
  end if;
  update public.staff_users set failed_attempts=0, locked_until=null where id=u.id;
  t:=public._pos_new_session(u.id,p_device);
  return jsonb_build_object('token',t,'user',jsonb_build_object('id',u.id,'name',u.name,'email',u.email,'role',u.role,'can_deliver',u.can_deliver));
end $$;

create or replace function public.pos_access_status(p_request_id uuid,p_device text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare req public.access_requests;
begin
  select * into req from public.access_requests
   where id=p_request_id and device_id=p_device;
  if not found then return jsonb_build_object('status','expirada'); end if;
  if req.status='pendiente' and req.requested_at<=now()-interval '2 hours' then
    return jsonb_build_object('status','expirada');
  end if;
  if req.status='aprobada' and req.used_at is not null then
    return jsonb_build_object('status','usada');
  end if;
  if req.status='aprobada' and req.expires_at<=now() then
    return jsonb_build_object('status','expirada');
  end if;
  return jsonb_build_object('status',req.status);
end $$;

-- Menú público por QR: incluye horarios guardados.
create or replace function public.pos_public_menu(p_qr_token text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare st public.settings;
begin
  select * into st from public.settings where id=1;
  if not st.qr_enabled or coalesce(p_qr_token,'')<>st.qr_token then
    raise exception 'Este código QR ya no está activo. Pide ayuda al personal.';
  end if;
  return jsonb_build_object(
    'settings',jsonb_build_object('business_name',st.business_name,
      'email',st.email,'whatsapp',st.whatsapp,'hours',st.hours,'holidays',st.holidays),
    'products',coalesce((select jsonb_agg(jsonb_build_object(
        'name',pr.name,'category',pr.category,'price',pr.price,
        'description',pr.description,'available',pr.available,'sort',pr.sort)
        order by pr.sort)
      from public.products pr where pr.active),'[]'::jsonb));
end $$;

create or replace function public.pos_get_state(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare u public.staff_users; is_admin boolean; can_manage boolean;
begin
  u:=public._pos_session_user(p_token);
  is_admin:=u.role in ('super_administrador','administrador');
  can_manage:=u.role in ('super_administrador','administrador','gerencia');
  -- Permisos por rol también en los datos que salen del servidor:
  --  servicio: solo sus propias comandas activas (espera/aceptado/
  --    preparación/lista) y terminadas (cobrar/pagada/cancelada), para
  --    Venta, Mesas (solo ocupación, sin detalle ajeno), Comanda activa
--    y Comandas terminadas; sin datos de otros
  --    trabajadores, finanzas, almacén ni usuarios.
  --  gerencia: pedidos, cobros, historial y gastos de hoy (corte del día);
  --    sin finanzas completas, almacén, recetas ni datos de usuarios.
  --  administrador / súper administrador: todo.
  return jsonb_build_object(
   'me',jsonb_build_object('id',u.id,'name',u.name,'email',u.email,'role',u.role,'can_deliver',u.can_deliver,'avatar',coalesce(u.avatar,'')),
   'cash_opening',case when can_manage then (
      select jsonb_build_object('business_date',co.business_date,
        'opening_amount',co.opening_amount,'opened_by',co.opened_by,
        'opened_by_name',(select name from public.staff_users where id=co.opened_by),
        'opened_at',co.opened_at)
        from public.cash_openings co
       where co.business_date=(now() at time zone 'America/Mexico_City')::date)
     else null end,
   'settings',(select case when is_admin then to_jsonb(s)-'test_snapshot' else to_jsonb(s)-'qr_token'-'test_snapshot' end from public.settings s where id=1),
   'access_requests',case when is_admin then coalesce((select jsonb_agg(jsonb_build_object(
        'id',ar.id,'user_id',ar.user_id,'user_name',su.name,'user_email',su.email,
        'user_role',su.role,'device_id',ar.device_id,'requested_at',ar.requested_at)
        order by ar.requested_at)
      from public.access_requests ar join public.staff_users su on su.id=ar.user_id
      where ar.status='pendiente' and ar.requested_at>now()-interval '2 hours'),'[]'::jsonb)
     else '[]'::jsonb end,
   'products',coalesce((select jsonb_agg(to_jsonb(p) order by p.sort) from public.products p where p.active),'[]'::jsonb),
   'orders',coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select o.*, coalesce((select jsonb_agg(to_jsonb(oi) order by oi.created_at) from public.order_items oi where oi.order_id=o.id),'[]'::jsonb) items,
             coalesce((select jsonb_agg(to_jsonb(pay) order by pay.created_at) from public.payments pay where pay.order_id=o.id),'[]'::jsonb) payments,
             (select name from public.staff_users where id=o.created_by) created_by_name,
             (select name from public.staff_users where id=o.charged_by) charged_by_name,
             (select name from public.staff_users where id=o.staff_user_id) staff_name,
             (select name from public.staff_users where id=o.delivery_assigned_to) delivery_assigned_name,
             (select name from public.staff_users where id=o.delivery_delivered_by) delivery_delivered_by_name,
             (select name from public.staff_users where id=o.delivery_payment_set_by) delivery_payment_set_by_name,
             (select name from public.staff_users where id=o.delivery_tip_by) delivery_tip_by_name
        from public.orders o
       where case
               when u.role='servicio' then (o.created_by=u.id
                    and o.status in ('espera','aceptado','preparacion','lista','cobrar','pagada','cancelada'))
                    or (u.can_deliver and o.order_type='a_domicilio'
                        and o.status<>'cancelada')
               else true end
       order by o.created_at desc limit 600) x),'[]'::jsonb),
   'occupied_tables',coalesce((select jsonb_agg(distinct t) from (
      select o.table_no as t from public.orders o
       where o.table_no is not null and o.status not in ('pagada','cancelada')
      union
      select unnest(o.joined_table_nos) from public.orders o
       where o.status not in ('pagada','cancelada')) occ),'[]'::jsonb),
   'users',case when is_admin then coalesce((select jsonb_agg(jsonb_build_object(
        'id',su.id,'name',su.name,'email',su.email,'role',su.role,'active',su.active,'can_deliver',su.can_deliver,'avatar',coalesce(su.avatar,''),
        'has_pin',su.pin_hash is not null,
        'device_id',(select id from public.devices where user_id=su.id),
        'device_approved',(select approved from public.devices where user_id=su.id),
        'device_label',(select label from public.devices where user_id=su.id)) order by su.created_at)
      from public.staff_users su),'[]'::jsonb)
     when u.role='gerencia' then coalesce((select jsonb_agg(jsonb_build_object('id',su.id,'name',su.name,'role',su.role,'can_deliver',su.can_deliver,'avatar',coalesce(su.avatar,''))) from public.staff_users su where su.active),'[]'::jsonb)
     else jsonb_build_array(jsonb_build_object('id',u.id,'name',u.name,'role',u.role,'can_deliver',u.can_deliver,'avatar',coalesce(u.avatar,''))) end,
   'inventory',case when is_admin then coalesce((select jsonb_agg(to_jsonb(i) order by i.name) from public.inventory_items i),'[]'::jsonb) else '[]'::jsonb end,
   'recipes',case when is_admin then coalesce((select jsonb_agg(to_jsonb(r)) from public.recipes r),'[]'::jsonb) else '[]'::jsonb end,
   'expenses',case
     when is_admin then coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from (select * from public.expenses order by created_at desc limit 600) e),'[]'::jsonb)
     when u.role='gerencia' then coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e
        where e.created_at >= date_trunc('day', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City'),'[]'::jsonb)
     else '[]'::jsonb end,
   'terminal_payments',case when can_manage then coalesce((select jsonb_agg(to_jsonb(tp) order by tp.created_at desc)
      from public.terminal_payments tp
      where tp.status in ('preparando','creada','en_terminal','requiere_revision')
         or tp.created_at>now()-interval '7 days'),'[]'::jsonb) else '[]'::jsonb end,
   'consumptions',coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select c.*, (select name from public.staff_users where id=c.worker_id) worker_name,
             (select name from public.staff_users where id=c.created_by) created_by_name
        from public.staff_consumptions c
       where is_admin or c.worker_id=u.id order by c.created_at desc limit 200) x),'[]'::jsonb)
  );
end $$;

create or replace function public.pos_action(p_token text,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare u public.staff_users; v_ref uuid; v_result jsonb;
  v_tip numeric; o public.orders; v_remaining numeric; v_received numeric;
begin
  u:=public._pos_session_user(p_token);
  p_payload:=coalesce(p_payload,'{}'::jsonb);
  v_ref:=nullif(p_payload->>'client_ref','')::uuid;
  if v_ref is not null then
    select result into v_result from public.processed_actions where client_ref=v_ref;
    if found then return v_result; end if;
  end if;
  if p_action='set_avatar' then
    if coalesce(p_payload->>'avatar','') not in
        ('princesa','jinete','chef','patineta-nina','goku','patineta-nino') then
      raise exception 'Avatar no válido.';
    end if;
    update public.staff_users set avatar=p_payload->>'avatar' where id=u.id;
    v_result:=jsonb_build_object('ok',true,'avatar',p_payload->>'avatar',
      'message','Avatar guardado 🦄');
  elsif p_action='test_mode_set' then
    v_result:=public._pos_test_mode_set(u,coalesce((p_payload->>'enabled')::boolean,false));
  elsif p_action='access_request_decide' then
    if u.role not in ('super_administrador','administrador') then
      raise exception 'Solo un administrador o el súper administrador autoriza accesos fuera de horario.';
    end if;
    update public.access_requests set
      status=case when coalesce((p_payload->>'approve')::boolean,false) then 'aprobada' else 'rechazada' end,
      decided_by=u.id, decided_at=now(),
      expires_at=case when coalesce((p_payload->>'approve')::boolean,false)
        then now()+interval '12 hours' else null end
     where id=(p_payload->>'request_id')::uuid and status='pendiente';
    if not found then raise exception 'Esa solicitud ya no está pendiente.'; end if;
    v_result:=jsonb_build_object('ok',true,'message',
      case when coalesce((p_payload->>'approve')::boolean,false)
        then 'Acceso fuera de horario aprobado.' else 'Acceso fuera de horario rechazado.' end);
  else
    if p_action='settings_update' and (p_payload ? 'hours' or p_payload ? 'holidays') then
      if u.role not in ('super_administrador','administrador') then
        raise exception 'Solo el administrador o súper administrador edita los horarios.';
      end if;
      if p_payload ? 'hours' then perform public._pos_validate_hours(p_payload->'hours'); end if;
      if p_payload ? 'holidays' then perform public._pos_validate_holidays(p_payload->'holidays'); end if;
      update public.settings set
        hours=case when p_payload ? 'hours' then p_payload->'hours' else hours end,
        holidays=case when p_payload ? 'holidays' then p_payload->'holidays' else holidays end,
        updated_at=now() where id=1;
      p_payload:=p_payload-'hours'-'holidays';
      if not (p_payload ?| array['business_name','email','whatsapp','prep_minutes',
          'table_count','qr_enabled','mp_point_enabled','mp_terminal_id','qr_token']) then
        v_result:=jsonb_build_object('ok',true,'message','Horarios guardados.');
        if v_ref is not null then
          insert into public.processed_actions(client_ref,action,result)
          values(v_ref,p_action,v_result) on conflict(client_ref) do nothing;
        end if;
        return v_result;
      end if;
    end if;
    v_tip:=0;
    if p_action in ('delivery_collect_done','delivery_done')
        and coalesce(p_payload->>'delivery_tip','')<>'' then
      if (p_payload->>'delivery_tip') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
        raise exception 'Propina del repartidor no válida.';
      end if;
      v_tip:=round((p_payload->>'delivery_tip')::numeric,2);
      if v_tip>10000 then raise exception 'Propina del repartidor no válida.'; end if;
      if v_tip>0 then
        select * into o from public.orders
         where id=(p_payload->>'order_id')::uuid;
        if not found then raise exception 'Pedido no encontrado.'; end if;
        if o.delivery_tip_at is not null then
          raise exception 'La propina del repartidor ya quedó registrada en este pedido.';
        end if;
        if p_action='delivery_collect_done' then
          select round(greatest(o.total-coalesce(sum(amount),0),0),2)
            into v_remaining from public.payments where order_id=o.id;
          if coalesce(p_payload->>'cash_received','') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
            raise exception 'Escribe el monto recibido en efectivo.';
          end if;
          v_received:=round((p_payload->>'cash_received')::numeric,2);
          if v_received<v_remaining+v_tip then
            raise exception 'El monto recibido es menor al saldo más la propina del repartidor. No se puede cobrar.';
          end if;
        end if;
      end if;
    end if;
    v_result:=public._pos_action_impl(p_token,p_action,p_payload);
    if v_tip>0 then
      update public.orders set delivery_tip=v_tip,delivery_tip_by=u.id,
        delivery_tip_at=now(),updated_at=now()
       where id=(p_payload->>'order_id')::uuid and delivery_tip_at is null;
      if not found then
        raise exception 'La propina del repartidor ya quedó registrada en este pedido.';
      end if;
      v_result:=v_result||jsonb_build_object('delivery_tip',v_tip);
      if p_action='delivery_collect_done' then
        v_result:=jsonb_set(v_result,'{change}',
          to_jsonb(round(v_received-v_remaining-v_tip,2)));
      end if;
    end if;
  end if;
  if v_ref is not null then
    insert into public.processed_actions(client_ref,action,result)
    values(v_ref,p_action,v_result) on conflict(client_ref) do nothing;
  end if;
  return v_result;
end $$;

revoke all on function public._pos_validate_hours(jsonb),
  public._pos_within_hours(jsonb,jsonb),
  public._pos_validate_holidays(jsonb), public._pos_action_impl(text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.pos_login(text,text,text,text),
  public.pos_access_status(uuid,text), public.pos_public_menu(text),
  public.pos_get_state(text), public.pos_action(text,text,jsonb)
  to anon, authenticated;

-- ============================================================
-- Migración 2026-12-21 (3): usuario nuevo, 2 minutos de
-- configuración inicial al crear su PIN (avatar y datos).
-- La sesión de configuración vence a los 2 minutos en el
-- servidor y solo permite elegir avatar; al vencer, la persona
-- vuelve a iniciar sesión y aplica la regla normal: dentro de
-- horario entra directo; fuera de horario pide autorización,
-- salvo administrador y súper administrador.
-- Idempotente y aditiva.
-- ============================================================
alter table public.sessions add column if not exists setup_only boolean;
update public.sessions set setup_only=coalesce(setup_only,false);
alter table public.sessions alter column setup_only set default false;
alter table public.sessions alter column setup_only set not null;

create or replace function public._pos_session_user(p_token text) returns public.staff_users
language plpgsql security definer set search_path=public as $$
declare u public.staff_users; sess public.sessions;
begin
  select s.* into sess from public.sessions s
   where s.token_hash=public._pos_token_hash(p_token);
  if found and sess.setup_only and sess.expires_at<=now() then
    delete from public.sessions where token_hash=sess.token_hash;
    raise exception 'Tu tiempo de configuración terminó. Vuelve a iniciar sesión con tu correo y PIN.';
  end if;
  select su.* into u from public.sessions s join public.staff_users su on su.id=s.user_id
   where s.token_hash=public._pos_token_hash(p_token) and s.expires_at>now() and su.active;
  if not found then raise exception 'Sesión vencida. Entra de nuevo.'; end if;
  return u;
end $$;

create or replace function public._pos_new_setup_session(p_user uuid,p_device text)
returns text language plpgsql security definer set search_path=public as $$
declare t text := encode(gen_random_bytes(32),'hex');
begin
  delete from public.sessions where user_id=p_user and setup_only;
  insert into public.sessions(token_hash,user_id,device_id,expires_at,setup_only)
  values(public._pos_token_hash(t),p_user,p_device,now()+interval '2 minutes',true);
  update public.devices set last_seen_at=now() where id=p_device;
  return t;
end $$;

create or replace function public.pos_create_pin(p_email text,p_pin text,p_device text,p_label text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare u public.staff_users; d public.devices; t text;
begin
  perform public._pos_check_pin_format(p_pin);
  select * into u from public.staff_users where email=lower(trim(p_email)) and active;
  if not found then raise exception 'Ese correo no está invitado. Pide al administrador que te invite.'; end if;
  if u.pin_hash is not null then raise exception 'Ya creaste tu PIN. Entra con tu correo y PIN.'; end if;
  perform public._pos_bind_device(u.id,p_device,p_label,false);
  update public.staff_users set pin_hash=crypt(p_pin,gen_salt('bf',10)), failed_attempts=0, locked_until=null where id=u.id;
  select * into d from public.devices where id=p_device;
  t:=public._pos_new_setup_session(u.id,p_device);
  return jsonb_build_object('setup_token',t,'setup_minutes',2,
    'pending_approval', not d.approved,
    'message','PIN creado. Tienes 2 minutos para elegir tu avatar y datos iniciales; luego vuelve a iniciar sesión.');
end $$;

create or replace function public.pos_get_state(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare u public.staff_users; is_admin boolean; can_manage boolean;
  sess_setup boolean; sess_expires timestamptz;
begin
  u:=public._pos_session_user(p_token);
  select setup_only,expires_at into sess_setup,sess_expires from public.sessions
   where token_hash=public._pos_token_hash(p_token);
  is_admin:=u.role in ('super_administrador','administrador');
  can_manage:=u.role in ('super_administrador','administrador','gerencia');
  -- Permisos por rol también en los datos que salen del servidor:
  --  servicio: solo sus propias comandas activas (espera/aceptado/
  --    preparación/lista) y terminadas (cobrar/pagada/cancelada), para
  --    Venta, Mesas (solo ocupación, sin detalle ajeno), Comanda activa
--    y Comandas terminadas; sin datos de otros
  --    trabajadores, finanzas, almacén ni usuarios.
  --  gerencia: pedidos, cobros, historial y gastos de hoy (corte del día);
  --    sin finanzas completas, almacén, recetas ni datos de usuarios.
  --  administrador / súper administrador: todo.
  return jsonb_build_object(
   'me',jsonb_build_object('id',u.id,'name',u.name,'email',u.email,'role',u.role,'can_deliver',u.can_deliver,'avatar',coalesce(u.avatar,''),'setup_only',coalesce(sess_setup,false),'setup_expires_at',sess_expires),
   'cash_opening',case when can_manage then (
      select jsonb_build_object('business_date',co.business_date,
        'opening_amount',co.opening_amount,'opened_by',co.opened_by,
        'opened_by_name',(select name from public.staff_users where id=co.opened_by),
        'opened_at',co.opened_at)
        from public.cash_openings co
       where co.business_date=(now() at time zone 'America/Mexico_City')::date)
     else null end,
   'settings',(select case when is_admin then to_jsonb(s)-'test_snapshot' else to_jsonb(s)-'qr_token'-'test_snapshot' end from public.settings s where id=1),
   'access_requests',case when is_admin then coalesce((select jsonb_agg(jsonb_build_object(
        'id',ar.id,'user_id',ar.user_id,'user_name',su.name,'user_email',su.email,
        'user_role',su.role,'device_id',ar.device_id,'requested_at',ar.requested_at)
        order by ar.requested_at)
      from public.access_requests ar join public.staff_users su on su.id=ar.user_id
      where ar.status='pendiente' and ar.requested_at>now()-interval '2 hours'),'[]'::jsonb)
     else '[]'::jsonb end,
   'products',coalesce((select jsonb_agg(to_jsonb(p) order by p.sort) from public.products p where p.active),'[]'::jsonb),
   'orders',coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select o.*, coalesce((select jsonb_agg(to_jsonb(oi) order by oi.created_at) from public.order_items oi where oi.order_id=o.id),'[]'::jsonb) items,
             coalesce((select jsonb_agg(to_jsonb(pay) order by pay.created_at) from public.payments pay where pay.order_id=o.id),'[]'::jsonb) payments,
             (select name from public.staff_users where id=o.created_by) created_by_name,
             (select name from public.staff_users where id=o.charged_by) charged_by_name,
             (select name from public.staff_users where id=o.staff_user_id) staff_name,
             (select name from public.staff_users where id=o.delivery_assigned_to) delivery_assigned_name,
             (select name from public.staff_users where id=o.delivery_delivered_by) delivery_delivered_by_name,
             (select name from public.staff_users where id=o.delivery_payment_set_by) delivery_payment_set_by_name,
             (select name from public.staff_users where id=o.delivery_tip_by) delivery_tip_by_name
        from public.orders o
       where case
               when u.role='servicio' then (o.created_by=u.id
                    and o.status in ('espera','aceptado','preparacion','lista','cobrar','pagada','cancelada'))
                    or (u.can_deliver and o.order_type='a_domicilio'
                        and o.status<>'cancelada')
               else true end
       order by o.created_at desc limit 600) x),'[]'::jsonb),
   'occupied_tables',coalesce((select jsonb_agg(distinct t) from (
      select o.table_no as t from public.orders o
       where o.table_no is not null and o.status not in ('pagada','cancelada')
      union
      select unnest(o.joined_table_nos) from public.orders o
       where o.status not in ('pagada','cancelada')) occ),'[]'::jsonb),
   'users',case when is_admin then coalesce((select jsonb_agg(jsonb_build_object(
        'id',su.id,'name',su.name,'email',su.email,'role',su.role,'active',su.active,'can_deliver',su.can_deliver,'avatar',coalesce(su.avatar,''),
        'has_pin',su.pin_hash is not null,
        'device_id',(select id from public.devices where user_id=su.id),
        'device_approved',(select approved from public.devices where user_id=su.id),
        'device_label',(select label from public.devices where user_id=su.id)) order by su.created_at)
      from public.staff_users su),'[]'::jsonb)
     when u.role='gerencia' then coalesce((select jsonb_agg(jsonb_build_object('id',su.id,'name',su.name,'role',su.role,'can_deliver',su.can_deliver,'avatar',coalesce(su.avatar,''))) from public.staff_users su where su.active),'[]'::jsonb)
     else jsonb_build_array(jsonb_build_object('id',u.id,'name',u.name,'role',u.role,'can_deliver',u.can_deliver,'avatar',coalesce(u.avatar,''))) end,
   'inventory',case when is_admin then coalesce((select jsonb_agg(to_jsonb(i) order by i.name) from public.inventory_items i),'[]'::jsonb) else '[]'::jsonb end,
   'recipes',case when is_admin then coalesce((select jsonb_agg(to_jsonb(r)) from public.recipes r),'[]'::jsonb) else '[]'::jsonb end,
   'expenses',case
     when is_admin then coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from (select * from public.expenses order by created_at desc limit 600) e),'[]'::jsonb)
     when u.role='gerencia' then coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from public.expenses e
        where e.created_at >= date_trunc('day', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City'),'[]'::jsonb)
     else '[]'::jsonb end,
   'terminal_payments',case when can_manage then coalesce((select jsonb_agg(to_jsonb(tp) order by tp.created_at desc)
      from public.terminal_payments tp
      where tp.status in ('preparando','creada','en_terminal','requiere_revision')
         or tp.created_at>now()-interval '7 days'),'[]'::jsonb) else '[]'::jsonb end,
   'consumptions',coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select c.*, (select name from public.staff_users where id=c.worker_id) worker_name,
             (select name from public.staff_users where id=c.created_by) created_by_name
        from public.staff_consumptions c
       where is_admin or c.worker_id=u.id order by c.created_at desc limit 200) x),'[]'::jsonb)
  );
end $$;

create or replace function public.pos_action(p_token text,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare u public.staff_users; v_ref uuid; v_result jsonb;
  v_tip numeric; o public.orders; v_remaining numeric; v_received numeric;
begin
  u:=public._pos_session_user(p_token);
  if exists(select 1 from public.sessions
             where token_hash=public._pos_token_hash(p_token) and setup_only)
     and p_action<>'set_avatar' then
    raise exception 'Estás en tus 2 minutos de configuración: solo puedes elegir tu avatar y datos iniciales.';
  end if;
  p_payload:=coalesce(p_payload,'{}'::jsonb);
  v_ref:=nullif(p_payload->>'client_ref','')::uuid;
  if v_ref is not null then
    select result into v_result from public.processed_actions where client_ref=v_ref;
    if found then return v_result; end if;
  end if;
  if p_action='set_avatar' then
    if coalesce(p_payload->>'avatar','') not in
        ('princesa','jinete','chef','patineta-nina','goku','patineta-nino') then
      raise exception 'Avatar no válido.';
    end if;
    update public.staff_users set avatar=p_payload->>'avatar' where id=u.id;
    v_result:=jsonb_build_object('ok',true,'avatar',p_payload->>'avatar',
      'message','Avatar guardado 🦄');
  elsif p_action='test_mode_set' then
    v_result:=public._pos_test_mode_set(u,coalesce((p_payload->>'enabled')::boolean,false));
  elsif p_action='access_request_decide' then
    if u.role not in ('super_administrador','administrador') then
      raise exception 'Solo un administrador o el súper administrador autoriza accesos fuera de horario.';
    end if;
    update public.access_requests set
      status=case when coalesce((p_payload->>'approve')::boolean,false) then 'aprobada' else 'rechazada' end,
      decided_by=u.id, decided_at=now(),
      expires_at=case when coalesce((p_payload->>'approve')::boolean,false)
        then now()+interval '12 hours' else null end
     where id=(p_payload->>'request_id')::uuid and status='pendiente';
    if not found then raise exception 'Esa solicitud ya no está pendiente.'; end if;
    v_result:=jsonb_build_object('ok',true,'message',
      case when coalesce((p_payload->>'approve')::boolean,false)
        then 'Acceso fuera de horario aprobado.' else 'Acceso fuera de horario rechazado.' end);
  else
    if p_action='settings_update' and (p_payload ? 'hours' or p_payload ? 'holidays') then
      if u.role not in ('super_administrador','administrador') then
        raise exception 'Solo el administrador o súper administrador edita los horarios.';
      end if;
      if p_payload ? 'hours' then perform public._pos_validate_hours(p_payload->'hours'); end if;
      if p_payload ? 'holidays' then perform public._pos_validate_holidays(p_payload->'holidays'); end if;
      update public.settings set
        hours=case when p_payload ? 'hours' then p_payload->'hours' else hours end,
        holidays=case when p_payload ? 'holidays' then p_payload->'holidays' else holidays end,
        updated_at=now() where id=1;
      p_payload:=p_payload-'hours'-'holidays';
      if not (p_payload ?| array['business_name','email','whatsapp','prep_minutes',
          'table_count','qr_enabled','mp_point_enabled','mp_terminal_id','qr_token']) then
        v_result:=jsonb_build_object('ok',true,'message','Horarios guardados.');
        if v_ref is not null then
          insert into public.processed_actions(client_ref,action,result)
          values(v_ref,p_action,v_result) on conflict(client_ref) do nothing;
        end if;
        return v_result;
      end if;
    end if;
    v_tip:=0;
    if p_action in ('delivery_collect_done','delivery_done')
        and coalesce(p_payload->>'delivery_tip','')<>'' then
      if (p_payload->>'delivery_tip') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
        raise exception 'Propina del repartidor no válida.';
      end if;
      v_tip:=round((p_payload->>'delivery_tip')::numeric,2);
      if v_tip>10000 then raise exception 'Propina del repartidor no válida.'; end if;
      if v_tip>0 then
        select * into o from public.orders
         where id=(p_payload->>'order_id')::uuid;
        if not found then raise exception 'Pedido no encontrado.'; end if;
        if o.delivery_tip_at is not null then
          raise exception 'La propina del repartidor ya quedó registrada en este pedido.';
        end if;
        if p_action='delivery_collect_done' then
          select round(greatest(o.total-coalesce(sum(amount),0),0),2)
            into v_remaining from public.payments where order_id=o.id;
          if coalesce(p_payload->>'cash_received','') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
            raise exception 'Escribe el monto recibido en efectivo.';
          end if;
          v_received:=round((p_payload->>'cash_received')::numeric,2);
          if v_received<v_remaining+v_tip then
            raise exception 'El monto recibido es menor al saldo más la propina del repartidor. No se puede cobrar.';
          end if;
        end if;
      end if;
    end if;
    v_result:=public._pos_action_impl(p_token,p_action,p_payload);
    if v_tip>0 then
      update public.orders set delivery_tip=v_tip,delivery_tip_by=u.id,
        delivery_tip_at=now(),updated_at=now()
       where id=(p_payload->>'order_id')::uuid and delivery_tip_at is null;
      if not found then
        raise exception 'La propina del repartidor ya quedó registrada en este pedido.';
      end if;
      v_result:=v_result||jsonb_build_object('delivery_tip',v_tip);
      if p_action='delivery_collect_done' then
        v_result:=jsonb_set(v_result,'{change}',
          to_jsonb(round(v_received-v_remaining-v_tip,2)));
      end if;
    end if;
  end if;
  if v_ref is not null then
    insert into public.processed_actions(client_ref,action,result)
    values(v_ref,p_action,v_result) on conflict(client_ref) do nothing;
  end if;
  return v_result;
end $$;

revoke all on function public._pos_session_user(text),
  public._pos_new_setup_session(uuid,text), public._pos_action_impl(text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.pos_create_pin(text,text,text,text),
  public.pos_get_state(text), public.pos_action(text,text,jsonb)
  to anon, authenticated;
