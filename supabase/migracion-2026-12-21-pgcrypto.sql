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
