# Las Crepinenas — prototipo conectado a Supabase

Diseño exacto del prototipo de Muse (React, avatares, animaciones, sonidos)
publicable en la misma URL de GitHub Pages, conectado a Supabase.

## Qué es cada cosa
- `src/App.tsx`, `mesas.tsx`, `avatars.tsx`, `theme.css`, assets: prototipo
  sin tocar (solo imports del SDK sustituidos por `src/shims.tsx`).
- `src/api.ts`: adaptador a RPC Supabase (`pos_get_state`, `pos_action`
  idempotente por `client_ref`, auth PIN, `pos_activity_log`, Edge Function
  Mercado Pago) + `pos_proto_*` de la migración nueva.
- `src/demo.ts`: RPC simuladas en memoria cuando `config.js` trae
  `TU-PROYECTO` (para probar sin tocar datos reales).
- `supabase/migracion-2026-12-22-prototipo.sql`: migración aditiva
  idempotente (auth state, edición de items, mesas con nombre, turnos,
  imagen de producto, etc.). No borra usuarios, PIN ni datos.
- `supabase/migracion-2026-12-22-admin-sin-aprobacion.sql`: súper
  administrador y administradores sin aprobación de primer acceso ni
  autorización (auto-aprueba su dispositivo y desbloquea pendientes,
  incluido Chris); Gerencia/Servicio sin cambios. Aditiva e idempotente.
- `dist/`: build estático listo para GitHub Pages (PWA, misma URL).
- `tests/`: pruebas en Chromium real contra `dist/` en demo.

- Menú móvil ocultable con flecha: en celular vertical/horizontal el menú
  se despliega/retrae; abierto muestra arriba solo avatar + nombre y las
  acciones Modo prueba / Ver como Servicio / Cerrar sesión integradas, sin
  correo ni estilo de avatar. Tablet y PC conservan el encabezado anterior.

## Publicar (cuando Chris autorice)
1. Aplicar en Supabase (Codespaces + Supabase CLI, como las anteriores)
   `supabase/migracion-2026-12-22-prototipo.sql` y luego
   `supabase/migracion-2026-12-22-admin-sin-aprobacion.sql`.
2. Subir el contenido de `dist/` al repo conservando el `config.js`
   publicado (URL + anon key reales); el del ZIP trae marcador demo.
3. Verificar acceso con Mayra/Chris, flujo completo y que el service
   worker nuevo (`crepinenas-v25-menu-movil`) reemplace la v22.

## Notas honestas
- Sesión y dispositivo de la versión anterior se migran solos
  (`crepi_token`/`crepi_device`), para no pedir aprobación otra vez.
- Terminal Mercado Pago: cobra saldo completo vía Edge Function; el
  Access Token vive como secreto de la Edge Function, no en el POS.
- Finanzas/historial se calculan del estado (últimas 600 comandas).
- Notificaciones al creador se derivan de cambios de estado en el equipo.
