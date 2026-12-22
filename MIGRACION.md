# Migración 2026-12-21 — Propina del repartidor, modo prueba y avatares

Para la base ya publicada en Supabase (proyecto **Las Crepinenas TPV**).
Es **idempotente**: se puede correr más de una vez sin duplicar ni borrar
datos reales. Solo agrega columnas con valor por defecto, triggers que
marcan `is_test` lo creado en modo prueba, y reemplaza `pos_get_state` /
`pos_action` conservando toda la lógica anterior en `_pos_action_impl`.

## Cómo aplicarla

1. Supabase → proyecto **Las Crepinenas TPV** → **SQL Editor**.
2. Pega el SQL completo de abajo (también está en
   `supabase/migracion-2026-12-21.sql`) y dale **Run**.
3. Sube a GitHub los archivos actualizados (`app.js`, `styles.css`,
   `index.html`, `supabase/schema.sql`, `supabase/migracion-2026-12-21.sql`,
   `MIGRACION.md`) para que GitHub Pages sirva la versión nueva.
4. Verifica en la página pública: entra, toca tu avatar junto a tu
   nombre para elegir uno de los seis unicornios; en Configuración
   (solo súper administrador) aparece la casilla **Modo prueba**; en
   Reparto, al cobrar o confirmar entregado se puede agregar la
   propina del repartidor.

## Qué cambia

- `settings.test_mode` / `settings.test_snapshot`: modo prueba solo
  para súper administrador (casilla + Guardar en Configuración). Al
  activar guarda foto de almacén, recetas, precios/agotados y mesas;
  lo creado nace `is_test` (pedidos, gastos, consumos, aperturas) y no
  suma a finanzas. Al desactivar se borra lo de prueba y se restaura
  la foto.
- `orders.delivery_tip`, `delivery_tip_by`, `delivery_tip_at`:
  propina del repartidor al cobrar en efectivo (el efectivo debe
  cubrir saldo + propina; el cambio se calcula sobre ambos) o al
  confirmar **Pedido entregado** si ya estaba pagado/transferencia.
  No se puede registrar dos veces; queda a nombre del repartidor y
  Finanzas la muestra por repartidor.
- `staff_users.avatar`: uno de `princesa`, `jinete`, `chef`,
  `patineta-nina`, `goku`, `patineta-nino`; cada usuario elige el
  suyo y se ve en grande en su bienvenida.

## SQL incremental exacto

```sql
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
```


## Migración 2026-12-21 (2) — Horarios y acceso fuera de horario

Además de lo anterior, corre el SQL de `supabase/migracion-2026-12-21-horarios.sql` (también va incluido al final de `supabase/migracion-2026-12-21.sql` y de `supabase/schema.sql`). Es idempotente. Agrega `settings.hours` con los horarios actuales por defecto (mié/jue/dom 18:00–22:30, vie/sáb 17:00–23:30, lun/mar cerrado), editables por día en Configuración solo por administradores, y la tabla `access_requests`: fuera de horario, quien no sea administrador ni súper administrador pide autorización al entrar y un administrador la aprueba o rechaza en Usuarios. Verificación: en Configuración aparece **Horarios de operación**; con un usuario de Servicio fuera de horario, al entrar se ve la pantalla de espera y en Usuarios del administrador aparece la solicitud.


## Migración 2026-12-21 (3) — Usuario nuevo: 2 minutos de configuración

Incluida al final de los mismos archivos SQL. ~~Al crear su PIN, el usuario nuevo entra con una sesión de configuración de 2 minutos~~ — corregido por la migración (4) de abajo.

## Migración 2026-12-21 (4) — Corrección usuario nuevo según horario

SQL en `supabase/migracion-2026-12-21-usuario-nuevo.sql` (también incluida
al final de `supabase/schema.sql`, `supabase/migracion-2026-12-21.sql` y
`supabase/migracion-2026-12-21-horarios.sql`). Idempotente; aplicar después
de la migración de horarios (2)/(3).

- Si el usuario nuevo crea su PIN y avatar **dentro** del horario laboral,
  continúa con **sesión normal sin cerrar sesión**.
- Solo **fuera** de horario accede **2 minutos** de configuración; después
  se cierra su sesión, debe ingresar nuevamente y sigue la regla de
  solicitar permiso fuera de servicio a un administrador.
- Súper administrador y administradores están exentos: sesión normal a
  cualquier hora.
- La aprobación del primer acceso se mantiene: mientras el dispositivo no
  esté aprobado solo puede elegir avatar y la pantalla espera la aprobación
  del administrador sin cerrar la sesión; al aprobarse entra solo.

## Migración 2026-12-21 (5) — Informe de registros (registro de actividad)

SQL en `supabase/migracion-2026-12-21-registro-actividad.sql` (también incluida
al final de `supabase/schema.sql`, `supabase/migracion-2026-12-21.sql`,
`supabase/migracion-2026-12-21-horarios.sql` y
`supabase/migracion-2026-12-21-usuario-nuevo.sql`). Idempotente y aditiva;
aplicar después de las migraciones (1) a (4). Si se corre cualquiera de esos
archivos completos, ya trae esta migración al final.

- Nueva tabla `activity_log` (RLS, sin acceso directo con anon key) y RPC
  `pos_activity_log` solo para súper administrador y administradores.
- En la app queda **dentro de Usuarios**, subcategoría **Informe de
  registros**, con filtros por empleado, fecha, tipo de evento y búsqueda.
- Registra entradas, intentos de entrada, PIN incorrecto, solicitudes y
  aprobaciones/rechazos fuera de horario, creación de PIN y avatar, cambios
  de configuración/horarios/feriados, edición de usuarios/permisos, modo
  prueba on/off, comandas creadas/aceptadas/canceladas/cobradas, propinas,
  entregas de reparto, gastos, almacén/agotados, mesas, apertura de caja,
  salidas y acciones rechazadas.
- **Retención 90 días** con limpieza automática al registrar y al consultar
  el informe. Registros ligeros, pensados para máximo 6 empleados.
- Nunca se guardan PINs, contraseñas ni secretos: los detalles van con lista
  blanca de campos (sin dirección ni teléfono del cliente).
- Los intentos fallidos (PIN incorrecto, acciones rechazadas) ahora devuelven
  `{ok:false,error:...}` en vez de lanzar excepción, porque una excepción
  revierte la transacción y el registro del intento se perdería; de paso, el
  bloqueo tras 5 intentos fallidos ahora sí se guarda. El cliente ya trata
  `ok:false` como error. Hay que subir el front (`app.js`) junto con esta
  migración.
- Verificación: entrar como administrador a **Usuarios > Informe de
  registros**, hacer una comanda/cobro y un intento con PIN incorrecto, y
  comprobar que ambos aparecen; filtrar por empleado y por fecha.

## Migración 2026-12-21 (6) — Corrección pgcrypto / gen_salt

SQL en `supabase/migracion-2026-12-21-pgcrypto.sql` (también incluida
al final de `supabase/schema.sql`). Idempotente; aplicar después de las
migraciones (1) a (5). **Es la que corrige el error en producción al
crear el súper administrador**: `function gen_salt(unknown, integer)
does not exist`.

- Causa: en Supabase pgcrypto vive en el esquema `extensions`, pero las
  funciones `SECURITY DEFINER` fijaban `search_path=public`, así que no
  encontraban `gen_salt`/`crypt` (PIN) ni `digest`/`gen_random_bytes`
  (token de sesión).
- La migración asegura `create extension if not exists pgcrypto with
  schema extensions` y fija `search_path = public, extensions` en
  `_pos_token_hash`, `_pos_new_session`, `_pos_new_setup_session`,
  `pos_create_first_admin`, `pos_create_pin`, `pos_login` y
  `_pos_action_impl`, más un barrido sobre cualquier otra función de
  `public` que use pgcrypto. Trae autocomprobación de
  `crypt`/`gen_salt`/`digest`/`gen_random_bytes`.
- Las definiciones fuente en `schema.sql` y en las migraciones (1) a
  (5) ya quedaron con `search_path=public, extensions`, para que
  re-correrlas no reintroduzca el error.
- Verificación: en la página pública, **Registro del súper
  administrador** → crear con nombre, correo y PIN; debe entrar sin el
  error `gen_salt`. Después probar salir y volver a entrar con el PIN.

SQL exacto:

```sql
-- ============================================================
-- Migración 2026-12-21 (6): corrección pgcrypto / gen_salt
-- Error en producción al crear el súper administrador:
--   function gen_salt(unknown, integer) does not exist
-- Causa: en Supabase pgcrypto vive en el esquema "extensions",
-- pero las funciones SECURITY DEFINER fijaban
-- search_path=public, así que no encontraban gen_salt/crypt
-- (ni digest/gen_random_bytes, que se usan para sesiones).
-- Idempotente: se puede correr más de una vez sin duplicar ni
-- borrar datos. No cambia lógica, solo el search_path de las
-- funciones que usan pgcrypto.
-- ============================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Funciones que usan pgcrypto (crypt/gen_salt para el PIN,
-- digest para el hash del token y gen_random_bytes para el
-- token de sesión): deben buscar también en "extensions".
alter function public._pos_token_hash(text)
  set search_path = public, extensions;
alter function public._pos_new_session(uuid, text)
  set search_path = public, extensions;
alter function public._pos_new_setup_session(uuid, text)
  set search_path = public, extensions;
alter function public.pos_create_first_admin(text, text, text, text, text)
  set search_path = public, extensions;
alter function public.pos_create_pin(text, text, text, text)
  set search_path = public, extensions;
alter function public.pos_login(text, text, text, text)
  set search_path = public, extensions;
alter function public._pos_action_impl(text, text, jsonb)
  set search_path = public, extensions;

-- Barrido de seguridad: cualquier otra función de public cuyo
-- cuerpo use pgcrypto queda con el mismo search_path, por si
-- alguna definición futura lo reintroduce sin "extensions".
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prosrc ~ '\m(gen_salt|crypt|gen_random_bytes|digest)[[:space:]]*\('
  loop
    execute format('alter function %s set search_path = public, extensions', r.sig);
  end loop;
end $$;

-- Autocomprobación: con public, extensions en el search_path,
-- crypt/gen_salt ya resuelven. Si algo siguiera mal, la
-- migración truena aquí en vez de fallar al registrar.
do $$
begin
  perform set_config('search_path', 'public, extensions', true);
  perform crypt('comprobacion', gen_salt('bf', 4));
  perform digest('comprobacion', 'sha256');
  perform gen_random_bytes(8);
end $$;
```

## (7) Segundo súper administrador — 2026-12-22

Archivo: `supabase/migracion-2026-12-22-segundo-super-admin.sql`

- Chris pidió ser segundo súper administrador para revisar la versión
  publicada sin depender de la súper administradora ya registrada.
- Invita a **Chris** (`christov.proyectos@gmail.com`) con rol
  `super_administrador` (valor exacto del esquema), activo y sin PIN:
  él crea su PIN con **“Primera vez aquí: crear mi PIN”** y su primer
  acceso queda pendiente de aprobación según el flujo. Como súper
  administrador está exento de autorización fuera de horario.
- Idempotente: si el correo ya existe, solo actualiza el rol a
  `super_administrador` y lo activa, sin borrar PIN ni avatar.
- Registra el evento en **Usuarios → Informe de registros** solo al
  crear la invitación o cambiar el rol; re-correrla no duplica.
- Trae autocomprobación de que Chris quedó súper administrador activo.
- Ya incluida al final de `schema.sql`. Al publicar, conservar el
  `config.js` de Supabase (el del ZIP sigue con marcador `TU-PROYECTO`).

SQL exacto: ver el archivo de la migración.
