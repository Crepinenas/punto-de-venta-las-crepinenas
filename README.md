# Punto de venta Las Crepinenas — GitHub Pages + Supabase (gratis)

Versión real multiusuario: enlace público para los trabajadores, comandas
sincronizadas entre teléfonos, acceso solo por correo invitado + PIN de
4 a 6 dígitos, aprobación del primer acceso, un usuario por dispositivo,
consumo del equipo con confirmación por PIN, productos agotados, mapa
de mesas, menú por QR (solo ver, sin pedidos), modo sin internet, almacén, finanzas, corte Z
y exportación CSV. Correo del negocio: **lascrepinenas@gmail.com** ·
WhatsApp: **+52 55 7834 4918**.

Cómo funciona: **GitHub Pages** publica la página gratis y **Supabase**
(plan gratuito) guarda usuarios, comandas y finanzas. La página solo lleva
la *anon key* pública; la seguridad está en la base de datos (RLS cerrado
y funciones RPC). El PIN se guarda solo como hash bcrypt, nunca en texto
plano ni visible para el administrador.

---

## Paso 1 · Crear la cuenta y el proyecto en Supabase

1. Entra a https://supabase.com y crea tu cuenta (puedes usar
   lascrepinenas@gmail.com).
2. **New project**: nombre `las-crepinenas`, crea una contraseña de base
   de datos y guárdala en un lugar seguro (no va en la página).
3. Espera a que el proyecto termine de crearse (1–2 minutos).

## Paso 2 · Pegar el SQL

1. En Supabase abre **SQL Editor → New query**.
2. Abre el archivo `supabase/schema.sql` de esta carpeta, copia **todo**
   y pégalo en el editor.
3. Pulsa **Run**. Debe terminar sin errores. Esto crea las tablas, el
   menú de 65 productos, la seguridad y las funciones de acceso.

## Paso 3 · Copiar URL y anon key a config.js

1. En Supabase ve a **Settings → API**.
2. Copia **Project URL** y la clave **anon public**.
3. Abre `config.js` y pega ambos valores:

```js
window.CREPI_CONFIG = {
  SUPABASE_URL: "https://TU-PROYECTO.supabase.co",
  SUPABASE_ANON_KEY: "PEGA_AQUI_TU_ANON_PUBLIC_KEY"
};
```

⚠️ Nunca pegues la clave **service_role** en la página. Solo la *anon*.

## Paso 4 · Publicar en GitHub Pages

1. Crea tu cuenta en https://github.com (si no tienes).
2. **New repository**: nombre por ejemplo `punto-venta-crepinenas`,
   público, sin README.
3. Sube **todo el contenido de esta carpeta** (index.html, app.js,
   styles.css, config.js, assets/, supabase/, README.md):
   en el repositorio, **Add file → Upload files**, arrastra los archivos
   y confirma con **Commit changes**.
4. Ve a **Settings → Pages**: en *Source* elige **Deploy from a branch**,
   rama **main**, carpeta **/(root)** y guarda.
5. En 1–2 minutos tu enlace queda listo, algo como:
   `https://TU-USUARIO.github.io/punto-venta-crepinenas/`

## Paso 5 · Primer administrador y trabajadores

1. Abre el enlace en **tu teléfono**: verás “Registro del súper
   administrador”. Crea tu usuario con tu correo y tu PIN de 4 a 6 dígitos.
   El primer usuario siempre queda como **súper administrador**.
2. En **Menú → Usuarios** invita a cada trabajador con su **correo** y uno
   de los 4 roles (ver tabla abajo).
3. Cada trabajador abre el enlace en su teléfono, toca
   **“Primera vez aquí: crear mi PIN”**, pone su correo invitado y crea su PIN.
4. Tú entras a **Usuarios** y pulsas **“Aprobar primer acceso”** en su
   tarjeta. Ya puede entrar con correo + PIN.
5. Cada dispositivo queda vinculado a un solo usuario. Si alguien cambia
   de teléfono, tú pulsas **Liberar dispositivo** y apruebas el nuevo.
   También puedes editar, desactivar, eliminar usuarios y restablecer PIN.

## Roles y permisos

Los permisos se aplican en la pantalla **y en el servidor** (funciones RPC
de Supabase): aunque alguien manipule la página, el servidor rechaza lo que
su rol no permite y tampoco le manda datos que no le tocan.

| Rol | Permisos |
|---|---|
| **Súper administrador** | Todo. Único que puede eliminar administradores y crear/asignar otro súper administrador. |
| **Administrador** | Todo, menos eliminar administradores ni súper administradores. Tampoco puede modificar, desactivar, restablecer PIN ni liberar el dispositivo de un administrador/súper administrador, ni crear un súper administrador. |
| **Gerencia** | Gestiona pedidos y cobros, ve el **corte del día** y el **historial de pedidos**, y registra gastos del día. No modifica usuarios, no ve finanzas completas (periodos, más vendidos, exportación), ni almacén, configuración o consumo del equipo. |
| **Servicio** | Pestañas **Venta**, **Mesas**, **Comanda activa** y **Comandas terminadas**. Agrega comandas nuevas para cocina (sin monto extra, descuento ni propina). En Comanda activa ve solo sus comandas en espera, aceptadas, en preparación o listas, con estado y tiempo estimado; puede **agregar productos** a esas comandas propias o **cerrarlas** (pasan a Órdenes listas o a Cobrar según la etapa), pero **no cobra**. En Comandas terminadas ve en solo lectura sus comandas por cobrar, cobradas o canceladas. No ve comandas de otros, finanzas, usuarios, almacén ni configuración. |

Notas: nadie puede eliminarse, desactivarse ni cambiarse el rol a sí
mismo, y siempre debe quedar al menos un súper administrador activo. Si
re-ejecutas el SQL sobre una base anterior, los roles viejos cajero/cocina
pasan a **servicio** y el administrador más antiguo pasa a súper
administrador.

## Uso diario

- **Bienvenida y apertura de caja**: al ingresar con su PIN, cada
  usuario ve una **unicornio animada** que dice **“¡Bienvenid@,
  [nombre]!”** (se puede tocar para continuar). **Servicio** pasa
  directo a **Venta**. **Administrador, súper administrador y
  gerencia** pasan a **En preparación**, pero solo en la **primera
  sesión del día** antes se les pregunta **con cuánto se inicia la
  caja**: sin abrir caja no se puede continuar operaciones (la
  pantalla bloquea el punto de venta y el servidor también rechaza
  comandas, cobros, gastos y demás operaciones de esos roles). La
  apertura queda registrada en el servidor con monto, nombre y hora,
  **una sola por día** (fecha en America/Mexico_City); si alguien de
  esos roles ya la abrió ese día, los demás ya no ven esa pantalla y
  entran directo a **En preparación**. El monto de apertura precarga
  el **Fondo de caja** del corte Z / corte del día. Sin internet, la
  apertura se guarda en el equipo y se sincroniza al volver la red
  (si otro equipo abrió primero, queda esa apertura).

- **Venta**: categorías retráctiles, opciones en lista (mermelada
  fresa/zarzamora/piña, queso, topping, fruta), petición especial.
  En los **combos se revisa cada producto incluido por separado**:
  el Dúo perfecto abre 4 secciones (Frappé clásico 1, Frappé clásico
  2, Crepa de Nutella con fruta 1 y 2, cada crepa con su fruta) y un
  combo de 6 productos abriría 6 secciones; si se agregan varios
  combos, cada combo repite sus secciones y queda como línea propia
  en la comanda. Solo se habilitan opciones cuando el menú deja una
  variante abierta (fruta, queso, topping, sabor o bebida a elegir).
  Si la descripción ya fija el sabor/receta, no salen botones para
  cambiarlo: **Mosqueteros son 3 frappés de vainilla fijos**; igual
  Las nenis llevan fresa fija, el Dúo perfecto frappé clásico fijo y
  el Clásico dulce Nutella + café americano fijos. En esos casos solo
  se puede dejar nota de preparación por producto. La app, el modo
  demo/sin internet y el servidor rechazan cualquier sabor distinto
  en un componente fijo.
  También hay monto extra. El **tipo de pedido** se elige en el desplegable de la
  comanda: **Comer aquí** por defecto, **Para llevar** o **A domicilio**
  (también al agregar productos, donde viene preseleccionado el tipo
  actual y se puede cambiar). Solo al elegir **A domicilio** aparecen
  nombre de la persona, número de teléfono y dirección como datos
  obligatorios, más un apartado de referencias, el campo para **pegar
  el enlace de ubicación de Google Maps** que mandó el cliente y el
  botón **“📍 Establecer en el mapa”**, que abre un **mapa interno de
  la app** (sin salir a Google Maps) para poner/confirmar el **punto
  exacto** a entregar tocando o arrastrando el pin (también se pueden
  corregir enlace/coordenadas antes de confirmar). El monto del envío
  no aparece en automático: se toca **“🧭 Calcular ruta”**.
  El pin confirmado y sus coordenadas quedan guardados en la comanda;
  si falta alguno de los obligatorios o el teléfono no tiene al menos
  10 dígitos, la app no deja enviar el pedido y el servidor también lo
  rechaza. Un enlace que no sea de Google Maps o coordenadas inválidas
  también se rechazan en app y servidor. En cocina se
  ve en **letras grandes** (“🍽️ COMER AQUÍ” / “🥡 PARA LLEVAR” /
  “🛵 A DOMICILIO”) en Pedidos en espera, En preparación y Órdenes
  listas; en
  domicilio además se muestran nombre, teléfono, dirección,
  referencias y el estado del punto exacto (confirmado, pin detectado
  o sin pin) en grande, con enlace para abrir la ubicación enviada. También va en el historial, la
  exportación CSV y las comandas de Servicio, y queda guardado en la
  base de datos. Al cambiar a otro tipo, los datos de domicilio se
  limpian. Al enviar a cocina aparece brevemente un **unicornio
  corriendo** en un pequeño pop-up (animación CSS/SVG propia, sin GIF ni
  archivos externos) mientras la comanda se manda; enseguida, quien la
  tomó recibe la confirmación **“Pedido recibido, tiempo estimado: X
  minutos”**. Para
  **Servicio**, ese anuncio emergente dura **5 segundos** y regresa
  automáticamente a **Venta**.
- **Servicio**: en **Comanda activa** puede agregar productos a una
  comanda propia activa; lo nuevo entra a cocina marcado **“Nuevo”**, se
  recalcula el tiempo estimado y se muestra la misma confirmación de
  5 segundos regresando a Venta. También puede cerrar su comanda activa:
  si está en espera, aceptada o en preparación pasa a **Órdenes listas**;
  si ya está lista pasa a **Cobrar**. Servicio nunca cobra. En
  **Comandas terminadas** consulta sus comandas por cobrar, cobradas o
  canceladas en solo lectura; ahí el tipo de pedido (Comer aquí / Para
  llevar / A domicilio) se muestra en tamaño reducido, mientras que en
  cocina sigue en letras grandes.
- **Tiempo estimado por cola**: se calcula en el servidor según los
  pedidos activos adelante (en espera, aceptados y en preparación, sin
  contar el nuevo) y queda guardado en la comanda. Con base de 18 min:
  0 adelante = 18; 1 = 20 (+2); 2–3 = 23 (+5); 4–5 = 26 (+8);
  6–7 = 29 (+11); y así +3 cada dos pedidos. Al **aceptar** el pedido
  en espera, pasa **automático a En preparación con 18 minutos** (ya
  no hay paso “Iniciar preparación”); cocina puede agregar tiempo
  extra con **+5/+10/+15** sin cambiar el estimado original guardado.
  Al aceptarse, **solo el equipo del personal que metió la comanda** ve
  un pop-up pequeño: **“Se inició la preparación del pedido X”**; y si
  cocina agrega tiempo por atraso, ese mismo personal recibe otro
  pop-up igual: **“Cocina agregó N minutos al pedido X”**, con el nuevo
  tiempo de preparación. Nadie más recibe esos avisos. Se muestra en cocina, en las
  comandas de Servicio y en el historial, pero **no** en el ticket
  para imprimir.
- **Ticket para imprimir**: sin tiempo de espera y sin el tipo de pedido
  (comer aquí/para llevar/a domicilio) ni los datos de domicilio; eso
  solo se ve en pantalla/cocina. En el encabezado lleva
  la dirección Calamus Mz-20 Lt-2 Casa 2, CP 56535, Las Palmas III
  Sección, y los horarios: miércoles, jueves y domingo de 6:00 pm a
  10:30 pm; viernes y sábado de 5:00 pm a 11:30 pm. Al final dice
  “Este no es un comprobante fiscal.”
- **Impresora de tickets Bluetooth** (Configuración, solo
  administrador/súper administrador): **Buscar y enlazar impresora** usa
  Web Bluetooth; al tocarlo, el navegador pide permiso de Bluetooth /
  dispositivos cercanos y muestra la lista para elegir la impresora. Se
  guarda como **preferida en ese navegador/dispositivo** (cada equipo que
  imprima debe enlazarla una vez), con **ancho de papel 58 mm**
  (32 caracteres) u **80 mm** (48), botón de **Reconectar**,
  **Imprimir prueba** y **Olvidar impresora**. Ya conectada, “Imprimir
  comanda” y “Reimprimir ticket” envían el ticket **ESC/POS** directo a
  la impresora (mismo contenido que el ticket del navegador: sin tipo de
  pedido, sin datos de domicilio y sin tiempo de espera, con horarios,
  dirección y “Este no es un comprobante fiscal.”); si no hay conexión,
  se usa la impresión del navegador. Límites honestos: funciona en
  **Chrome Android y Chrome/Edge en PC** con la página en **HTTPS**
  (GitHub Pages ya lo es); **iPhone/iPad (Safari) no tiene Web
  Bluetooth**; la impresora debe ser **BLE (Bluetooth 4.0+)** — muchas
  impresoras de tickets son Bluetooth clásico (SPP) y no se pueden
  enlazar desde el navegador aunque el teléfono las vea en Ajustes —;
  debe estar encendida, con papel y cerca, y si el navegador no conserva
  el permiso habrá que elegirla de nuevo al buscar.
- **Pedidos en espera → (Aceptar pedido) → En preparación** automático
  con **18 minutos** y botones **+5/+10/+15** para tiempo extra
  **→ Órdenes listas → Cobrar →
  Historial**. En **En preparación** queda permanente una pequeña
  **unicornio cocinando con gorro de chef** junto al título (animación
  CSS/SVG propia, sin GIF): va en el flujo de la página, no intercepta
  toques ni tapa tarjetas o el scroll, y se adapta a smartphone, tablet
  y PC.
- **Cobrar**: por comanda, con **terminal Mercado Pago Point**
  (botón **“💳 Cobrar con terminal”**: manda el saldo exacto a la
  **Point Smart 2 amarilla con pantalla**, espera la confirmación y
  marca pagada solo cuando Mercado Pago confirma el pago; ver sección
  **Terminal Mercado Pago Point**), directo (efectivo/tarjeta/transferencia),
  **pago mixto** visible y **dividir pago** en ventana emergente con
  dos opciones: **dividir entre personas** (partes iguales, cada
  persona se cobra por separado) o **dividir por artículo** (se marcan
  artículos y cantidades que paga cada comensal, con nombre opcional).
  Cada parte queda registrada con método y quién pagó; la comanda se
  queda en Cobrar mostrando pagado y saldo hasta completar el total,
  sin cobrar de más ni repetir artículos ya pagados. Extra, descuento
  y propina se reparten proporcionalmente en la división por artículo
  y la última parte ajusta los centavos. Al
  cobrar en efectivo —directo o la parte en efectivo del mixto— se
  captura el **monto recibido**, con sugerencias rápidas de billetes
  según el monto a cubrir (p. ej. $38 → 50/100/200/500, $80 →
  100/200/500, $180 → 200/500/1000) además del monto exacto. Muestra
  el **cambio** en vivo (o cuánto falta) y no deja cobrar si lo
  recibido es menor al total en efectivo.
  Al confirmar cualquier cobro aparece brevemente un **unicornio
  contando dinero** en un pop-up (animación CSS/SVG propia, sin GIF ni
  archivos externos) mientras se procesa; enseguida salta la pantalla
  emergente **“Cobro exitoso”** con el monto, el folio, el desglose de
  pago y el cambio cuando aplica; si fue una parte de una división,
  dice **“Pago registrado”**, cuánto falta y deja seguir dividiendo. Los botones de cobro se deshabilitan
  y un guard global evita duplicar el cobro por doble toque.
  “Agregar productos” regresa la comanda a cocina marcada como Nuevo.
- **Productos agotados**: el administrador marca o reactiva un
  producto solo desde Configuración → Menú y precios. En Venta no hay
  lista ni panel de agotados: el producto sigue en el menú, no se
  puede seleccionar y solo dice **AGOTADO** en rojo. En el menú QR
  del cliente también se ve **AGOTADO**, y el servidor rechaza
  venderlo aunque alguien
  manipule la página. Al volver a tenerlo, se marca **Disponible** en
  Configuración y regresa al instante a todos los equipos.
- **Mesas**: pestaña **Mesas** —también en modo **Servicio**— con un
  **pequeño plano del local** (barra/cocina arriba, Mesa 2 normal con
  sillas a la izquierda, Mesa 1 a la derecha arriba, Mesa 4
  a la izquierda abajo y Mesa 3 a la derecha abajo) y debajo las
  tarjetas de cada mesa. En el plano las mesas son tocables:
  **libre en verde** (tocarla abre su comanda) / **ocupada en rojo**
  cuando hay una comanda activa (tocarla lleva a su cuenta), con
  cuentas abiertas y total por mesa. Si hay más de 4 mesas
  configuradas, las demás aparecen como botones bajo el plano. El número de mesas se pone en
  Configuración (8 por defecto). Desde una mesa libre se abre su
  comanda; en Venta la mesa se elige en el desplegable. Cada cuenta
  abierta puede **agregar productos**, **cambiar de mesa** —solo a una
  mesa **libre (verde)**; toda la comanda se mueve y el movimiento del
  comensal queda registrado en la **bitácora de mesas** de la comanda,
  visible en su historial con insignia, mensaje completo a todo el
  ancho y fecha/responsable en renglón propio (nunca en columna
  palabra por palabra, en smartphone, tablet y PC)—, **juntar mesas** para grupos grandes
  (solo mesas libres en verde; quedan ocupadas en rojo bajo la misma
  comanda, p. ej. «Mesas 1 + 3», se pueden separar desmarcándolas y
  también queda registrado), **unir su cuenta** con otra (sus
  productos pasan a la otra y queda cancelada como unida) o
  **dividirse** marcando productos y cantidades hacia una cuenta nueva
  en una mesa libre o la misma. Servicio solo mueve, junta, une o
  divide sus propias comandas; gerencia y administración, cualquiera.
- **Menú por QR (solo ver, sin pedidos)**: en Configuración →
  **Menú por QR** se genera el código para imprimir y pegar en la
  mesa. El cliente lo escanea y **solo consulta el menú** (con
  precios y productos agotados marcados): **no puede generar
  pedidos por QR**. Las comandas las levanta únicamente el personal
  de Servicio, Gerencia o Administración desde el punto de venta.
  El enlace lleva un token del negocio: se puede **desactivar** el
  QR o **generar un enlace nuevo** (los impresos anteriores dejan de
  funcionar). En el servidor ya no existe ninguna función pública
  de pedidos (`pos_public_order` se elimina al re-pegar el SQL);
  solo queda `pos_public_menu` de lectura. El código QR se genera
  en el propio equipo, sin mandar el enlace a ningún servicio
  externo.
- **Modo sin internet**: si se cae la red, la página sigue abierta
  (queda guardada en el equipo) y se puede seguir vendiendo: crear
  comandas, agregar productos, aceptar/preparar/terminar, cobrar,
  cambiar/juntar/unir/dividir mesas, marcar agotados y registrar gastos. Arriba
  se ve el aviso **“Sin internet”** con cuántos cambios faltan por
  sincronizar; al volver la conexión se sincronizan solos en orden
  (o con el botón **Sincronizar ahora**). Cada cambio lleva una
  referencia única y el servidor ignora duplicados, así un reintento
  no crea dos comandas ni cobra dos veces. Si al sincronizar el
  servidor rechaza un cambio (p. ej. la comanda ya se cobró en otro
  equipo), queda apartado en **Ver rechazados** para revisarlo, no se
  pierde en silencio. Límites: hay que haber entrado antes con
  internet en ese equipo (sin sesión guardada no se puede entrar sin
  red); los demás equipos no ven lo vendido sin internet hasta que
  sincronice; y el cliente que escanea el QR del menú sí necesita
  internet en su celular para verlo.
- **Consumo del equipo** (solo administrador/súper administrador): armas la comanda, eliges
  al trabajador y le salta una ventana emergente para confirmar con su
  PIN. Entra a cocina y se cobra en **$0**, registrado en finanzas.
- **Almacén**: insumos, compras, existencia baja y recetas con descuento
  automático al cobrar.
- **Finanzas** (administrador/súper administrador; gerencia solo corte del día): resumen por periodo comparado con el anterior, método de
  pago, categorías, horas pico, más vendidos, gastos, corte Z imprimible
  y exportación CSV (se abre en Excel).

## Terminal Mercado Pago Point

La terminal del negocio es la **Point Smart 2 amarilla con pantalla**,
compatible con la integración en **modo PDV**: el punto de venta crea
la order, la terminal la carga sola, el cliente paga ahí y el sistema
recibe la confirmación. En **Cobrar → “💳 Cobrar con terminal”** se
manda el **saldo exacto** de la comanda, se espera la confirmación y
la comanda pasa a **pagada** solo cuando Mercado Pago confirma
`status=processed` (webhook firmado o revisión de estado). Si el pago
se rechaza, se cancela o expira, la comanda sigue en Cobrar y se puede
reintentar o cobrar por otro medio. Mientras un cobro espera en la
terminal, el servidor no deja cobrar esa comanda por otro medio, para
no duplicar. Cada pago queda conciliado en `payments` con
`provider='mercado_pago_point'` y los IDs de order/payment/terminal;
los intentos viven en `terminal_payments` y un webhook repetido no
duplica el pago. Sin internet no se puede cobrar con terminal.

⚠️ **El Access Token de Mercado Pago nunca va en GitHub, en
`config.js`, en la base de datos ni en el chat.** Vive solo como
secreto de la Edge Function de Supabase
(`supabase/functions/mercado-pago-point/index.ts`), que es el puente
seguro entre la página y Mercado Pago.

### Conectarla (cuando Chris dé el visto bueno de publicar)

1. **Re-pega `supabase/schema.sql` completo** en Supabase → SQL Editor
   (crea `settings.mp_point_enabled`, `settings.mp_terminal_id`,
   `terminal_payments`, las columnas de conciliación en `payments` y
   las funciones `pos_mp_*`).
2. En **Mercado Pago → Tus integraciones** crea una aplicación para
   pagos presenciales con Point y copia su **Access Token de
   producción** (empieza con `APP_USR-`). No lo pegues en el chat.
3. Guarda los secretos en Supabase (panel **Edge Functions →
   Secrets**, o con la CLI de Supabase):

   ```bash
   supabase secrets set MP_ACCESS_TOKEN=APP_USR-... 
   supabase secrets set MP_WEBHOOK_SECRET=... 
   ```

   El `MP_WEBHOOK_SECRET` es la clave secreta que genera Mercado Pago
   al configurar el webhook (paso 5); si aún no la tienes, guarda
   primero el token y vuelve a este paso.
4. Despliega la función (desde esta carpeta, con la CLI de Supabase
   enlazada al proyecto):

   ```bash
   supabase functions deploy mercado-pago-point --no-verify-jwt
   ```

   `--no-verify-jwt` es necesario porque Mercado Pago no manda JWT de
   Supabase en sus webhooks; la autenticidad se comprueba con la firma
   `x-signature` y el secreto, y las acciones del punto de venta
   validan la sesión con PIN dentro de las funciones `pos_mp_*`.
   `supabase/config.toml` ya trae `verify_jwt = false` para esta
   función.
5. En **Mercado Pago → Tus integraciones → tu aplicación → Webhooks →
   Configurar notificaciones** (producción) pon la URL
   `https://TU-PROYECTO.supabase.co/functions/v1/mercado-pago-point`
   y selecciona el evento **Order (Mercado Pago)**. Al guardar se
   genera la clave secreta: guárdala como `MP_WEBHOOK_SECRET` (paso 3).
   La misma URL se ve y se copia en **Configuración → Terminal
   Mercado Pago Point**.
6. Enciende la **Point Smart 2**, conéctala a internet, inicia sesión
   con la **misma cuenta** de Mercado Pago del Access Token y déjala
   en **modo PDV** (vinculada a punto de venta), no en modo
   independiente/standalone: en standalone ignora las orders que manda
   el sistema.
7. En el punto de venta entra como administrador a **Configuración →
   Terminal Mercado Pago Point**, toca **“Buscar terminales de mi
   cuenta”**, elige la Point Smart 2 (revisa que diga modo **PDV**),
   activa **“Terminal activada”** y guarda. El ID guardado tiene
   formato `TIPO__SERIE` y no es secreto.
8. Prueba con una comanda chica: **Cobrar → Cobrar con terminal**; el
   monto debe aparecer solo en la pantalla de la Point, el cliente
   paga y la comanda pasa a pagada/historial sin tocar nada más.

En **modo demo** el botón simula la terminal en pantalla (aprobar o
rechazar), sin token real ni cobro real, para probar el flujo.

## Dispositivos compatibles

- **Smartphone**: una columna, botones grandes y pestañas deslizables.
- **Tablet**: dos columnas; en Venta, catálogo a la izquierda y comanda
  fija a la derecha mientras bajas por los productos.
- **PC**: aprovecha el ancho con dos o tres columnas según la pantalla;
  en Venta, catálogo amplio y panel de comanda lateral.

Ningún aviso o tarjeta debe tapar el contenido ni bloquear el
desplazamiento; el menú lateral y las ventanas emergentes se desplazan
por dentro y se pueden cerrar.

Pruebas responsivas en Chromium (modo demo, con mesas ocupadas,
productos agotados y comanda por cobrar) en 320×568, 360×740,
390×844, 844×390 (smartphone acostado), 768×1024, 1024×768,
1280×800 y 1440×900, recorriendo bienvenida, apertura de caja,
En preparación (unicornio chef), Venta con agotados, Mesas/plano y
Dividir pago (elección, entre personas, por artículo y cobro de la
parte): sin desborde horizontal, sin texto recortado y sin encimes
entre mesas, cocina, título y unicornio chef. La apertura de caja va
centrada también en tablet/PC y la bienvenida se adapta a pantallas
bajas.

Al pie de página, de forma discreta y sin tapar contenido, se muestran
la dirección Calamus Mz-20 Lt-2 Casa 2, CP 56535, Las Palmas III
Sección; los horarios de miércoles, jueves y domingo de 6:00 pm a
10:30 pm y viernes y sábado de 5:00 pm a 11:30 pm; el correo
lascrepinenas@gmail.com y el WhatsApp +52 55 7834 4918. En smartphone
se apila en una columna y en tablet/PC se reparte en tres columnas; no
se imprime en el ticket.

## Notificaciones de pedido nuevo y preparación

En **Configuración → Notificaciones de pedido nuevo y preparación** cada equipo de
cocina (súper administrador, administrador o gerencia) toca **Activar
notificaciones** y acepta el permiso que pide el navegador; también
aparece un aviso en pantalla para activarlo. Al llegar una comanda a
**Pedidos en espera** suenan **tres pitidos** y la voz en español
**“Atención. Pedido nuevo recibido. Revísalo y acéptalo ahora.”**, repetido **dos
veces**, con vibración (si el equipo lo permite) y, si la página está en
segundo plano, la notificación del sistema. Si nadie acepta, **cada
3 minutos, sin límite de repeticiones**, suenan tres pitidos y la voz
**“Atención. Tienes un pedido sin aceptar. Revísalo ahora y ajusta el
tiempo de preparación.”**, hasta que alguien acepte el pedido. En
**En preparación**, cuando queden **4 minutos** del temporizador suenan
tres pitidos y la voz **“Atención. El pedido X está por vencer. Prepáralo de
inmediato.”**; si el temporizador llegó a **0** y pasaron **4
minutos más**, tres pitidos y la voz **“Atención. El pedido X está retrasado. Prepáralo ahora.
Avisa al cliente del retraso.”** (X es el
folio). Cada aviso de preparación suena una vez por vencimiento; si se
agregan minutos, vuelve a avisar al acercarse el nuevo vencimiento, y en
Configuración hay botones para probar ambos avisos. Todos los avisos usan la **misma voz masculina firme y clara** en español (es-MX
preferida y la más natural y grave que ofrezca el equipo; si el equipo no
offece una masculina en español, se usa la más natural disponible
con el tono más grave), con órdenes cortas pronunciadas cláusula por
cláusula y el mismo tono y velocidad, sin duda ni ambigüedad. En Configuración se puede **silenciar** el aviso en ese equipo y apagar pitidos/voz o
vibración por separado; también hay un botón rápido de silencio en el
menú principal. Permiso y silencio son por dispositivo, no del negocio.
Cada equipo debe tocar la página al menos una vez para que el navegador
deje sonar pitidos y voz. Deja la página abierta (puede estar en segundo
plano): sin servidor push, si se cierra la app o el navegador no hay
aviso hasta volver a abrirla. Aparte, **quien metió la comanda** (Servicio,
gerencia o administración) recibe en su equipo un **pop-up pequeño**
cuando cocina la acepta y pasa a En preparación —**“Se inició la
preparación del pedido X”**— y otro igual si cocina agrega tiempo por
atraso (**+5/+10/+15**), con los minutos agregados y el nuevo tiempo;
esos dos avisos **no** llegan a los demás equipos. Se detectan en la
sincronización de ~6 segundos, se cierran solos a los 5 segundos (o con
la ✕), vibran si el equipo lo permite y, con la página en segundo
plano y permiso dado, también salen como notificación del sistema. En iPhone/iPad las notificaciones solo
funcionan agregando la página a la pantalla de inicio (iOS 16.4+); el
aviso en pantalla con pitidos y voz sigue funcionando con la página
abierta.

## Probar sin Supabase (modo demo)

Si `config.js` aún dice `TU-PROYECTO`, la app abre en **modo demo local**
para probarla en un solo navegador. Los datos de demo no se sincronizan
ni sirven para operar. El cobro con terminal también se simula en demo
(aprobar/rechazar), sin token real.

## Límites honestos del plan gratuito

- **Supabase gratuito**: el proyecto se pausa tras ~1 semana sin uso
  (con uso diario del negocio no pasa; si se pausa, se reactiva desde el
  panel de Supabase). Sin respaldos automáticos: exporta CSV seguido.
- **Sincronización**: los teléfonos consultan cambios cada ~6 segundos;
  no es instantáneo al milisegundo, pero para cocina/caja alcanza.
- **Correos**: esta versión deja los textos y datos listos, pero el envío
  automático de confirmaciones desde lascrepinenas@gmail.com requiere un
  paso extra (Apps Script desde esa cuenta, hasta 100 correos/día). Por
  ahora la invitación se avisa por WhatsApp al +52 55 7834 4918.
- **Impresora Bluetooth**: Web Bluetooth solo existe en Chrome Android y
  Chrome/Edge en PC sobre HTTPS, y solo enlaza impresoras BLE; en
  iPhone/iPad (Safari) y con impresoras Bluetooth clásico (SPP) no
  funciona y queda la impresión del navegador.
- **GitHub Pages** es público: cualquiera con el enlace ve la pantalla de
  acceso, pero sin correo invitado + PIN aprobado nadie entra ni ve datos.
  La única excepción es el enlace QR del menú, que solo deja ver el
  menú (sin generar pedidos, sin precios editables y sin datos del
  negocio); se puede desactivar o regenerar en Configuración.
- **Sin internet** se vende solo en el equipo que ya tenía sesión y la
  página guardada; la sincronización es al volver la red, y si dos
  equipos tocaron la misma comanda, el servidor acepta lo válido y
  aparta lo rechazado para revisión.
- Si el negocio crece, Supabase Pro (~$25 USD/mes) quita la pausa y da
  respaldos diarios, sin rehacer la app.


## Ruta de reparto a domicilio

- En **Usuarios**, el administrador designa por persona el permiso
  **“Puede repartir a domicilio”** (al invitar o al editar; independiente
  del rol). El súper administrador creado al inicio ya lo trae.
- Quien tiene el permiso ve la pestaña **Reparto** (con la unicornio en
  moto) con los pedidos a domicilio: folio, productos, total/saldo,
  nombre, teléfono tocable, dirección, referencias y estado del punto
  exacto.
- **Ver ubicación** abre el pin exacto confirmado (o el enlace que
  mandó el cliente; si no hay pin/enlace, busca la dirección);
  **Establecer en el mapa** muestra ese punto en el mapa para
  confirmarlo antes de salir; **Iniciar ruta en Maps** abre la
  navegación de Google Maps desde la ubicación actual del repartidor
  hasta las coordenadas exactas cuando existen, y si no, hasta la
  dirección escrita
  (`google.com/maps/dir/?api=1&destination=…&travelmode=driving`).
  La navegación vive en Google Maps, no dentro del punto de venta. Los
  enlaces cortos de Maps (`maps.app.goo.gl`) se abren tal cual en “Ver
  ubicación”; para rutear al pin exacto conviene confirmar coordenadas
  en “Establecer en el mapa”.
- **Envío por zona:** el centro es **Crepinenas**
  (19.3039395,-98.8890322) y el círculo de envío gratis tiene
  **radio de 1,500 m (1.5 km)**. Dentro del círculo el envío es
  **gratis en compra mínima de $200** de productos; si la compra no
  llega al mínimo, el envío cuesta **$35** (la pantalla dice cuánto
  falta para el gratis). Fuera del círculo, el **primer kilómetro
  cuesta $35** y sube **$15 cada kilómetro extra** más alejado
  (hasta 1 km fuera = $35; más de 1 y hasta 2 km fuera = $50;
  más de 2 y hasta 3 km fuera = $65; y así). El cálculo es
  **manual, sin automático**: al escribir la dirección, pegar el
  enlace de ubicación o poner/mover el pin **no aparece ningún
  monto**; hay que tocar el botón **«🧭 Calcular ruta»** para que la
  app ubique el punto —la dirección escrita se geocodifica con
  Photon/OpenStreetMap con sesgo hacia Crepinenas— y recién entonces
  muestre distancia, envío y total. Si cambia la ubicación o la
  compra, se toca «Calcular ruta» otra vez. **«Establecer en el
  mapa» es un mapa interno de la app** (teselas OpenStreetMap):
  tocar pone el pin, arrastrar mueve el mapa o el pin, pellizcar
  con dos dedos hace zoom táctil y +/− acerca o aleja, **sin salir
  a Google Maps**, para poder calcular en la misma ventana. Justo
  debajo del mapa también hay un botón **«🧭 Calcular monto de
  envío»** (el mismo cálculo que el de abajo de la ventana). Si el pin viene del enlace de Maps, del mapa
  interno o ya está confirmado, ese pin manda y no se sobrescribe
  con la dirección. Sin internet no se puede ubicar una dirección
  nueva ni cargar teselas nuevas (con pin/enlace con coordenadas el
  cálculo sí funciona sin conexión); si al tocar «Calcular ruta» la
  dirección no se encuentra, el envío queda **por calcular**, no se
  suma todavía y la app pide confirmar antes de enviar así. Sin
  tocar «Calcular ruta» no se puede enviar la comanda a domicilio
  con coordenadas: la app, el modo demo, el modo sin internet y el
  servidor (`delivery_route_calculated`) lo rechazan. La distancia es en línea recta
  (haversine desde Crepinenas, no por ruta de calles) y se muestra en
  Venta, en la tarjeta de la comanda, en Reparto, en el ticket (solo
  el monto “Envío”, sin dirección), en Finanzas/Corte del día y en el
  CSV (`distancia_envio_m`, `envio`). El envío se suma al total (no
  lo descuenta el descuento) y se reparte proporcionalmente si se
  divide el pago por artículo. Al agregar productos hay que tocar
  «Calcular ruta» otra vez: si la compra llega a $200 dentro de la
  zona, el envío pasa a gratis.
  Al dividir una cuenta a domicilio el envío se cobra una sola vez,
  en la comanda original. El servidor recalcula distancia y envío en
  cada total desde Crepinenas (`delivery_distance_m`, `delivery_fee`,
  `delivery_fee_waived`, `delivery_route_calculated`): el cliente solo
  manda las coordenadas y el aviso de ruta calculada, nunca el monto.
- Flujo: gerencia/administración puede **asignar** el reparto a una
  persona con permiso, o el repartidor lo **toma**; **Empezar reparto**
  lo marca *En ruta* (y abre Maps) y la entrega lo cierra (si estaba en
  Órdenes listas pasa a Cobrar). Todo validado también en el servidor
  (`staff_users.can_deliver`, `orders.delivery_assigned_to`,
  `delivery_status`, horas de salida/entrega) y funciona sin internet
  encolando la acción.
- **Pago antes de salir a reparto:** en Órdenes listas, Cobrar o Reparto
  se indica cómo paga el cliente. Si es **efectivo al entregar**, se
  escribe con cuánto paga (con sugerencias de billetes) y el sistema
  muestra cuánto cobrar y **cuánto cambio llevar**; sin esa indicación
  no se puede empezar el reparto. Si **ya pagó por transferencia**, el
  repartidor no cobra. Al entregar: en efectivo toca **Cobrar $X y
  confirmar entregado** (confirma el monto recibido, ve el cambio y el
  cobro + entrega quedan registrados en una sola acción, con descuento
  de almacén); en transferencia o ya pagado solo toca **Pedido
  entregado**. El sistema avisa a gerencia/administración y a quien
  levantó la comanda con un pop-up **«Pedido #X entregado
  correctamente»** (y notificación del sistema si la página está en
  segundo plano), diciendo quién entregó y si cobró el efectivo; quien
  entregó no se avisa a sí mismo. Si fue transferencia y el saldo aún
  no se registra en caja, el aviso lo señala y la comanda queda en
  Cobrar para registrarlo. Funciona igual en modo demo y sin conexión
  (se sincroniza al volver internet). En la tarjeta, el título
  **«Pedido #X»** no se parte en smartphone y **«Tomó: …»** se lee a
  todo el ancho; si el pedido ya se pagó, la insignia **«Pagado ·
  falta confirmar entregado»** va en tono índigo (ni verde ni rojo) y
  el verde queda solo para el botón de confirmar la entrega.
- Servicio con permiso de reparto recibe del servidor los pedidos a
  domicilio aunque los haya metido otra persona; sin el permiso no ve
  la pestaña ni esos pedidos.
- Al publicar hay que **re-pegar `supabase/schema.sql` completo** para
  crear `can_deliver`, las columnas de reparto y pago/cambio
  (`delivery_payment_method`, `delivery_cash_tendered`,
  `delivery_delivered_by`), las del pin exacto (`delivery_maps_url`,
  `delivery_lat`, `delivery_lng`, `delivery_location_confirmed`) y las
  del envío por zona (`delivery_distance_m`, `delivery_fee`,
  `delivery_fee_waived`) en una base ya creada.

- **Informe de registros** (dentro de **Usuarios**, solo súper administrador
  y administradores): registro de actividad de todo lo que pasa en la
  aplicación (entradas, intentos, PIN incorrecto, accesos fuera de horario,
  configuración, horarios/feriados, usuarios/permisos, modo prueba,
  comandas, cobros, propinas, entregas, gastos, almacén/agotados, mesas y
  caja), con filtros por empleado, fecha, tipo y búsqueda. Se guarda 90
  días y lo anterior se borra solo; nunca se guardan PINs ni secretos.
