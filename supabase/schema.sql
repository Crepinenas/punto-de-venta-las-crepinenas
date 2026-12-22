-- ============================================================
-- Punto de venta Las Crepinenas — Supabase (plan gratuito)
-- Pega TODO este archivo en Supabase > SQL Editor > Run.
-- Seguridad: RLS activado y SIN políticas públicas. Nadie puede
-- leer/escribir tablas con la anon key. Todo pasa por funciones
-- RPC SECURITY DEFINER que validan sesión, rol y dispositivo.
-- El PIN se guarda SOLO como hash bcrypt (pgcrypto). Nunca en
-- texto plano y nunca se devuelve al cliente.
-- ============================================================
-- En Supabase pgcrypto vive en el esquema "extensions"; las
-- funciones que lo usan fijan search_path=public, extensions
-- (si no, truena: function gen_salt(unknown, integer) does not exist).
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
set search_path = public, extensions;

create table if not exists public.settings(
  id int primary key check(id=1),
  business_name text not null default 'Las Crepinenas',
  email text not null default 'lascrepinenas@gmail.com',
  whatsapp text not null default '+52 55 7834 4918',
  prep_minutes int not null default 18,
  table_count int not null default 8 check(table_count between 0 and 100),
  qr_enabled boolean not null default true,
  qr_token text not null default encode(gen_random_bytes(9),'hex'),
  mp_point_enabled boolean not null default false,
  mp_terminal_id text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.settings(id) values(1) on conflict(id) do nothing;
-- Migración: mesas y menú por QR en bases ya creadas.
alter table public.settings add column if not exists table_count int;
alter table public.settings add column if not exists qr_enabled boolean;
alter table public.settings add column if not exists qr_token text;
update public.settings set table_count=coalesce(table_count,8),
  qr_enabled=coalesce(qr_enabled,true),
  qr_token=case when qr_token is null or length(trim(qr_token))<8
                then encode(gen_random_bytes(9),'hex') else qr_token end
 where id=1;
alter table public.settings alter column table_count set default 8;
alter table public.settings alter column table_count set not null;
alter table public.settings alter column qr_enabled set default true;
alter table public.settings alter column qr_enabled set not null;
alter table public.settings alter column qr_token set default encode(gen_random_bytes(9),'hex');
alter table public.settings alter column qr_token set not null;

-- Migración: terminal Mercado Pago Point (Point Smart 2 amarilla con
-- pantalla, modo PDV). Aquí solo va el ID de la terminal, que no es
-- secreto. El Access Token y el secreto de webhooks de Mercado Pago
-- NUNCA van en esta tabla ni en GitHub: viven como secretos de la
-- Edge Function supabase/functions/mercado-pago-point.
alter table public.settings add column if not exists mp_point_enabled boolean;
alter table public.settings add column if not exists mp_terminal_id text;
update public.settings set mp_point_enabled=coalesce(mp_point_enabled,false),
  mp_terminal_id=coalesce(mp_terminal_id,'') where id=1;
alter table public.settings alter column mp_point_enabled set default false;
alter table public.settings alter column mp_point_enabled set not null;
alter table public.settings alter column mp_terminal_id set default '';
alter table public.settings alter column mp_terminal_id set not null;
alter table public.settings drop constraint if exists settings_mp_terminal_id_check;
alter table public.settings add constraint settings_mp_terminal_id_check
  check(mp_terminal_id='' or mp_terminal_id ~ '^[A-Za-z0-9_-]+__[A-Za-z0-9_-]+$');

create table if not exists public.staff_users(
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique check(email=lower(email)),
  role text not null check(role in ('super_administrador','administrador','gerencia','servicio')),
  can_deliver boolean not null default false,
  pin_hash text,
  active boolean not null default true,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

-- Migración de roles anteriores (cajero/cocina -> servicio) si se re-ejecuta
-- sobre una base ya creada. El administrador más antiguo pasa a súper
-- administrador si aún no existe ninguno.
alter table public.staff_users drop constraint if exists staff_users_role_check;
update public.staff_users set role='servicio' where role in ('cajero','cocina');
update public.staff_users set role='super_administrador'
 where id=(select id from public.staff_users where role='administrador' order by created_at limit 1)
   and not exists(select 1 from public.staff_users where role='super_administrador');
alter table public.staff_users add constraint staff_users_role_check
  check(role in ('super_administrador','administrador','gerencia','servicio'));

-- Migración: permiso de reparto por usuario, independiente del rol.
-- Quien lo tiene ve la pestaña Reparto (pedido, dirección y ruta en
-- Google Maps). Se designa en Usuarios; por defecto nadie reparte.
alter table public.staff_users add column if not exists can_deliver boolean;
update public.staff_users set can_deliver=coalesce(can_deliver,false);
alter table public.staff_users alter column can_deliver set default false;
alter table public.staff_users alter column can_deliver set not null;

create table if not exists public.devices(
  id text primary key,
  user_id uuid not null unique references public.staff_users(id) on delete cascade,
  approved boolean not null default false,
  label text not null default '',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table if not exists public.sessions(
  token_hash text primary key,
  user_id uuid not null references public.staff_users(id) on delete cascade,
  device_id text not null,
  expires_at timestamptz not null default now()+interval '30 days',
  created_at timestamptz not null default now()
);

create table if not exists public.products(
  id bigint generated always as identity primary key,
  name text not null unique,
  category text not null,
  price numeric(10,2) not null check(price>=0),
  description text not null default '',
  active boolean not null default true,
  available boolean not null default true,
  sort int not null default 0
);

create table if not exists public.orders(
  id uuid primary key default gen_random_uuid(),
  folio bigint generated always as identity unique,
  customer text not null default '',
  table_label text not null default '',
  order_type text not null default 'comer_aqui'
    check(order_type in ('comer_aqui','para_llevar','a_domicilio')),
  delivery_name text not null default '',
  delivery_phone text not null default '',
  delivery_address text not null default '',
  delivery_references text not null default '',
  delivery_maps_url text not null default '',
  delivery_lat double precision,
  delivery_lng double precision,
  delivery_location_confirmed boolean not null default false,
  delivery_distance_m int check(delivery_distance_m is null or delivery_distance_m>=0),
  delivery_fee numeric(10,2) not null default 0 check(delivery_fee>=0),
  delivery_fee_waived boolean not null default false,
  delivery_route_calculated boolean not null default false,
  constraint orders_delivery_maps_url_check check(
    delivery_maps_url='' or delivery_maps_url ~
      '^https://(maps\.app\.goo\.gl|goo\.gl/maps|maps\.google\.[a-z.]+|www\.google\.[a-z.]+/maps|google\.[a-z.]+/maps)(/.*)?$'
  ),
  constraint orders_delivery_coords_check check(
    (delivery_lat is null and delivery_lng is null)
    or (delivery_lat between -90 and 90 and delivery_lng between -180 and 180
        and not (delivery_lat=0 and delivery_lng=0))
  ),
  constraint orders_delivery_required_check check(
    order_type<>'a_domicilio' or (
      length(trim(delivery_name))>0
      and length(regexp_replace(delivery_phone,'[^0-9]','','g'))>=10
      and length(trim(delivery_address))>0
    )
  ),
  status text not null default 'espera' check(status in ('espera','aceptado','preparacion','lista','cobrar','pagada','cancelada')),
  special_request text not null default '',
  extra_amount numeric(10,2) not null default 0,
  extra_concept text not null default '',
  discount numeric(10,2) not null default 0,
  tip numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  reference_total numeric(10,2) not null default 0,
  is_staff_consumption boolean not null default false,
  staff_user_id uuid references public.staff_users(id) on delete set null,
  created_by uuid references public.staff_users(id) on delete set null,
  charged_by uuid references public.staff_users(id) on delete set null,
  estimated_minutes int not null default 18 check(estimated_minutes>0),
  queue_ahead int not null default 0 check(queue_ahead>=0),
  prep_minutes int not null default 18,
  prep_extra_minutes int not null default 0 check(prep_extra_minutes>=0),
  prep_started_at timestamptz,
  ready_at timestamptz,
  paid_at timestamptz,
  inventory_deducted boolean not null default false,
  table_no int check(table_no is null or table_no>0),
  joined_table_nos int[] not null default '{}',
  table_log jsonb not null default '[]'::jsonb,
  delivery_assigned_to uuid references public.staff_users(id) on delete set null,
  delivery_status text not null default 'pendiente'
    check(delivery_status in ('pendiente','en_ruta','entregado')),
  delivery_started_at timestamptz,
  delivery_delivered_at timestamptz,
  delivery_delivered_by uuid references public.staff_users(id) on delete set null,
  delivery_payment_method text
    check(delivery_payment_method is null
      or delivery_payment_method in ('efectivo','transferencia')),
  delivery_cash_tendered numeric(10,2)
    check(delivery_cash_tendered is null or delivery_cash_tendered>0),
  delivery_payment_set_by uuid references public.staff_users(id) on delete set null,
  delivery_payment_set_at timestamptz,
  split_mode text check(split_mode is null or split_mode in ('personas','articulos')),
  split_people int check(split_people is null or split_people between 2 and 20),
  source text not null default 'pos' check(source in ('pos','qr')),
  client_ref uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Migración para bases ya creadas: guardar el estimado calculado al recibirse.
alter table public.orders add column if not exists estimated_minutes int;
alter table public.orders add column if not exists queue_ahead int;
update public.orders set estimated_minutes=coalesce(estimated_minutes,prep_minutes,18),
  queue_ahead=coalesce(queue_ahead,0)
 where estimated_minutes is null or queue_ahead is null;
alter table public.orders alter column estimated_minutes set default 18;
alter table public.orders alter column estimated_minutes set not null;
alter table public.orders alter column queue_ahead set default 0;
alter table public.orders alter column queue_ahead set not null;

-- Migración: minutos extra que cocina agrega por atraso (+5/+10/+15).
-- Se cuentan aparte para avisar solo a quien metió la comanda, sin
-- confundirlo con el ajuste de prep_minutes al agregar productos.
alter table public.orders add column if not exists prep_extra_minutes int;
update public.orders set prep_extra_minutes=coalesce(prep_extra_minutes,0)
 where prep_extra_minutes is null or prep_extra_minutes<0;
alter table public.orders alter column prep_extra_minutes set default 0;
alter table public.orders alter column prep_extra_minutes set not null;
alter table public.orders drop constraint if exists orders_prep_extra_minutes_check;
alter table public.orders add constraint orders_prep_extra_minutes_check
  check(prep_extra_minutes>=0);

-- Migración para bases ya creadas: tipo de pedido (default comer aquí)
-- y datos obligatorios solo para pedidos a domicilio.
alter table public.orders add column if not exists order_type text;
alter table public.orders add column if not exists delivery_name text;
alter table public.orders add column if not exists delivery_phone text;
alter table public.orders add column if not exists delivery_address text;
alter table public.orders add column if not exists delivery_references text;
alter table public.orders add column if not exists delivery_maps_url text;
alter table public.orders add column if not exists delivery_lat double precision;
alter table public.orders add column if not exists delivery_lng double precision;
alter table public.orders add column if not exists delivery_location_confirmed boolean;
update public.orders set
  order_type=case when order_type in ('comer_aqui','para_llevar','a_domicilio')
                  then order_type else 'comer_aqui' end,
  delivery_name=coalesce(delivery_name,''),
  delivery_phone=coalesce(delivery_phone,''),
  delivery_address=coalesce(delivery_address,''),
  delivery_references=coalesce(delivery_references,''),
  delivery_maps_url=coalesce(delivery_maps_url,''),
  delivery_location_confirmed=coalesce(delivery_location_confirmed,false);
-- Si una base anterior tuviera a_domicilio sin datos, no se inventan:
-- vuelve a comer_aqui para poder aplicar la validación.
update public.orders set order_type='comer_aqui'
 where order_type='a_domicilio' and (
   length(trim(delivery_name))=0
   or length(regexp_replace(delivery_phone,'[^0-9]','','g'))<10
   or length(trim(delivery_address))=0);
update public.orders set delivery_name='',delivery_phone='',
  delivery_address='',delivery_references='',delivery_maps_url='',
  delivery_lat=null,delivery_lng=null,delivery_location_confirmed=false
 where order_type<>'a_domicilio';
-- Enlaces/coordenadas inválidos de una base anterior no se inventan:
-- se limpian para poder aplicar las validaciones del pin exacto.
update public.orders set delivery_maps_url=''
 where delivery_maps_url<>'' and delivery_maps_url !~
   '^https://(maps\.app\.goo\.gl|goo\.gl/maps|maps\.google\.[a-z.]+|www\.google\.[a-z.]+/maps|google\.[a-z.]+/maps)(/.*)?$';
update public.orders set delivery_lat=null,delivery_lng=null
 where (delivery_lat is null)<>(delivery_lng is null)
    or delivery_lat not between -90 and 90
    or delivery_lng not between -180 and 180
    or (delivery_lat=0 and delivery_lng=0);
alter table public.orders alter column order_type set default 'comer_aqui';
alter table public.orders alter column order_type set not null;
alter table public.orders alter column delivery_name set default '';
alter table public.orders alter column delivery_name set not null;
alter table public.orders alter column delivery_phone set default '';
alter table public.orders alter column delivery_phone set not null;
alter table public.orders alter column delivery_address set default '';
alter table public.orders alter column delivery_address set not null;
alter table public.orders alter column delivery_references set default '';
alter table public.orders alter column delivery_references set not null;
alter table public.orders alter column delivery_maps_url set default '';
alter table public.orders alter column delivery_maps_url set not null;
alter table public.orders alter column delivery_location_confirmed set default false;
alter table public.orders alter column delivery_location_confirmed set not null;
alter table public.orders drop constraint if exists orders_delivery_maps_url_check;
alter table public.orders add constraint orders_delivery_maps_url_check check(
  delivery_maps_url='' or delivery_maps_url ~
    '^https://(maps\.app\.goo\.gl|goo\.gl/maps|maps\.google\.[a-z.]+|www\.google\.[a-z.]+/maps|google\.[a-z.]+/maps)(/.*)?$'
);
alter table public.orders drop constraint if exists orders_delivery_coords_check;
alter table public.orders add constraint orders_delivery_coords_check check(
  (delivery_lat is null and delivery_lng is null)
  or (delivery_lat between -90 and 90 and delivery_lng between -180 and 180
      and not (delivery_lat=0 and delivery_lng=0))
);
alter table public.orders drop constraint if exists orders_order_type_check;
alter table public.orders add constraint orders_order_type_check
  check(order_type in ('comer_aqui','para_llevar','a_domicilio'));
alter table public.orders drop constraint if exists orders_delivery_required_check;
alter table public.orders add constraint orders_delivery_required_check check(
  order_type<>'a_domicilio' or (
    length(trim(delivery_name))>0
    and length(regexp_replace(delivery_phone,'[^0-9]','','g'))>=10
    and length(trim(delivery_address))>0
  )
);

-- Migración: mesa, origen y referencia única sin internet.
alter table public.orders add column if not exists table_no int;
alter table public.orders add column if not exists source text;
alter table public.orders add column if not exists client_ref uuid;
update public.orders set source=coalesce(nullif(source,''),'pos');
alter table public.orders alter column source set default 'pos';
alter table public.orders alter column source set not null;
alter table public.orders drop constraint if exists orders_source_check;
alter table public.orders add constraint orders_source_check check(source in ('pos','qr'));
create unique index if not exists orders_client_ref_uidx
  on public.orders(client_ref) where client_ref is not null;

-- Migración: mesas juntadas (grupo grande bajo una comanda) y bitácora
-- de movimientos de mesa (cambio de mesa / juntar / separar), con
-- fecha y quién lo hizo. La bitácora viaja en la comanda y se ve en
-- su historial.
alter table public.orders add column if not exists joined_table_nos int[];
alter table public.orders add column if not exists table_log jsonb;
update public.orders set joined_table_nos=coalesce(joined_table_nos,'{}'),
  table_log=coalesce(table_log,'[]'::jsonb)
 where joined_table_nos is null or table_log is null;
alter table public.orders alter column joined_table_nos set default '{}';
alter table public.orders alter column joined_table_nos set not null;
alter table public.orders alter column table_log set default '[]'::jsonb;
alter table public.orders alter column table_log set not null;

-- Migración: ruta de reparto. Asignado, estado y horas de salida/entrega.
alter table public.orders add column if not exists delivery_assigned_to uuid
  references public.staff_users(id) on delete set null;
alter table public.orders add column if not exists delivery_status text;
alter table public.orders add column if not exists delivery_started_at timestamptz;
alter table public.orders add column if not exists delivery_delivered_at timestamptz;
update public.orders set delivery_status=case
  when delivery_status in ('pendiente','en_ruta','entregado') then delivery_status
  else 'pendiente' end;
alter table public.orders alter column delivery_status set default 'pendiente';
alter table public.orders alter column delivery_status set not null;
alter table public.orders drop constraint if exists orders_delivery_status_check;
alter table public.orders add constraint orders_delivery_status_check
  check(delivery_status in ('pendiente','en_ruta','entregado'));

-- Migración: pago del reparto. Antes de salir se indica si el cliente
-- paga en efectivo al entregar (con cuánto paga, para llevar el
-- cambio) o si ya pagó por transferencia (el repartidor solo
-- confirma la entrega). También se registra quién entregó.
alter table public.orders add column if not exists delivery_delivered_by uuid
  references public.staff_users(id) on delete set null;
alter table public.orders add column if not exists delivery_payment_method text;
alter table public.orders add column if not exists delivery_cash_tendered numeric(10,2);
alter table public.orders add column if not exists delivery_payment_set_by uuid
  references public.staff_users(id) on delete set null;
alter table public.orders add column if not exists delivery_payment_set_at timestamptz;
update public.orders set delivery_payment_method=null
 where delivery_payment_method is not null
   and delivery_payment_method not in ('efectivo','transferencia');
update public.orders set delivery_cash_tendered=null
 where delivery_cash_tendered is not null and delivery_cash_tendered<=0;
alter table public.orders drop constraint if exists orders_delivery_payment_method_check;
alter table public.orders add constraint orders_delivery_payment_method_check
  check(delivery_payment_method is null
    or delivery_payment_method in ('efectivo','transferencia'));
alter table public.orders drop constraint if exists orders_delivery_cash_tendered_check;
alter table public.orders add constraint orders_delivery_cash_tendered_check
  check(delivery_cash_tendered is null or delivery_cash_tendered>0);

-- Migración: envío a domicilio por zona. El centro es Crepinenas
-- (19.3039395,-98.8890322); Chris redujo el
-- círculo de envío gratis a un radio de 1,500 m (1.5 km): dentro,
-- gratis en compra mínima de $200 de
-- productos (si no llega al mínimo, envío de $35); fuera del círculo,
-- el primer kilómetro fuera cuesta $35 y sube $15 cada kilómetro extra. La
-- distancia se calcula con el pin (haversine desde Crepinenas) y el
-- servidor recalcula el envío en cada total: el cliente nunca manda
-- el monto, solo las coordenadas (ubicadas al tocar “Calcular ruta”
-- desde la dirección escrita, del enlace de Maps o del pin puesto
-- en el mapa interno, sin salir a Google Maps). Sin coordenadas el envío queda por calcular ($0
-- provisional) hasta ubicar la dirección o confirmar el pin. Al dividir una cuenta a
-- domicilio, la nueva comanda lleva delivery_fee_waived para no
-- cobrar el envío dos veces (queda en la comanda original).
alter table public.orders add column if not exists delivery_distance_m int;
alter table public.orders add column if not exists delivery_fee numeric(10,2);
alter table public.orders add column if not exists delivery_fee_waived boolean;
update public.orders set
  delivery_distance_m=case when delivery_distance_m>=0 then delivery_distance_m end,
  delivery_fee=case when delivery_fee>=0 then delivery_fee else 0 end,
  delivery_fee_waived=coalesce(delivery_fee_waived,false)
    and order_type='a_domicilio';
alter table public.orders alter column delivery_fee set default 0;
alter table public.orders alter column delivery_fee set not null;
alter table public.orders alter column delivery_fee_waived set default false;
alter table public.orders alter column delivery_fee_waived set not null;
alter table public.orders drop constraint if exists orders_delivery_distance_m_check;
alter table public.orders add constraint orders_delivery_distance_m_check
  check(delivery_distance_m is null or delivery_distance_m>=0);
alter table public.orders drop constraint if exists orders_delivery_fee_check;
alter table public.orders add constraint orders_delivery_fee_check
  check(delivery_fee>=0);
alter table public.orders drop constraint if exists orders_delivery_fee_waived_check;
alter table public.orders add constraint orders_delivery_fee_waived_check
  check(not delivery_fee_waived or order_type='a_domicilio');
-- Sin cálculo automático: el monto solo aparece tras tocar
-- “Calcular ruta”. La bandera guarda ese toque; el servidor rechaza
-- coordenadas a domicilio sin ruta calculada (salvo cuenta dividida
-- con envío incluido en la comanda original).
alter table public.orders add column if not exists delivery_route_calculated boolean;
update public.orders set delivery_route_calculated=
  coalesce(delivery_route_calculated,false)
  or delivery_distance_m is not null or coalesce(delivery_fee_waived,false);
alter table public.orders alter column delivery_route_calculated set default false;
alter table public.orders alter column delivery_route_calculated set not null;
alter table public.orders drop constraint if exists orders_delivery_route_calculated_check;
alter table public.orders add constraint orders_delivery_route_calculated_check
  check(not delivery_route_calculated or order_type='a_domicilio');

-- Acciones ya procesadas (idempotencia del modo sin internet): si un
-- reintento trae la misma client_ref, se devuelve el resultado guardado
-- en vez de ejecutar dos veces (no se duplica comanda ni cobro).
create table if not exists public.processed_actions(
  client_ref uuid primary key,
  action text not null,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.order_items(
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_name text not null,
  category text not null default '',
  unit_price numeric(10,2) not null,
  qty int not null check(qty>0),
  options jsonb not null default '[]'::jsonb,
  note text not null default '',
  is_new boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.payments(
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  method text not null check(method in ('efectivo','tarjeta','transferencia')),
  amount numeric(10,2) not null check(amount>0),
  split_mode text check(split_mode is null or split_mode in ('personas','articulos')),
  payer_label text not null default '',
  split_index int check(split_index is null or split_index between 1 and 20),
  items jsonb not null default '[]'::jsonb,
  provider text not null default '',
  provider_order_id text not null default '',
  provider_payment_id text not null default '',
  provider_terminal_id text not null default '',
  created_by uuid references public.staff_users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Migración: cobro dividido por partes (entre personas o por artículo).
-- Cada pago parcial queda registrado; la comanda solo pasa a pagada
-- cuando la suma completa el total, sin cobrar de más ni repetir
-- artículos ya pagados.
alter table public.orders add column if not exists split_mode text;
alter table public.orders add column if not exists split_people int;
update public.orders set split_mode=null
 where split_mode is not null and split_mode not in ('personas','articulos');
update public.orders set split_people=null
 where split_people is not null and split_people not between 2 and 20;
alter table public.orders drop constraint if exists orders_split_mode_check;
alter table public.orders add constraint orders_split_mode_check
  check(split_mode is null or split_mode in ('personas','articulos'));
alter table public.orders drop constraint if exists orders_split_people_check;
alter table public.orders add constraint orders_split_people_check
  check(split_people is null or split_people between 2 and 20);
alter table public.payments add column if not exists split_mode text;
alter table public.payments add column if not exists payer_label text;
alter table public.payments add column if not exists split_index int;
alter table public.payments add column if not exists items jsonb;
update public.payments set
  split_mode=case when split_mode in ('personas','articulos') then split_mode else null end,
  payer_label=coalesce(payer_label,''),
  split_index=case when split_index between 1 and 20 then split_index else null end,
  items=case when jsonb_typeof(items)='array' then items else '[]'::jsonb end;
alter table public.payments alter column payer_label set default '';
alter table public.payments alter column payer_label set not null;
alter table public.payments alter column items set default '[]'::jsonb;
alter table public.payments alter column items set not null;
alter table public.payments drop constraint if exists payments_split_mode_check;
alter table public.payments add constraint payments_split_mode_check
  check(split_mode is null or split_mode in ('personas','articulos'));
alter table public.payments drop constraint if exists payments_split_index_check;
alter table public.payments add constraint payments_split_index_check
  check(split_index is null or split_index between 1 and 20);

-- Migración: conciliación con Mercado Pago Point. Cada pago con
-- terminal guarda proveedor, order/payment de Mercado Pago y terminal,
-- para no registrar dos veces el mismo cobro aunque el webhook se
-- repita o se revise el estado a mano.
alter table public.payments add column if not exists provider text;
alter table public.payments add column if not exists provider_order_id text;
alter table public.payments add column if not exists provider_payment_id text;
alter table public.payments add column if not exists provider_terminal_id text;
update public.payments set provider=coalesce(provider,''),
  provider_order_id=coalesce(provider_order_id,''),
  provider_payment_id=coalesce(provider_payment_id,''),
  provider_terminal_id=coalesce(provider_terminal_id,'');
alter table public.payments alter column provider set default '';
alter table public.payments alter column provider set not null;
alter table public.payments alter column provider_order_id set default '';
alter table public.payments alter column provider_order_id set not null;
alter table public.payments alter column provider_payment_id set default '';
alter table public.payments alter column provider_payment_id set not null;
alter table public.payments alter column provider_terminal_id set default '';
alter table public.payments alter column provider_terminal_id set not null;
create unique index if not exists payments_provider_order_uidx
  on public.payments(provider,provider_order_id)
  where provider<>'' and provider_order_id<>'';

-- Intentos de cobro en terminal: se crea uno antes de mandar el monto
-- a la Point; el webhook (o la revisión de estado) lo confirma y solo
-- entonces se inserta el pago y la comanda pasa a pagada.
create table if not exists public.terminal_payments(
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric(10,2) not null check(amount>0),
  external_reference text not null unique
    check(external_reference ~ '^[A-Za-z0-9_-]{1,64}$'),
  mp_order_id text unique,
  terminal_id text not null default '',
  status text not null default 'preparando'
    check(status in ('preparando','creada','en_terminal','procesada',
      'fallida','cancelada','expirada','requiere_revision','reembolsada')),
  mp_status text not null default '',
  mp_status_detail text not null default '',
  last_error text not null default '',
  created_by uuid references public.staff_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '5 minutes',
  paid_at timestamptz
);
create index if not exists terminal_payments_order_idx
  on public.terminal_payments(order_id,created_at desc);
-- Solo un cobro en terminal activo por comanda.
create unique index if not exists terminal_payments_one_active_uidx
  on public.terminal_payments(order_id)
  where status in ('preparando','creada','en_terminal','requiere_revision');

create table if not exists public.inventory_items(
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  unit text not null default 'pz',
  stock numeric(12,3) not null default 0,
  min_stock numeric(12,3) not null default 0,
  cost numeric(10,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.recipes(
  product_name text not null,
  inventory_id uuid not null references public.inventory_items(id) on delete cascade,
  qty_per_unit numeric(12,3) not null check(qty_per_unit>0),
  primary key(product_name, inventory_id)
);

create table if not exists public.expenses(
  id uuid primary key default gen_random_uuid(),
  concept text not null,
  category text not null default 'gasto',
  amount numeric(10,2) not null check(amount>=0),
  created_by uuid references public.staff_users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.staff_consumptions(
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.staff_users(id) on delete cascade,
  created_by uuid references public.staff_users(id) on delete set null,
  status text not null default 'pendiente' check(status in ('pendiente','confirmado','rechazado','cancelado')),
  items jsonb not null default '[]'::jsonb,
  special_request text not null default '',
  reference_total numeric(10,2) not null default 0,
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

-- Apertura de caja del día: solo la primera sesión del día de un
-- administrador, súper administrador o gerencia pregunta con cuánto se
-- inicia la caja. Queda una sola apertura por día (fecha en
-- America/Mexico_City); si ya se abrió, los demás entran directo a
-- En preparación. Sin apertura de hoy, el servidor rechaza las
-- operaciones de esos roles.
create table if not exists public.cash_openings(
  id uuid primary key default gen_random_uuid(),
  business_date date not null unique,
  opening_amount numeric(10,2) not null check(opening_amount>=0),
  opened_by uuid references public.staff_users(id) on delete set null,
  opened_at timestamptz not null default now()
);

-- Migración: productos agotados (available=false no se puede vender).
alter table public.products add column if not exists available boolean;
update public.products set available=coalesce(available,true);
alter table public.products alter column available set default true;
alter table public.products alter column available set not null;

-- Menú real (65 productos). Re-ejecutable sin duplicar.
insert into public.products(name,category,price,description,sort) values
('Lechera','Crepas dulces',38,'',1),
('Mermelada (fresa, zarzamora o piña)','Crepas dulces',38,'',2),
('Mermelada con Philadelphia','Crepas dulces',42,'',3),
('Nutella','Crepas dulces',45,'',4),
('Nutella con Philadelphia','Crepas dulces',48,'',5),
('Nutella con plátano','Crepas dulces',48,'',6),
('Cajeta','Crepas dulces',50,'',7),
('Cajeta con Philadelphia','Crepas dulces',55,'',8),
('Cajeta con nuez','Crepas dulces',55,'',9),
('Nutella con Philadelphia y fruta','Crepas dulces',60,'',10),
('Cajeta con Philadelphia y fruta','Crepas dulces',62,'',11),
('Kinder','Crepas premium',69,'Nutella, Philadelphia, Kinder Delice',12),
('Kinder con fruta','Crepas premium',75,'Nutella, Philadelphia, Kinder Delice y fruta natural',13),
('Baileys','Crepas premium',79,'Nutella, Philadelphia, Kinder Delice, fruta natural, helado, crema de whiskey Baileys y jarabe de chocolate',14),
('Gansito','Crepas premium',79,'Nutella, Philadelphia, Gansito Marinela, fruta natural, helado y jarabe de chocolate',15),
('Chongos zamoranos','Crepas premium',79,'Philadelphia, chongos zamoranos, lechera',16),
('Jamón con Philadelphia','Crepas saladas',70,'',17),
('Jamón con queso mozzarella o manchego','Crepas saladas',70,'',18),
('Jamón con queso mozzarella o manchego y Philadelphia','Crepas saladas',70,'',19),
('Hawaiana','Crepas saladas',70,'Queso mozzarella o manchego, jamón, piña y aderezos',20),
('Crepizza','Crepas saladas',75,'Salsa tipo concassé, queso mozzarella, pepperoni y aderezos',21),
('Champiñones','Crepas saladas',75,'Queso mozzarella, champiñones y aderezos',22),
('Burbuwaffle','Burbuwaffles',80,'Waffle tipo burbuja con fruta natural, helado, crema batida, barquillo de chocolate, chispas y topping a elegir',23),
('Topping burbuwaffle','Burbuwaffles',5,'Chocoretas, Kranky, M&M''s, Luneta, KitKat, Oreo, fruta o granola',24),
('Frappé clásico','Frappés base leche',58,'',25),
('Frappé de vainilla','Frappés base leche',58,'',26),
('Frappé de fresa','Frappés base leche',63,'',27),
('Frappé de cajeta','Frappés base leche',63,'',28),
('Frappé de Oreo','Frappés base leche',63,'',29),
('Frappé de chocolate','Frappés base leche',63,'',30),
('Frappé de Baileys','Frappés base leche',68,'',31),
('Frappé de mazapán','Frappés base leche',68,'',32),
('Malteada de vainilla','Malteadas',58,'',33),
('Malteada de fresa','Malteadas',65,'',34),
('Malteada de chocolate','Malteadas',65,'',35),
('Malteada de Oreo','Malteadas',65,'',36),
('Malteada de cajeta','Malteadas',65,'',37),
('Malteada de Gansito','Malteadas',70,'',38),
('Malteada de Nutella','Malteadas',70,'',39),
('Malteada de Baileys','Malteadas',70,'',40),
('Malteada de Kinder Delice','Malteadas',70,'',41),
('Malteada de mazapán','Malteadas',70,'',42),
('Mango - Alegría','Frappés base agua',45,'',43),
('Mora chicle - Tristeza','Frappés base agua',45,'',44),
('Piña chamoy - Ansiedad','Frappés base agua',45,'',45),
('Uva zarzamora - Temor','Frappés base agua',45,'',46),
('Café americano','Bebidas calientes',25,'',47),
('Café con leche','Bebidas calientes',25,'',48),
('Café capuchino','Bebidas calientes',35,'',49),
('Chocolate','Bebidas calientes',38,'',50),
('Mocha','Bebidas calientes',38,'',51),
('Chai tea latte','Bebidas calientes',38,'',52),
('Caramelo macchiato','Bebidas calientes',40,'',53),
('Las nenis','Combos para acompañar',158,'3 crepas de Nutella con fresa',54),
('Mosqueteros','Combos para acompañar',158,'3 frappés de vainilla',55),
('Dúo perfecto','Combos para acompañar',210,'2 frappés clásicos y 2 crepas de Nutella con fruta',56),
('Familiar','Combos para acompañar',278,'1 crepizza + 1 crepa Kinder con fruta + 1 crepa Gansito + 1 burbuwaffle',57),
('Clásico dulce','Combos individuales',65,'Crepa de Nutella + café americano',58),
('Luau delicioso','Combos individuales',100,'Crepa hawaiana + frappé base agua',59),
('Dulce tentación','Combos individuales',110,'Crepa Baileys + frappé clásico o café capuchino',60),
('Infantil','Combos individuales',125,'Crepa de Gansito + malteada Kinder o Gansito',61),
('Plátanos fritos','Antojo de más',55,'Orden de dos plátanos con crema, lechera, mermelada, chispas y crema batida',62),
('Papas a la francesa','Antojo de más',50,'Orden grande con ketchup, mayonesa, queso amarillo y salsa Valentina',63),
('Fresas con crema','Antojo de más',70,'Vaso de 16 oz con base crema con lechera, Nutella, crema batida y topping a elegir',64),
('Topping extra','Antojo de más',5,'Chocoretas, Kranky, M&M''s, Luneta, KitKat u Oreo',65)
on conflict(name) do update set category=excluded.category, description=excluded.description, sort=excluded.sort;

-- RLS: cerrado. Sin políticas = sin acceso directo con anon key.
alter table public.settings enable row level security;
alter table public.staff_users enable row level security;
alter table public.devices enable row level security;
alter table public.sessions enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.inventory_items enable row level security;
alter table public.recipes enable row level security;
alter table public.expenses enable row level security;
alter table public.staff_consumptions enable row level security;
alter table public.processed_actions enable row level security;
alter table public.cash_openings enable row level security;
alter table public.terminal_payments enable row level security;
revoke all on all tables in schema public from anon, authenticated;

-- ---------- helpers internos (no expuestos) ----------
create or replace function public._pos_token_hash(p_token text) returns text
language sql immutable set search_path=public, extensions as $$ select encode(digest(coalesce(p_token,''),'sha256'),'hex') $$;

create or replace function public._pos_session_user(p_token text) returns public.staff_users
language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users;
begin
  select su.* into u from public.sessions s join public.staff_users su on su.id=s.user_id
   where s.token_hash=public._pos_token_hash(p_token) and s.expires_at>now() and su.active;
  if not found then raise exception 'Sesión vencida. Entra de nuevo.'; end if;
  return u;
end $$;

create or replace function public._pos_new_session(p_user uuid, p_device text) returns text
language plpgsql security definer set search_path=public, extensions as $$
declare t text := encode(gen_random_bytes(32),'hex');
begin
  insert into public.sessions(token_hash,user_id,device_id) values(public._pos_token_hash(t),p_user,p_device);
  update public.devices set last_seen_at=now() where id=p_device;
  return t;
end $$;

create or replace function public._pos_check_pin_format(p_pin text) returns void
language plpgsql as $$
begin
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then raise exception 'El PIN debe tener de 4 a 6 dígitos, solo números.'; end if;
end $$;

create or replace function public._pos_bind_device(p_user uuid, p_device text, p_label text, p_approved boolean) returns void
language plpgsql security definer set search_path=public, extensions as $$
declare d public.devices;
begin
  if p_device is null or length(p_device)<8 then raise exception 'Dispositivo no válido.'; end if;
  select * into d from public.devices where id=p_device;
  if found and d.user_id<>p_user then raise exception 'Este dispositivo ya está vinculado a otro usuario. El administrador debe liberarlo.'; end if;
  if exists(select 1 from public.devices where user_id=p_user and id<>p_device) then
    raise exception 'Ya tienes un dispositivo vinculado. El administrador debe liberarlo antes de usar otro.';
  end if;
  insert into public.devices(id,user_id,approved,label) values(p_device,p_user,p_approved,coalesce(p_label,''))
  on conflict(id) do update set label=excluded.label, last_seen_at=now();
end $$;

-- Distancia en línea recta (haversine) desde el centro, Crepinenas
-- (19.3039395,-98.8890322), hasta el pin de entrega. El cliente toca
-- “Calcular ruta” (o pone el pin en el mapa interno) y manda solo
-- delivery_lat/delivery_lng; aquí se recalcula todo en el servidor.
create or replace function public._pos_delivery_distance_m(
  p_lat double precision,p_lng double precision)
returns double precision language sql immutable as $$
  select case when p_lat is null or p_lng is null then null
    else 6371000*2*asin(least(1,sqrt(
      power(sin(radians(p_lat-19.3039395)/2),2)
      + cos(radians(19.3039395))*cos(radians(p_lat))
        *power(sin(radians(p_lng-(-98.8890322))/2),2)))) end
$$;

-- Tarifa de envío: dentro del círculo de 1,500 m, gratis en compra
-- mínima de $200 de productos (sin llegar al mínimo, $35); fuera,
-- primer kilómetro fuera $35 y +$15 cada kilómetro extra. Sin pin, $0 provisional
-- (por calcular). Cuenta dividida (waived): el envío ya va en la
-- comanda original.
create or replace function public._pos_delivery_fee(
  p_order_type text,p_lat double precision,p_lng double precision,
  p_subtotal numeric,p_waived boolean,p_staff boolean)
returns numeric language sql immutable as $$
  select case
    when p_order_type<>'a_domicilio' or coalesce(p_staff,false)
         or coalesce(p_waived,false) then 0
    when d.dist is null then 0
    when d.dist<=1500.01 then
      case when coalesce(p_subtotal,0)>=200 then 0 else 35 end
    else 35+case when d.dist<=2500.01 then 0
      else ceil((d.dist-2500-0.01)/1000)*15 end
  end
  from (select public._pos_delivery_distance_m(p_lat,p_lng) as dist) d
$$;

create or replace function public._pos_recalc_order(p_order uuid) returns void
language plpgsql security definer set search_path=public, extensions as $$
declare o public.orders; sub numeric; fee numeric; dist double precision;
begin
  select * into o from public.orders where id=p_order;
  select coalesce(sum(unit_price*qty),0) into sub from public.order_items where order_id=p_order;
  fee:=public._pos_delivery_fee(o.order_type,o.delivery_lat,o.delivery_lng,
    sub,o.delivery_fee_waived,o.is_staff_consumption);
  dist:=case when o.order_type='a_domicilio'
    then public._pos_delivery_distance_m(o.delivery_lat,o.delivery_lng) end;
  update public.orders set
    delivery_distance_m=case when dist is null then null else round(dist)::int end,
    delivery_fee=fee,
    reference_total=round(sub+o.extra_amount+fee,2),
    total=case when o.is_staff_consumption then 0
      else round(greatest(sub+o.extra_amount-o.discount,0)+fee+o.tip,2) end,
    updated_at=now() where id=p_order;
end $$;

-- Combos: productos incluidos que se revisan uno por uno. Es la
-- misma tabla que COMBO_COMPONENTS en app.js: si cambia aquí, cambia
-- allá. Solo hay grupos cuando el menú deja una variante abierta
-- (fruta, queso, topping, sabor o bebida a elegir). Si la descripción
-- ya fija el sabor/receta —p. ej. Mosqueteros: 3 frappés de vainilla—
-- groups va vacío, se marca fixed y el servidor rechaza cualquier
-- sabor distinto; solo se acepta la nota de preparación.
create or replace function public._pos_combo_components(p_name text)
returns jsonb language sql immutable as $$
  select case p_name
    when 'Las nenis' then '[{"name":"Crepa de Nutella con fresa","fixed":"Fruta fija: fresa","groups":[]},{"name":"Crepa de Nutella con fresa","fixed":"Fruta fija: fresa","groups":[]},{"name":"Crepa de Nutella con fresa","fixed":"Fruta fija: fresa","groups":[]}]'::jsonb
    when 'Mosqueteros' then '[{"name":"Frappé de vainilla","fixed":"Sabor fijo: vainilla","groups":[]},{"name":"Frappé de vainilla","fixed":"Sabor fijo: vainilla","groups":[]},{"name":"Frappé de vainilla","fixed":"Sabor fijo: vainilla","groups":[]}]'::jsonb
    when 'Dúo perfecto' then '[{"name":"Frappé clásico","fixed":"Sabor fijo: clásico","groups":[]},{"name":"Frappé clásico","fixed":"Sabor fijo: clásico","groups":[]},{"name":"Crepa de Nutella con fruta","groups":[{"label":"Fruta natural","opts":["Fresa","Plátano","Durazno"]}]},{"name":"Crepa de Nutella con fruta","groups":[{"label":"Fruta natural","opts":["Fresa","Plátano","Durazno"]}]}]'::jsonb
    when 'Familiar' then '[{"name":"Crepizza","fixed":"Receta fija: crepizza","groups":[]},{"name":"Crepa Kinder con fruta","groups":[{"label":"Fruta natural","opts":["Fresa","Plátano","Durazno"]}]},{"name":"Crepa Gansito","groups":[{"label":"Fruta natural","opts":["Fresa","Plátano","Durazno"]}]},{"name":"Burbuwaffle","groups":[{"label":"Fruta natural","opts":["Fresa","Plátano","Durazno"]},{"label":"Topping","opts":["Chocoretas","Kranky","M&M''s","Luneta","KitKat","Oreo","Fruta","Granola"]}]}]'::jsonb
    when 'Clásico dulce' then '[{"name":"Crepa de Nutella","fixed":"Receta fija: Nutella","groups":[]},{"name":"Café americano","fixed":"Bebida fija: café americano","groups":[]}]'::jsonb
    when 'Luau delicioso' then '[{"name":"Crepa hawaiana","groups":[{"label":"Queso","opts":["Mozzarella","Manchego"]}]},{"name":"Frappé base agua","groups":[{"label":"Sabor del frappé base agua","opts":["Mango - Alegría","Mora chicle - Tristeza","Piña chamoy - Ansiedad","Uva zarzamora - Temor"]}]}]'::jsonb
    when 'Dulce tentación' then '[{"name":"Crepa Baileys","groups":[{"label":"Fruta natural","opts":["Fresa","Plátano","Durazno"]}]},{"name":"Bebida del combo","groups":[{"label":"Bebida","opts":["Frappé clásico","Café capuchino"]}]}]'::jsonb
    when 'Infantil' then '[{"name":"Crepa de Gansito","groups":[{"label":"Fruta natural","opts":["Fresa","Plátano","Durazno"]}]},{"name":"Malteada del combo","groups":[{"label":"Malteada","opts":["Kinder","Gansito"]}]}]'::jsonb
    else null end
$$;

-- Valida que un combo traiga la revisión de TODOS sus
-- productos: 2 frappés y 2 crepas = 4 entradas; 6 productos = 6
-- entradas; y por cada combo de la cantidad. La app manda una línea
-- por combo (qty=1), pero también se acepta qty>1 con las entradas
-- de cada combo (Combo 1, Combo 2, …).
create or replace function public._pos_validate_item_options(
  p_name text,p_qty int,p_options jsonb)
returns void language plpgsql immutable as $$
declare
  comps jsonb; comp jsonb; grp jsonb; entry jsonb; choice jsonb;
  unit int; ci int; gi int; total_same int; seen_same int;
  display_name text; expected_label text; expected_value text;
  legacy_expected_value text; note text; parts text; legacy_parts text;
begin
  if p_options is null or jsonb_typeof(p_options)<>'array' then
    raise exception 'Opciones no válidas para %.',p_name;
  end if;
  comps:=public._pos_combo_components(p_name);
  if comps is null then
    for entry in select * from jsonb_array_elements(p_options) loop
      if jsonb_typeof(entry)<>'object'
         or coalesce(entry->>'label','')=''
         or entry->>'value' is null then
        raise exception 'Opciones no válidas para %.',p_name;
      end if;
    end loop;
    return;
  end if;
  if p_qty is null or p_qty<1 or p_qty>50 then
    raise exception 'Cantidad no válida para el combo %.',p_name;
  end if;
  if jsonb_array_length(p_options)<>p_qty*jsonb_array_length(comps) then
    raise exception 'Revisa cada producto del combo % (% producto(s) por combo).',
      p_name,jsonb_array_length(comps);
  end if;
  for unit in 1..p_qty loop
    for ci in 0..jsonb_array_length(comps)-1 loop
      comp:=comps->ci;
      select count(*) into total_same
        from jsonb_array_elements(comps) e where e->>'name'=comp->>'name';
      select count(*) into seen_same
        from jsonb_array_elements(comps) with ordinality e(elem,ord)
       where ord<=ci+1 and elem->>'name'=comp->>'name';
      display_name:=comp->>'name'
        ||case when total_same>1 then ' '||seen_same else '' end;
      expected_label:=case when p_qty>1 then 'Combo '||unit||' · ' else '' end
        ||display_name;
      entry:=p_options->((unit-1)*jsonb_array_length(comps)+ci);
      if jsonb_typeof(entry)<>'object'
         or case when coalesce(entry->>'combo_unit','')~'^[0-9]+$'
              then (entry->>'combo_unit')::int else -1 end<>unit
         or case when coalesce(entry->>'component_index','')~'^[0-9]+$'
              then (entry->>'component_index')::int else -1 end<>ci+1
         or entry->>'component' is distinct from display_name
         or entry->>'label' is distinct from expected_label
         or case when jsonb_typeof(entry->'choices')='array'
              then jsonb_array_length(entry->'choices') else -1 end
              <>jsonb_array_length(comp->'groups') then
        raise exception 'Falta revisar % del combo %.',display_name,p_name;
      end if;
      note:=coalesce(entry->>'note','');
      if length(note)>200 or note<>btrim(note) then
        raise exception 'Nota no válida para % del combo %.',display_name,p_name;
      end if;
      parts:=coalesce(comp->>'fixed','');
      legacy_parts:='';
      for gi in 0..jsonb_array_length(comp->'groups')-1 loop
        grp:=(comp->'groups')->gi;
        choice:=(entry->'choices')->gi;
        if jsonb_typeof(choice)<>'object'
           or choice->>'label' is distinct from grp->>'label'
           or not exists(select 1 from jsonb_array_elements_text(grp->'opts') o
                          where o=choice->>'value') then
          raise exception 'Selecciona % para % del combo %.',
            grp->>'label',display_name,p_name;
        end if;
        parts:=parts||case when parts='' then '' else ' · ' end
          ||(grp->>'label')||': '||(choice->>'value');
        legacy_parts:=legacy_parts
          ||case when legacy_parts='' then '' else ' · ' end
          ||(grp->>'label')||': '||(choice->>'value');
      end loop;
      if note<>'' then
        parts:=parts||case when parts='' then '' else ' · ' end||'Nota: '||note;
        legacy_parts:=legacy_parts
          ||case when legacy_parts='' then '' else ' · ' end||'Nota: '||note;
      end if;
      expected_value:=case when parts='' then 'Como viene' else parts end;
      -- Valor anterior sin la marca "fijo": se acepta para no atorar
      -- acciones ya encoladas; choices igual debe venir vacío.
      legacy_expected_value:=case when legacy_parts='' then 'Como viene'
        else legacy_parts end;
      if entry->>'value' is distinct from expected_value
         and entry->>'value' is distinct from legacy_expected_value then
        raise exception 'Personalización no válida para % del combo %.',
          display_name,p_name;
      end if;
    end loop;
  end loop;
end $$;

create or replace function public._pos_insert_items(p_order uuid, p_items jsonb, p_is_new boolean) returns void
language plpgsql security definer set search_path=public, extensions as $$
declare it jsonb; pr public.products; item_qty int; item_options jsonb;
begin
  if p_items is null or jsonb_array_length(p_items)=0 then raise exception 'Agrega al menos un producto.'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into pr from public.products where name=it->>'name' and active and available;
    if not found then raise exception 'Producto agotado o no disponible: %', it->>'name'; end if;
    item_qty:=greatest(coalesce((it->>'qty')::int,1),1);
    item_options:=coalesce(it->'options','[]'::jsonb);
    perform public._pos_validate_item_options(pr.name,item_qty,item_options);
    insert into public.order_items(order_id,product_name,category,unit_price,qty,options,note,is_new)
    values(p_order,pr.name,pr.category,pr.price,item_qty,
      item_options,coalesce(it->>'note',''),p_is_new);
  end loop;
end $$;

create or replace function public._pos_deduct_inventory(p_order uuid) returns void
language plpgsql security definer set search_path=public, extensions as $$
begin
  if (select inventory_deducted from public.orders where id=p_order) then return; end if;
  update public.inventory_items inv set stock=inv.stock - agg.qty
  from (select r.inventory_id, sum(r.qty_per_unit*oi.qty) qty
          from public.order_items oi join public.recipes r on r.product_name=oi.product_name
         where oi.order_id=p_order group by r.inventory_id) agg
  where inv.id=agg.inventory_id;
  update public.orders set inventory_deducted=true where id=p_order;
end $$;

revoke all on function public._pos_token_hash(text), public._pos_session_user(text),
  public._pos_new_session(uuid,text), public._pos_check_pin_format(text),
  public._pos_bind_device(uuid,text,text,boolean),
  public._pos_delivery_distance_m(double precision,double precision),
  public._pos_delivery_fee(text,double precision,double precision,numeric,boolean,boolean),
  public._pos_recalc_order(uuid), public._pos_combo_components(text),
  public._pos_validate_item_options(text,int,jsonb),
  public._pos_insert_items(uuid,jsonb,boolean), public._pos_deduct_inventory(uuid) from public, anon, authenticated;

-- ---------- RPC públicas de acceso ----------
create or replace function public.pos_bootstrap_status() returns jsonb
language sql security definer set search_path=public, extensions as $$
  select jsonb_build_object('has_users', exists(select 1 from public.staff_users),
    'business_name',(select business_name from public.settings where id=1),
    'email',(select email from public.settings where id=1),
    'whatsapp',(select whatsapp from public.settings where id=1))
$$;

create or replace function public.pos_create_first_admin(p_name text,p_email text,p_pin text,p_device text,p_label text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; t text;
begin
  perform public._pos_check_pin_format(p_pin);
  if exists(select 1 from public.staff_users) then raise exception 'Ya existe el súper administrador. Pide una invitación.'; end if;
  insert into public.staff_users(name,email,role,can_deliver,pin_hash)
  values(trim(p_name),lower(trim(p_email)),'super_administrador',true,crypt(p_pin,gen_salt('bf',10))) returning * into u;
  perform public._pos_bind_device(u.id,p_device,p_label,true);
  t:=public._pos_new_session(u.id,p_device);
  return jsonb_build_object('token',t,'user',jsonb_build_object('id',u.id,'name',u.name,'email',u.email,'role',u.role,'can_deliver',u.can_deliver));
end $$;

create or replace function public.pos_create_pin(p_email text,p_pin text,p_device text,p_label text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; d public.devices;
begin
  perform public._pos_check_pin_format(p_pin);
  select * into u from public.staff_users where email=lower(trim(p_email)) and active;
  if not found then raise exception 'Ese correo no está invitado. Pide al administrador que te invite.'; end if;
  if u.pin_hash is not null then raise exception 'Ya creaste tu PIN. Entra con tu correo y PIN.'; end if;
  perform public._pos_bind_device(u.id,p_device,p_label,false);
  update public.staff_users set pin_hash=crypt(p_pin,gen_salt('bf',10)), failed_attempts=0, locked_until=null where id=u.id;
  select * into d from public.devices where id=p_device;
  return jsonb_build_object('pending_approval', not d.approved,
    'message', case when d.approved then 'PIN creado. Ya puedes entrar.' else 'PIN creado. Tu primer acceso lo aprueba el administrador en Usuarios.' end);
end $$;

create or replace function public.pos_login(p_email text,p_pin text,p_device text,p_label text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; d public.devices; t text;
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
  update public.staff_users set failed_attempts=0, locked_until=null where id=u.id;
  t:=public._pos_new_session(u.id,p_device);
  return jsonb_build_object('token',t,'user',jsonb_build_object('id',u.id,'name',u.name,'email',u.email,'role',u.role,'can_deliver',u.can_deliver));
end $$;

create or replace function public.pos_logout(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
begin delete from public.sessions where token_hash=public._pos_token_hash(p_token);
  return jsonb_build_object('ok',true); end $$;

-- ---------- estado completo (sincronización por consulta cada pocos segundos) ----------
create or replace function public.pos_get_state(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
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
   'me',jsonb_build_object('id',u.id,'name',u.name,'email',u.email,'role',u.role,'can_deliver',u.can_deliver),
   'cash_opening',case when can_manage then (
      select jsonb_build_object('business_date',co.business_date,
        'opening_amount',co.opening_amount,'opened_by',co.opened_by,
        'opened_by_name',(select name from public.staff_users where id=co.opened_by),
        'opened_at',co.opened_at)
        from public.cash_openings co
       where co.business_date=(now() at time zone 'America/Mexico_City')::date)
     else null end,
   'settings',(select case when is_admin then to_jsonb(s) else to_jsonb(s)-'qr_token' end from public.settings s where id=1),
   'products',coalesce((select jsonb_agg(to_jsonb(p) order by p.sort) from public.products p where p.active),'[]'::jsonb),
   'orders',coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select o.*, coalesce((select jsonb_agg(to_jsonb(oi) order by oi.created_at) from public.order_items oi where oi.order_id=o.id),'[]'::jsonb) items,
             coalesce((select jsonb_agg(to_jsonb(pay) order by pay.created_at) from public.payments pay where pay.order_id=o.id),'[]'::jsonb) payments,
             (select name from public.staff_users where id=o.created_by) created_by_name,
             (select name from public.staff_users where id=o.charged_by) charged_by_name,
             (select name from public.staff_users where id=o.staff_user_id) staff_name,
             (select name from public.staff_users where id=o.delivery_assigned_to) delivery_assigned_name,
             (select name from public.staff_users where id=o.delivery_delivered_by) delivery_delivered_by_name,
             (select name from public.staff_users where id=o.delivery_payment_set_by) delivery_payment_set_by_name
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
        'id',su.id,'name',su.name,'email',su.email,'role',su.role,'active',su.active,'can_deliver',su.can_deliver,
        'has_pin',su.pin_hash is not null,
        'device_id',(select id from public.devices where user_id=su.id),
        'device_approved',(select approved from public.devices where user_id=su.id),
        'device_label',(select label from public.devices where user_id=su.id)) order by su.created_at)
      from public.staff_users su),'[]'::jsonb)
     when u.role='gerencia' then coalesce((select jsonb_agg(jsonb_build_object('id',su.id,'name',su.name,'role',su.role,'can_deliver',su.can_deliver)) from public.staff_users su where su.active),'[]'::jsonb)
     else jsonb_build_array(jsonb_build_object('id',u.id,'name',u.name,'role',u.role,'can_deliver',u.can_deliver)) end,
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
create or replace function public._pos_estimated_minutes(p_queue_ahead int,p_base_minutes int default 18)
returns int language sql immutable as $$
  select greatest(coalesce(p_base_minutes,18),1)
       + case when coalesce(p_queue_ahead,0)<=0 then 0
              when p_queue_ahead=1 then 2
              else 5 + 3 * ((p_queue_ahead-2)/2) end
$$;

-- ---------- acciones ----------
create or replace function public._pos_action_impl(p_token text,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; is_admin boolean; is_super boolean; can_manage boolean;
  o public.orders; oid uuid; ofolio bigint; it jsonb; pay jsonb; total_pay numeric; c public.staff_consumptions; target public.staff_users;
  v_queue_ahead int; v_estimated int; v_base_minutes int;
  v_order_type text; v_delivery_name text; v_delivery_phone text;
  v_delivery_address text; v_delivery_references text;
  v_delivery_maps_url text; v_delivery_lat double precision;
  v_delivery_lng double precision; v_delivery_location_confirmed boolean;
  v_delivery_route_calculated boolean;
  v_table_no int; v_item jsonb; v_new_order uuid;
  v_joined int[]; v_added int[]; v_removed int[]; v_msg text;
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  v_queued_date date; v_cash public.cash_openings; v_cash_inserted boolean;
  v_paid numeric; v_remaining numeric; v_sum numeric; v_mode text;
  v_method text; v_tendered numeric; v_received numeric;
  v_people int; v_completed boolean; v_alloc jsonb; v_sim_alloc jsonb;
  v_selected numeric; v_subtotal numeric; v_expected numeric;
  v_all_allocated boolean; v_remaining_step numeric; v_used_indexes int[];
begin
  u:=public._pos_session_user(p_token);
  is_super:=u.role='super_administrador';
  is_admin:=u.role in ('super_administrador','administrador');
  can_manage:=u.role in ('super_administrador','administrador','gerencia');
  p_payload:=coalesce(p_payload,'{}'::jsonb);

  -- Sin apertura de caja de hoy, administrador/súper/gerencia no puede
  -- continuar operaciones. Servicio no se bloquea. Las acciones que se
  -- encolaron sin internet en un día anterior sí se aceptan al
  -- sincronizar (queued_at), para no perder ventas ya hechas.
  if can_manage and p_action in ('create_order','add_items','set_status','charge',
      'delivery_collect_done',
      'update_order','table_move','table_join','table_merge','table_split',
      'expense_create','expense_delete','create_consumption','cancel_consumption','purchase')
     and not exists(select 1 from public.cash_openings where business_date=v_today) then
    begin
      v_queued_date:=((p_payload->>'queued_at')::timestamptz at time zone 'America/Mexico_City')::date;
    exception when others then v_queued_date:=null;
    end;
    if v_queued_date is null or v_queued_date>=v_today then
      raise exception 'Primero abre la caja del día: sin abrir caja no se puede continuar operaciones.';
    end if;
  end if;

  if p_action='cash_open' then
    if not can_manage then
      raise exception 'Solo administrador, súper administrador o gerencia abre la caja.';
    end if;
    if coalesce(trim(p_payload->>'amount'),'')='' then
      raise exception 'Escribe con cuánto se inicia la caja (puede ser $0).';
    end if;
    if (p_payload->>'amount')::numeric<0 then
      raise exception 'El monto de apertura no puede ser negativo.';
    end if;
    -- Una sola apertura por día: si dos equipos abren a la vez, gana la
    -- primera y la segunda recibe la apertura que ya quedó.
    perform pg_advisory_xact_lock(hashtext('las_crepinenas_cash_open'));
    insert into public.cash_openings(business_date,opening_amount,opened_by)
    values(v_today,(p_payload->>'amount')::numeric,u.id)
    on conflict(business_date) do nothing
    returning * into v_cash;
    v_cash_inserted:=found;
    if not v_cash_inserted then
      select * into v_cash from public.cash_openings where business_date=v_today;
    end if;
    return jsonb_build_object('ok',true,'already_opened',not v_cash_inserted,
      'cash_opening',jsonb_build_object('business_date',v_cash.business_date,
        'opening_amount',v_cash.opening_amount,'opened_by',v_cash.opened_by,
        'opened_by_name',(select name from public.staff_users where id=v_cash.opened_by),
        'opened_at',v_cash.opened_at),
      'message',case when v_cash_inserted
        then 'Caja abierta con $'||trim(to_char(v_cash.opening_amount,'FM999999990.00'))||'.'
        else 'La caja de hoy ya estaba abierta con $'||trim(to_char(v_cash.opening_amount,'FM999999990.00'))||'.' end);

  elsif p_action='create_order' then
    -- Serializa el cálculo de cola para que dos comandas simultáneas no
    -- reciban el mismo lugar/estimado.
    perform pg_advisory_xact_lock(hashtext('las_crepinenas_order_queue'));
    select count(*)::int into v_queue_ahead from public.orders
     where status in ('espera','aceptado','preparacion');
    select prep_minutes into v_base_minutes from public.settings where id=1;
    v_estimated:=public._pos_estimated_minutes(v_queue_ahead,v_base_minutes);
    v_order_type:=case when p_payload->>'order_type' in ('para_llevar','a_domicilio')
                       then p_payload->>'order_type' else 'comer_aqui' end;
    v_delivery_name:=trim(coalesce(p_payload->>'delivery_name',''));
    v_delivery_phone:=trim(coalesce(p_payload->>'delivery_phone',''));
    v_delivery_address:=trim(coalesce(p_payload->>'delivery_address',''));
    v_delivery_references:=trim(coalesce(p_payload->>'delivery_references',''));
    v_delivery_maps_url:=trim(coalesce(p_payload->>'delivery_maps_url',''));
    v_delivery_lat:=case when coalesce(p_payload->>'delivery_lat','') ~
        '^-?[0-9]+(\.[0-9]+)?$' then (p_payload->>'delivery_lat')::double precision end;
    v_delivery_lng:=case when coalesce(p_payload->>'delivery_lng','') ~
        '^-?[0-9]+(\.[0-9]+)?$' then (p_payload->>'delivery_lng')::double precision end;
    v_delivery_location_confirmed:=coalesce(
      (p_payload->>'delivery_location_confirmed')::boolean,false);
    v_delivery_route_calculated:=coalesce(
      (p_payload->>'delivery_route_calculated')::boolean,false);
    if v_order_type='a_domicilio' and (
         length(v_delivery_name)=0
         or length(regexp_replace(v_delivery_phone,'[^0-9]','','g'))<10
         or length(v_delivery_address)=0) then
      raise exception 'Para A domicilio se requiere nombre, teléfono válido y dirección.';
    end if;
    if v_order_type='a_domicilio' and v_delivery_maps_url<>'' and v_delivery_maps_url !~
         '^https://(maps\.app\.goo\.gl|goo\.gl/maps|maps\.google\.[a-z.]+|www\.google\.[a-z.]+/maps|google\.[a-z.]+/maps)(/.*)?$' then
      raise exception 'El enlace de ubicación debe ser de Google Maps.';
    end if;
    if v_order_type='a_domicilio' and (
         (v_delivery_lat is null)<>(v_delivery_lng is null)
         or v_delivery_lat not between -90 and 90
         or v_delivery_lng not between -180 and 180
         or (v_delivery_lat=0 and v_delivery_lng=0)) then
      raise exception 'Las coordenadas del punto exacto no son válidas.';
    end if;
    if v_order_type='a_domicilio' and v_delivery_lat is not null
       and not v_delivery_route_calculated then
      raise exception 'Toca “Calcular ruta” para ver el monto del envío antes de enviar.';
    end if;
    if v_order_type<>'a_domicilio' then
      v_delivery_name:=''; v_delivery_phone:='';
      v_delivery_address:=''; v_delivery_references:='';
      v_delivery_maps_url:=''; v_delivery_lat:=null; v_delivery_lng:=null;
      v_delivery_location_confirmed:=false; v_delivery_route_calculated:=false;
    end if;
    v_table_no:=case when v_order_type='a_domicilio' then null
                     else nullif(p_payload->>'table_no','')::int end;
    if v_table_no is not null and (v_table_no<1 or v_table_no>
        coalesce((select table_count from public.settings where id=1),0)) then
      raise exception 'Esa mesa no existe.';
    end if;
    insert into public.orders(id,customer,table_label,table_no,source,client_ref,order_type,
      delivery_name,delivery_phone,delivery_address,delivery_references,
      delivery_maps_url,delivery_lat,delivery_lng,delivery_location_confirmed,
      delivery_route_calculated,special_request,extra_amount,extra_concept,discount,tip,created_by,
      estimated_minutes,queue_ahead,prep_minutes)
    values(coalesce(nullif(p_payload->>'client_ref','')::uuid,gen_random_uuid()),
      case when v_order_type='a_domicilio' then v_delivery_name
                else coalesce(p_payload->>'customer','') end,
      case when v_order_type='a_domicilio' then ''
           when v_table_no is not null then 'Mesa '||v_table_no
           else coalesce(p_payload->>'table_label','') end,
      v_table_no,'pos',nullif(p_payload->>'client_ref','')::uuid,
      v_order_type,v_delivery_name,v_delivery_phone,
      v_delivery_address,v_delivery_references,
      v_delivery_maps_url,v_delivery_lat,v_delivery_lng,
      v_delivery_location_confirmed,v_delivery_route_calculated,
      coalesce(p_payload->>'special_request',''),
      case when u.role='servicio' then 0 else coalesce((p_payload->>'extra_amount')::numeric,0) end,
      case when u.role='servicio' then '' else coalesce(p_payload->>'extra_concept','') end,
      case when u.role='servicio' then 0 else coalesce((p_payload->>'discount')::numeric,0) end,
      case when u.role='servicio' then 0 else coalesce((p_payload->>'tip')::numeric,0) end,u.id,
      v_estimated,v_queue_ahead,v_estimated) returning id,folio into oid,ofolio;
    perform public._pos_insert_items(oid,p_payload->'items',false);
    perform public._pos_recalc_order(oid);
    select * into o from public.orders where id=oid;
    select coalesce(sum(unit_price*qty),0) into v_subtotal
      from public.order_items where order_id=oid;
    return jsonb_build_object('ok',true,'order_id',oid,'folio',ofolio,
      'queue_ahead',v_queue_ahead,'estimated_minutes',v_estimated,
      'order_type',v_order_type,
      'delivery_name',v_delivery_name,'delivery_phone',v_delivery_phone,
      'delivery_address',v_delivery_address,
      'delivery_references',v_delivery_references,
      'delivery_maps_url',v_delivery_maps_url,
      'delivery_lat',v_delivery_lat,'delivery_lng',v_delivery_lng,
      'delivery_location_confirmed',v_delivery_location_confirmed,
      'delivery_distance_m',o.delivery_distance_m,
      'delivery_fee',o.delivery_fee,
      'delivery_fee_waived',o.delivery_fee_waived,
      'delivery_route_calculated',o.delivery_route_calculated,
      'delivery_purchase_subtotal',v_subtotal,'total',o.total,
      'message','Pedido recibido, tiempo estimado: '||v_estimated||' minutos');

  elsif p_action='add_items' then
    oid:=(p_payload->>'order_id')::uuid;
    -- Serializa cola/estado para recalcular el estimado sin carreras.
    perform pg_advisory_xact_lock(hashtext('las_crepinenas_order_queue'));
    select * into o from public.orders where id=oid for update;
    if not found then raise exception 'Comanda no disponible.'; end if;
    if u.role='servicio' then
      if o.created_by<>u.id or o.status not in ('espera','aceptado','preparacion','lista') then
        raise exception 'Solo puedes agregar productos a tus comandas activas.';
      end if;
    elsif not can_manage then
      raise exception 'Tu rol no puede agregar productos a comandas.';
    elsif o.status in ('pagada','cancelada') then
      raise exception 'Comanda no disponible.';
    end if;
    v_order_type:=case when p_payload->>'order_type' in ('comer_aqui','para_llevar','a_domicilio')
                       then p_payload->>'order_type' else o.order_type end;
    v_delivery_name:=trim(coalesce(p_payload->>'delivery_name',o.delivery_name,''));
    v_delivery_phone:=trim(coalesce(p_payload->>'delivery_phone',o.delivery_phone,''));
    v_delivery_address:=trim(coalesce(p_payload->>'delivery_address',o.delivery_address,''));
    v_delivery_references:=trim(coalesce(p_payload->>'delivery_references',o.delivery_references,''));
    v_delivery_maps_url:=trim(coalesce(p_payload->>'delivery_maps_url',o.delivery_maps_url,''));
    v_delivery_lat:=case when p_payload ? 'delivery_lat' then
        case when coalesce(p_payload->>'delivery_lat','') ~
          '^-?[0-9]+(\.[0-9]+)?$' then (p_payload->>'delivery_lat')::double precision end
      else o.delivery_lat end;
    v_delivery_lng:=case when p_payload ? 'delivery_lng' then
        case when coalesce(p_payload->>'delivery_lng','') ~
          '^-?[0-9]+(\.[0-9]+)?$' then (p_payload->>'delivery_lng')::double precision end
      else o.delivery_lng end;
    v_delivery_location_confirmed:=case
      when p_payload ? 'delivery_location_confirmed' then
        coalesce((p_payload->>'delivery_location_confirmed')::boolean,false)
      else o.delivery_location_confirmed end;
    v_delivery_route_calculated:=case
      when p_payload ? 'delivery_route_calculated' then
        coalesce((p_payload->>'delivery_route_calculated')::boolean,false)
      else o.delivery_route_calculated end;
    if v_order_type='a_domicilio' and (
         length(v_delivery_name)=0
         or length(regexp_replace(v_delivery_phone,'[^0-9]','','g'))<10
         or length(v_delivery_address)=0) then
      raise exception 'Para A domicilio se requiere nombre, teléfono válido y dirección.';
    end if;
    if v_order_type='a_domicilio' and v_delivery_maps_url<>'' and v_delivery_maps_url !~
         '^https://(maps\.app\.goo\.gl|goo\.gl/maps|maps\.google\.[a-z.]+|www\.google\.[a-z.]+/maps|google\.[a-z.]+/maps)(/.*)?$' then
      raise exception 'El enlace de ubicación debe ser de Google Maps.';
    end if;
    if v_order_type='a_domicilio' and (
         (v_delivery_lat is null)<>(v_delivery_lng is null)
         or v_delivery_lat not between -90 and 90
         or v_delivery_lng not between -180 and 180
         or (v_delivery_lat=0 and v_delivery_lng=0)) then
      raise exception 'Las coordenadas del punto exacto no son válidas.';
    end if;
    if v_order_type='a_domicilio' and v_delivery_lat is not null
       and not v_delivery_route_calculated and not o.delivery_fee_waived then
      raise exception 'Toca “Calcular ruta” para ver el monto del envío antes de enviar.';
    end if;
    if v_order_type<>'a_domicilio' then
      v_delivery_name:=''; v_delivery_phone:='';
      v_delivery_address:=''; v_delivery_references:='';
      v_delivery_maps_url:=''; v_delivery_lat:=null; v_delivery_lng:=null;
      v_delivery_location_confirmed:=false; v_delivery_route_calculated:=false;
    end if;
    update public.orders set order_type=v_order_type,
      delivery_name=v_delivery_name,delivery_phone=v_delivery_phone,
      delivery_address=v_delivery_address,
      delivery_references=v_delivery_references,
      delivery_maps_url=v_delivery_maps_url,
      delivery_lat=v_delivery_lat,delivery_lng=v_delivery_lng,
      delivery_location_confirmed=v_delivery_location_confirmed,
      delivery_route_calculated=v_delivery_route_calculated,
      delivery_payment_method=case when v_order_type='a_domicilio'
        then delivery_payment_method else null end,
      delivery_cash_tendered=case when v_order_type='a_domicilio'
        then delivery_cash_tendered else null end,
      delivery_payment_set_by=case when v_order_type='a_domicilio'
        then delivery_payment_set_by else null end,
      delivery_payment_set_at=case when v_order_type='a_domicilio'
        then delivery_payment_set_at else null end,
      delivery_fee_waived=case when v_order_type='a_domicilio'
        then delivery_fee_waived else false end,
      customer=case when v_order_type='a_domicilio' then v_delivery_name else customer end,
      table_label=case when v_order_type='a_domicilio' then '' else table_label end,
      updated_at=now()
     where id=oid;
    perform public._pos_insert_items(oid,p_payload->'items',true);
    if coalesce(p_payload->>'special_request','')<>'' then
      update public.orders set special_request=trim(both ' ·' from special_request||' · '||(p_payload->>'special_request')) where id=oid;
    end if;
    select count(*)::int into v_queue_ahead from public.orders
     where id<>oid and status in ('espera','aceptado','preparacion');
    select prep_minutes into v_base_minutes from public.settings where id=1;
    v_estimated:=public._pos_estimated_minutes(v_queue_ahead,v_base_minutes);
    if o.status in ('lista','cobrar') then
      -- Lo nuevo regresa a cocina en espera, marcado como Nuevo.
      update public.orders set status='espera',prep_started_at=null,ready_at=null,
        queue_ahead=v_queue_ahead,estimated_minutes=v_estimated,prep_minutes=v_estimated,
        delivery_status=case when delivery_status='entregado'
          then 'pendiente' else delivery_status end,
        delivery_delivered_at=case when delivery_status='entregado'
          then null else delivery_delivered_at end,
        delivery_delivered_by=case when delivery_status='entregado'
          then null else delivery_delivered_by end,
        updated_at=now()
       where id=oid;
    elsif o.status='preparacion' then
      update public.orders set queue_ahead=v_queue_ahead,estimated_minutes=v_estimated,
        prep_minutes=greatest(prep_minutes,v_estimated),updated_at=now()
       where id=oid;
    else
      update public.orders set queue_ahead=v_queue_ahead,estimated_minutes=v_estimated,
        prep_minutes=v_estimated,updated_at=now()
       where id=oid;
    end if;
    perform public._pos_recalc_order(oid);
    select * into o from public.orders where id=oid;
    select coalesce(sum(amount),0) into v_paid
      from public.payments where order_id=oid;
    if v_paid>o.total+0.001 then
      raise exception 'Con ese cambio el total quedaría menor a lo ya pagado. Revisa la comanda antes de agregar.';
    end if;
    select coalesce(sum(unit_price*qty),0) into v_subtotal
      from public.order_items where order_id=oid;
    return jsonb_build_object('ok',true,'order_id',oid,'folio',o.folio,
      'queue_ahead',v_queue_ahead,'estimated_minutes',v_estimated,
      'order_type',v_order_type,
      'delivery_name',v_delivery_name,'delivery_phone',v_delivery_phone,
      'delivery_address',v_delivery_address,
      'delivery_references',v_delivery_references,
      'delivery_maps_url',v_delivery_maps_url,
      'delivery_lat',v_delivery_lat,'delivery_lng',v_delivery_lng,
      'delivery_location_confirmed',v_delivery_location_confirmed,
      'delivery_distance_m',o.delivery_distance_m,
      'delivery_fee',o.delivery_fee,
      'delivery_fee_waived',o.delivery_fee_waived,
      'delivery_route_calculated',o.delivery_route_calculated,
      'delivery_purchase_subtotal',v_subtotal,'total',o.total,
      'message','Pedido recibido, tiempo estimado: '||v_estimated||' minutos');

  elsif p_action='set_status' then
    oid:=(p_payload->>'order_id')::uuid;
    select * into o from public.orders where id=oid for update;
    if not found then raise exception 'Comanda no encontrada.'; end if;
    if p_payload->>'status'='cerrar' then
      if u.role='servicio' and (o.created_by<>u.id
          or o.status not in ('espera','aceptado','preparacion','lista')) then
        raise exception 'Solo puedes cerrar tus comandas activas.';
      end if;
      if u.role<>'servicio' and not can_manage then
        raise exception 'Tu rol no puede cerrar comandas.';
      end if;
      if o.status in ('espera','aceptado','preparacion') then
        update public.orders set status='lista',ready_at=now(),updated_at=now() where id=oid;
        return jsonb_build_object('ok',true,'status','lista',
          'message','Comanda cerrada y pasada a Órdenes listas.');
      elsif o.status='lista' then
        update public.orders set status='cobrar',updated_at=now() where id=oid;
        return jsonb_build_object('ok',true,'status','cobrar',
          'message','Comanda cerrada y pasada a Cobrar. Servicio no cobra.');
      else
        raise exception 'Esa comanda ya no está activa.';
      end if;
    end if;
    if not can_manage then raise exception 'Tu rol no gestiona pedidos; solo agrega comandas y cierra las tuyas activas.'; end if;
    -- Aceptar el pedido lo pasa automático a En preparación con
    -- 18 minutos; ya no existe el paso “Iniciar preparación”.
    -- El tiempo extra se agrega en preparación con add_minutes.
    if p_payload->>'status' in ('aceptado','preparacion')
       and o.status in ('espera','aceptado') then
      update public.orders set status='preparacion',prep_started_at=now(),
        prep_minutes=18,prep_extra_minutes=0,updated_at=now() where id=oid;
      update public.order_items set is_new=false where order_id=oid;
    elsif p_payload->>'status'='add_minutes' and o.status='preparacion' then
      update public.orders set prep_minutes=prep_minutes+coalesce((p_payload->>'minutes')::int,5),
        prep_extra_minutes=prep_extra_minutes+coalesce((p_payload->>'minutes')::int,5),
        updated_at=now() where id=oid;
    elsif p_payload->>'status'='lista' and o.status='preparacion' then
      update public.orders set status='lista',ready_at=now(),updated_at=now() where id=oid;
    elsif p_payload->>'status'='cobrar' and o.status='lista' then
      update public.orders set status='cobrar',updated_at=now() where id=oid;
    elsif p_payload->>'status'='cancelada' and o.status<>'pagada' then
      if exists(select 1 from public.payments where order_id=oid) then
        raise exception 'No se puede cancelar: esta comanda ya tiene pagos registrados.';
      end if;
      update public.orders set status='cancelada',updated_at=now() where id=oid;
      update public.staff_consumptions set status='cancelado' where order_id=oid and status='confirmado';
    else raise exception 'Ese cambio de estado no aplica ahora.'; end if;
    return jsonb_build_object('ok',true);

  elsif p_action='update_order' then
    if not can_manage then raise exception 'Tu rol no puede modificar comandas.'; end if;
    oid:=(p_payload->>'order_id')::uuid;
    select * into o from public.orders where id=oid for update;
    if not found or o.status in ('pagada','cancelada') then
      raise exception 'Comanda no disponible.'; end if;
    if exists(select 1 from public.payments where order_id=oid) and (
         (p_payload->>'discount' is not null and (p_payload->>'discount')::numeric<>o.discount)
      or (p_payload->>'tip' is not null and (p_payload->>'tip')::numeric<>o.tip)
      or (p_payload->>'extra_amount' is not null and (p_payload->>'extra_amount')::numeric<>o.extra_amount)) then
      raise exception 'Ya hay pagos registrados: no se puede cambiar descuento, propina ni extra.';
    end if;
    update public.orders set
      discount=coalesce((p_payload->>'discount')::numeric,discount),
      tip=coalesce((p_payload->>'tip')::numeric,tip),
      extra_amount=coalesce((p_payload->>'extra_amount')::numeric,extra_amount),
      extra_concept=coalesce(p_payload->>'extra_concept',extra_concept),
      special_request=coalesce(p_payload->>'special_request',special_request), updated_at=now()
     where id=oid and status not in ('pagada','cancelada');
    if not found then raise exception 'Comanda no disponible.'; end if;
    perform public._pos_recalc_order(oid);
    return jsonb_build_object('ok',true);

  elsif p_action='charge' then
    if not can_manage then raise exception 'Tu rol no puede cobrar.'; end if;
    oid:=(p_payload->>'order_id')::uuid;
    -- La fila queda bloqueada: dos equipos no pueden cobrar la misma
    -- parte ni pasarse del total al mismo tiempo.
    select * into o from public.orders where id=oid for update;
    if not found or o.status='pagada' or o.status='cancelada' then
      raise exception 'Comanda no disponible para cobrar.'; end if;
    perform public._pos_recalc_order(oid);
    select * into o from public.orders where id=oid;
    if exists(select 1 from public.terminal_payments tp where tp.order_id=oid
        and tp.status in ('preparando','creada','en_terminal','requiere_revision')) then
      raise exception 'Hay un cobro esperando en la terminal Mercado Pago Point. Espera su confirmación o cancélalo antes de cobrar por otro medio.';
    end if;
    if o.is_staff_consumption then
      if o.total<>0 then raise exception 'El consumo del equipo debe cobrarse en $0.'; end if;
      update public.orders set status='pagada',paid_at=now(),charged_by=u.id,updated_at=now() where id=oid;
      perform public._pos_deduct_inventory(oid);
      return jsonb_build_object('ok',true,'folio',o.folio,'paid_total',0,
        'remaining',0,'completed',true,'message','Cobro completado.');
    end if;

    select coalesce(sum(amount),0) into v_paid from public.payments where order_id=oid;
    v_remaining:=round(o.total-v_paid,2);
    if v_remaining<=0 then
      if v_paid>0 then
        raise exception 'Esta comanda ya está pagada por completo.';
      end if;
      update public.orders set status='pagada',paid_at=now(),charged_by=u.id,updated_at=now() where id=oid;
      perform public._pos_deduct_inventory(oid);
      return jsonb_build_object('ok',true,'folio',o.folio,'paid_total',0,
        'remaining',0,'completed',true,'message','Cobro completado.');
    end if;
    if p_payload->'payments' is null
       or jsonb_typeof(p_payload->'payments')<>'array'
       or jsonb_array_length(p_payload->'payments')=0 then
      raise exception 'Escribe un monto mayor a $0 para cobrar.';
    end if;
    v_mode:=nullif(p_payload->>'split_mode','');
    if v_mode is null then
      select nullif(x->>'split_mode','') into v_mode
        from jsonb_array_elements(p_payload->'payments') x
       where nullif(x->>'split_mode','') is not null limit 1;
    end if;
    if v_mode is not null and v_mode not in ('personas','articulos') then
      raise exception 'Elige dividir entre personas o por artículo.';
    end if;
    if o.split_mode is not null and v_mode is not null and o.split_mode<>v_mode then
      raise exception 'Esta comanda ya empezó a dividirse %; continúa con esa opción para no cobrar de más.',
        case when o.split_mode='personas' then 'entre personas' else 'por artículo' end;
    end if;
    v_people:=case when v_mode='personas'
      then coalesce(nullif(p_payload->>'split_people','')::int,o.split_people) end;
    if v_mode='personas' then
      if v_people is null or v_people<2 or v_people>20 then
        raise exception 'Elige entre cuántas personas se divide (2 a 20).';
      end if;
      if o.split_people is not null and o.split_people<>v_people then
        raise exception 'La división ya empezó entre % personas; no se puede cambiar el número.', o.split_people;
      end if;
    end if;

    select coalesce(sum(round((x->>'amount')::numeric,2)),0) into v_sum
      from jsonb_array_elements(p_payload->'payments') x
     where coalesce((x->>'amount')::numeric,0)>0;
    if v_sum<=0 then raise exception 'Escribe un monto mayor a $0 para cobrar.'; end if;
    if v_sum>v_remaining+0.001 then
      raise exception 'No se puede cobrar de más: faltan $% y esta parte suma $%.',
        trim(to_char(v_remaining,'FM999999990.00')),
        trim(to_char(v_sum,'FM999999990.00'));
    end if;
    if v_sum<v_remaining-0.001 and v_mode is null then
      raise exception 'Los pagos deben sumar el saldo restante ($%) o usa Dividir pago para cobrar por partes.',
        trim(to_char(v_remaining,'FM999999990.00'));
    end if;

    select coalesce(array_agg(split_index),'{}') into v_used_indexes
      from public.payments where order_id=oid and split_index is not null;
    select coalesce(jsonb_object_agg(item_id,total_qty),'{}'::jsonb) into v_sim_alloc
      from (select (x->>'item_id') as item_id,sum((x->>'qty')::int) as total_qty
              from public.payments pay,
                   jsonb_array_elements(coalesce(pay.items,'[]'::jsonb)) x
             where pay.order_id=oid
             group by x->>'item_id') agg;
    select coalesce(sum(unit_price*qty),0) into v_subtotal
      from public.order_items where order_id=oid;
    v_remaining_step:=v_remaining;

    for pay in select * from jsonb_array_elements(p_payload->'payments') loop
      if coalesce((pay->>'amount')::numeric,0)<=0 then continue; end if;
      if coalesce(pay->>'method','') not in ('efectivo','tarjeta','transferencia') then
        raise exception 'Método de pago no válido.';
      end if;

      if v_mode='personas' then
        if nullif(pay->>'split_index','') is null then
          if cardinality(v_used_indexes)>=v_people
             and abs(round((pay->>'amount')::numeric,2)-v_remaining)<=0.001 then
            pay:=jsonb_set(pay,'{payer_label}',
              to_jsonb(coalesce(nullif(trim(pay->>'payer_label'),''),'Saldo restante')));
          else
            raise exception 'Elige qué persona está pagando.';
          end if;
        else
          if (pay->>'split_index')::int<1 or (pay->>'split_index')::int>v_people then
            raise exception 'Elige qué persona está pagando.';
          end if;
          if (pay->>'split_index')::int=any(v_used_indexes) then
            raise exception 'La Persona % ya pagó su parte.', pay->>'split_index';
          end if;
          v_used_indexes:=v_used_indexes||(pay->>'split_index')::int;
        end if;
      end if;

      if v_mode='articulos' then
        v_alloc:=coalesce(pay->'items','[]'::jsonb);
        if jsonb_typeof(v_alloc)<>'array' or jsonb_array_length(v_alloc)=0 then
          select not exists(
            select 1 from public.order_items oi
             where oi.order_id=oid
               and coalesce((v_sim_alloc->>(oi.id::text))::int,0)<oi.qty)
            into v_all_allocated;
          if v_all_allocated
             and abs(round((pay->>'amount')::numeric,2)-v_remaining_step)<=0.001 then
            pay:=jsonb_set(pay,'{payer_label}',
              to_jsonb(coalesce(nullif(trim(pay->>'payer_label'),''),'Saldo restante')));
            v_remaining_step:=0;
          else
            raise exception 'Marca al menos un artículo para cobrar esta parte.';
          end if;
        else
          if v_subtotal<=0 then
            raise exception 'Esta comanda no tiene artículos para dividir por artículo.';
          end if;
          -- Cantidades agrupadas: no repetir un artículo ya pagado.
          if exists(
            select 1
              from (select (x->>'item_id')::uuid as item_id,
                           sum((x->>'qty')::int) as qty
                      from jsonb_array_elements(v_alloc) x
                     group by (x->>'item_id')::uuid) sel
              left join public.order_items oi
                on oi.id=sel.item_id and oi.order_id=oid
             where oi.id is null or sel.qty<1
                or coalesce((v_sim_alloc->>(sel.item_id::text))::int,0)+sel.qty>oi.qty
          ) then
            raise exception 'Un artículo marcado ya se cobró por completo o no está en la comanda; no se puede cobrar otra vez.';
          end if;
          select coalesce(sum(oi.unit_price*sel.qty),0) into v_selected
            from (select (x->>'item_id')::uuid as item_id,
                         sum((x->>'qty')::int) as qty
                    from jsonb_array_elements(v_alloc) x
                   group by (x->>'item_id')::uuid) sel
            join public.order_items oi on oi.id=sel.item_id and oi.order_id=oid;
          select not exists(
            select 1 from public.order_items oi
             where oi.order_id=oid
               and coalesce((v_sim_alloc->>(oi.id::text))::int,0)
                   + coalesce((select sum((x->>'qty')::int)
                                 from jsonb_array_elements(v_alloc) x
                                where (x->>'item_id')::uuid=oi.id),0)
                   < oi.qty)
            into v_all_allocated;
          v_expected:=case when v_all_allocated then v_remaining_step
            else least(v_remaining_step,
                       greatest(0.01,round(v_selected*o.total/v_subtotal,2))) end;
          if abs(round((pay->>'amount')::numeric,2)-v_expected)>0.01 then
            raise exception 'Esta parte por artículos debe ser $%. Actualiza la selección e inténtalo de nuevo.',
              trim(to_char(v_expected,'FM999999990.00'));
          end if;
          -- Actualiza la simulación para pagos siguientes del mismo envío.
          select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into v_sim_alloc
            from (
              select key,sum(value::int)::text as value from (
                select key,value from jsonb_each_text(v_sim_alloc)
                union all
                select x->>'item_id',((x->>'qty')::int)::text
                  from jsonb_array_elements(v_alloc) x
              ) all_alloc group by key
            ) merged;
          -- Normaliza artículos agrupados en el pago guardado.
          select coalesce(jsonb_agg(jsonb_build_object(
                   'item_id',item_id,'qty',qty) order by item_id),'[]'::jsonb)
            into v_alloc
            from (select (x->>'item_id')::uuid as item_id,
                         sum((x->>'qty')::int) as qty
                    from jsonb_array_elements(v_alloc) x
                   group by (x->>'item_id')::uuid) sel;
          pay:=jsonb_set(pay,'{items}',v_alloc);
          v_remaining_step:=round(v_remaining_step-round((pay->>'amount')::numeric,2),2);
        end if;
      end if;

      insert into public.payments(order_id,method,amount,split_mode,payer_label,
        split_index,items,created_by)
      values(oid,pay->>'method',round((pay->>'amount')::numeric,2),v_mode,
        coalesce(nullif(trim(pay->>'payer_label'),''),
          case when v_mode='personas' and nullif(pay->>'split_index','') is not null
               then 'Persona '||(pay->>'split_index') else '' end),
        nullif(pay->>'split_index','')::int,
        case when v_mode='articulos' then coalesce(pay->'items','[]'::jsonb)
             else '[]'::jsonb end,
        u.id);
    end loop;

    select coalesce(sum(amount),0) into v_paid from public.payments where order_id=oid;
    v_remaining:=round(o.total-v_paid,2);
    v_completed:=v_remaining<=0.001;
    update public.orders set
      split_mode=coalesce(split_mode,v_mode),
      split_people=case when v_mode='personas' then v_people else split_people end,
      status=case when v_completed then 'pagada' else status end,
      paid_at=case when v_completed then now() else paid_at end,
      charged_by=case when v_completed then u.id else charged_by end,
      updated_at=now()
     where id=oid;
    if v_completed then perform public._pos_deduct_inventory(oid); end if;
    return jsonb_build_object('ok',true,'folio',o.folio,'paid_total',v_paid,
      'remaining',greatest(v_remaining,0),'completed',v_completed,
      'message',case when v_completed then 'Cobro completado.'
        else 'Pago registrado. Faltan $'||trim(to_char(v_remaining,'FM999999990.00'))||'.' end);

  elsif p_action='invite_user' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador crea usuarios.'; end if;
    if coalesce(p_payload->>'role','servicio') not in ('super_administrador','administrador','gerencia','servicio') then
      raise exception 'Rol no válido.'; end if;
    if p_payload->>'role'='super_administrador' and not is_super then
      raise exception 'Solo el súper administrador puede crear otro súper administrador.'; end if;
    select * into target from public.staff_users where email=lower(trim(p_payload->>'email'));
    if found and target.role in ('super_administrador','administrador') and not is_super then
      raise exception 'Solo el súper administrador modifica administradores.'; end if;
    insert into public.staff_users(name,email,role,can_deliver)
    values(trim(p_payload->>'name'),lower(trim(p_payload->>'email')),
      coalesce(p_payload->>'role','servicio'),
      coalesce((p_payload->>'can_deliver')::boolean,false))
    on conflict(email) do update set name=excluded.name, role=excluded.role,
      can_deliver=excluded.can_deliver, active=true;
    return jsonb_build_object('ok',true,'message','Usuario invitado. Debe crear su PIN con ese correo; tú apruebas su primer acceso.');

  elsif p_action='update_user' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador edita usuarios.'; end if;
    select * into target from public.staff_users where id=(p_payload->>'user_id')::uuid;
    if not found then raise exception 'Usuario no encontrado.'; end if;
    if coalesce(p_payload->>'role',target.role) not in ('super_administrador','administrador','gerencia','servicio') then
      raise exception 'Rol no válido.'; end if;
    if p_payload->>'role'='super_administrador' and not is_super then
      raise exception 'Solo el súper administrador puede asignar ese rol.'; end if;
    if target.role in ('super_administrador','administrador') and not is_super and target.id<>u.id then
      raise exception 'Solo el súper administrador modifica administradores.'; end if;
    if target.id=u.id and (coalesce(p_payload->>'role',target.role)<>target.role
        or coalesce((p_payload->>'active')::boolean,target.active)<>target.active) then
      raise exception 'No puedes cambiar tu propio rol ni desactivarte.'; end if;
    if target.role='super_administrador' and coalesce(p_payload->>'role',target.role)<>'super_administrador'
       and (select count(*) from public.staff_users where role='super_administrador' and active)<=1 then
      raise exception 'Debe quedar al menos un súper administrador activo.'; end if;
    update public.staff_users set name=coalesce(nullif(trim(p_payload->>'name'),''),name),
      email=coalesce(nullif(lower(trim(p_payload->>'email')),''),email),
      role=coalesce(p_payload->>'role',role),
      can_deliver=coalesce((p_payload->>'can_deliver')::boolean,can_deliver),
      active=coalesce((p_payload->>'active')::boolean,active)
     where id=(p_payload->>'user_id')::uuid;
    if not found then raise exception 'Usuario no encontrado.'; end if;
    if coalesce((p_payload->>'active')::boolean,true)=false then
      delete from public.sessions where user_id=(p_payload->>'user_id')::uuid; end if;
    return jsonb_build_object('ok',true);

  elsif p_action='delete_user' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador elimina usuarios.'; end if;
    if (p_payload->>'user_id')::uuid=u.id then raise exception 'No puedes eliminarte a ti mismo.'; end if;
    select * into target from public.staff_users where id=(p_payload->>'user_id')::uuid;
    if not found then raise exception 'Usuario no encontrado.'; end if;
    if target.role in ('super_administrador','administrador') and not is_super then
      raise exception 'Solo el súper administrador puede eliminar administradores.'; end if;
    if target.role='super_administrador'
       and (select count(*) from public.staff_users where role='super_administrador' and active)<=1 then
      raise exception 'Debe quedar al menos un súper administrador activo.'; end if;
    delete from public.staff_users where id=target.id;
    return jsonb_build_object('ok',true);

  elsif p_action='reset_pin' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador restablece PIN.'; end if;
    select * into target from public.staff_users where id=(p_payload->>'user_id')::uuid;
    if not found then raise exception 'Usuario no encontrado.'; end if;
    if target.role in ('super_administrador','administrador') and not is_super and target.id<>u.id then
      raise exception 'Solo el súper administrador modifica administradores.'; end if;
    update public.staff_users set pin_hash=null,failed_attempts=0,locked_until=null where id=(p_payload->>'user_id')::uuid;
    delete from public.sessions where user_id=(p_payload->>'user_id')::uuid;
    return jsonb_build_object('ok',true,'message','PIN restablecido. La persona crea uno nuevo en “Primera vez aquí”.');

  elsif p_action='approve_device' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador aprueba dispositivos.'; end if;
    select * into target from public.staff_users where id=(p_payload->>'user_id')::uuid;
    if not found then raise exception 'Usuario no encontrado.'; end if;
    if target.role in ('super_administrador','administrador') and not is_super and target.id<>u.id then
      raise exception 'Solo el súper administrador modifica administradores.'; end if;
    update public.devices set approved=true where user_id=(p_payload->>'user_id')::uuid;
    if not found then raise exception 'Ese usuario aún no registra dispositivo.'; end if;
    return jsonb_build_object('ok',true);

  elsif p_action='release_device' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador libera dispositivos.'; end if;
    select * into target from public.staff_users where id=(p_payload->>'user_id')::uuid;
    if not found then raise exception 'Usuario no encontrado.'; end if;
    if target.role in ('super_administrador','administrador') and not is_super and target.id<>u.id then
      raise exception 'Solo el súper administrador modifica administradores.'; end if;
    delete from public.sessions where user_id=(p_payload->>'user_id')::uuid;
    delete from public.devices where user_id=(p_payload->>'user_id')::uuid;
    return jsonb_build_object('ok',true);

  elsif p_action='create_consumption' then
    if not is_admin then raise exception 'Consumo del equipo es solo para administrador o súper administrador.'; end if;
    select * into target from public.staff_users where id=(p_payload->>'worker_id')::uuid and active;
    if not found then raise exception 'Trabajador no encontrado.'; end if;
    -- valida productos y calcula referencia con precios del servidor
    select coalesce(sum(pr.price*greatest(coalesce((x->>'qty')::int,1),1)),0) into total_pay
      from jsonb_array_elements(p_payload->'items') x join public.products pr on pr.name=x->>'name' and pr.active and pr.available;
    if total_pay=0 then raise exception 'Agrega productos válidos.'; end if;
    insert into public.staff_consumptions(worker_id,created_by,items,special_request,reference_total)
    values(target.id,u.id,p_payload->'items',coalesce(p_payload->>'special_request',''),total_pay)
    returning id into oid;
    return jsonb_build_object('ok',true,'consumption_id',oid);

  elsif p_action='respond_consumption' then
    select * into c from public.staff_consumptions where id=(p_payload->>'consumption_id')::uuid and status='pendiente' for update;
    if not found then raise exception 'Solicitud no disponible.'; end if;
    if c.worker_id<>u.id then raise exception 'Solo el trabajador seleccionado puede confirmar.'; end if;
    if u.pin_hash is null or u.pin_hash<>crypt(coalesce(p_payload->>'pin',''),u.pin_hash) then raise exception 'PIN incorrecto.'; end if;
    if coalesce((p_payload->>'accept')::boolean,false) then
      perform pg_advisory_xact_lock(hashtext('las_crepinenas_order_queue'));
      select count(*)::int into v_queue_ahead from public.orders
       where status in ('espera','aceptado','preparacion');
      select prep_minutes into v_base_minutes from public.settings where id=1;
      v_estimated:=public._pos_estimated_minutes(v_queue_ahead,v_base_minutes);
      insert into public.orders(customer,status,special_request,is_staff_consumption,staff_user_id,created_by,
        estimated_minutes,queue_ahead,prep_minutes)
      values('Consumo del equipo · '||u.name,'espera',c.special_request,true,u.id,c.created_by,
        v_estimated,v_queue_ahead,v_estimated) returning id,folio into oid,ofolio;
      perform public._pos_insert_items(oid,c.items,false);
      perform public._pos_recalc_order(oid);
      update public.staff_consumptions set status='confirmado',order_id=oid,responded_at=now() where id=c.id;
      return jsonb_build_object('ok',true,'order_id',oid,'folio',ofolio,
        'queue_ahead',v_queue_ahead,'estimated_minutes',v_estimated,
        'message','Pedido recibido, tiempo estimado: '||v_estimated||' minutos');
    else
      update public.staff_consumptions set status='rechazado',responded_at=now() where id=c.id;
    end if;
    return jsonb_build_object('ok',true);

  elsif p_action='cancel_consumption' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador.'; end if;
    update public.staff_consumptions set status='cancelado' where id=(p_payload->>'consumption_id')::uuid and status='pendiente';
    return jsonb_build_object('ok',true);

  elsif p_action='inventory_upsert' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador modifica almacén.'; end if;
    insert into public.inventory_items(name,unit,stock,min_stock,cost)
    values(trim(p_payload->>'name'),coalesce(p_payload->>'unit','pz'),coalesce((p_payload->>'stock')::numeric,0),
      coalesce((p_payload->>'min_stock')::numeric,0),coalesce((p_payload->>'cost')::numeric,0))
    on conflict(name) do update set unit=excluded.unit,stock=excluded.stock,min_stock=excluded.min_stock,cost=excluded.cost;
    return jsonb_build_object('ok',true);

  elsif p_action='inventory_delete' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador.'; end if;
    delete from public.inventory_items where id=(p_payload->>'id')::uuid;
    return jsonb_build_object('ok',true);

  elsif p_action='purchase' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador registra compras.'; end if;
    update public.inventory_items set stock=stock+(p_payload->>'qty')::numeric,
      cost=case when (p_payload->>'qty')::numeric>0 then (p_payload->>'total_cost')::numeric/(p_payload->>'qty')::numeric else cost end
     where id=(p_payload->>'inventory_id')::uuid;
    if not found then raise exception 'Insumo no encontrado.'; end if;
    insert into public.expenses(concept,category,amount,created_by)
    values('Compra de insumo: '||coalesce(p_payload->>'name',''),'insumos',(p_payload->>'total_cost')::numeric,u.id);
    return jsonb_build_object('ok',true);

  elsif p_action='recipe_set' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador.'; end if;
    delete from public.recipes where product_name=p_payload->>'product_name';
    for it in select * from jsonb_array_elements(coalesce(p_payload->'lines','[]'::jsonb)) loop
      insert into public.recipes(product_name,inventory_id,qty_per_unit)
      values(p_payload->>'product_name',(it->>'inventory_id')::uuid,(it->>'qty')::numeric);
    end loop;
    return jsonb_build_object('ok',true);

  elsif p_action='expense_create' then
    if not can_manage then raise exception 'Tu rol no registra gastos.'; end if;
    insert into public.expenses(concept,category,amount,created_by)
    values(trim(p_payload->>'concept'),coalesce(p_payload->>'category','gasto'),(p_payload->>'amount')::numeric,u.id);
    return jsonb_build_object('ok',true);

  elsif p_action='expense_delete' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador.'; end if;
    delete from public.expenses where id=(p_payload->>'id')::uuid;
    return jsonb_build_object('ok',true);

  elsif p_action='settings_update' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador.'; end if;
    update public.settings set business_name=coalesce(nullif(trim(p_payload->>'business_name'),''),business_name),
      email=coalesce(nullif(trim(p_payload->>'email'),''),email),
      whatsapp=coalesce(nullif(trim(p_payload->>'whatsapp'),''),whatsapp),
      prep_minutes=coalesce((p_payload->>'prep_minutes')::int,prep_minutes),
      table_count=case when p_payload->>'table_count' is null then table_count
        else greatest(0,least(100,(p_payload->>'table_count')::int)) end,
      qr_enabled=coalesce((p_payload->>'qr_enabled')::boolean,qr_enabled),
      mp_point_enabled=coalesce((p_payload->>'mp_point_enabled')::boolean,mp_point_enabled),
      mp_terminal_id=case when p_payload->>'mp_terminal_id' is null then mp_terminal_id
        else trim(p_payload->>'mp_terminal_id') end,
      qr_token=case when length(trim(coalesce(p_payload->>'qr_token','')))>=8
                    then trim(p_payload->>'qr_token') else qr_token end,
      updated_at=now() where id=1;
    return jsonb_build_object('ok',true);

  elsif p_action='product_update' then
    if not is_admin then raise exception 'Solo el administrador o súper administrador edita precios.'; end if;
    update public.products set price=coalesce((p_payload->>'price')::numeric,price),
      active=coalesce((p_payload->>'active')::boolean,active),
      available=coalesce((p_payload->>'available')::boolean,available)
     where name=p_payload->>'name';
    if not found then raise exception 'Producto no encontrado.'; end if;
    return jsonb_build_object('ok',true,'message',
      case when (p_payload->>'available')::boolean=false then 'Producto marcado como agotado.'
           when (p_payload->>'available')::boolean=true then 'Producto disponible de nuevo.'
           else 'Precio guardado.' end);

  elsif p_action in ('delivery_assign','delivery_start','delivery_done',
      'delivery_payment_set','delivery_collect_done') then
    -- Ruta de reparto: solo pedidos a domicilio y solo personal con
    -- permiso can_deliver (designado en Usuarios). Gerencia/administración
    -- puede asignar e indicar el pago. Antes de salir se indica cómo
    -- paga el cliente: efectivo al entregar (con cuánto paga, para
    -- llevar el cambio) o transferencia ya pagada. El repartidor cobra
    -- el efectivo y confirma entregado en una sola acción atómica; si
    -- fue transferencia solo confirma la entrega. Los demás equipos se
    -- enteran por la sincronización y muestran el aviso de pedido
    -- entregado correctamente.
    oid:=(p_payload->>'order_id')::uuid;
    select * into o from public.orders where id=oid for update;
    if not found or o.order_type<>'a_domicilio' or o.status='cancelada' then
      raise exception 'Solo los pedidos a domicilio van a reparto.';
    end if;
    perform public._pos_recalc_order(oid);
    select * into o from public.orders where id=oid;
    select coalesce(sum(amount),0) into v_paid
      from public.payments where order_id=oid;
    v_remaining:=round(greatest(o.total-v_paid,0),2);
    if p_action='delivery_payment_set' then
      if not can_manage and not u.can_deliver then
        raise exception 'No tienes permiso de reparto.';
      end if;
      if not can_manage and o.delivery_assigned_to is not null
          and o.delivery_assigned_to<>u.id then
        raise exception 'Este reparto ya lo tomó otra persona.';
      end if;
      if o.delivery_status='entregado' then
        raise exception 'Ese pedido ya se entregó.';
      end if;
      if o.status not in ('lista','cobrar') and o.delivery_status<>'en_ruta' then
        raise exception 'Indica el pago/cambio cuando la orden esté terminada y antes de salir a reparto.';
      end if;
      if v_remaining<=0 then
        raise exception 'Este pedido ya está pagado; el repartidor solo confirma la entrega.';
      end if;
      v_method:=p_payload->>'method';
      if v_method is null or v_method not in ('efectivo','transferencia') then
        raise exception 'Indica si paga en efectivo al entregar o si ya pagó por transferencia.';
      end if;
      v_tendered:=null;
      if v_method='efectivo' then
        if coalesce(p_payload->>'cash_tendered','') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
          raise exception 'Escribe con cuánto paga en efectivo para calcular el cambio.';
        end if;
        v_tendered:=round((p_payload->>'cash_tendered')::numeric,2);
        if v_tendered<v_remaining then
          raise exception 'Escribe con cuánto paga: debe cubrir el saldo de % para calcular el cambio.',
            trim(to_char(v_remaining,'FM999999990.00'));
        end if;
      end if;
      update public.orders set delivery_payment_method=v_method,
        delivery_cash_tendered=v_tendered,
        delivery_payment_set_by=u.id, delivery_payment_set_at=now(),
        updated_at=now() where id=oid;
      return jsonb_build_object('ok',true,'order_id',oid,'folio',o.folio,
        'delivery_payment_method',v_method,
        'delivery_cash_tendered',v_tendered,
        'change_due',case when v_method='efectivo'
          then round(v_tendered-v_remaining,2) else 0 end,
        'message',case when v_method='efectivo'
          then 'Indicado: paga con '||trim(to_char(v_tendered,'FM999999990.00'))
            ||' · llevar cambio de '
            ||trim(to_char(round(v_tendered-v_remaining,2),'FM999999990.00'))||'.'
          else 'Indicado: ya pagó por transferencia; el repartidor solo confirma la entrega.' end);
    elsif p_action='delivery_assign' then
      select * into target from public.staff_users
       where id=coalesce(nullif(p_payload->>'user_id','')::uuid,u.id) and active;
      if not found or not target.can_deliver then
        raise exception 'Esa persona no tiene permiso de reparto. Actívalo en Usuarios.';
      end if;
      if not can_manage and target.id<>u.id then
        raise exception 'Solo puedes tomar el reparto para ti.';
      end if;
      update public.orders set delivery_assigned_to=target.id,
        delivery_status=case when delivery_status='entregado'
                             then 'pendiente' else delivery_status end,
        delivery_delivered_at=case when delivery_status='entregado'
                                   then null else delivery_delivered_at end,
        delivery_delivered_by=case when delivery_status='entregado'
                                   then null else delivery_delivered_by end,
        updated_at=now() where id=oid;
      return jsonb_build_object('ok',true,'order_id',oid,'folio',o.folio,
        'delivery_assigned_to',target.id,
        'message','Reparto asignado a '||target.name||'.');
    elsif p_action='delivery_start' then
      if not u.can_deliver then
        raise exception 'No tienes permiso de reparto.';
      end if;
      if o.delivery_assigned_to is not null
         and o.delivery_assigned_to<>u.id and not can_manage then
        raise exception 'Este reparto ya lo tomó otra persona.';
      end if;
      if o.delivery_status='entregado' then
        raise exception 'Ese pedido ya se entregó.';
      end if;
      if o.status not in ('lista','cobrar','pagada') then
        raise exception 'El pedido todavía no está terminado: sale a reparto cuando esté listo.';
      end if;
      if v_remaining>0 and not (
          o.delivery_payment_method='transferencia'
          or (o.delivery_payment_method='efectivo'
            and coalesce(o.delivery_cash_tendered,0)>=v_remaining)) then
        raise exception 'Antes de salir a reparto indica si paga en efectivo (con cuánto, para llevar cambio) o si ya pagó por transferencia.';
      end if;
      update public.orders set delivery_assigned_to=u.id,
        delivery_status='en_ruta',delivery_started_at=now(),updated_at=now()
       where id=oid;
      return jsonb_build_object('ok',true,'order_id',oid,'folio',o.folio,
        'delivery_status','en_ruta',
        'message','Ruta iniciada: pedido #'||o.folio||' en camino.');
    elsif p_action='delivery_collect_done' then
      if not u.can_deliver and not can_manage then
        raise exception 'No tienes permiso de reparto.';
      end if;
      if o.delivery_assigned_to is not null
          and o.delivery_assigned_to<>u.id and not can_manage then
        raise exception 'Solo quien lleva el reparto puede cobrarlo y confirmar la entrega.';
      end if;
      if o.delivery_status<>'en_ruta' then
        raise exception 'Primero empieza el reparto; el cobro se confirma al entregar.';
      end if;
      if o.delivery_payment_method is distinct from 'efectivo' then
        raise exception 'Este pedido no va en efectivo: si fue transferencia, solo confirma la entrega.';
      end if;
      if v_remaining<=0 then
        raise exception 'Este pedido ya está pagado; solo confirma la entrega.';
      end if;
      if coalesce(p_payload->>'cash_received','') !~ '^[0-9]+(\.[0-9]{1,2})?$' then
        raise exception 'Escribe el monto recibido en efectivo.';
      end if;
      v_received:=round((p_payload->>'cash_received')::numeric,2);
      if v_received<v_remaining then
        raise exception 'El monto recibido es menor al saldo de %. No se puede cobrar.',
          trim(to_char(v_remaining,'FM999999990.00'));
      end if;
      insert into public.payments(order_id,method,amount,payer_label,created_by)
        values(oid,'efectivo',v_remaining,'Reparto · efectivo',u.id);
      update public.orders set status='pagada',paid_at=now(),charged_by=u.id,
        delivery_status='entregado',delivery_delivered_at=now(),
        delivery_delivered_by=u.id,updated_at=now()
       where id=oid;
      perform public._pos_deduct_inventory(oid);
      return jsonb_build_object('ok',true,'order_id',oid,'folio',o.folio,
        'paid_total',v_paid+v_remaining,'remaining',0,'completed',true,
        'change',round(v_received-v_remaining,2),
        'delivery_status','entregado',
        'message','Pedido #'||o.folio||' cobrado en efectivo y entregado. ¡Buen trabajo!');
    else
      if o.delivery_assigned_to is not null
         and o.delivery_assigned_to<>u.id and not can_manage then
        raise exception 'Solo quien lleva el reparto puede marcarlo entregado.';
      end if;
      if not u.can_deliver and not can_manage then
        raise exception 'No tienes permiso de reparto.';
      end if;
      if v_remaining>0 and o.delivery_payment_method='efectivo' then
        raise exception 'Este pedido va en efectivo: cobra el saldo y confirma la entrega.';
      end if;
      if v_remaining>0 and o.delivery_payment_method is null then
        raise exception 'Antes de entregar indica si paga en efectivo o si ya pagó por transferencia.';
      end if;
      update public.orders set delivery_status='entregado',
        delivery_delivered_at=now(),delivery_delivered_by=u.id,
        status=case when status='lista' then 'cobrar' else status end,
        updated_at=now() where id=oid;
      return jsonb_build_object('ok',true,'order_id',oid,'folio',o.folio,
        'delivery_status','entregado',
        'message','Pedido #'||o.folio||' entregado. ¡Buen trabajo!');
    end if;

  elsif p_action in ('table_move','table_join','table_merge','table_split') then
    -- Mesas: cambiar de mesa (solo a una libre/verde, con bitácora),
    -- juntar mesas libres para grupos grandes (con bitácora), unir
    -- cuentas y dividir cuenta.
    -- Gerencia/administración gestiona cualquiera; Servicio solo las suyas.
    if p_action='table_move' then
      oid:=(p_payload->>'order_id')::uuid;
      select * into o from public.orders where id=oid for update;
      if not found or o.status in ('pagada','cancelada') then
        raise exception 'Comanda no disponible.'; end if;
      if u.role='servicio' and o.created_by<>u.id then
        raise exception 'Solo puedes mover tus comandas.'; end if;
      if u.role<>'servicio' and not can_manage then
        raise exception 'Tu rol no puede mover comandas.'; end if;
      v_table_no:=nullif(p_payload->>'table_no','')::int;
      if v_table_no is not null and (v_table_no<1 or v_table_no>
          coalesce((select table_count from public.settings where id=1),0)) then
        raise exception 'Esa mesa no existe.'; end if;
      if v_table_no is not null and v_table_no=any(coalesce(o.joined_table_nos,'{}')) then
        raise exception 'Esa mesa ya está juntada a esta comanda.'; end if;
      if v_table_no is not null and exists(
           select 1 from public.orders x
            where x.id<>oid and x.status not in ('pagada','cancelada')
              and (x.table_no=v_table_no
                   or v_table_no=any(coalesce(x.joined_table_nos,'{}')))) then
        raise exception 'La Mesa % está ocupada (roja). Elige una mesa libre (verde).', v_table_no;
      end if;
      if v_table_no is not distinct from o.table_no then
        return jsonb_build_object('ok',true,'message',
          case when v_table_no is null then 'La comanda ya está sin mesa.'
               else 'La comanda ya está en la Mesa '||v_table_no||'.' end);
      end if;
      v_msg:=case
        when o.table_no is not null and v_table_no is not null then
          'El comensal se movió de la Mesa '||o.table_no||' a la Mesa '||v_table_no||'.'
        when o.table_no is not null then
          'El comensal se movió de la Mesa '||o.table_no||' a sin mesa.'
        else 'La comanda se asignó a la Mesa '||v_table_no||'.' end;
      update public.orders set table_no=v_table_no,
        table_label=case when v_table_no is null then ''
          when cardinality(coalesce(joined_table_nos,'{}'))>0 then
            'Mesas '||v_table_no||' + '||array_to_string(joined_table_nos,' + ')
          else 'Mesa '||v_table_no end,
        order_type=case when v_table_no is null then order_type else 'comer_aqui' end,
        delivery_fee_waived=case when v_table_no is null
          then delivery_fee_waived else false end,
        delivery_route_calculated=case when v_table_no is null
          then delivery_route_calculated else false end,
        table_log=coalesce(table_log,'[]'::jsonb)||jsonb_build_array(jsonb_build_object(
          'at',now(),'by',u.id,'by_name',u.name,'type','cambio',
          'from',o.table_no,'to',v_table_no,'message',v_msg)),
        updated_at=now() where id=oid;
      perform public._pos_recalc_order(oid);
      return jsonb_build_object('ok',true,'message',
        case when v_table_no is null then 'Comanda sin mesa. Quedó registrado.'
             else 'Comanda movida a Mesa '||v_table_no||'. Quedó registrado.' end);
    elsif p_action='table_join' then
      oid:=(p_payload->>'order_id')::uuid;
      select * into o from public.orders where id=oid for update;
      if not found or o.status in ('pagada','cancelada') then
        raise exception 'Comanda no disponible.'; end if;
      if u.role='servicio' and o.created_by<>u.id then
        raise exception 'Solo puedes juntar mesas en tus comandas.'; end if;
      if u.role<>'servicio' and not can_manage then
        raise exception 'Tu rol no puede juntar mesas.'; end if;
      if o.table_no is null then
        raise exception 'Primero asigna una mesa principal para poder juntar mesas.';
      end if;
      select coalesce(array_agg(distinct x order by x),'{}') into v_joined
        from (select (jsonb_array_elements_text(
                coalesce(p_payload->'table_nos','[]'::jsonb)))::int as x) s
       where x is not null;
      if exists(select 1 from unnest(v_joined) n
                 where n<1 or n>coalesce((select table_count from public.settings where id=1),0)) then
        raise exception 'Esa mesa no existe.'; end if;
      if o.table_no=any(v_joined) then
        raise exception 'La mesa principal ya es de esta comanda.'; end if;
      -- Solo mesas libres (verde): ninguna otra comanda activa puede
      -- tenerla como principal ni como juntada.
      select n into v_table_no from unnest(v_joined) n
       where exists(select 1 from public.orders x
                     where x.id<>oid and x.status not in ('pagada','cancelada')
                       and (x.table_no=n
                            or n=any(coalesce(x.joined_table_nos,'{}'))))
       limit 1;
      if found then
        raise exception 'La Mesa % está ocupada (roja). Solo se juntan mesas libres (verde).', v_table_no;
      end if;
      select coalesce(array_agg(n order by n),'{}') into v_added
        from unnest(v_joined) n
       where not (n=any(coalesce(o.joined_table_nos,'{}')));
      select coalesce(array_agg(n order by n),'{}') into v_removed
        from unnest(coalesce(o.joined_table_nos,'{}')) n
       where not (n=any(v_joined));
      if cardinality(v_added)=0 and cardinality(v_removed)=0 then
        return jsonb_build_object('ok',true,'message','Sin cambios en las mesas juntadas.');
      end if;
      v_msg:=trim(both ' ' from
        case when cardinality(v_added)>0 then
          'Se juntó la Mesa '||array_to_string(v_added,', la Mesa ')
          ||' a la Mesa '||o.table_no||' (grupo grande). ' else '' end
        ||case when cardinality(v_removed)>0 then
          'Se separó la Mesa '||array_to_string(v_removed,', la Mesa ')
          ||' de la Mesa '||o.table_no||'.' else '' end);
      update public.orders set joined_table_nos=v_joined,
        table_label=case when cardinality(v_joined)>0 then
            'Mesas '||table_no||' + '||array_to_string(v_joined,' + ')
          else 'Mesa '||table_no end,
        table_log=coalesce(table_log,'[]'::jsonb)||jsonb_build_array(jsonb_build_object(
          'at',now(),'by',u.id,'by_name',u.name,
          'type',case when cardinality(v_added)>0 then 'juntar' else 'separar' end,
          'tables',to_jsonb(v_joined),'message',v_msg)),
        updated_at=now() where id=oid;
      return jsonb_build_object('ok',true,'message',v_msg||' Quedó registrado.');
    elsif p_action='table_merge' then
      select * into o from public.orders
       where id=(p_payload->>'source_order_id')::uuid for update;
      if not found or o.status in ('pagada','cancelada') then
        raise exception 'Esa cuenta no se puede unir.'; end if;
      oid:=(p_payload->>'target_order_id')::uuid;
      if oid=o.id then raise exception 'Elige otra cuenta para unir.'; end if;
      if o.is_staff_consumption then
        raise exception 'El consumo del equipo no se une a otra cuenta.'; end if;
      if u.role='servicio' and o.created_by<>u.id then
        raise exception 'Solo puedes unir tus comandas.'; end if;
      if u.role<>'servicio' and not can_manage then
        raise exception 'Tu rol no puede unir cuentas.'; end if;
      perform 1 from public.orders where id=oid
        and status not in ('pagada','cancelada') and not is_staff_consumption
        and (u.role<>'servicio' or created_by=u.id) for update;
      if not found then raise exception 'La cuenta destino no está disponible.'; end if;
      if exists(select 1 from public.payments where order_id in (o.id,oid)) then
        raise exception 'No se pueden unir cuentas con pagos parciales registrados.';
      end if;
      update public.order_items set order_id=oid,is_new=true where order_id=o.id;
      update public.orders dst set
        extra_amount=dst.extra_amount+o.extra_amount,
        discount=dst.discount+o.discount, tip=dst.tip+o.tip,
        special_request=trim(both ' ·' from dst.special_request||' · '||o.special_request),
        updated_at=now() where dst.id=oid;
      update public.orders set status='cancelada',
        special_request=trim(both ' ·' from special_request||' · Cuenta unida a otra comanda'),
        updated_at=now() where id=o.id;
      perform public._pos_recalc_order(oid);
      return jsonb_build_object('ok',true,'order_id',oid,'message','Cuentas unidas.');
    else -- table_split
      oid:=(p_payload->>'order_id')::uuid;
      select * into o from public.orders where id=oid for update;
      if not found or o.status in ('pagada','cancelada') then
        raise exception 'Comanda no disponible.'; end if;
      if u.role='servicio' and o.created_by<>u.id then
        raise exception 'Solo puedes dividir tus comandas.'; end if;
      if u.role<>'servicio' and not can_manage then
        raise exception 'Tu rol no puede dividir cuentas.'; end if;
      v_table_no:=nullif(p_payload->>'table_no','')::int;
      if v_table_no is not null and (v_table_no<1 or v_table_no>
          coalesce((select table_count from public.settings where id=1),0)) then
        raise exception 'Esa mesa no existe.'; end if;
      if v_table_no is not null and v_table_no is distinct from o.table_no
         and exists(select 1 from public.orders x
                     where x.id<>oid and x.status not in ('pagada','cancelada')
                       and (x.table_no=v_table_no
                            or v_table_no=any(coalesce(x.joined_table_nos,'{}')))) then
        raise exception 'La Mesa % está ocupada (roja). Elige una mesa libre (verde) o la misma mesa.', v_table_no;
      end if;
      if exists(select 1 from public.payments where order_id=oid) then
        raise exception 'No se puede dividir la cuenta: ya tiene pagos parciales registrados.';
      end if;
      if p_payload->'items' is null or jsonb_array_length(p_payload->'items')=0 then
        raise exception 'Elige al menos un producto para dividir.'; end if;
      insert into public.orders(id,customer,table_label,table_no,source,client_ref,
        order_type,delivery_name,delivery_phone,delivery_address,
        delivery_references,delivery_maps_url,delivery_lat,delivery_lng,
        delivery_location_confirmed,delivery_fee_waived,delivery_route_calculated,
        status,special_request,created_by,
        estimated_minutes,queue_ahead,prep_minutes,prep_started_at)
      values(coalesce(nullif(p_payload->>'client_ref','')::uuid,gen_random_uuid()),o.customer,
        case when v_table_no is null then '' else 'Mesa '||v_table_no end,
        v_table_no,o.source,nullif(p_payload->>'client_ref','')::uuid,
        o.order_type,o.delivery_name,o.delivery_phone,o.delivery_address,
        o.delivery_references,o.delivery_maps_url,o.delivery_lat,o.delivery_lng,
        o.delivery_location_confirmed,
        case when o.order_type='a_domicilio' then true
             else o.delivery_fee_waived end,
        case when o.order_type='a_domicilio' then true
             else o.delivery_route_calculated end,
        o.status,o.special_request,o.created_by,
        o.estimated_minutes,o.queue_ahead,o.prep_minutes,o.prep_started_at)
      returning id,folio into v_new_order,ofolio;
      for v_item in select * from jsonb_array_elements(p_payload->'items') loop
        perform 1 from public.order_items
         where id=(v_item->>'item_id')::uuid and order_id=oid;
        if not found then raise exception 'Producto no encontrado en la comanda.'; end if;
        insert into public.order_items(order_id,product_name,category,unit_price,qty,options,note,is_new)
        select v_new_order,product_name,category,unit_price,
               least(greatest(coalesce((v_item->>'qty')::int,qty),1),qty),
               options,note,false
          from public.order_items where id=(v_item->>'item_id')::uuid;
        update public.order_items
           set qty=qty-least(greatest(coalesce((v_item->>'qty')::int,qty),1),qty)
         where id=(v_item->>'item_id')::uuid;
      end loop;
      delete from public.order_items where order_id=oid and qty<=0;
      if not exists(select 1 from public.order_items where order_id=oid) then
        raise exception 'No puedes pasar todos los productos; usa Cambiar de mesa.';
      end if;
      perform public._pos_recalc_order(oid);
      perform public._pos_recalc_order(v_new_order);
      return jsonb_build_object('ok',true,'order_id',v_new_order,'folio',ofolio,
        'message','Cuenta dividida: nueva comanda #'||ofolio||'.');
    end if;
  end if;

  raise exception 'Acción no reconocida: %', p_action;
end $$;

-- Envoltura idempotente: el modo sin internet encola acciones con una
-- client_ref única. Si el reintento ya se procesó, devuelve el mismo
-- resultado sin ejecutar de nuevo (no duplica comandas ni cobros).
create or replace function public.pos_action(p_token text,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare v_ref uuid; v_result jsonb;
begin
  perform public._pos_session_user(p_token);
  v_ref:=nullif(coalesce(p_payload,'{}'::jsonb)->>'client_ref','')::uuid;
  if v_ref is not null then
    select result into v_result from public.processed_actions where client_ref=v_ref;
    if found then return v_result; end if;
  end if;
  v_result:=public._pos_action_impl(p_token,p_action,p_payload);
  if v_ref is not null then
    insert into public.processed_actions(client_ref,action,result)
    values(v_ref,p_action,v_result) on conflict(client_ref) do nothing;
  end if;
  return v_result;
end $$;
revoke all on function public._pos_action_impl(text,text,jsonb) from public, anon, authenticated;

-- ---------- Mercado Pago Point (terminal) ----------
-- Flujo: Cobrar -> "Cobrar con terminal" -> la Edge Function
-- mercado-pago-point llama pos_mp_prepare (valida sesión/rol/caja y
-- crea el intento con el saldo exacto), manda la order a la Point
-- Smart 2 por la Orders API de Mercado Pago y espera. La confirmación
-- llega por webhook firmado (evento Order (Mercado Pago)) o por
-- revisión de estado; en ambos casos la Edge Function consulta la
-- order en Mercado Pago y llama pos_mp_apply con service_role. Solo
-- con status=processed se inserta el pago y la comanda pasa a pagada.
-- El Access Token vive solo en secretos de la Edge Function.
create or replace function public.pos_mp_prepare(p_token text,p_order_id uuid)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; o public.orders; st public.settings;
  v_paid numeric; v_remaining numeric; tp public.terminal_payments;
  v_today date := (now() at time zone 'America/Mexico_City')::date;
begin
  u:=public._pos_session_user(p_token);
  if u.role not in ('super_administrador','administrador','gerencia') then
    raise exception 'Tu rol no puede cobrar con terminal.';
  end if;
  if not exists(select 1 from public.cash_openings where business_date=v_today) then
    raise exception 'Primero abre la caja del día: sin abrir caja no se puede cobrar.';
  end if;
  select * into st from public.settings where id=1;
  if not coalesce(st.mp_point_enabled,false) or coalesce(st.mp_terminal_id,'')='' then
    raise exception 'La terminal Mercado Pago Point no está configurada. Actívala en Configuración y guarda el ID de la terminal.';
  end if;
  select * into o from public.orders where id=p_order_id for update;
  if not found or o.status<>'cobrar' or o.is_staff_consumption then
    raise exception 'Comanda no disponible para cobrar con terminal.';
  end if;
  perform public._pos_recalc_order(o.id);
  select * into o from public.orders where id=p_order_id;
  select coalesce(sum(amount),0) into v_paid from public.payments where order_id=o.id;
  v_remaining:=round(o.total-v_paid,2);
  if v_remaining<=0 then raise exception 'Esta comanda ya está pagada por completo.'; end if;
  -- Intentos vencidos sin order de Mercado Pago se cierran solos.
  update public.terminal_payments set status='expirada',updated_at=now()
   where order_id=o.id and status='preparando' and mp_order_id is null
     and expires_at<now();
  select * into tp from public.terminal_payments
   where order_id=o.id
     and status in ('preparando','creada','en_terminal','requiere_revision')
   order by created_at desc limit 1;
  if found then
    return jsonb_build_object('ok',true,'already_waiting',true,
      'attempt_id',tp.id,'order_id',o.id,'folio',o.folio,
      'amount',tp.amount,'external_reference',tp.external_reference,
      'terminal_id',tp.terminal_id,'mp_order_id',tp.mp_order_id,
      'status',tp.status,'expires_at',tp.expires_at);
  end if;
  insert into public.terminal_payments(order_id,amount,external_reference,
      terminal_id,created_by,expires_at)
  values(o.id,v_remaining,'crepi-'||replace(gen_random_uuid()::text,'-',''),
      st.mp_terminal_id,u.id,now()+interval '5 minutes')
  returning * into tp;
  return jsonb_build_object('ok',true,'already_waiting',false,
    'attempt_id',tp.id,'order_id',o.id,'folio',o.folio,
    'amount',tp.amount,'external_reference',tp.external_reference,
    'terminal_id',tp.terminal_id,'mp_order_id',null,
    'status',tp.status,'expires_at',tp.expires_at);
end $$;

create or replace function public.pos_mp_attempt(p_token text,p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; tp public.terminal_payments;
begin
  u:=public._pos_session_user(p_token);
  if u.role not in ('super_administrador','administrador','gerencia') then
    raise exception 'Tu rol no puede revisar cobros con terminal.';
  end if;
  select * into tp from public.terminal_payments where id=p_attempt_id;
  if not found then raise exception 'Cobro con terminal no encontrado.'; end if;
  return to_jsonb(tp)||jsonb_build_object('folio',
    (select folio from public.orders where id=tp.order_id));
end $$;

create or replace function public.pos_mp_is_admin(p_token text)
returns boolean language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users;
begin
  u:=public._pos_session_user(p_token);
  return u.role in ('super_administrador','administrador');
end $$;

-- Solo service_role (Edge Function): adjunta la order creada en
-- Mercado Pago al intento, o lo marca fallido si la API rechazó.
create or replace function public.pos_mp_attach(p_attempt_id uuid,
  p_mp_order_id text,p_mp_status text,p_mp_status_detail text,p_error text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare tp public.terminal_payments; v_status text;
begin
  select * into tp from public.terminal_payments where id=p_attempt_id for update;
  if not found then raise exception 'Cobro con terminal no encontrado.'; end if;
  if tp.status='procesada' then return to_jsonb(tp); end if;
  v_status:=case
    when coalesce(p_error,'')<>'' then 'fallida'
    when p_mp_status='at_terminal' then 'en_terminal'
    when p_mp_status='processed' then tp.status
    else 'creada' end;
  update public.terminal_payments set
    mp_order_id=coalesce(nullif(p_mp_order_id,''),mp_order_id),
    status=v_status,mp_status=coalesce(p_mp_status,''),
    mp_status_detail=coalesce(p_mp_status_detail,''),
    last_error=coalesce(p_error,''),updated_at=now()
   where id=tp.id returning * into tp;
  return to_jsonb(tp);
end $$;

-- Solo service_role (Edge Function tras consultar la order en Mercado
-- Pago): aplica el estado real. Idempotente: webhook repetido o
-- revisión manual no duplican el pago.
create or replace function public.pos_mp_apply(p_mp_order_id text,
  p_external_reference text,p_mp_status text,p_mp_status_detail text,
  p_amount numeric,p_payment_id text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare tp public.terminal_payments; o public.orders;
  v_paid numeric; v_remaining numeric; v_completed boolean; v_status text;
begin
  select * into tp from public.terminal_payments
   where mp_order_id=p_mp_order_id
      or (mp_order_id is null and external_reference=p_external_reference)
   order by created_at desc limit 1 for update;
  if not found then
    return jsonb_build_object('ok',true,'ignored',true,
      'message','Order de Mercado Pago sin comanda asociada; se ignora.');
  end if;
  select * into o from public.orders where id=tp.order_id for update;
  if p_external_reference is not null and p_external_reference<>tp.external_reference then
    raise exception 'La referencia de Mercado Pago no coincide con la comanda.';
  end if;
  if p_mp_status='processed' then
    if p_amount is null or abs(round(p_amount,2)-tp.amount)>0.001 then
      update public.terminal_payments set status='requiere_revision',
        mp_order_id=coalesce(mp_order_id,p_mp_order_id),
        mp_status=p_mp_status,mp_status_detail=coalesce(p_mp_status_detail,''),
        last_error='El monto confirmado por Mercado Pago no coincide con el saldo enviado a la terminal.',
        updated_at=now() where id=tp.id;
      raise exception 'El monto confirmado por Mercado Pago no coincide con el saldo enviado a la terminal.';
    end if;
    if not exists(select 1 from public.payments
        where provider='mercado_pago_point' and provider_order_id=p_mp_order_id) then
      select coalesce(sum(amount),0) into v_paid from public.payments where order_id=o.id;
      if round(o.total-v_paid,2)+0.001<tp.amount then
        update public.terminal_payments set status='requiere_revision',
          mp_order_id=coalesce(mp_order_id,p_mp_order_id),
          mp_status=p_mp_status,mp_status_detail=coalesce(p_mp_status_detail,''),
          last_error='La comanda ya se cobró por otro medio; revisa este pago en Mercado Pago.',
          updated_at=now() where id=tp.id;
        raise exception 'La comanda ya se cobró por otro medio; revisa este pago en Mercado Pago.';
      end if;
      insert into public.payments(order_id,method,amount,payer_label,
          provider,provider_order_id,provider_payment_id,provider_terminal_id,created_by)
      values(o.id,'tarjeta',tp.amount,'Mercado Pago Point',
          'mercado_pago_point',p_mp_order_id,coalesce(p_payment_id,''),
          tp.terminal_id,tp.created_by)
      on conflict do nothing;
    end if;
    select coalesce(sum(amount),0) into v_paid from public.payments where order_id=o.id;
    v_remaining:=round(o.total-v_paid,2);
    v_completed:=v_remaining<=0.001;
    update public.orders set
      status=case when v_completed then 'pagada' else status end,
      paid_at=case when v_completed then coalesce(paid_at,now()) else paid_at end,
      charged_by=case when v_completed then coalesce(charged_by,tp.created_by) else charged_by end,
      updated_at=now() where id=o.id;
    if v_completed then perform public._pos_deduct_inventory(o.id); end if;
    update public.terminal_payments set status='procesada',
      mp_order_id=coalesce(mp_order_id,p_mp_order_id),
      mp_status=p_mp_status,mp_status_detail=coalesce(p_mp_status_detail,''),
      last_error='',paid_at=coalesce(paid_at,now()),updated_at=now()
     where id=tp.id returning * into tp;
    return jsonb_build_object('ok',true,'attempt_id',tp.id,'order_id',o.id,
      'folio',o.folio,'amount',tp.amount,'status','procesada',
      'remaining',greatest(v_remaining,0),'completed',v_completed,
      'message','Pago con terminal confirmado.');
  end if;
  v_status:=case p_mp_status
    when 'created' then 'creada'
    when 'at_terminal' then 'en_terminal'
    when 'failed' then 'fallida'
    when 'canceled' then 'cancelada'
    when 'cancelled' then 'cancelada'
    when 'expired' then 'expirada'
    when 'action_required' then 'requiere_revision'
    when 'refunded' then 'reembolsada'
    else tp.status end;
  -- Una order ya procesada nunca regresa por un aviso viejo.
  if tp.status='procesada' then v_status:='procesada'; end if;
  update public.terminal_payments set status=v_status,
    mp_order_id=coalesce(mp_order_id,p_mp_order_id),
    mp_status=coalesce(p_mp_status,''),
    mp_status_detail=coalesce(p_mp_status_detail,''),
    last_error=case when v_status='requiere_revision'
      then 'Mercado Pago pide revisar la terminal para confirmar el estado final.'
      else last_error end,
    updated_at=now() where id=tp.id returning * into tp;
  return jsonb_build_object('ok',true,'attempt_id',tp.id,'order_id',o.id,
    'folio',o.folio,'amount',tp.amount,'status',tp.status,
    'mp_status',tp.mp_status,'completed',false);
end $$;

revoke all on function public.pos_mp_attach(uuid,text,text,text,text),
  public.pos_mp_apply(text,text,text,text,numeric,text)
  from public, anon, authenticated;
grant execute on function public.pos_mp_attach(uuid,text,text,text,text),
  public.pos_mp_apply(text,text,text,text,numeric,text) to service_role;

-- ---------- Menú por QR (solo ver, sin pedidos) ----------
-- El enlace lleva el token del negocio (settings.qr_token). Sin token
-- válido o con QR desactivado no se ve el menú. El cliente NO puede
-- generar pedidos por QR: las comandas las levanta únicamente el
-- personal de Servicio, Gerencia o Administración (pos_action con
-- sesión). Por eso ya no existe pos_public_order; se elimina si una
-- versión anterior lo creó.
drop function if exists public.pos_public_order(text,jsonb);
create or replace function public.pos_public_menu(p_qr_token text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare st public.settings;
begin
  select * into st from public.settings where id=1;
  if not st.qr_enabled or coalesce(p_qr_token,'')<>st.qr_token then
    raise exception 'Este código QR ya no está activo. Pide ayuda al personal.';
  end if;
  return jsonb_build_object(
    'settings',jsonb_build_object('business_name',st.business_name,
      'email',st.email,'whatsapp',st.whatsapp),
    'products',coalesce((select jsonb_agg(jsonb_build_object(
        'name',pr.name,'category',pr.category,'price',pr.price,
        'description',pr.description,'available',pr.available,'sort',pr.sort)
        order by pr.sort)
      from public.products pr where pr.active),'[]'::jsonb));
end $$;

grant execute on function public.pos_bootstrap_status(),
  public.pos_create_first_admin(text,text,text,text,text),
  public.pos_create_pin(text,text,text,text),
  public.pos_login(text,text,text,text),
  public.pos_logout(text), public.pos_get_state(text),
  public.pos_action(text,text,jsonb),
  public.pos_mp_prepare(text,uuid), public.pos_mp_attempt(text,uuid),
  public.pos_mp_is_admin(text),
  public.pos_public_menu(text) to anon, authenticated;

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
language plpgsql security definer set search_path=public, extensions as $$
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
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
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
language plpgsql security definer set search_path=public, extensions as $$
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
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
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
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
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
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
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
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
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
language plpgsql security definer set search_path=public, extensions as $$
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
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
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
language plpgsql security definer set search_path=public, extensions as $$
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
returns text language plpgsql security definer set search_path=public, extensions as $$
declare t text := encode(gen_random_bytes(32),'hex');
begin
  delete from public.sessions where user_id=p_user and setup_only;
  insert into public.sessions(token_hash,user_id,device_id,expires_at,setup_only)
  values(public._pos_token_hash(t),p_user,p_device,now()+interval '2 minutes',true);
  update public.devices set last_seen_at=now() where id=p_device;
  return t;
end $$;

create or replace function public.pos_create_pin(p_email text,p_pin text,p_device text,p_label text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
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
language plpgsql security definer set search_path=public, extensions as $$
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
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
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

-- ============================================================
-- Migración 2026-12-21 (4): corrección usuario nuevo.
-- Si crea su PIN y avatar DENTRO del horario laboral, continúa
-- con sesión normal sin cerrar sesión. Solo FUERA de horario
-- accede 2 minutos de configuración, se cierra su sesión y al
-- ingresar de nuevo sigue la regla de solicitar permiso fuera
-- de servicio a un administrador. Súper administrador y
-- administradores están exentos (sesión normal a cualquier hora).
-- La aprobación del primer acceso se mantiene: mientras el
-- dispositivo no esté aprobado solo puede elegir avatar y la
-- pantalla espera la aprobación sin cerrar la sesión.
-- Idempotente. Aplicar después de la migración (2)/(3) de
-- horarios; en schema.sql ya va incluida al final.
-- ============================================================
create or replace function public.pos_create_pin(p_email text,p_pin text,p_device text,p_label text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; d public.devices; t text;
  st_hours jsonb; st_holidays jsonb; exempt boolean;
begin
  perform public._pos_check_pin_format(p_pin);
  select * into u from public.staff_users where email=lower(trim(p_email)) and active;
  if not found then raise exception 'Ese correo no está invitado. Pide al administrador que te invite.'; end if;
  if u.pin_hash is not null then raise exception 'Ya creaste tu PIN. Entra con tu correo y PIN.'; end if;
  perform public._pos_bind_device(u.id,p_device,p_label,false);
  update public.staff_users set pin_hash=crypt(p_pin,gen_salt('bf',10)), failed_attempts=0, locked_until=null where id=u.id;
  select * into d from public.devices where id=p_device;
  select hours,holidays into st_hours,st_holidays from public.settings where id=1;
  -- Dentro del horario laboral (o administrador/súper administrador,
  -- exentos): sesión normal, continúa sin cerrar sesión.
  -- Fuera de horario: solo 2 minutos de configuración y luego se
  -- cierra; al ingresar de nuevo pide autorización a un administrador.
  exempt:=u.role in ('super_administrador','administrador')
          or public._pos_within_hours(st_hours,st_holidays);
  if exempt then
    t:=public._pos_new_session(u.id,p_device);
    return jsonb_build_object('token',t,'setup_only',false,
      'pending_approval', not d.approved,
      'message', case when d.approved
        then 'PIN creado. Continúas sin cerrar sesión; elige tu avatar.'
        else 'PIN creado. Continúas en esta sesión; elige tu avatar. Tu primer acceso lo aprueba el administrador en Usuarios.' end);
  end if;
  t:=public._pos_new_setup_session(u.id,p_device);
  return jsonb_build_object('setup_token',t,'setup_minutes',2,'setup_only',true,
    'pending_approval', not d.approved,
    'message','PIN creado. Estás fuera de horario: tienes 2 minutos para elegir tu avatar y datos iniciales; luego se cierra la sesión y al ingresar de nuevo se pedirá autorización a un administrador.');
end $$;

create or replace function public.pos_get_state(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; is_admin boolean; can_manage boolean;
  sess_setup boolean; sess_expires timestamptz; sess_pending boolean;
begin
  u:=public._pos_session_user(p_token);
  select s.setup_only,s.expires_at,not coalesce(dv.approved,false)
    into sess_setup,sess_expires,sess_pending
    from public.sessions s left join public.devices dv on dv.id=s.device_id
   where s.token_hash=public._pos_token_hash(p_token);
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
   'me',jsonb_build_object('id',u.id,'name',u.name,'email',u.email,'role',u.role,'can_deliver',u.can_deliver,'avatar',coalesce(u.avatar,''),'setup_only',coalesce(sess_setup,false),'setup_expires_at',sess_expires,'pending_approval',coalesce(sess_pending,false)),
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
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; v_ref uuid; v_result jsonb;
  v_tip numeric; o public.orders; v_remaining numeric; v_received numeric;
begin
  u:=public._pos_session_user(p_token);
  if exists(select 1 from public.sessions
             where token_hash=public._pos_token_hash(p_token) and setup_only)
     and p_action<>'set_avatar' then
    raise exception 'Estás en tus 2 minutos de configuración: solo puedes elegir tu avatar y datos iniciales.';
  end if;
  if p_action<>'set_avatar' and exists(select 1 from public.sessions s
             left join public.devices dv on dv.id=s.device_id
             where s.token_hash=public._pos_token_hash(p_token)
               and not coalesce(dv.approved,false)) then
    raise exception 'Tu primer acceso está pendiente de aprobación del administrador.';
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


-- ============================================================
-- Migración 2026-12-21 (5): Informe de registros.
-- Registro de actividad de todo lo que pasa en la aplicación:
-- entradas, intentos de entrada, PIN incorrecto, solicitudes y
-- aprobaciones fuera de horario, creación de PIN/avatar, cambios
-- de configuración/horarios/feriados, edición de usuarios y
-- permisos, modo prueba, comandas, cobros, propinas, entregas,
-- gastos, almacén/agotados, mesas y apertura de caja.
-- Visible solo para súper administrador y administradores, en
-- Usuarios > Informe de registros. Retención 90 días con
-- limpieza automática al registrar. Registros ligeros (máx. 6
-- empleados). NUNCA se guardan PINs, contraseñas ni secretos:
-- los detalles van con lista blanca de campos.
-- Idempotente y aditiva. Aplicar después de las migraciones
-- (1) propina/modo prueba/avatares, (2)/(3) horarios y
-- (4) usuario nuevo. En schema.sql ya va incluida al final.
-- Nota: los intentos fallidos (PIN incorrecto, acciones
-- rechazadas) ahora devuelven {ok:false,error:...} en vez de
-- lanzar excepción, porque una excepción revierte la
-- transacción y el registro del intento se perdería (eso
-- también hace que el bloqueo por 5 intentos sí se guarde).
-- El cliente ya trata ok:false como error.
-- ============================================================

create table if not exists public.activity_log(
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid references public.staff_users(id) on delete set null,
  user_name text not null default '',
  user_email text not null default '',
  user_role text not null default '',
  event_type text not null,
  category text not null default 'sistema',
  description text not null default '',
  details jsonb not null default '{}'::jsonb,
  device_id text not null default '',
  is_test boolean not null default false
);
create index if not exists activity_log_created_idx
  on public.activity_log(created_at desc);
create index if not exists activity_log_user_idx
  on public.activity_log(user_id,created_at desc);
create index if not exists activity_log_event_idx
  on public.activity_log(event_type,created_at desc);
alter table public.activity_log enable row level security;
revoke all on public.activity_log from anon, authenticated;

-- Limpieza automática: se guarda 90 días y se borra lo anterior.
create or replace function public._pos_activity_cleanup()
returns void language sql security definer set search_path=public, extensions as $$
  delete from public.activity_log
   where created_at < now() - interval '90 days'
$$;

-- Registra un evento. Quita cualquier clave sensible de los
-- detalles y recorta textos para que el registro sea ligero.
create or replace function public._pos_log(
  p_user_id uuid,p_user_name text,p_user_email text,p_role text,
  p_event text,p_category text,p_description text,
  p_details jsonb default '{}'::jsonb,p_device text default '')
returns void language plpgsql security definer set search_path=public, extensions as $$
declare v_details jsonb;
begin
  v_details:=coalesce(p_details,'{}'::jsonb)
    - 'pin' - 'pin_hash' - 'password' - 'token' - 'setup_token'
    - 'secret' - 'qr_token' - 'access_token' - 'client_ref';
  if octet_length(v_details::text)>3000 then
    v_details:=jsonb_build_object('nota','detalle recortado por tamaño');
  end if;
  insert into public.activity_log(user_id,user_name,user_email,user_role,
    event_type,category,description,details,device_id,is_test)
  values(p_user_id,left(coalesce(p_user_name,''),120),
    left(lower(coalesce(p_user_email,'')),160),coalesce(p_role,''),
    left(coalesce(p_event,'evento'),60),left(coalesce(p_category,'sistema'),40),
    left(coalesce(p_description,''),500),v_details,
    left(coalesce(p_device,''),80),
    coalesce((select test_mode from public.settings where id=1),false));
  perform public._pos_activity_cleanup();
exception when others then
  return; -- el registro nunca debe tumbar la operación
end $$;
revoke all on function public._pos_activity_cleanup(),
  public._pos_log(uuid,text,text,text,text,text,text,jsonb,text)
  from public, anon, authenticated;

-- Describe una acción de pos_action para el registro: tipo de
-- evento, categoría, texto legible y detalles con lista blanca
-- (sin dirección/teléfono del cliente ni secretos).
create or replace function public._pos_action_log_info(
  p_action text,p_payload jsonb,p_result jsonb)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare
  v_event text; v_cat text; v_desc text;
  v_folio bigint; v_target text; v_details jsonb:='{}'::jsonb;
  k text;
begin
  p_payload:=coalesce(p_payload,'{}'::jsonb);
  p_result:=coalesce(p_result,'{}'::jsonb);
  -- Folio de la comanda (del payload o del resultado).
  select folio into v_folio from public.orders
   where id=nullif(coalesce(p_payload->>'order_id',p_result->>'order_id'),'')::uuid;
  if v_folio is null and coalesce(p_result->>'folio','')~'^[0-9]+$' then
    v_folio:=(p_result->>'folio')::bigint;
  end if;
  -- Usuario afectado (edición de usuarios, consumo, reparto).
  select name into v_target from public.staff_users
   where id=nullif(coalesce(p_payload->>'user_id',p_payload->>'worker_id',
                            p_payload->>'delivery_assigned_to'),'')::uuid;
  if v_target is null then
    v_target:=nullif(coalesce(p_payload->>'name',p_payload->>'email'),'')::text;
  end if;
  -- Detalles con lista blanca.
  foreach k in array array['status','minutes','amount','total','method',
      'concept','category','name','email','role','active','can_deliver',
      'avatar','enabled','approve','available','price','qty','total_cost',
      'product_name','table_no','to_table_no','discount','tip','extra_amount',
      'extra_concept','delivery_tip','cash_received','cash_tendered',
      'order_type','prep_minutes','table_count','qr_enabled','mp_point_enabled',
      'business_name','whatsapp','accept','folio','change','remaining',
      'paid_total','completed','estimated_minutes','queue_ahead','already_opened']
  loop
    if p_payload ? k then v_details:=v_details||jsonb_build_object(k,p_payload->k); end if;
    if p_result ? k and not (v_details ? k) then
      v_details:=v_details||jsonb_build_object(k,p_result->k);
    end if;
  end loop;
  if p_payload ? 'payments' then
    v_details:=v_details||jsonb_build_object('payments',
      coalesce((select jsonb_agg(jsonb_build_object(
          'method',pay->>'method','amount',pay->>'amount'))
        from jsonb_array_elements(p_payload->'payments') pay),'[]'::jsonb));
  end if;
  if p_payload ? 'items' then
    v_details:=v_details||jsonb_build_object('items',
      coalesce((select jsonb_agg(jsonb_build_object(
          'name',it->>'name','qty',it->>'qty'))
        from jsonb_array_elements(p_payload->'items') it),'[]'::jsonb));
  end if;
  if v_folio is not null then
    v_details:=v_details||jsonb_build_object('folio',v_folio);
  end if;

  case p_action
    when 'cash_open' then v_event:='apertura_caja'; v_cat:='caja';
      v_desc:='Abrió la caja del día con $'||coalesce(p_payload->>'amount','0');
    when 'create_order' then v_event:='comanda_creada'; v_cat:='pedidos';
      v_desc:='Creó una comanda';
    when 'add_items' then v_event:='comanda_productos_agregados'; v_cat:='pedidos';
      v_desc:='Agregó productos a una comanda';
    when 'update_order' then v_event:='comanda_editada'; v_cat:='pedidos';
      v_desc:='Editó una comanda (descuento/propina/extra/nota)';
    when 'set_status' then v_cat:='pedidos';
      case coalesce(p_payload->>'status','')
        when 'aceptado' then v_event:='comanda_aceptada'; v_desc:='Aceptó una comanda (a preparación)';
        when 'preparacion' then v_event:='comanda_aceptada'; v_desc:='Aceptó una comanda (a preparación)';
        when 'add_minutes' then v_event:='comanda_tiempo_agregado';
          v_desc:='Agregó '||coalesce(p_payload->>'minutes','')||' minutos de preparación';
        when 'lista' then v_event:='comanda_lista'; v_desc:='Marcó una comanda como lista';
        when 'cobrar' then v_event:='comanda_por_cobrar'; v_desc:='Pasó una comanda a Cobrar';
        when 'cerrar' then v_event:='comanda_cerrada'; v_desc:='Cerró su comanda';
        when 'cancelada' then v_event:='comanda_cancelada'; v_desc:='Canceló una comanda';
        else v_event:='comanda_estado'; v_desc:='Cambió el estado de una comanda a '||coalesce(p_payload->>'status','');
      end case;
    when 'charge' then v_event:='cobro'; v_cat:='cobros';
      v_desc:='Cobró una comanda';
    when 'terminal_demo_paid' then v_event:='cobro_terminal'; v_cat:='cobros';
      v_desc:='Cobró con terminal (demo)';
    when 'invite_user' then v_event:='usuario_invitado'; v_cat:='usuarios';
      v_desc:='Invitó a un usuario';
    when 'update_user' then v_event:='usuario_editado'; v_cat:='usuarios';
      v_desc:='Editó un usuario o sus permisos';
    when 'delete_user' then v_event:='usuario_eliminado'; v_cat:='usuarios';
      v_desc:='Eliminó un usuario';
    when 'reset_pin' then v_event:='pin_restablecido'; v_cat:='usuarios';
      v_desc:='Restableció el PIN de un usuario';
    when 'approve_device' then v_event:='primer_acceso_aprobado'; v_cat:='acceso';
      v_desc:='Aprobó el primer acceso de un usuario';
    when 'release_device' then v_event:='dispositivo_liberado'; v_cat:='usuarios';
      v_desc:='Liberó el dispositivo de un usuario';
    when 'access_request_decide' then v_cat:='acceso';
      if coalesce((p_payload->>'approve')::boolean,false) then
        v_event:='acceso_fuera_horario_aprobado';
        v_desc:='Aprobó un acceso fuera de horario';
        select su.name into v_target from public.access_requests ar
          join public.staff_users su on su.id=ar.user_id
         where ar.id=nullif(p_payload->>'request_id','')::uuid;
      else
        v_event:='acceso_fuera_horario_rechazado';
        v_desc:='Rechazó un acceso fuera de horario';
        select su.name into v_target from public.access_requests ar
          join public.staff_users su on su.id=ar.user_id
         where ar.id=nullif(p_payload->>'request_id','')::uuid;
      end if;
    when 'set_avatar' then v_event:='avatar_elegido'; v_cat:='usuarios';
      v_desc:='Eligió su avatar ('||coalesce(p_payload->>'avatar','')||')';
    when 'test_mode_set' then v_cat:='sistema';
      if coalesce((p_payload->>'enabled')::boolean,false) then
        v_event:='modo_prueba_activado'; v_desc:='Activó el modo prueba';
      else
        v_event:='modo_prueba_desactivado';
        v_desc:='Desactivó el modo prueba (se borró lo de prueba)';
      end if;
    when 'settings_update' then v_cat:='configuracion';
      if p_payload ? 'hours' and p_payload ? 'holidays' then
        v_event:='horarios_y_feriados_editados';
        v_desc:='Editó horarios de operación y feriados/festivos';
      elsif p_payload ? 'hours' then
        v_event:='horarios_editados'; v_desc:='Editó los horarios de operación';
      elsif p_payload ? 'holidays' then
        v_event:='feriados_editados'; v_desc:='Editó los horarios feriados/festivos';
      else
        v_event:='configuracion_editada'; v_desc:='Editó la configuración';
      end if;
      v_details:=v_details||jsonb_build_object(
        'campos',coalesce((select jsonb_agg(key) from jsonb_object_keys(p_payload) key
                            where key not in ('client_ref','queued_at')),'[]'::jsonb));
    when 'product_update' then v_cat:='almacen';
      if (p_payload->>'available')='false' then
        v_event:='producto_agotado';
        v_desc:='Marcó como agotado: '||coalesce(p_payload->>'name','');
      elsif (p_payload->>'available')='true' then
        v_event:='producto_disponible';
        v_desc:='Marcó disponible de nuevo: '||coalesce(p_payload->>'name','');
      else
        v_event:='producto_precio_editado';
        v_desc:='Editó el precio de: '||coalesce(p_payload->>'name','');
      end if;
    when 'inventory_upsert' then v_event:='insumo_editado'; v_cat:='almacen';
      v_desc:='Agregó o editó un insumo: '||coalesce(p_payload->>'name','');
    when 'inventory_delete' then v_event:='insumo_eliminado'; v_cat:='almacen';
      v_desc:='Eliminó un insumo del almacén';
    when 'purchase' then v_event:='compra_insumo'; v_cat:='almacen';
      v_desc:='Registró compra de insumo';
    when 'recipe_set' then v_event:='receta_editada'; v_cat:='almacen';
      v_desc:='Editó la receta de: '||coalesce(p_payload->>'product_name','');
    when 'expense_create' then v_event:='gasto_registrado'; v_cat:='caja';
      v_desc:='Registró un gasto: '||coalesce(p_payload->>'concept','')
        ||' $'||coalesce(p_payload->>'amount','');
    when 'expense_delete' then v_event:='gasto_eliminado'; v_cat:='caja';
      v_desc:='Eliminó un gasto';
    when 'create_consumption' then v_event:='consumo_equipo_creado'; v_cat:='pedidos';
      v_desc:='Creó un consumo del equipo';
    when 'respond_consumption' then v_cat:='pedidos';
      if coalesce((p_payload->>'accept')::boolean,false) then
        v_event:='consumo_equipo_confirmado';
        v_desc:='Confirmó su consumo del equipo con su PIN';
      else
        v_event:='consumo_equipo_rechazado';
        v_desc:='Rechazó su consumo del equipo';
      end if;
    when 'cancel_consumption' then v_event:='consumo_equipo_cancelado'; v_cat:='pedidos';
      v_desc:='Canceló un consumo del equipo';
    when 'delivery_assign' then v_event:='reparto_asignado'; v_cat:='reparto';
      v_desc:='Asignó o tomó un reparto';
    when 'delivery_payment_set' then v_event:='reparto_pago_indicado'; v_cat:='reparto';
      v_desc:='Indicó cómo paga el cliente a domicilio ('
        ||coalesce(p_payload->>'method','')||')';
    when 'delivery_start' then v_event:='reparto_iniciado'; v_cat:='reparto';
      v_desc:='Salió a repartir un pedido';
    when 'delivery_collect_done' then v_event:='reparto_cobrado_entregado'; v_cat:='reparto';
      v_desc:='Cobró en domicilio y confirmó entregado';
    when 'delivery_done' then v_event:='reparto_entregado'; v_cat:='reparto';
      v_desc:='Confirmó un pedido entregado';
    when 'table_move' then v_event:='mesa_cambiada'; v_cat:='mesas';
      v_desc:='Cambió una comanda de mesa';
    when 'table_join' then v_event:='mesas_juntadas'; v_cat:='mesas';
      v_desc:='Juntó mesas';
    when 'table_merge' then v_event:='cuentas_unidas'; v_cat:='mesas';
      v_desc:='Unió cuentas de mesas';
    when 'table_split' then v_event:='mesas_separadas'; v_cat:='mesas';
      v_desc:='Separó mesas o dividió la cuenta';
    else v_event:=left(p_action,60); v_cat:='sistema';
      v_desc:='Acción: '||p_action;
  end case;
  if v_folio is not null then v_desc:=v_desc||' · Pedido #'||v_folio; end if;
  if v_target is not null and v_target<>'' then
    v_desc:=v_desc||' · '||v_target;
    v_details:=v_details||jsonb_build_object('usuario_afectado',v_target);
  end if;
  if coalesce(p_payload->>'delivery_tip','') not in ('','0','0.00') then
    v_desc:=v_desc||' · propina del repartidor $'||(p_payload->>'delivery_tip');
  end if;
  if coalesce(p_payload->>'tip','') not in ('','0','0.00')
     and p_action in ('charge','update_order') then
    v_desc:=v_desc||' · propina $'||(p_payload->>'tip');
  end if;
  return jsonb_build_object('event_type',v_event,'category',v_cat,
    'description',v_desc,'details',v_details);
end $$;
revoke all on function public._pos_action_log_info(text,jsonb,jsonb)
  from public, anon, authenticated;

-- Informe de registros: solo súper administrador y administradores.
-- Filtros por empleado, fecha (día local), categoría/tipo y texto.
create or replace function public.pos_activity_log(
  p_token text,p_user_id uuid default null,p_date text default '',
  p_category text default '',p_search text default '',p_limit int default 500)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; v_limit int;
begin
  u:=public._pos_session_user(p_token);
  if u.role not in ('super_administrador','administrador') then
    raise exception 'El Informe de registros es solo para administradores.';
  end if;
  perform public._pos_activity_cleanup();
  v_limit:=least(greatest(coalesce(p_limit,500),1),1000);
  return jsonb_build_object(
    'retention_days',90,
    'rows',coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc)
      from (select * from public.activity_log
             where (p_user_id is null or user_id=p_user_id)
               and (coalesce(p_date,'')=''
                    or (created_at at time zone 'America/Mexico_City')::date
                       = p_date::date)
               and (coalesce(p_category,'')='' or category=p_category
                    or event_type=p_category)
               and (coalesce(p_search,'')=''
                    or description ilike '%'||p_search||'%'
                    or user_name ilike '%'||p_search||'%'
                    or user_email ilike '%'||p_search||'%'
                    or event_type ilike '%'||p_search||'%')
             order by created_at desc limit v_limit) a),'[]'::jsonb));
end $$;
grant execute on function public.pos_activity_log(text,uuid,text,text,text,int)
  to anon, authenticated;

-- ---------- Acceso con registro (fallos sin excepción) ----------
create or replace function public.pos_create_first_admin(p_name text,p_email text,p_pin text,p_device text,p_label text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; t text;
begin
  begin
    perform public._pos_check_pin_format(p_pin);
    if exists(select 1 from public.staff_users) then
      raise exception 'Ya existe el súper administrador. Pide una invitación.';
    end if;
    insert into public.staff_users(name,email,role,can_deliver,pin_hash)
    values(trim(p_name),lower(trim(p_email)),'super_administrador',true,
      crypt(p_pin,gen_salt('bf',10))) returning * into u;
    perform public._pos_bind_device(u.id,p_device,p_label,true);
    t:=public._pos_new_session(u.id,p_device);
  exception when others then
    perform public._pos_log(null,trim(coalesce(p_name,'')),
      lower(trim(coalesce(p_email,''))),'','intento_registro_super_admin',
      'acceso','Intento de registro de súper administrador rechazado: '||SQLERRM,
      '{}'::jsonb,p_device);
    return jsonb_build_object('ok',false,'error',SQLERRM);
  end;
  perform public._pos_log(u.id,u.name,u.email,u.role,'super_admin_creado',
    'acceso','Se registró el súper administrador y entró','{}'::jsonb,p_device);
  return jsonb_build_object('token',t,'user',jsonb_build_object('id',u.id,
    'name',u.name,'email',u.email,'role',u.role,'can_deliver',u.can_deliver));
end $$;

create or replace function public.pos_create_pin(p_email text,p_pin text,p_device text,p_label text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; d public.devices; t text;
  st_hours jsonb; st_holidays jsonb; exempt boolean;
begin
  begin
    perform public._pos_check_pin_format(p_pin);
    select * into u from public.staff_users
     where email=lower(trim(p_email)) and active;
    if not found then
      raise exception 'Ese correo no está invitado. Pide al administrador que te invite.';
    end if;
    if u.pin_hash is not null then
      raise exception 'Ya creaste tu PIN. Entra con tu correo y PIN.';
    end if;
    perform public._pos_bind_device(u.id,p_device,p_label,false);
    update public.staff_users set pin_hash=crypt(p_pin,gen_salt('bf',10)),
      failed_attempts=0, locked_until=null where id=u.id;
    select * into d from public.devices where id=p_device;
    select hours,holidays into st_hours,st_holidays from public.settings where id=1;
    exempt:=u.role in ('super_administrador','administrador')
            or public._pos_within_hours(st_hours,st_holidays);
  exception when others then
    perform public._pos_log(u.id,coalesce(u.name,''),
      lower(trim(coalesce(p_email,''))),coalesce(u.role,''),
      'intento_crear_pin','acceso',
      'Intento de crear PIN rechazado: '||SQLERRM,'{}'::jsonb,p_device);
    return jsonb_build_object('ok',false,'error',SQLERRM);
  end;
  if exempt then
    t:=public._pos_new_session(u.id,p_device);
    perform public._pos_log(u.id,u.name,u.email,u.role,'pin_creado','acceso',
      'Creó su PIN dentro de horario (o administrador) y continuó sin cerrar sesión'
      ||case when d.approved then '' else ' · primer acceso pendiente de aprobación' end,
      jsonb_build_object('pending_approval',not d.approved),p_device);
    return jsonb_build_object('token',t,'setup_only',false,
      'pending_approval', not d.approved,
      'message', case when d.approved
        then 'PIN creado. Continúas sin cerrar sesión; elige tu avatar.'
        else 'PIN creado. Continúas en esta sesión; elige tu avatar. Tu primer acceso lo aprueba el administrador en Usuarios.' end);
  end if;
  t:=public._pos_new_setup_session(u.id,p_device);
  perform public._pos_log(u.id,u.name,u.email,u.role,'pin_creado','acceso',
    'Creó su PIN fuera de horario: 2 minutos de configuración y luego se cierra la sesión',
    jsonb_build_object('pending_approval',not d.approved,'setup_minutes',2),p_device);
  return jsonb_build_object('setup_token',t,'setup_minutes',2,'setup_only',true,
    'pending_approval', not d.approved,
    'message','PIN creado. Estás fuera de horario: tienes 2 minutos para elegir tu avatar y datos iniciales; luego se cierra la sesión y al ingresar de nuevo se pedirá autorización a un administrador.');
end $$;

create or replace function public.pos_login(p_email text,p_pin text,p_device text,p_label text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; d public.devices; t text;
  req public.access_requests; st_hours jsonb; st_holidays jsonb;
  v_used_grant boolean:=false;
begin
  select * into u from public.staff_users
   where email=lower(trim(p_email)) and active;
  if not found then
    perform public._pos_log(null,'',lower(trim(coalesce(p_email,''))),'',
      'intento_entrada','acceso',
      'Intento de entrada con correo no invitado o desactivado',
      '{}'::jsonb,p_device);
    return jsonb_build_object('ok',false,
      'error','Correo no invitado o usuario desactivado.');
  end if;
  if u.pin_hash is null then
    perform public._pos_log(u.id,u.name,u.email,u.role,'intento_entrada',
      'acceso','Intento de entrada sin haber creado su PIN','{}'::jsonb,p_device);
    return jsonb_build_object('ok',false,
      'error','Primero crea tu PIN en “Primera vez aquí”.');
  end if;
  if u.locked_until is not null and u.locked_until>now() then
    perform public._pos_log(u.id,u.name,u.email,u.role,'intento_entrada',
      'acceso','Intento de entrada con la cuenta bloqueada por intentos fallidos',
      '{}'::jsonb,p_device);
    return jsonb_build_object('ok',false,
      'error','Demasiados intentos. Espera 10 minutos.');
  end if;
  if u.pin_hash <> crypt(coalesce(p_pin,''),u.pin_hash) then
    update public.staff_users set failed_attempts=failed_attempts+1,
      locked_until=case when failed_attempts+1>=5
        then now()+interval '10 minutes' else locked_until end
     where id=u.id returning * into u;
    perform public._pos_log(u.id,u.name,u.email,u.role,'pin_incorrecto',
      'acceso','PIN incorrecto al intentar entrar (intento '
        ||u.failed_attempts||')'
        ||case when u.locked_until is not null and u.locked_until>now()
               then ' · cuenta bloqueada 10 minutos' else '' end,
      jsonb_build_object('failed_attempts',u.failed_attempts),p_device);
    return jsonb_build_object('ok',false,'error','PIN incorrecto.');
  end if;
  begin
    perform public._pos_bind_device(u.id,p_device,p_label,false);
  exception when others then
    perform public._pos_log(u.id,u.name,u.email,u.role,'intento_entrada',
      'acceso','Intento de entrada rechazado: '||SQLERRM,'{}'::jsonb,p_device);
    return jsonb_build_object('ok',false,'error',SQLERRM);
  end;
  select * into d from public.devices where id=p_device;
  if not d.approved then
    perform public._pos_log(u.id,u.name,u.email,u.role,'intento_entrada',
      'acceso','Intento de entrada con primer acceso pendiente de aprobación',
      '{}'::jsonb,p_device);
    return jsonb_build_object('ok',false,
      'error','Tu primer acceso está pendiente de aprobación del administrador.');
  end if;
  if u.role not in ('super_administrador','administrador') then
    select hours,holidays into st_hours,st_holidays from public.settings where id=1;
    if not public._pos_within_hours(st_hours,st_holidays) then
      select * into req from public.access_requests
       where user_id=u.id and device_id=p_device and status='aprobada'
         and used_at is null and expires_at>now()
       order by decided_at desc limit 1;
      if found then
        update public.access_requests set used_at=now() where id=req.id;
        v_used_grant:=true;
      else
        if exists(select 1 from public.access_requests
                   where user_id=u.id and status='rechazada'
                     and decided_at>now()-interval '15 minutes') then
          perform public._pos_log(u.id,u.name,u.email,u.role,'intento_entrada',
            'acceso','Intento de entrada fuera de horario tras un rechazo reciente',
            '{}'::jsonb,p_device);
          return jsonb_build_object('ok',false,'error',
            'Un administrador rechazó tu acceso fuera de horario. Espera unos minutos para volver a pedirlo.');
        end if;
        select * into req from public.access_requests
         where user_id=u.id and device_id=p_device and status='pendiente'
           and requested_at>now()-interval '2 hours'
         order by requested_at desc limit 1;
        if not found then
          insert into public.access_requests(user_id,device_id)
          values(u.id,p_device) returning * into req;
          perform public._pos_log(u.id,u.name,u.email,u.role,
            'solicitud_acceso_fuera_horario','acceso',
            'Pidió autorización para entrar fuera de horario',
            jsonb_build_object('request_id',req.id),p_device);
        else
          perform public._pos_log(u.id,u.name,u.email,u.role,'intento_entrada',
            'acceso','Intentó entrar fuera de horario (solicitud ya pendiente)',
            jsonb_build_object('request_id',req.id),p_device);
        end if;
        return jsonb_build_object('needs_authorization',true,'request_id',req.id,
          'message','Estás fuera del horario de operación. Tu solicitud de acceso fue enviada a un administrador.');
      end if;
    end if;
  end if;
  update public.staff_users set failed_attempts=0, locked_until=null where id=u.id;
  t:=public._pos_new_session(u.id,p_device);
  perform public._pos_log(u.id,u.name,u.email,u.role,'entrada','acceso',
    case when v_used_grant
      then 'Entró fuera de horario con autorización de un administrador'
      else 'Entró al punto de venta' end,
    jsonb_build_object('fuera_de_horario_autorizado',v_used_grant),p_device);
  return jsonb_build_object('token',t,'user',jsonb_build_object('id',u.id,
    'name',u.name,'email',u.email,'role',u.role,'can_deliver',u.can_deliver));
end $$;

create or replace function public.pos_logout(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; v_device text; v_uid uuid;
begin
  select device_id,user_id into v_device,v_uid from public.sessions
   where token_hash=public._pos_token_hash(p_token);
  if v_uid is not null then
    select * into u from public.staff_users where id=v_uid;
  end if;
  delete from public.sessions where token_hash=public._pos_token_hash(p_token);
  if u.id is not null then
    perform public._pos_log(u.id,u.name,u.email,u.role,'salida','acceso',
      'Cerró sesión','{}'::jsonb,coalesce(v_device,''));
  end if;
  return jsonb_build_object('ok',true);
end $$;

-- ---------- pos_action con registro (éxito y rechazo) ----------
create or replace function public.pos_action(p_token text,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare u public.staff_users; v_ref uuid; v_result jsonb;
  v_tip numeric; o public.orders; v_remaining numeric; v_received numeric;
  v_info jsonb; v_done boolean:=false; v_device text:=''; v_payload_orig jsonb;
begin
  begin
    u:=public._pos_session_user(p_token);
    select device_id into v_device from public.sessions
     where token_hash=public._pos_token_hash(p_token);
    if exists(select 1 from public.sessions
               where token_hash=public._pos_token_hash(p_token) and setup_only)
       and p_action<>'set_avatar' then
      raise exception 'Estás en tus 2 minutos de configuración: solo puedes elegir tu avatar y datos iniciales.';
    end if;
    if p_action<>'set_avatar' and exists(select 1 from public.sessions s
               left join public.devices dv on dv.id=s.device_id
               where s.token_hash=public._pos_token_hash(p_token)
                 and not coalesce(dv.approved,false)) then
      raise exception 'Tu primer acceso está pendiente de aprobación del administrador.';
    end if;
    p_payload:=coalesce(p_payload,'{}'::jsonb);
    v_payload_orig:=p_payload;
    v_ref:=nullif(p_payload->>'client_ref','')::uuid;
    if v_ref is not null then
      select result into v_result from public.processed_actions where client_ref=v_ref;
      if found then return v_result; end if; -- duplicado ya registrado, no se repite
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
        if not ((p_payload-'hours'-'holidays') ?| array['business_name','email','whatsapp','prep_minutes',
            'table_count','qr_enabled','mp_point_enabled','mp_terminal_id','qr_token']) then
          v_result:=jsonb_build_object('ok',true,'message','Horarios guardados.');
          v_done:=true;
        else
          p_payload:=p_payload-'hours'-'holidays';
        end if;
      end if;
      if not v_done then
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
    end if;
    if v_ref is not null then
      insert into public.processed_actions(client_ref,action,result)
      values(v_ref,p_action,v_result) on conflict(client_ref) do nothing;
    end if;
  exception when others then
    -- La acción se revirtió; el rechazo sí queda en el registro.
    perform public._pos_log(u.id,coalesce(u.name,''),coalesce(u.email,''),
      coalesce(u.role,''),'accion_rechazada','sistema',
      'Acción rechazada ('||p_action||'): '||SQLERRM,
      jsonb_build_object('accion',p_action),coalesce(v_device,''));
    return jsonb_build_object('ok',false,'error',SQLERRM);
  end;
  begin
    v_info:=public._pos_action_log_info(p_action,coalesce(v_payload_orig,p_payload),v_result);
    perform public._pos_log(u.id,u.name,u.email,u.role,
      v_info->>'event_type',v_info->>'category',v_info->>'description',
      coalesce(v_info->'details','{}'::jsonb),coalesce(v_device,''));
  exception when others then
    null; -- el registro nunca debe tumbar la operación
  end;
  return v_result;
end $$;

grant execute on function public.pos_create_first_admin(text,text,text,text,text),
  public.pos_create_pin(text,text,text,text),
  public.pos_login(text,text,text,text),
  public.pos_logout(text), public.pos_action(text,text,jsonb),
  public.pos_activity_log(text,uuid,text,text,text,int)
  to anon, authenticated;
revoke all on function public._pos_session_user(text),
  public._pos_new_setup_session(uuid,text), public._pos_action_impl(text,text,jsonb),
  public._pos_activity_cleanup(),
  public._pos_log(uuid,text,text,text,text,text,text,jsonb,text),
  public._pos_action_log_info(text,jsonb,jsonb)
  from public, anon, authenticated;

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

-- ============================================================
-- Migración 2026-12-22 (7): segundo súper administrador (Chris)
-- Chris pidió acceso como segundo súper administrador para revisar
-- la versión publicada sin depender de la súper administradora ya
-- registrada. Se le invita con christov.proyectos@gmail.com, sin
-- PIN: él crea su PIN al entrar con "Primera vez aquí: crear mi
-- PIN" y su primer acceso queda pendiente de aprobación según el
-- flujo (dispositivo sin aprobar). Como súper administrador está
-- exento de la autorización fuera de horario.
-- Idempotente: si el correo ya existe, solo se actualiza el rol a
-- super_administrador y se activa, sin borrar su PIN ni su avatar.
-- ============================================================

do $$
declare
  v_id uuid;
  v_prev_role text;
  v_existed boolean;
begin
  select id, role into v_id, v_prev_role
    from public.staff_users
   where email = 'christov.proyectos@gmail.com';
  v_existed := found;

  insert into public.staff_users(name, email, role, can_deliver, pin_hash, active)
  values('Chris', 'christov.proyectos@gmail.com', 'super_administrador', true, null, true)
  on conflict(email) do update
    set role = 'super_administrador',
        active = true
  returning id into v_id;

  -- Registro en Informe de registros solo cuando la migración
  -- crea la invitación o cambia el rol; re-correrla no duplica.
  if (not v_existed or v_prev_role is distinct from 'super_administrador')
     and to_regprocedure('public._pos_log(uuid,text,text,text,text,text,text,jsonb,text)') is not null then
    perform public._pos_log(
      v_id, 'Chris', 'christov.proyectos@gmail.com', 'super_administrador',
      'usuario_invitado', 'usuarios',
      case when v_existed
        then 'Se actualizó a Chris a súper administrador (segundo súper administrador)'
        else 'Se invitó a Chris como segundo súper administrador; debe crear su PIN y su primer acceso queda pendiente de aprobación'
      end,
      jsonb_build_object('email','christov.proyectos@gmail.com',
                         'role','super_administrador',
                         'migracion','2026-12-22-segundo-super-admin'),
      '');
  end if;
end $$;

-- Autocomprobación: Chris queda como súper administrador activo.
do $$
begin
  if not exists(select 1 from public.staff_users
                 where email='christov.proyectos@gmail.com'
                   and role='super_administrador' and active) then
    raise exception 'No quedó Chris como súper administrador activo.';
  end if;
end $$;
