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
