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
- `supabase/migracion-2026-12-22-avatares.sql`: ocho avatares (agrega
  superhéroe y futbolista) sin romper los seis existentes.
- `supabase/migracion-2026-12-22-gastos-ingresos.sql`: en Finanzas la
  pestaña se llama «Gastos / Ingresos»; ahí se meten gastos del día e
  ingresos/depósitos a caja en efectivo (dinero para cambio si se abrió
  en $0). El ingreso sube el efectivo esperado del corte, no cuenta
  como venta ni baja el neto tras gastos; en modo prueba no suma a
  finanzas reales y se borra al desactivarlo.
- `supabase/migracion-2026-12-22-admin-sin-aprobacion.sql`: súper
  administrador y administradores sin aprobación de primer acceso ni
  autorización (auto-aprueba su dispositivo y desbloquea pendientes,
  incluido Chris); Gerencia/Servicio sin cambios. Aditiva e idempotente.
- Pedidos de apps (v30, sin publicar): entrada DiDi/Uber Eats/Rappi
  con origen y folio visibles en cocina, deduplicación por folio
  (`supabase/migracion-2026-12-23-pedidos-apps.sql`, RPC
  `pos_external_order` con clave de extensión guardada solo como hash)
  y extensión Chrome/Brave en `extension-lectora-apps/` para la PC
  central que lee Uber Eats Orders y Rappi Aliados y SOLO registra:
  nunca acepta ni mueve pedidos. DiDi entra por la misma RPC cuando
  haya lector; sin portal web confirmado.
- `dist/`: build estático listo para GitHub Pages (PWA, misma URL).
- `tests/`: pruebas en Chromium real contra `dist/` en demo.

- Administradores y súper administradores con hasta 2 dispositivos
  vinculados (v32, `supabase/migracion-2026-12-24-dispositivos-admin.sql`):
  el segundo equipo entra sin liberar el anterior y sin aprobación
  pendiente; el tercero se rechaza. Gerencia/Servicio siguen con 1.
  En Usuarios se ve «2 dispositivos vinculados (máx. 2)».
- Sin scroll horizontal en ninguna ventana (v31): en Venta la nota larga
  de una categoría («Crepas saladas · Incluyen 100 g…») empujaba la página
  a 482 px en el celular; ahora los hijos de rejilla se encogen, la nota
  se parte en dos líneas y `overflow-x: clip` mantiene todo centrado en
  celular, tablet y PC.
- Descripciones de apartados colapsadas en «Saber más» con flecha,
  cerradas por defecto en móvil/tablet/PC para priorizar pedidos,
  ventas y contenido operativo; se despliegan solo si se quiere leer
  cómo funciona cada sección.
- Menú general integrado: Modo prueba / Ver como Servicio / Cerrar sesión
  viven dentro del menú principal, una sola vez (sin duplicado en Usuarios).
  En PC y tablet el menú siempre está visible, sin retraer; solo en celular
  vertical/horizontal la flecha lo despliega/retrae y abierto muestra arriba
  solo avatar + nombre y las tres acciones, sin correo ni estilo de avatar.

## Publicar (cuando Chris autorice)
1. Aplicar en Supabase (Codespaces + Supabase CLI, como las anteriores)
   `supabase/migracion-2026-12-22-prototipo.sql` y luego
   `supabase/migracion-2026-12-22-admin-sin-aprobacion.sql` y
   `supabase/migracion-2026-12-22-avatares.sql` y
   `supabase/migracion-2026-12-22-modo-prueba-where.sql` (corrige
   «DELETE requires a WHERE clause» al desactivar modo prueba) y
   `supabase/migracion-2026-12-22-gastos-ingresos.sql` y
   `supabase/migracion-2026-12-23-pedidos-apps.sql` y
   `supabase/migracion-2026-12-24-dispositivos-admin.sql`.
2. Subir el contenido de `dist/` al repo conservando el `config.js`
   publicado (URL + anon key reales); el del ZIP trae marcador demo.
3. Verificar acceso con Mayra/Chris, flujo completo y que el service
   worker nuevo (`crepinenas-v32-dispositivos-admin`) reemplace la v22.

## Notas honestas
- Sesión y dispositivo de la versión anterior se migran solos
  (`crepi_token`/`crepi_device`), para no pedir aprobación otra vez.
- Terminal Mercado Pago: cobra saldo completo vía Edge Function; el
  Access Token vive como secreto de la Edge Function, no en el POS.
- Finanzas/historial se calculan del estado (últimas 600 comandas).
- Notificaciones al creador se derivan de cambios de estado en el equipo.
