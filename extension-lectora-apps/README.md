# Extensión lectora — Las Crepinenas (PC central)

Lee el pedido **visible** en Uber Eats Orders y Rappi Aliados y lo
registra en el punto de venta vía RPC `pos_external_order`.
**Nunca acepta, rechaza ni mueve pedidos** en las plataformas:
no hace clic en nada.

## Instalación (Chrome/Brave, PC central)
1. Aplicar `supabase/migracion-2026-12-23-pedidos-apps.sql`.
2. Administración fija la clave de la extensión (mín. 24 caracteres)
   con `pos_external_set_key` usando su sesión; solo se guarda el hash.
3. `chrome://extensions` → Modo desarrollador → Cargar descomprimida
   → esta carpeta.
4. Opciones de la extensión: URL de Supabase, clave anon pública y
   clave de la extensión.
5. Dejar abiertos Uber Eats Orders y Rappi Aliados con sesión de la
   tienda. Al abrirse un pedido, queda registrado como comanda en
   Pedidos en espera con origen y folio. Leerlo dos veces no duplica.

## Límites honestos
- Lectura no oficial del texto visible: si el portal cambia su
  diseño, el lector puede dejar de reconocer folio/productos y hay
  que ajustarlo con capturas reales.
- DiDi Food no está en la extensión (sin portal web confirmado);
  su entrada ya existe en el sistema (`source: "didi"`).
- Productos que no coincidan con el menú se registran con el nombre
  y precio leídos para que cocina vea el detalle.
