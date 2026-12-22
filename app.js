"use strict";
/* Punto de venta Las Crepinenas — GitHub Pages + Supabase.
   Sin claves secretas: solo URL + anon key pública. El PIN viaja por HTTPS
   a funciones RPC y en Supabase se guarda solo como hash bcrypt. */
const CFG = window.CREPI_CONFIG || {};
const DEMO = !CFG.SUPABASE_URL || CFG.SUPABASE_URL.includes("TU-PROYECTO");
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = n => "$" + Number(n || 0).toLocaleString("es-MX", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const dt = s => s ? new Date(s).toLocaleString("es-MX", {day:"numeric",month:"short",hour:"numeric",minute:"2-digit"}) : "";
let deviceId = localStorage.getItem("crepi_device");
if (!deviceId) { deviceId = "dev-" + [...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,"0")).join(""); localStorage.setItem("crepi_device", deviceId); }
const deviceLabel = (navigator.userAgent.match(/Android|iPhone|iPad|Windows|Macintosh/) || ["Equipo"])[0];

const MENU_DEMO = {"categorias":[{"nombre":"Crepas dulces","productos":[["Lechera",38],["Mermelada (fresa, zarzamora o piña)",38],["Mermelada con Philadelphia",42],["Nutella",45],["Nutella con Philadelphia",48],["Nutella con plátano",48],["Cajeta",50],["Cajeta con Philadelphia",55],["Cajeta con nuez",55],["Nutella con Philadelphia y fruta",60],["Cajeta con Philadelphia y fruta",62]]},{"nombre":"Crepas premium","productos":[["Kinder",69,"Nutella, Philadelphia, Kinder Delice"],["Kinder con fruta",75,"Nutella, Philadelphia, Kinder Delice y fruta natural"],["Baileys",79,"Nutella, Philadelphia, Kinder Delice, fruta natural, helado, crema de whiskey Baileys y jarabe de chocolate"],["Gansito",79,"Nutella, Philadelphia, Gansito Marinela, fruta natural, helado y jarabe de chocolate"],["Chongos zamoranos",79,"Philadelphia, chongos zamoranos, lechera"]]},{"nombre":"Crepas saladas","nota":"Incluyen 100 g de papas a la francesa","productos":[["Jamón con Philadelphia",70],["Jamón con queso mozzarella o manchego",70],["Jamón con queso mozzarella o manchego y Philadelphia",70],["Hawaiana",70,"Queso mozzarella o manchego, jamón, piña y aderezos"],["Crepizza",75,"Salsa tipo concassé, queso mozzarella, pepperoni y aderezos"],["Champiñones",75,"Queso mozzarella, champiñones y aderezos"]]},{"nombre":"Burbuwaffles","productos":[["Burbuwaffle",80,"Waffle tipo burbuja con fruta natural, helado, crema batida, barquillo de chocolate, chispas y topping a elegir"],["Topping burbuwaffle",5,"Chocoretas, Kranky, M&M's, Luneta, KitKat, Oreo, fruta o granola"]]},{"nombre":"Frappés base leche","productos":[["Frappé clásico",58],["Frappé de vainilla",58],["Frappé de fresa",63],["Frappé de cajeta",63],["Frappé de Oreo",63],["Frappé de chocolate",63],["Frappé de Baileys",68],["Frappé de mazapán",68]]},{"nombre":"Malteadas","productos":[["Malteada de vainilla",58],["Malteada de fresa",65],["Malteada de chocolate",65],["Malteada de Oreo",65],["Malteada de cajeta",65],["Malteada de Gansito",70],["Malteada de Nutella",70],["Malteada de Baileys",70],["Malteada de Kinder Delice",70],["Malteada de mazapán",70]]},{"nombre":"Frappés base agua","productos":[["Mango - Alegría",45],["Mora chicle - Tristeza",45],["Piña chamoy - Ansiedad",45],["Uva zarzamora - Temor",45]]},{"nombre":"Bebidas calientes","productos":[["Café americano",25],["Café con leche",25],["Café capuchino",35],["Chocolate",38],["Mocha",38],["Chai tea latte",38],["Caramelo macchiato",40]]},{"nombre":"Combos para acompañar","productos":[["Las nenis",158,"3 crepas de Nutella con fresa"],["Mosqueteros",158,"3 frappés de vainilla"],["Dúo perfecto",210,"2 frappés clásicos y 2 crepas de Nutella con fruta"],["Familiar",278,"1 crepizza + 1 crepa Kinder con fruta + 1 crepa Gansito + 1 burbuwaffle"]]},{"nombre":"Combos individuales","productos":[["Clásico dulce",65,"Crepa de Nutella + café americano"],["Luau delicioso",100,"Crepa hawaiana + frappé base agua"],["Dulce tentación",110,"Crepa Baileys + frappé clásico o café capuchino"],["Infantil",125,"Crepa de Gansito + malteada Kinder o Gansito"]]},{"nombre":"Antojo de más","productos":[["Plátanos fritos",55,"Orden de dos plátanos con crema, lechera, mermelada, chispas y crema batida"],["Papas a la francesa",50,"Orden grande con ketchup, mayonesa, queso amarillo y salsa Valentina"],["Fresas con crema",70,"Vaso de 16 oz con base crema con lechera, Nutella, crema batida y topping a elegir"],["Topping extra",5,"Chocoretas, Kranky, M&M's, Luneta, KitKat u Oreo"]]}],"fuente":"Menu_Crepinenas_Final_Abril_1_lzdq.pdf enviado por Chris el 2026-12-18","negocio":"Las Crepinenas"};
const OPTIONS = [
  [/mermelada/i, "Mermelada", ["Fresa","Zarzamora","Piña"]],
  [/mozzarella o manchego/i, "Queso", ["Mozzarella","Manchego"]],
  [/topping/i, "Topping", ["Chocoretas","Kranky","M&M's","Luneta","KitKat","Oreo","Fruta","Granola"]],
  [/fruta/i, "Fruta natural", ["Fresa","Plátano","Durazno"]],
  [/frappé clásico o café capuchino/i, "Bebida del combo", ["Frappé clásico","Café capuchino"]],
  [/malteada kinder o gansito/i, "Malteada del combo", ["Kinder","Gansito"]],
];
function productOptions(p){
  const out=[]; const seen=new Set();
  for(const [re,label,opts] of OPTIONS){
    if(re.test(p.name+" "+(p.description||"")) && !seen.has(label)){ seen.add(label); out.push({label,opts}); }
  }
  return out;
}

/* Combos: cada producto incluido se revisa por separado. Si el
   combo trae 2 frappés y 2 crepas, salen 4 secciones; si trae 6
   productos, salen 6. Y si se agregan varios combos, cada combo
   repite sus secciones (Combo 1, Combo 2, …). Solo se habilitan
   opciones cuando el menú deja una variante abierta (fruta, queso,
   topping, sabor o bebida a elegir). Si la descripción ya fija el
   sabor/receta —p. ej. Mosqueteros: 3 frappés de vainilla— no salen
   botones de sabor: se marca fijo y solo queda la nota de
   preparación. Esta misma tabla se valida en el servidor
   (_pos_combo_components en supabase/schema.sql): si cambia aquí,
   cambia allá. */
const COMBO_FRUIT=["Fresa","Plátano","Durazno"];
const COMBO_TOPPING=["Chocoretas","Kranky","M&M's","Luneta","KitKat","Oreo","Fruta","Granola"];
const COMBO_CHEESE=["Mozzarella","Manchego"];
const COMBO_COMPONENTS={
  "Las nenis":[
    {name:"Crepa de Nutella con fresa",fixed:"Fruta fija: fresa",groups:[]},
    {name:"Crepa de Nutella con fresa",fixed:"Fruta fija: fresa",groups:[]},
    {name:"Crepa de Nutella con fresa",fixed:"Fruta fija: fresa",groups:[]}],
  "Mosqueteros":[
    {name:"Frappé de vainilla",fixed:"Sabor fijo: vainilla",groups:[]},
    {name:"Frappé de vainilla",fixed:"Sabor fijo: vainilla",groups:[]},
    {name:"Frappé de vainilla",fixed:"Sabor fijo: vainilla",groups:[]}],
  "Dúo perfecto":[
    {name:"Frappé clásico",fixed:"Sabor fijo: clásico",groups:[]},
    {name:"Frappé clásico",fixed:"Sabor fijo: clásico",groups:[]},
    {name:"Crepa de Nutella con fruta",groups:[{label:"Fruta natural",opts:COMBO_FRUIT}]},
    {name:"Crepa de Nutella con fruta",groups:[{label:"Fruta natural",opts:COMBO_FRUIT}]}],
  "Familiar":[
    {name:"Crepizza",fixed:"Receta fija: crepizza",groups:[]},
    {name:"Crepa Kinder con fruta",groups:[{label:"Fruta natural",opts:COMBO_FRUIT}]},
    {name:"Crepa Gansito",groups:[{label:"Fruta natural",opts:COMBO_FRUIT}]},
    {name:"Burbuwaffle",groups:[{label:"Fruta natural",opts:COMBO_FRUIT},
      {label:"Topping",opts:COMBO_TOPPING}]}],
  "Clásico dulce":[
    {name:"Crepa de Nutella",fixed:"Receta fija: Nutella",groups:[]},
    {name:"Café americano",fixed:"Bebida fija: café americano",groups:[]}],
  "Luau delicioso":[
    {name:"Crepa hawaiana",groups:[{label:"Queso",opts:COMBO_CHEESE}]},
    {name:"Frappé base agua",groups:[{label:"Sabor del frappé base agua",
      opts:["Mango - Alegría","Mora chicle - Tristeza","Piña chamoy - Ansiedad","Uva zarzamora - Temor"]}]}],
  "Dulce tentación":[
    {name:"Crepa Baileys",groups:[{label:"Fruta natural",opts:COMBO_FRUIT}]},
    {name:"Bebida del combo",groups:[{label:"Bebida",opts:["Frappé clásico","Café capuchino"]}]}],
  "Infantil":[
    {name:"Crepa de Gansito",groups:[{label:"Fruta natural",opts:COMBO_FRUIT}]},
    {name:"Malteada del combo",groups:[{label:"Malteada",opts:["Kinder","Gansito"]}]}],
};
function comboComponents(p){
  const list=COMBO_COMPONENTS[p?.name];
  if(!list)return null;
  const totals={},seen={};
  list.forEach(c=>totals[c.name]=(totals[c.name]||0)+1);
  return list.map((c,i)=>{
    seen[c.name]=(seen[c.name]||0)+1;
    return {...c,index:i+1,
      displayName:totals[c.name]>1?`${c.name} ${seen[c.name]}`:c.name};
  });
}
function comboOptionEntry(unit,component,choices,note,totalUnits){
  const cleanNote=String(note||"").trim();
  const parts=[];
  if(component.fixed)parts.push(component.fixed);
  parts.push(...choices.map(c=>`${c.label}: ${c.value}`));
  if(cleanNote)parts.push("Nota: "+cleanNote);
  return {
    label:(totalUnits>1?`Combo ${unit} · `:"")+component.displayName,
    value:parts.length?parts.join(" · "):"Como viene",
    combo_unit:unit,component_index:component.index,
    component:component.displayName,choices,note:cleanNote};
}
/* Espejo local de _pos_validate_item_options: demo y sin internet
   tampoco aceptan cambiar un sabor/receta fijo ni inventar opciones.
   Se acepta el valor anterior sin la marca "fijo" para no atorar
   acciones ya encoladas; aun así, choices debe venir vacío. */
function validateComboItemOptions(name,qty,options){
  const components=comboComponents({name});
  if(!components)return;
  const entries=Array.isArray(options)?options:[];
  if(!Number.isInteger(qty)||qty<1||qty>50||
     entries.length!==qty*components.length)
    throw new Error(`Revisa cada producto del combo ${name} (${components.length} producto(s) por combo).`);
  for(let unit=1;unit<=qty;unit++){
    components.forEach((component,ci)=>{
      const entry=entries[(unit-1)*components.length+ci];
      const expectedLabel=(qty>1?`Combo ${unit} · `:"")+component.displayName;
      const choices=Array.isArray(entry?.choices)?entry.choices:null;
      const note=typeof entry?.note==="string"?entry.note:"";
      if(!entry||entry.combo_unit!==unit||
         entry.component_index!==component.index||
         entry.component!==component.displayName||
         entry.label!==expectedLabel||!choices||
         choices.length!==component.groups.length||
         note!==note.trim()||note.length>200)
        throw new Error(`Falta revisar ${component.displayName} del combo ${name}.`);
      const parts=[];
      if(component.fixed)parts.push(component.fixed);
      const legacyParts=[];
      component.groups.forEach((group,gi)=>{
        const choice=choices[gi];
        if(!choice||choice.label!==group.label||!group.opts.includes(choice.value))
          throw new Error(`Selecciona ${group.label} para ${component.displayName} del combo ${name}.`);
        parts.push(`${group.label}: ${choice.value}`);
        legacyParts.push(`${group.label}: ${choice.value}`);
      });
      if(note){parts.push("Nota: "+note);legacyParts.push("Nota: "+note);}
      const expected=parts.length?parts.join(" · "):"Como viene";
      const legacy=legacyParts.length?legacyParts.join(" · "):"Como viene";
      if(entry.value!==expected&&entry.value!==legacy)
        throw new Error(`Personalización no válida para ${component.displayName} del combo ${name}.`);
    });
  }
}

/* ---------------- API Supabase (RPC) ---------------- */
async function rpc(fn, body){
  const r = await fetch(CFG.SUPABASE_URL.replace(/\/$/,"") + "/rest/v1/rpc/" + fn, {
    method:"POST",
    headers:{apikey:CFG.SUPABASE_ANON_KEY, Authorization:"Bearer "+CFG.SUPABASE_ANON_KEY, "Content-Type":"application/json"},
    body: JSON.stringify(body||{})
  });
  const data = await r.json().catch(()=>null);
  if(!r.ok) throw new Error((data && (data.message||data.hint)) || "Error de conexión con Supabase");
  return data;
}

/* ---------------- Modo demo local (solo sin config) ---------------- */
const Demo = {
  load(){ try{ return JSON.parse(localStorage.getItem("crepi_demo")) || null; }catch(e){ return null; } },
  save(db){ localStorage.setItem("crepi_demo", JSON.stringify(db)); },
  fresh(){ return {users:[],orders:[],inventory:[],recipes:[],expenses:[],consumptions:[],cashOpenings:[],
    accessRequests:[],activityLog:[],settings:{business_name:"Las Crepinenas",email:"lascrepinenas@gmail.com",whatsapp:"+52 55 7834 4918",prep_minutes:18,table_count:8,qr_enabled:true,qr_token:"demo-qr-token",mp_point_enabled:false,mp_terminal_id:"",test_mode:false,hours:JSON.parse(JSON.stringify(DEFAULT_HOURS)),holidays:[]}, folio:0,productOverrides:{}}; },
  products(db){ const out=[]; let s=0; const ov=(db&&db.productOverrides)||{}; for(const c of MENU_DEMO.categorias) for(const p of c.productos)
    out.push({name:p[0],category:c.nombre,price:ov[p[0]]?.price??p[1],description:p[2]||"",active:true,available:ov[p[0]]?.available!==false,sort:++s}); return out; }
};

/* ---------------- Estado global ---------------- */
let S = null;              // estado del servidor/demo
let token = localStorage.getItem("crepi_token") || "";
let view = "preparacion";  // pantalla principal
let cart = [];             // {name,price,qty,options,note}
let cartFor = null;        // null=venta nueva, {orderId} agregar, {consumption:true}
let cartOrderType = "comer_aqui"; // comer_aqui (default) | para_llevar | a_domicilio
let cartDelivery = {name:"",phone:"",address:"",references:"",mapsUrl:"",lat:null,lng:null,locationConfirmed:false,coordsSource:"",geocodedFor:""};
/* Sin cálculo automático: el monto solo aparece tras tocar
   “Calcular ruta” para la ubicación/compra actuales. */
let deliveryRouteCalculatedFor="";
let cartTableNo = null; // mesa elegida en Venta / mapa de mesas
let offlineMode = false; // true si la última sincronización falló por red
let syncingQueue = false;
let openCats = new Set();
let chargeOpen = null, historyOpen = null, searchQ = "";
let finPeriod = "hoy";
const TABS = [["venta","Venta"],["mesas","Mesas"],["espera","Pedidos en espera"],["preparacion","En preparación"],["lista","Órdenes listas"],["cobrar","Cobrar"],["historial","Historial de pedidos"]];
const SERVICIO_TABS = [["venta","Venta"],["mesas","Mesas"],["activa","Comanda activa"],["terminadas","Comandas terminadas"]];
/* Reparto a domicilio: permiso por usuario (can_deliver), independiente
   del rol. Quien lo tiene ve la pestaña Reparto con los pedidos a
   domicilio, su dirección y enlaces a Google Maps para ver la
   ubicación e iniciar la ruta/navegación. Antes de salir se indica
   cómo paga el cliente: efectivo al entregar (con cuánto paga, para
   llevar el cambio) o transferencia ya pagada. El repartidor cobra
   el efectivo y confirma entregado en una sola acción; si fue
   transferencia solo confirma la entrega. Al entregarse, el sistema
   avisa a gerencia/administración y a quien levantó la comanda. */
const DELIVERY_STATUSES = {pendiente:"Pendiente de repartir",en_ruta:"En ruta",entregado:"Entregado"};
/* Zona de envío: el centro es Crepinenas
   (19.3039395,-98.8890322). El círculo de envío gratis tiene un
   radio de 1,500 m (1.5 km): dentro, gratis en compra mínima
   de $200 (si la compra no llega al mínimo, envío de $35); fuera
   del círculo, el primer kilómetro fuera cuesta $35 y sube $15
   cada kilómetro extra. La distancia
   se calcula con el pin exacto (haversine desde el centro), no por
   ruta de calles. El servidor recalcula igual: el cliente no manda
   el monto del envío. */
const DELIVERY_ZONE={centerName:"Crepinenas",centerLat:19.3039395,centerLng:-98.8890322,
  freeRadiusM:1500,freeMinSubtotal:200,baseFee:35,baseM:1000,stepM:1000,stepFee:15};
const SERVICIO_ACTIVE_STATUSES = ["espera","aceptado","preparacion","lista"];
const SERVICIO_FINISHED_STATUSES = ["cobrar","pagada","cancelada"];
const STATUS_LABELS = {espera:"En espera",aceptado:"Aceptada",preparacion:"En preparación",lista:"Lista",cobrar:"Terminada · por cobrar",pagada:"Cobrada",cancelada:"Cancelada"};
let confirmationTimer = null;
let unicornRunStartedAt = 0;
let unicornMoneyStartedAt = 0;
let chargeInProgress = false;
let pendingWelcome = false; // true solo tras ingresar con PIN (no al recargar con sesión guardada)
let cashOpenDraft = "";     // monto tecleado en la apertura, para no perderlo al sincronizar

function toast(msg){ const t=$("#toast"); t.textContent=msg; t.classList.remove("hidden"); setTimeout(()=>t.classList.add("hidden"),3400); }
/* Seis avatares unicornio simplificados (SVG propio, sin imágenes
   externas): 4 de niña y 2 de niño. Cada usuario elige el suyo
   tocando el avatar junto a su nombre; en la bienvenida se ve en
   grande. */
const AVATARS=[
 {id:"princesa",label:"Princesa con crepa",bg:"#ffe4f1",mane:"#f9a8d4",mane2:"#c4b5fd",acc:"🎀",extra:"🧁"},
 {id:"jinete",label:"Jinete en pony",bg:"#e9e4ff",mane:"#f9a8d4",mane2:"#93c5fd",acc:"🌸",extra:"🐴"},
 {id:"chef",label:"Chef",bg:"#fff1e0",mane:"#f9a8d4",mane2:"#fda4af",acc:"👩‍🍳",extra:"🥄"},
 {id:"patineta-nina",label:"Patineta rosa",bg:"#e0f2fe",mane:"#f9a8d4",mane2:"#c4b5fd",acc:"🛹",extra:"💗"},
 {id:"goku",label:"Cabello estilo Goku",bg:"#dbeafe",mane:"#2563eb",mane2:"#f59e0b",acc:"⚡",extra:"💙",spiky:true},
 {id:"patineta-nino",label:"Patineta con gorra",bg:"#ede9fe",mane:"#38bdf8",mane2:"#a78bfa",acc:"🧢",extra:"🛹"}];
function avatarOf(id){ return AVATARS.find(a=>a.id===id)||AVATARS[0]; }
function avatarSvg(id,cls="avatar-svg"){
  const a=avatarOf(id);
  const mane=a.spiky
    ?`<path d="M38 44 L30 18 L46 34 L50 10 L60 32 L76 14 L72 40 L86 30 L78 52 Q60 38 38 44Z" fill="${a.mane}" stroke="${a.mane2}" stroke-width="3" stroke-linejoin="round"/>`
    :`<path d="M34 78 Q22 48 40 30 Q58 16 76 30 Q66 40 70 54 Q82 66 74 84 Q62 70 58 84 Q44 92 34 78Z" fill="${a.mane}"/><path d="M40 82 Q34 58 48 42" fill="none" stroke="${a.mane2}" stroke-width="6" stroke-linecap="round"/>`;
  return `<svg class="${cls} avatar-animated" viewBox="0 0 120 120" role="img" aria-label="${esc(a.label)}">
   <circle class="avatar-ring" cx="60" cy="60" r="56" fill="${a.bg}"/>
   <g class="avatar-sparkles" fill="#e879f9"><path class="sparkle" d="M18 30l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path class="sparkle sparkle-b" d="M102 62l1.8 4.6 4.6 1.8-4.6 1.8-1.8 4.6-1.8-4.6-4.6-1.8 4.6-1.8z"/></g>
   <g class="avatar-body"><g class="avatar-mane">${mane}</g>
   <ellipse cx="62" cy="68" rx="30" ry="27" fill="#fff"/>
   <path class="avatar-horn" d="M62 18 L70 44 L54 44Z" fill="#fbbf24" stroke="#f59e0b" stroke-width="2" stroke-linejoin="round"/>
   <g class="avatar-eyes"><circle cx="52" cy="66" r="4" fill="#3b0764"/><circle cx="74" cy="66" r="4" fill="#3b0764"/></g>
   <circle cx="44" cy="78" r="6" fill="#fbcfe8"/><circle cx="82" cy="78" r="6" fill="#fbcfe8"/>
   <path d="M56 80 Q63 86 70 80" fill="none" stroke="#be185d" stroke-width="3" stroke-linecap="round"/></g>
   <text class="avatar-acc" x="88" y="34" font-size="24" text-anchor="middle">${a.acc}</text>
   <text class="avatar-extra" x="24" y="104" font-size="22" text-anchor="middle">${a.extra}</text></svg>`;
}
function testModeOn(){ return !!S?.settings?.test_mode; }
/* Horarios de operación editables en Configuración (solo admin).
   Se guardan en settings.hours por día; estos son los iniciales.
   Fuera de horario, quien no sea administrador ni súper
   administrador necesita autorización de un administrador. */
const HOUR_DAYS=[["lunes","Lunes"],["martes","Martes"],["miercoles","Miércoles"],
 ["jueves","Jueves"],["viernes","Viernes"],["sabado","Sábado"],["domingo","Domingo"]];
const DEFAULT_HOURS={lunes:{open:false,from:"18:00",to:"22:30"},
 martes:{open:false,from:"18:00",to:"22:30"},
 miercoles:{open:true,from:"18:00",to:"22:30"},
 jueves:{open:true,from:"18:00",to:"22:30"},
 viernes:{open:true,from:"17:00",to:"23:30"},
 sabado:{open:true,from:"17:00",to:"23:30"},
 domingo:{open:true,from:"18:00",to:"22:30"}};
function normalizeHours(h){
  const out={};
  for(const [key] of HOUR_DAYS){
    const d=(h&&typeof h==="object"&&h[key])||{};
    const ok=t=>/^[0-9]{2}:[0-9]{2}$/.test(String(t||""));
    out[key]={open:d.open===undefined?DEFAULT_HOURS[key].open:!!d.open,
      from:ok(d.from)?d.from:DEFAULT_HOURS[key].from,
      to:ok(d.to)?d.to:DEFAULT_HOURS[key].to};
  }
  return out;
}
function validateHours(h){
  const hours=normalizeHours(h);
  for(const [key,label] of HOUR_DAYS){
    const d=hours[key];
    if(d.open&&d.from>=d.to)
      throw new Error(`Horario de ${label}: la hora de cierre debe ser después de la apertura.`);
  }
  return hours;
}
function fmtHour(t){
  const [hh,mm]=String(t).split(":").map(Number);
  const suf=hh>=12?"pm":"am"; const h12=hh%12===0?12:hh%12;
  return `${h12}:${String(mm).padStart(2,"0")} ${suf}`;
}
function hoursLines(settings){
  const today=holidayFor(settings?.holidays);
  const holidayLine=today?[`Hoy${today.name?" ("+today.name+")":""}: ${today.open?`de ${fmtHour(today.from)} a ${fmtHour(today.to)}`:"cerrado"}`]:[];
  const hours=normalizeHours(settings?.hours);
  const groups=new Map();
  for(const [key,label] of HOUR_DAYS){
    const d=hours[key]; if(!d.open)continue;
    const k=d.from+"-"+d.to;
    if(!groups.has(k))groups.set(k,{days:[],from:d.from,to:d.to});
    groups.get(k).days.push(label);
  }
  if(!groups.size)return [...holidayLine,"Cerrado"];
  return [...holidayLine,...[...groups.values()].map(g=>{
    const days=g.days.length===1?g.days[0]
      :g.days[0]+(g.days.length>2?", "+g.days.slice(1,-1).map(d=>d.toLowerCase()).join(", "):"")
        +" y "+g.days[g.days.length-1].toLowerCase();
    return `${days} de ${fmtHour(g.from)} a ${fmtHour(g.to)}`;
  })];
}
function withinHours(hours,holidays,date=new Date()){
  if(holidays!==undefined&&!(holidays instanceof Date)){
    const hol=holidayFor(holidays,date);
    if(hol){
      if(!hol.open)return false;
      const curH=String(date.getHours()).padStart(2,"0")+":"+String(date.getMinutes()).padStart(2,"0");
      return curH>=hol.from&&curH<hol.to;
    }
  }
  const h=normalizeHours(hours);
  const key=HOUR_DAYS[(date.getDay()+6)%7][0];
  const d=h[key]; if(!d.open)return false;
  const cur=String(date.getHours()).padStart(2,"0")+":"+String(date.getMinutes()).padStart(2,"0");
  return cur>=d.from&&cur<d.to;
}
/* Feriados/festivos: fechas especiales que mandan sobre el
   horario semanal (horario distinto o cerrado todo el día). */
function normalizeHolidays(list){
  if(!Array.isArray(list))return [];
  return list.filter(h=>h&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(h.date||"")))
    .map(h=>({date:h.date,name:String(h.name||"").slice(0,60),open:!!h.open,
      from:/^[0-9]{2}:[0-9]{2}$/.test(h.from||"")?h.from:"18:00",
      to:/^[0-9]{2}:[0-9]{2}$/.test(h.to||"")?h.to:"22:30"}))
    .sort((a,b)=>a.date<b.date?-1:1);
}
function validateHolidays(list){
  const holidays=normalizeHolidays(list);
  const seen=new Set();
  for(const h of holidays){
    if(seen.has(h.date))throw new Error("Hay dos feriados en la misma fecha: "+h.date);
    seen.add(h.date);
    if(h.open&&h.from>=h.to)
      throw new Error(`Feriado ${h.name||h.date}: el cierre debe ser después de la apertura.`);
  }
  return holidays;
}
function dateKey(date=new Date()){
  return date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");
}
function holidayFor(holidays,date=new Date()){
  return normalizeHolidays(holidays).find(h=>h.date===dateKey(date))||null;
}
function updateFooterHours(settings){
  const el=document.querySelector("#footerHours");
  if(el)el.innerHTML=hoursLines(settings).map(l=>`<p>${esc(l)}</p>`).join("");
}

function openAvatarPicker(){
  $("#modalCard").innerHTML=`<h3>🦄 Elige tu avatar</h3>
   <p class="muted">Toca el que más te guste; se guarda en tu usuario y se ve en grande en tu bienvenida.</p>
   <div class="avatar-grid">${AVATARS.map(a=>`<button type="button" class="avatar-option ${S.me.avatar===a.id?"selected":""}" data-avatar="${a.id}">
     ${avatarSvg(a.id)}<span>${esc(a.label)}</span></button>`).join("")}</div>
   <button class="btn ghost block" id="avatarClose">Cerrar</button>`;
  $("#modal").classList.remove("hidden");
  document.querySelectorAll("[data-avatar]").forEach(b=>b.onclick=async()=>{
    await act("set_avatar",{avatar:b.dataset.avatar});
    $("#modal").classList.add("hidden"); render(); });
  $("#avatarClose").onclick=()=>$("#modal").classList.add("hidden");
}
/* ---------------- Notificaciones de pedido nuevo ----------------
   Al llegar una comanda a Pedidos en espera (status "espera") se avisa en
   los equipos que pueden aceptarla (súper administrador, administrador y
   gerencia; Servicio ya recibe su confirmación al enviar): tres pitidos
   seguidos y la voz firme “Atención. Pedido nuevo recibido. Revísalo y acéptalo ahora.”,
   repetido dos veces. Si a los 3 minutos sigue sin aceptarse, tres
   pitidos y la voz firme “Atención. Tienes un pedido sin aceptar.
   Revísalo ahora y ajusta el tiempo de preparación.”, y así cada 3 minutos, sin límite de
   repeticiones, hasta que alguien lo acepte y salga de "espera".
   La detección usa la sincronización de ~6 s, así que la
   página debe quedar abierta (aunque sea en segundo plano); sin servidor
   push no hay aviso con la app cerrada. Permiso, silencio, sonido/voz y
   vibración son por dispositivo (localStorage), no del negocio.
   En preparación también se avisa con tres pitidos y voz: cuando quedan
   4 minutos, “Atención. El pedido X está por vencer. Prepáralo de inmediato.”;
   y si el temporizador llegó a 0 y pasaron 4 minutos más, “El pedido X
   está retrasado. Prepáralo ahora. Avisa al cliente del retraso.” (X = folio). Cada aviso suena una vez por vencimiento: si
   se agregan minutos y el vencimiento se mueve, vuelve a avisar al
   acercarse el nuevo vencimiento. */
const NOTIF_REMINDER_MS = 3*60*1000;
const NOTIF_NEW_PHRASE = "Atención. Pedido nuevo recibido. Revísalo y acéptalo ahora.";
const NOTIF_REMINDER_PHRASE = "Atención. Tienes un pedido sin aceptar. Revísalo ahora y ajusta el tiempo de preparación.";
let notifSeen = new Map(); /* id de comanda -> {lastAlert} mientras siga en espera */
const PREP_SOON_MS = 4*60*1000;  /* aviso “por vencer” al quedar 4 minutos */
const PREP_LATE_MS = 4*60*1000;  /* aviso “retrasado” 4 minutos después del 0 */
let prepAlertSeen = new Map(); /* id -> {deadline,soon,late} mientras siga en preparación */
const prepSoonPhrase = o => `Atención. El pedido ${o.folio} está por vencer. Prepáralo de inmediato.`;
const prepLatePhrase = o => `Atención. El pedido ${o.folio} está retrasado. Prepáralo ahora. Avisa al cliente del retraso.`;
let notifAudio = null;
let notifVoiceTimer = null;
let notifAlertSeq = 0;
let notifAlertQueue = [];   /* frases en espera: si vencen varios pedidos a la vez, suenan uno tras otro */
let notifAlertPlaying = false;
let swRegistration = null;
function notifPrefs(){
  try{ return {muted:false,sound:true,vibrate:true,...JSON.parse(localStorage.getItem("crepi_notifications")||"{}")}; }
  catch(e){ return {muted:false,sound:true,vibrate:true}; }
}
function saveNotifPrefs(p){ localStorage.setItem("crepi_notifications",JSON.stringify({...notifPrefs(),...p})); }
function notifSupported(){ return typeof Notification!=="undefined"&&!!Notification; }
function notifPermission(){ return notifSupported()?Notification.permission:"unsupported"; }
async function registerServiceWorker(){
  /* En Android Chrome, new Notification() no funciona: las notificaciones
     salen por el service worker (sw.js, sin caché para no servir código viejo). */
  if(!("serviceWorker" in navigator)||!window.isSecureContext)return null;
  try{ swRegistration=await navigator.serviceWorker.register("sw.js"); return swRegistration; }
  catch(e){ return null; }
}
if("serviceWorker" in navigator){
  navigator.serviceWorker.addEventListener("message",e=>{
    if(e.data&&(e.data.type==="crepi-open-espera"||e.data.type==="crepi-open-view")&&S){
      view=["preparacion","activa","reparto","historial","cobrar","lista"].includes(e.data.view)?e.data.view:"espera"; window.scrollTo(0,0); render(); }
  });
}
function unlockNotifAudio(){
  /* Los navegadores solo dejan sonar tras un toque/clic del usuario. */
  try{
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC)return;
    if(!notifAudio)notifAudio=new AC();
    if(notifAudio.state==="suspended")notifAudio.resume().catch(()=>{});
  }catch(e){}
}
document.addEventListener("pointerdown",unlockNotifAudio,{passive:true});
function playThreeBeeps(){
  /* Tres pitidos seguidos; devuelve cuánto tardan (ms) para que la voz
     empiece justo después. Respeta silencio y el interruptor de sonido. */
  const prefs=notifPrefs();
  if(prefs.muted||!prefs.sound)return 0;
  unlockNotifAudio(); if(!notifAudio)return 0;
  try{
    const t0=notifAudio.currentTime+0.02;
    [0,0.28,0.56].forEach(off=>{
      const osc=notifAudio.createOscillator(), gain=notifAudio.createGain();
      osc.type="sine"; osc.frequency.value=1046.5;
      gain.gain.setValueAtTime(0.0001,t0+off);
      gain.gain.exponentialRampToValueAtTime(0.25,t0+off+0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001,t0+off+0.18);
      osc.connect(gain).connect(notifAudio.destination);
      osc.start(t0+off); osc.stop(t0+off+0.2);
    });
    return 760;
  }catch(e){ return 0; }
}
/* Voz única y homologada para TODOS los avisos (pedido nuevo,
   recordatorio, por vencer y retrasado): se elige una sola voz
   MASCULINA, firme y clara en español —es-MX preferida y, dentro de
   ella, la más natural y grave que ofrezca el equipo (Jorge natural
   en Edge/Windows, Raúl/Jorge en Windows, Álvaro/Alonso en otros
   españoles; Juan/Diego solo si no hay una opción más firme)— y esa
   misma voz, con el mismo tono y velocidad, se usa en los cuatro
   avisos. Las frases son órdenes cortas y separadas por puntos, sin
   “por favor” ni rodeos, y se pronuncian cláusula por cláusula para
   que cada indicación cierre con entonación descendente, sin duda
   ni ambigüedad. Las voces femeninas conocidas quedan descartadas
   mientras haya una masculina en español; si el equipo no ofrece
   ninguna masculina identificable (p. ej. solo “Google español” en
   Android), se usa la más natural disponible con el tono más grave
   para que suene masculina y firme. Una vez que sonó el primer
   aviso la voz queda fija en la sesión para que nunca cambie. */
const NOTIF_VOICE_RATE = 1.02;  /* ritmo decidido, sin arrastrar ni titubear */
const NOTIF_VOICE_PITCH = 0.9;  /* grave y firme, sin deformar la voz */
const NOTIF_VOICE_PITCH_FALLBACK = 0.78; /* más grave si no hay voz masculina */
const NOTIF_FIRM_MALE_VOICE = /jorge|ra[uú]l|[aá]lvaro|alonso|gerardo|carlos|liberto|arnau|enrique|fernando|ricardo|roberto|alejandro/;
const NOTIF_MALE_VOICE = /jorge|juan|diego|carlos|ra[uú]l|[aá]lvaro|alonso|gerardo|liberto|arnau|dar[ií]o|el[ií]as|sa[uú]l|teo|trist[aá]n|mateo|miguel|pablo|pedro|enrique|tom[aá]s|h[eé]ctor|andr[eé]s|fernando|ricardo|roberto|alejandro|david|daniel|\bmale\b|masculin/;
const NOTIF_FEMALE_VOICE = /paulina|m[oó]nica|sabina|dalia|elvira|beatriz|candela|carlota|cecilia|luc[ií]a|elena|laura|sof[ií]a|mar[ií]a|carmen|isabel|valentina|renata|fernanda|ximena|female|femenin/;
function isMaleNotifVoice(v){ return !!v&&NOTIF_MALE_VOICE.test((v.name||"").toLowerCase()); }
let notifVoice = null;          /* voz elegida (se fija al primer aviso) */
let notifVoiceLocked = false;
function notifVoiceScore(v){
  const lang=(v.lang||"").toLowerCase().replace("_","-");
  if(!lang.startsWith("es"))return -1;
  const name=(v.name||"").toLowerCase();
  let score=0;
  /* Idioma: mexicano primero, luego latino, luego cualquier español. */
  if(lang==="es-mx")score+=100;
  else if(lang==="es-419")score+=80;
  else if(lang==="es-us")score+=60;
  else if(lang==="es")score+=40;
  else score+=20;
  /* Masculina primero: cualquier voz masculina en español gana a
     una femenina, aunque la femenina sea es-MX y más natural. */
  if(NOTIF_MALE_VOICE.test(name))score+=200;
  else if(NOTIF_FEMALE_VOICE.test(name))score-=200;
  /* Naturalidad: las voces neuronales/en línea suenan mucho menos
     robotizadas que las clásicas del sistema. */
  if(/natural|neural|premium|enhanced|online/.test(name))score+=50;
  if(name.includes("google"))score+=35;              /* Android/Chrome */
  if(NOTIF_FIRM_MALE_VOICE.test(name))score+=55;     /* voz grave y de mando */
  if(/juan|diego/.test(name))score+=10;              /* Apple, solo si no hay más firme */
  if(v.default)score+=5;
  return score;
}
function spanishNotifVoice(){
  try{
    if(notifVoiceLocked&&notifVoice)return notifVoice;
    const voices=window.speechSynthesis?speechSynthesis.getVoices():[];
    let best=null,bestScore=-1;
    for(const v of voices){
      const s=notifVoiceScore(v);
      if(s>bestScore){ bestScore=s; best=v; }
    }
    if(best)notifVoice=best;
    return notifVoice;
  }catch(e){ return notifVoice; }
}
if("speechSynthesis" in window){
  /* Las voces cargan de forma asíncrona en algunos navegadores: se
     precargan para que el primer aviso ya use la voz elegida. */
  try{
    speechSynthesis.getVoices();
    speechSynthesis.addEventListener("voiceschanged",()=>{ if(!notifVoiceLocked)spanishNotifVoice(); });
  }catch(e){}
}
function speakNotifPhrase(text,seq,done){
  let finished=false;
  const finish=()=>{ if(finished)return; finished=true; if(seq===notifAlertSeq)done(); };
  if(!("speechSynthesis" in window)){ notifVoiceTimer=setTimeout(finish,1200); return; }
  try{
    /* Órdenes cortas, una cláusula por vez: cada punto obliga a cerrar
       con entonación descendente y evita que la voz suene dudosa o
       ambigua al encadenar toda la indicación con comas. */
    const spoken=/[.!?…]$/.test(text.trim())?text.trim():text.trim()+".";
    const clauses=(spoken.match(/[^.!?]+[.!?]+/g)||[spoken]).map(c=>c.trim()).filter(Boolean);
    const voice=spanishNotifVoice();
    if(voice)notifVoiceLocked=true;
    let index=0;
    const speakNext=()=>{
      if(finished||seq!==notifAlertSeq)return;
      if(index>=clauses.length){ finish(); return; }
      const clause=clauses[index++];
      const utter=new SpeechSynthesisUtterance(clause);
      /* El idioma coincide con el de la voz elegida: pedir es-MX con
         una voz de otro español suena más robotizado. */
      utter.lang=voice&&voice.lang?voice.lang:"es-MX";
      utter.rate=NOTIF_VOICE_RATE;
      /* Grave y firme si la voz ya es masculina; más grave solo
         cuando el equipo no ofreció una masculina en español. */
      utter.pitch=isMaleNotifVoice(voice)?NOTIF_VOICE_PITCH:NOTIF_VOICE_PITCH_FALLBACK;
      utter.volume=1;
      if(voice)utter.voice=voice;
      let advanced=false;
      const advance=()=>{
        if(advanced||finished||seq!==notifAlertSeq)return;
        advanced=true;
        /* Pausa breve y seca entre órdenes, sin arrastrar la frase. */
        notifVoiceTimer=setTimeout(speakNext,90);
      };
      utter.onend=advance; utter.onerror=advance;
      if(speechSynthesis.paused)speechSynthesis.resume();
      speechSynthesis.speak(utter);
      /* Respaldo por si el navegador nunca dispara onend. */
      notifVoiceTimer=setTimeout(advance,Math.max(2600,clause.length*95+1300));
    };
    speakNext();
  }catch(e){ notifVoiceTimer=setTimeout(finish,1200); }
}
function stopNotifVoiceAlert(){
  notifAlertSeq++;
  notifAlertQueue=[]; notifAlertPlaying=false;
  if(notifVoiceTimer){ clearTimeout(notifVoiceTimer); notifVoiceTimer=null; }
  try{ if("speechSynthesis" in window)speechSynthesis.cancel(); }catch(e){}
}
function playVoiceAlertPhrase(phrase,repeats=1){
  /* Tres pitidos + frase, las veces pedidas. Si ya está sonando otro
     aviso, este espera su turno para que ningún folio se pierda. */
  const prefs=notifPrefs();
  if(prefs.muted||!prefs.sound)return;
  notifAlertQueue.push({phrase,repeats});
  processNotifAlertQueue();
}
function processNotifAlertQueue(){
  if(notifAlertPlaying)return;
  const next=notifAlertQueue.shift(); if(!next)return;
  const prefs=notifPrefs();
  if(prefs.muted||!prefs.sound){ notifAlertQueue=[]; return; }
  notifAlertPlaying=true;
  const seq=notifAlertSeq;
  let cycle=0;
  const finish=()=>{ if(seq!==notifAlertSeq)return; notifAlertPlaying=false; processNotifAlertQueue(); };
  const runCycle=()=>{
    if(seq!==notifAlertSeq)return;
    const now=notifPrefs();
    if(now.muted||!now.sound){ notifAlertQueue=[]; finish(); return; }
    cycle++;
    const beepMs=playThreeBeeps();
    notifVoiceTimer=setTimeout(()=>{
      if(seq!==notifAlertSeq)return;
      speakNotifPhrase(next.phrase,seq,()=>{
        if(cycle<next.repeats)notifVoiceTimer=setTimeout(runCycle,400);
        else finish();
      });
    },beepMs+140);
  };
  runCycle();
}
function playNotifVoiceAlert(reminder){
  /* Pedido nuevo: (3 pitidos + frase) × 2. Recordatorio: una vez por
     ciclo de 3 minutos. */
  playVoiceAlertPhrase(reminder?NOTIF_REMINDER_PHRASE:NOTIF_NEW_PHRASE,reminder?1:2);
}
function playNotifSound(){ playNotifVoiceAlert(false); }
function vibrateNotif(){
  if(notifPrefs().vibrate&&navigator.vibrate){ try{ navigator.vibrate([220,110,220,110,420]); }catch(e){} }
}
async function showSystemNotification(title,body,view="espera",tag="crepi-pedido-nuevo"){
  if(notifPermission()!=="granted")return false;
  const options={body,icon:"assets/logo.png",badge:"assets/logo.png",tag,
    renotify:true,vibrate:[220,110,220,110,420],data:{view}};
  try{
    const reg=swRegistration||await registerServiceWorker();
    if(reg&&reg.showNotification){ await reg.showNotification(title,options); return true; }
  }catch(e){}
  try{
    const n=new Notification(title,options);
    n.onclick=()=>{ window.focus(); if(S){view=["preparacion","activa","reparto","historial","cobrar","lista"].includes(view)?view:"espera";render();} n.close(); };
    return true;
  }catch(e){ return false; }
}
function alertNewOrders(orders,reminder){
  if(notifPrefs().muted||!orders.length)return;
  const folios=orders.map(o=>"#"+o.folio).join(", ");
  const title=reminder?(orders.length===1?"⏰ Pedido sin aceptar":"⏰ Pedidos sin aceptar")
                      :(orders.length===1?"🔔 ¡Pedido nuevo!":"🔔 ¡Pedidos nuevos!");
  const body=reminder?`${NOTIF_REMINDER_PHRASE} Folio ${folios}.`
                     :`${NOTIF_NEW_PHRASE} Folio ${folios}.`;
  playNotifVoiceAlert(reminder); vibrateNotif();
  if(document.hidden)showSystemNotification(title,body);
  else toast(`${title} Folio ${folios} en Pedidos en espera.`);
}
function checkNewOrderNotifications(){
  if(!S||!canManage()){ document.title="Punto de venta · Las Crepinenas"; return; }
  const now=Date.now();
  const pending=(S.orders||[]).filter(o=>o.status==="espera");
  const pendingIds=new Set(pending.map(o=>o.id));
  for(const id of [...notifSeen.keys()])if(!pendingIds.has(id))notifSeen.delete(id);
  const fresh=[],reminders=[];
  for(const o of pending){
    const seen=notifSeen.get(o.id);
    if(!seen){
      notifSeen.set(o.id,{lastAlert:now});
      /* La comanda que yo mismo acabo de levantar no me avisa al instante
         (ya vi la confirmación), pero sí me recuerda a los 3 minutos. */
      if(o.created_by!==S.me.id)fresh.push(o);
    }else if(now-seen.lastAlert>=NOTIF_REMINDER_MS){
      seen.lastAlert=now; reminders.push(o);
    }
  }
  if(fresh.length)alertNewOrders(fresh,false);
  if(reminders.length)alertNewOrders(reminders,true);
  document.title=pending.length?`(${pending.length}) 🔔 En espera · Las Crepinenas`:"Punto de venta · Las Crepinenas";
}
function alertPrepOrder(order,late){
  if(notifPrefs().muted)return;
  const phrase=late?prepLatePhrase(order):prepSoonPhrase(order);
  const title=late?"🚨 Pedido retrasado":"⏰ Pedido por vencer";
  playVoiceAlertPhrase(phrase,1); vibrateNotif();
  if(document.hidden)showSystemNotification(title,phrase+".","preparacion","crepi-preparacion-"+order.folio);
  else toast(`${title}: ${phrase}.`);
}
function checkPrepTimerNotifications(now=Date.now()){
  /* Solo equipos de cocina (súper administrador, administrador, gerencia),
     igual que el aviso de pedido nuevo. Se revisa en cada sincronización
     (~6 s) y con un intervalo propio, para que el aviso salga aunque una
     sincronización falle: el vencimiento se calcula del inicio guardado. */
  if(!S||!canManage())return;
  const inPrep=(S.orders||[]).filter(o=>o.status==="preparacion"&&o.prep_started_at&&Number(o.prep_minutes)>0);
  const inPrepIds=new Set(inPrep.map(o=>o.id));
  for(const id of [...prepAlertSeen.keys()])if(!inPrepIds.has(id))prepAlertSeen.delete(id);
  for(const o of inPrep){
    const deadline=new Date(o.prep_started_at).getTime()+Number(o.prep_minutes)*60000;
    if(!Number.isFinite(deadline))continue;
    let seen=prepAlertSeen.get(o.id);
    /* Si se agregaron minutos, el vencimiento cambió: se vuelve a avisar
       al acercarse el nuevo vencimiento. */
    if(!seen||seen.deadline!==deadline){ seen={deadline,soon:false,late:false}; prepAlertSeen.set(o.id,seen); }
    const remaining=deadline-now;
    /* Silenciado: no se marca como avisado, para que al reactivar los
       avisos suene si el pedido sigue por vencer o retrasado. */
    if(notifPrefs().muted)continue;
    if(remaining<=-PREP_LATE_MS){
      if(!seen.late){ seen.late=true; seen.soon=true; alertPrepOrder(o,true); }
    }else if(remaining>0&&remaining<=PREP_SOON_MS){
      if(!seen.soon){ seen.soon=true; alertPrepOrder(o,false); }
    }
  }
}
setInterval(()=>checkPrepTimerNotifications(),15000);
/* ---------------- Pop-up para quien metió la comanda ----------------
   Cuando cocina acepta el pedido y pasa automático a En preparación,
   SOLO el equipo del personal que lo metió (created_by = yo) ve un
   pop-up pequeño: “Se inició la preparación del pedido X”. Si cocina
   agrega tiempo por atraso (+5/+10/+15), ese mismo personal recibe
   otro pop-up igual con los minutos agregados. Nadie más lo ve: la
   detección compara, en cada sincronización (~6 s), el estado anterior
   de MIS comandas contra el nuevo. El tiempo extra de cocina se cuenta
   aparte (prep_extra_minutes) para no confundirlo con el ajuste de
   prep_minutes cuando se agregan productos a una comanda en cocina.
   Al iniciar sesión se toma la foto inicial sin avisar de lo que ya
   estaba en preparación. Sin servidor push: la página debe quedar
   abierta (puede estar en segundo plano, con notificación del sistema
   si el equipo dio permiso). */
let creatorOrderSeen=null;   /* Map id -> {status,prep_started_at,extra} de mis comandas */
let creatorSeenUserId=null;
let creatorPopupQueue=[];
let creatorPopupTimer=null;
let creatorPopupShowing=false;
function creatorExtraMinutes(o){
  if(o.prep_extra_minutes!==undefined&&o.prep_extra_minutes!==null)
    return Math.max(0,Number(o.prep_extra_minutes)||0);
  /* Bases anteriores a prep_extra_minutes: aproximación hasta re-pegar
     el schema.sql; después el contador exacto manda. */
  return o.status==="preparacion"?Math.max(0,(Number(o.prep_minutes)||18)-18):0;
}
function creatorSnapshot(o){
  return {status:o.status,prep_started_at:o.prep_started_at||null,extra:creatorExtraMinutes(o)};
}
function enqueueCreatorPopup(event){
  creatorPopupQueue.push(event);
  if(!notifPrefs().muted){
    vibrateNotif();
    if(document.hidden)
      showSystemNotification(event.title,event.body,
        event.view||(isServicio()?"activa":"preparacion"),
        "crepi-creador-"+event.folio+"-"+event.kind+"-"+Date.now());
  }
  processCreatorPopupQueue();
}
function processCreatorPopupQueue(){
  if(creatorPopupShowing||!creatorPopupQueue.length)return;
  const el=$("#creatorPopup"); if(!el)return;
  /* No tapar la confirmación de “Pedido recibido”, la bienvenida ni las
     animaciones: el pop-up espera a que se cierren. */
  const busy=["#modal","#unicornWelcome","#unicornRun","#unicornMoney"]
    .some(sel=>{ const n=$(sel); return n&&!n.classList.contains("hidden"); });
  if(busy){ clearTimeout(creatorPopupTimer);
    creatorPopupTimer=setTimeout(processCreatorPopupQueue,600); return; }
  const event=creatorPopupQueue.shift();
  creatorPopupShowing=true;
  el.innerHTML=`<div class="creator-popup-card ${event.kind==="delay"?"delay":event.kind==="delivered"?"delivered":""}">
    <div class="creator-popup-icon" aria-hidden="true">${event.kind==="delay"?"⏰":event.kind==="delivered"?"🛵":"👩‍🍳"}</div>
    <div class="creator-popup-text"><strong>${esc(event.title)}</strong>
    <span>${esc(event.body)}</span></div>
    <button class="creator-popup-close" id="creatorPopupClose" aria-label="Cerrar aviso">✕</button></div>`;
  el.classList.remove("hidden");
  const close=()=>{ clearTimeout(creatorPopupTimer); creatorPopupTimer=null;
    el.classList.add("hidden"); el.innerHTML=""; creatorPopupShowing=false;
    processCreatorPopupQueue(); };
  $("#creatorPopupClose").onclick=close;
  creatorPopupTimer=setTimeout(close,5000);
}
function resetCreatorOrderNotifications(){
  creatorOrderSeen=null; creatorSeenUserId=null; creatorPopupQueue=[];
  deliveryDeliveredSeen=null; deliveryDeliveredUserId=null;
  clearTimeout(creatorPopupTimer); creatorPopupTimer=null; creatorPopupShowing=false;
  const el=$("#creatorPopup"); if(el){ el.classList.add("hidden"); el.innerHTML=""; }
}
function checkCreatorOrderNotifications(){
  if(!S||!S.me)return;
  const own=(S.orders||[]).filter(o=>o.created_by===S.me.id);
  if(!creatorOrderSeen||creatorSeenUserId!==S.me.id){
    creatorSeenUserId=S.me.id;
    creatorOrderSeen=new Map(own.map(o=>[o.id,creatorSnapshot(o)]));
    return;
  }
  const events=[];
  const ownIds=new Set(own.map(o=>o.id));
  for(const id of [...creatorOrderSeen.keys()])
    if(!ownIds.has(id))creatorOrderSeen.delete(id);
  for(const o of own){
    const prev=creatorOrderSeen.get(o.id);
    const nowSnap=creatorSnapshot(o);
    creatorOrderSeen.set(o.id,nowSnap);
    if(!prev)continue; /* comanda nueva para este equipo: aún no hay cambio que avisar */
    const started=o.status==="preparacion"&&!!o.prep_started_at&&
      (["espera","aceptado"].includes(prev.status)||prev.prep_started_at!==o.prep_started_at);
    if(started)events.push({kind:"started",folio:o.folio,
      title:`Se inició la preparación del pedido ${o.folio}`,
      body:`Tiempo de preparación: ${Number(o.prep_minutes)||18} minutos.`});
    const added=nowSnap.extra-prev.extra;
    if(added>0&&["preparacion","lista"].includes(o.status)&&
       ["preparacion","lista"].includes(prev.status))
      events.push({kind:"delay",folio:o.folio,
        title:`Cocina agregó ${added} minuto${added===1?"":"s"} al pedido ${o.folio}`,
        body:`Atraso en cocina. Nuevo tiempo de preparación: ${Number(o.prep_minutes)||18} minutos.`});
  }
  events.forEach(enqueueCreatorPopup);
}
/* ---------------- Aviso de pedido entregado al sistema ----------------
   Cuando el repartidor confirma la entrega (cobró el efectivo o solo
   confirmó si fue transferencia), los demás equipos se enteran por la
   sincronización (~6 s): pop-up en pantalla y, si la página está en
   segundo plano y hay permiso, notificación del sistema. Lo reciben
   gerencia/administración y quien levantó la comanda; quien entregó
   no se avisa a sí mismo. Al iniciar sesión se toma la foto inicial
   sin avisar de entregas anteriores. Sin servidor push: la página
   debe quedar abierta (puede estar en segundo plano). */
let deliveryDeliveredSeen=null;
let deliveryDeliveredUserId=null;
function deliveryDeliveredSnapshot(o){
  return {status:deliveryStatusOf(o),delivered_at:o.delivery_delivered_at||null,
    delivered_by:o.delivery_delivered_by||null,remaining:orderRemaining(o),
    method:deliveryPaymentMethodOf(o)};
}
function checkDeliveryDeliveredNotifications(){
  if(!S||!S.me)return;
  const list=(S.orders||[]).filter(o=>orderTypeOf(o)==="a_domicilio"&&o.status!=="cancelada");
  if(!deliveryDeliveredSeen||deliveryDeliveredUserId!==S.me.id){
    deliveryDeliveredUserId=S.me.id;
    deliveryDeliveredSeen=new Map(list.map(o=>[o.id,deliveryDeliveredSnapshot(o)]));
    return;
  }
  const ids=new Set(list.map(o=>o.id));
  for(const id of [...deliveryDeliveredSeen.keys()])
    if(!ids.has(id))deliveryDeliveredSeen.delete(id);
  for(const o of list){
    const prev=deliveryDeliveredSeen.get(o.id);
    const snap=deliveryDeliveredSnapshot(o);
    deliveryDeliveredSeen.set(o.id,snap);
    if(!prev||prev.status==="entregado"||snap.status!=="entregado")continue;
    if(!(canManage()||o.created_by===S.me.id))continue;
    const actor=o.delivery_delivered_by||null;
    if(actor&&actor===S.me.id)continue;
    if(!actor&&o.delivery_assigned_to===S.me.id&&o.charged_by===S.me.id)continue;
    const who=o.delivery_delivered_by_name||o.delivery_assigned_name||"El repartidor";
    let body;
    if(prev.remaining>0.001&&snap.remaining<=0.001&&snap.method==="efectivo")
      body=`${who} confirmó la entrega y cobró ${money(prev.remaining)} en efectivo.`;
    else if(snap.remaining<=0.001)
      body=`${who} confirmó la entrega. Pedido pagado${snap.method==="transferencia"?" por transferencia":""}.`;
    else if(snap.method==="transferencia")
      body=`${who} confirmó la entrega. Transferencia indicada; saldo de ${money(snap.remaining)} por registrar en caja.`;
    else
      body=`${who} confirmó la entrega. Saldo pendiente: ${money(snap.remaining)}.`;
    enqueueCreatorPopup({kind:"delivered",folio:o.folio,
      title:`✅ Pedido ${o.folio} entregado correctamente`,body,
      view:canDeliver()?"reparto":canManage()?"historial":"activa"});
  }
}
async function requestNotifPermission(){
  unlockNotifAudio();
  if(!notifSupported()){
    toast("Este navegador no soporta notificaciones. En iPhone/iPad solo funcionan si agregas la página a la pantalla de inicio (iOS 16.4+).");
    return "unsupported";
  }
  let perm=Notification.permission;
  if(perm==="default"){ try{ perm=await Notification.requestPermission(); }catch(e){} }
  if(perm==="granted"){
    await registerServiceWorker();
    saveNotifPrefs({muted:false});
    toast("🔔 Notificaciones activadas en este equipo.");
  }else if(perm==="denied"){
    toast("Notificaciones bloqueadas: actívalas en los ajustes del navegador para este sitio.");
  }
  return perm;
}
function maybeShowNotifBanner(){
  /* Aviso para pedir el permiso: el navegador exige un toque del usuario,
     no se puede pedir solo al abrir la página. */
  if(!S||!canManage()||notifPermission()!=="default"||notifPrefs().muted)return;
  if(sessionStorage.getItem("crepi_notif_banner_dismissed"))return;
  const app=$("#app"); if(!app||$("#notifBanner"))return;
  const div=document.createElement("div");
  div.className="card notif-banner"; div.id="notifBanner";
  div.innerHTML=`<strong>🔔 Avisos de pedido nuevo</strong>
    <p class="muted">Tres pitidos y voz firme al llegar un pedido, con recordatorio cada 3 minutos hasta aceptarlo.</p>
    <div class="row">
      <button class="btn primary" id="notifBannerEnable">Activar notificaciones</button>
      <button class="btn ghost" id="notifBannerLater">Ahora no</button>
    </div>`;
  app.prepend(div);
  $("#notifBannerEnable").onclick=async()=>{ await requestNotifPermission(); render(); };
  $("#notifBannerLater").onclick=()=>{
    sessionStorage.setItem("crepi_notif_banner_dismissed","1"); div.remove();
  };
}
function notifStatusText(){
  const prefs=notifPrefs(), perm=notifPermission();
  if(prefs.muted)return "🔇 Avisos silenciados en este equipo: no habrá pitidos, voz ni vibración de pedidos nuevos ni de preparación.";
  if(perm==="granted")return "✅ Notificaciones activadas en este equipo: tres pitidos y voz al llegar el pedido (dos veces), recordatorio con voz cada 3 minutos hasta que alguien lo acepte, y aviso con voz cuando un pedido en preparación esté por vencer (4 minutos) o retrasado (4 minutos después del 0).";
  if(perm==="denied")return "⚠️ El navegador tiene bloqueadas las notificaciones para este sitio. Actívalas en los ajustes del navegador (candado junto a la dirección) y vuelve a intentarlo; mientras tanto solo habrá aviso en pantalla con pitidos, voz y vibración si la página está abierta.";
  if(perm==="unsupported")return "⚠️ Este navegador no soporta notificaciones. En iPhone/iPad solo funcionan agregando la página a la pantalla de inicio (iOS 16.4+); en Android/PC usa Chrome o Edge. El aviso en pantalla con pitidos, voz y vibración sigue funcionando con la página abierta.";
  return "Aún no se ha dado permiso en este equipo. Toca “Activar notificaciones” y acepta el permiso que pide el navegador.";
}
function notifCardHtml(){
  const prefs=notifPrefs();
  return `<div class="card" id="notifCard">
    <h3>🔔 Notificaciones de pedido nuevo y preparación</h3>
    <p class="muted" id="notifStatus" role="status">${esc(notifStatusText())}</p>
    <div class="row">
      <button class="btn primary" id="notifEnable">Activar notificaciones</button>
      <button class="btn" id="notifTest">Probar aviso</button>
      <button class="btn" id="notifTestSoon">Probar “por vencer”</button>
      <button class="btn" id="notifTestLate">Probar “retrasado”</button>
      <button class="btn ${prefs.muted?"green":"danger"}" id="notifMute">${prefs.muted?"Reactivar avisos":"Silenciar avisos"}</button>
    </div>
    <div class="grid2">
      <label class="notif-check"><input type="checkbox" id="notifSound" ${prefs.sound?"checked":""}> Pitidos y voz de los avisos (pedido nuevo y preparación)</label>
      <label class="notif-check"><input type="checkbox" id="notifVibrate" ${prefs.vibrate?"checked":""}> Vibración (si el equipo lo permite)</label>
    </div>
    <p class="muted">El aviso llega a los equipos de súper administrador, administrador y gerencia en cuanto la comanda entra a <strong>Pedidos en espera</strong>: <strong>tres pitidos</strong> y la voz firme <strong>“Atención. Pedido nuevo recibido. Revísalo y acéptalo ahora.”</strong>, repetido <strong>dos veces</strong>. Si nadie acepta, <strong>cada 3 minutos, sin límite de repeticiones</strong>, suenan tres pitidos y la voz firme <strong>“Atención. Tienes un pedido sin aceptar. Revísalo ahora y ajusta el tiempo de preparación.”</strong>, hasta que alguien acepte el pedido. En <strong>En preparación</strong>, cuando queden <strong>4 minutos</strong> del temporizador suenan tres pitidos y la voz firme <strong>“Atención. El pedido X está por vencer. Prepáralo de inmediato.”</strong>; si el temporizador llegó a <strong>0</strong> y pasaron <strong>4 minutos más</strong>, tres pitidos y la voz firme <strong>“Atención. El pedido X está retrasado. Prepáralo ahora. Avisa al cliente del retraso.”</strong> (X es el folio). Cada aviso de preparación suena una vez por vencimiento; si se agregan minutos, vuelve a avisar al acercarse el nuevo vencimiento. Todos los avisos usan la misma voz masculina firme y clara en español (es-MX preferida, la más natural y grave del equipo), con órdenes cortas y el mismo tono y velocidad. Permiso, silencio, pitidos/voz y vibración se guardan solo en este navegador/dispositivo: cada equipo de cocina debe activarlos una vez y tocar la página al menos una vez para que el navegador deje sonar la voz. Deja la página abierta (puede estar en segundo plano); si se cierra la app o el navegador, no hay aviso hasta volver a abrirla.</p>
  </div>`;
}
function bindNotifCard(){
  const enable=$("#notifEnable");
  if(enable)enable.onclick=async()=>{ await requestNotifPermission(); render(); };
  const test=$("#notifTest");
  if(test)test.onclick=async()=>{
    if(notifPrefs().muted){ toast("Los avisos están silenciados en este equipo."); return; }
    if(notifPermission()==="default")await requestNotifPermission();
    playNotifVoiceAlert(false); vibrateNotif();
    const sent=await showSystemNotification("🔔 Prueba de aviso",NOTIF_NEW_PHRASE);
    toast(sent?"Aviso de prueba enviado: tres pitidos y voz, dos veces.":"Aviso de prueba: tres pitidos y voz en pantalla (sin permiso de notificación del sistema).");
    if(view==="config")render();
  };
  const testPrep=(late)=>{
    if(notifPrefs().muted){ toast("Los avisos están silenciados en este equipo."); return; }
    if(!notifPrefs().sound){ toast("Los pitidos y la voz están apagados en este equipo."); return; }
    playVoiceAlertPhrase(late?prepLatePhrase({folio:1}):prepSoonPhrase({folio:1}),1); vibrateNotif();
    toast(late?"Prueba: tres pitidos y voz de pedido retrasado (folio 1 de ejemplo).":"Prueba: tres pitidos y voz de pedido por vencer (folio 1 de ejemplo).");
  };
  const testSoon=$("#notifTestSoon"); if(testSoon)testSoon.onclick=()=>testPrep(false);
  const testLate=$("#notifTestLate"); if(testLate)testLate.onclick=()=>testPrep(true);
  const mute=$("#notifMute");
  if(mute)mute.onclick=()=>{
    const muted=!notifPrefs().muted;
    saveNotifPrefs({muted});
    if(muted)stopNotifVoiceAlert();
    toast(muted?"🔇 Avisos de pedido silenciados en este equipo.":"🔔 Avisos de pedido reactivados en este equipo.");
    render();
  };
  const sound=$("#notifSound");
  if(sound)sound.onchange=()=>{ saveNotifPrefs({sound:sound.checked}); if(sound.checked)playNotifVoiceAlert(false); else stopNotifVoiceAlert(); };
  const vibrate=$("#notifVibrate");
  if(vibrate)vibrate.onchange=()=>{ saveNotifPrefs({vibrate:vibrate.checked}); if(vibrate.checked)vibrateNotif(); };
}

/* El unicornio corre mientras la comanda se envía. Solo se espera el
   resto de su recorrido breve si la respuesta llega casi al instante;
   si cocina/servidor tarda más, no se agrega ninguna espera extra. */
function playChime(notes){ const prefs=notifPrefs(); if(prefs.muted||!prefs.sound)return; unlockNotifAudio(); if(!notifAudio)return; try{ const t0=notifAudio.currentTime+0.02; notes.forEach((f,i)=>{ const o=notifAudio.createOscillator(),g=notifAudio.createGain(); o.type="sine"; o.frequency.value=f; g.gain.setValueAtTime(0.0001,t0+i*0.13); g.gain.exponentialRampToValueAtTime(0.16,t0+i*0.13+0.02); g.gain.exponentialRampToValueAtTime(0.0001,t0+i*0.13+0.22); o.connect(g).connect(notifAudio.destination); o.start(t0+i*0.13); o.stop(t0+i*0.13+0.25); }); }catch(e){} }
function showUnicornRun(){ playChime([659,784,988]);
  const el=$("#unicornRun"); if(!el)return;
  unicornRunStartedAt=performance.now();
  el.classList.remove("hidden");
  /* Reinicia la animación aunque se envíen comandas seguidas. */
  const runner=el.querySelector(".unicorn-runner");
  if(runner){ runner.style.animation="none"; void runner.offsetWidth; runner.style.animation=""; }
}
function hideUnicornRun(){ $("#unicornRun")?.classList.add("hidden"); }
async function finishUnicornRun(){
  const reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const minimum=reduced?250:1150;
  const remaining=minimum-(performance.now()-unicornRunStartedAt);
  if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));
  hideUnicornRun();
}
/* El unicornio cuenta dinero mientras se procesa el cobro. Igual que al
   enviar a cocina, solo completa su recorrido breve si la respuesta es
   casi instantánea; si el servidor tarda, no agrega espera extra. */
function showUnicornMoney(){ playChime([988,1175,1568]);
  const el=$("#unicornMoney"); if(!el)return;
  unicornMoneyStartedAt=performance.now();
  el.classList.remove("hidden");
  const scene=el.querySelector(".unicorn-money-scene");
  if(scene){ scene.style.animation="none"; void scene.offsetWidth; scene.style.animation=""; }
}
function hideUnicornMoney(){ $("#unicornMoney")?.classList.add("hidden"); }
async function finishUnicornMoney(){
  const reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const minimum=reduced?250:1150;
  const remaining=minimum-(performance.now()-unicornMoneyStartedAt);
  if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));
  hideUnicornMoney();
}
/* ---------------- Bienvenida tras PIN + apertura de caja ----------------
   Al ingresar con PIN sale la unicornio animada con “¡Bienvenid@, nombre!”.
   Servicio pasa directo a Venta. Administrador, súper administrador y
   gerencia: solo en la primera sesión del día se pregunta con cuánto se
   inicia la caja; sin abrirla no se puede continuar operaciones. Si
   alguien de esos roles ya la abrió ese día (queda guardado en el
   servidor, una apertura por día), los demás entran directo a
   En preparación sin ver esa pantalla. */
function businessToday(){
  /* Fecha del negocio en America/Mexico_City, igual que en el servidor. */
  try{ return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Mexico_City",
    year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()); }
  catch(e){ const d=new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
}
function cashOpeningToday(){
  const co=S?.cash_opening;
  return co&&co.business_date===businessToday()?co:null;
}
function needsCashOpening(){ return !!S&&canManage()&&!cashOpeningToday(); }
function showWelcome(){
  return new Promise(resolve=>{
    const el=$("#unicornWelcome"); if(!el){resolve();return;}
    $("#welcomeName").textContent=S?.me?.name||"";
    const art=$("#welcomeArt");
    if(art&&S?.me?.avatar){ art.innerHTML=avatarSvg(S.me.avatar,"avatar-svg avatar-welcome"); }
    else if(art&&!art.firstChild){
      const svg=$("#unicornRun .unicorn-svg");
      if(svg){
        const clone=svg.cloneNode(true);
        /* Los gradientes del clon necesitan id propio: si repiten el del
           SVG original (oculto), el navegador resuelve url(#...) contra
           ese y la crin/cola no se pintan. */
        clone.querySelectorAll("[id]").forEach(node=>{
          const oldId=node.id, newId=oldId+"-welcome";
          node.id=newId;
          clone.querySelectorAll(`[fill="url(#${oldId})"]`)
            .forEach(ref=>ref.setAttribute("fill",`url(#${newId})`));
        });
        art.appendChild(clone);
      }
    }
    el.classList.remove("hidden"); playChime([784,988,1175]);
    const reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let done=false;
    const finish=()=>{ if(done)return; done=true; clearTimeout(timer);
      el.classList.add("hidden"); el.onclick=null; resolve(); };
    const timer=setTimeout(finish,reduced?700:2400);
    el.onclick=finish;
  });
}
function renderCashGate(){
  /* Si ya está en pantalla, no se re-renderiza en cada sincronización
     para no borrar el monto que se está tecleando. */
  $("#tabs").classList.add("hidden"); $("#menuBtn").classList.add("hidden");
  if(document.body.dataset.view==="caja"&&$("#cashOpenAmount"))return;
  document.body.dataset.view="caja";
  $("#app").innerHTML=`<div class="card cash-gate">
    <div class="cash-gate-icon" aria-hidden="true">🦄💵</div>
    <h2>Apertura de caja</h2>
    <p class="muted">Es la primera sesión del día. ¿Con cuánto se inicia la caja?
    Sin abrir caja no se puede continuar operaciones.</p>
    <label>¿Con cuánto se inicia la caja? ($)</label>
    <input id="cashOpenAmount" type="number" min="0" step="0.01" inputmode="decimal"
      placeholder="0.00" value="${esc(cashOpenDraft)}">
    <div class="cash-suggestions">
      ${[0,200,500,1000].map(n=>`<button type="button" class="btn cash-chip" data-cash-open-chip="${n}">${n===0?"$0":money(n)}</button>`).join("")}
    </div>
    <button class="btn green block" id="cashOpenGo">Abrir caja y continuar</button>
    <button class="btn ghost block" id="cashOpenLogout">Cerrar sesión</button>
    <p class="muted small">La apertura queda registrada con tu nombre y la hora.
    Si otro administrador o gerencia ya abrió hoy, esta pantalla no aparece.</p>
  </div>`;
  const input=$("#cashOpenAmount");
  input.oninput=()=>{ cashOpenDraft=input.value; };
  document.querySelectorAll("[data-cash-open-chip]").forEach(b=>b.onclick=()=>{
    cashOpenDraft=b.dataset.cashOpenChip; input.value=cashOpenDraft; input.focus(); });
  $("#cashOpenLogout").onclick=()=>$("#logoutBtn").click();
  $("#cashOpenGo").onclick=async()=>{
    const raw=input.value.trim();
    if(raw===""||Number.isNaN(Number(raw))||Number(raw)<0){
      toast("Escribe con cuánto se inicia la caja (puede ser $0).");
      input.setAttribute("aria-invalid","true"); input.focus(); return;
    }
    const btn=$("#cashOpenGo"); btn.disabled=true; btn.textContent="Abriendo caja…";
    view="preparacion"; window.scrollTo(0,0);
    try{ await act("cash_open",{amount:Number(raw)}); cashOpenDraft=""; }
    catch(e){ btn.disabled=false; btn.textContent="Abrir caja y continuar"; }
  };
  input.focus();
}
function paymentMethodLabel(method){
  return {efectivo:"Efectivo",tarjeta:"Tarjeta",transferencia:"Transferencia"}[method]||method;
}
/* ---------------- Cobro dividido / pagos parciales ----------------
   Una comanda puede recibir varias partes (entre personas o por
   artículo). Solo pasa a pagada cuando la suma de pagos completa el
   total; antes queda en Cobrar con su saldo visible. */
const roundMoney=n=>Math.round((Number(n)||0)*100)/100;
function orderPaidTotal(o){ return roundMoney((o?.payments||[]).reduce((a,p)=>a+Number(p.amount||0),0)); }
function orderRemaining(o){ return Math.max(roundMoney(Number(o?.total||0)-orderPaidTotal(o)),0); }
function orderItemsSubtotal(o){ return roundMoney((o?.items||[]).reduce((a,i)=>a+Number(i.unit_price||0)*Number(i.qty||0),0)); }
function paidItemQty(o,itemId){
  return (o?.payments||[]).reduce((a,p)=>a+(p.items||[])
    .filter(x=>String(x.item_id)===String(itemId))
    .reduce((b,x)=>b+Number(x.qty||0),0),0);
}
function itemRemainingQty(o,item){ return Math.max(Number(item?.qty||0)-paidItemQty(o,item?.id),0); }
function splitItemAmount(o,allocations,remainingBefore=orderRemaining(o),alreadyAllocated=null){
  const subtotal=orderItemsSubtotal(o);
  if(!(subtotal>0))throw new Error("Esta comanda no tiene artículos para dividir por artículo.");
  const selected=(allocations||[]).reduce((a,sel)=>{
    const item=(o.items||[]).find(i=>String(i.id)===String(sel.item_id));
    return a+(item?Number(item.unit_price||0)*Number(sel.qty||0):0);
  },0);
  const allocated=alreadyAllocated||Object.fromEntries((o.items||[]).map(i=>[i.id,paidItemQty(o,i.id)]));
  const completes=(o.items||[]).every(item=>{
    const add=(allocations||[]).filter(x=>String(x.item_id)===String(item.id))
      .reduce((a,x)=>a+Number(x.qty||0),0);
    return Number(allocated[item.id]||0)+add>=Number(item.qty||0);
  });
  if(completes)return roundMoney(remainingBefore);
  return Math.min(roundMoney(remainingBefore),
    Math.max(0.01,roundMoney(selected*Number(o.total||0)/subtotal)));
}
function paymentLabel(p){
  const who=p?.payer_label?String(p.payer_label).trim():"";
  return (who?who+" · ":"")+paymentMethodLabel(p?.method);
}

/* ---------------- Terminal Mercado Pago Point ----------------
   Point Smart 2 amarilla con pantalla, en modo PDV. El botón manda el
   saldo exacto a la terminal por la Edge Function de Supabase
   (mercado-pago-point); el Access Token vive solo en secretos de
   Supabase, nunca en esta página. La comanda se marca pagada solo
   cuando Mercado Pago confirma status=processed (webhook firmado o
   revisión de estado). Sin internet no se puede cobrar con terminal. */
const TERMINAL_ACTIVE=["preparando","creada","en_terminal","requiere_revision"];
function terminalAttemptFor(orderId){
  return (S?.terminal_payments||[]).find(tp=>tp.order_id===orderId&&TERMINAL_ACTIVE.includes(tp.status))||null;
}
function mpConfigured(){ return !!(S?.settings?.mp_point_enabled&&String(S?.settings?.mp_terminal_id||"").trim()); }
async function mpFunction(actionPos,payload={}){
  if(DEMO)throw new Error("En modo demo la terminal se simula en pantalla.");
  if(!navigator.onLine||offlineMode)throw new Error("Sin internet no se puede cobrar con terminal. Revisa la conexión e inténtalo de nuevo.");
  const r=await fetch(CFG.SUPABASE_URL.replace(/\/$/,"")+"/functions/v1/mercado-pago-point",{
    method:"POST",
    headers:{apikey:CFG.SUPABASE_ANON_KEY,Authorization:"Bearer "+CFG.SUPABASE_ANON_KEY,
      "Content-Type":"application/json","x-pos-token":token},
    body:JSON.stringify({action_pos:actionPos,...payload})});
  const data=await r.json().catch(()=>null);
  if(!r.ok)throw new Error((data&&(data.error||data.message))||"No se pudo conectar con la terminal Mercado Pago Point.");
  return data;
}
let terminalPollTimer=null;
function stopTerminalPoll(){ if(terminalPollTimer){clearInterval(terminalPollTimer);terminalPollTimer=null;} }
function terminalStatusText(status){
  return {preparando:"Preparando el cobro…",creada:"Monto enviado a la terminal…",
    en_terminal:"La terminal ya tiene el monto. Pide al cliente que pague en la Point Smart 2.",
    requiere_revision:"Mercado Pago pide revisar la terminal para confirmar el estado final.",
    procesada:"Pago confirmado.",fallida:"El pago fue rechazado o falló en la terminal.",
    cancelada:"Cobro cancelado en la terminal.",expirada:"El cobro expiró en la terminal.",
    reembolsada:"Este pago fue reembolsado."}[status]||"Esperando confirmación de la terminal…";
}
async function finishTerminalPaid(order,amount){
  stopTerminalPoll();
  showUnicornMoney();
  await refresh(true);
  await finishUnicornMoney();
  chargeOpen=null; view="historial"; window.scrollTo(0,0); render();
  showChargeSuccess({folio:order.folio,total:amount,completed:true,remaining:0,
    payments:[{method:"tarjeta",amount,payer_label:"Mercado Pago Point"}]});
}
function showTerminalWaiting(order,attempt){
  stopTerminalPoll();
  const amount=roundMoney(attempt.amount??orderRemaining(order));
  $("#modalCard").innerHTML=`<div class="charge-success" role="status" aria-live="polite">
    <div class="charge-success-icon" aria-hidden="true">💳</div>
    <h3>Esperando pago en terminal</h3>
    <div class="charge-success-amount">${money(amount)}</div>
    <p class="charge-success-folio">Folio #${esc(order.folio)}</p>
    <p class="muted" id="terminalWaitStatus">${esc(terminalStatusText(attempt.status))}</p>
    <p class="muted">${DEMO?"Modo demo: simula la respuesta de la Point Smart 2. Sin token real no se cobra nada."
      :"Pide al cliente que pague en la Point Smart 2 amarilla. Al confirmarse, la comanda se marca pagada sola."}</p>
    ${DEMO?`<button class="btn green block" id="terminalDemoOk">Simular pago aprobado (solo demo)</button>
    <button class="btn block" id="terminalDemoFail">Simular pago rechazado (solo demo)</button>`
    :`<button class="btn primary block" id="terminalCheck">Ya pagó · revisar estado</button>
    <button class="btn block" id="terminalCancel">Cancelar cobro en terminal</button>`}
    <button class="btn ghost block" id="terminalClose">Cerrar · sigue esperando</button>
  </div>`;
  $("#modal").classList.remove("hidden");
  const statusEl=$("#terminalWaitStatus");
  const setStatus=t=>{ if(statusEl&&document.body.contains(statusEl))statusEl.textContent=t; };
  $("#terminalClose").onclick=()=>{ stopTerminalPoll(); $("#modal").classList.add("hidden"); render(); };
  if(DEMO){
    $("#terminalDemoOk").onclick=async()=>{
      try{
        await act("terminal_demo_paid",{order_id:order.id,amount},{quietMessage:true});
        await finishTerminalPaid(order,amount);
      }catch(e){ setStatus(e.message); }
    };
    $("#terminalDemoFail").onclick=()=>{ stopTerminalPoll();
      setStatus(terminalStatusText("fallida")+" Puedes intentarlo de nuevo o cobrar por otro medio.");
      const ok=$("#terminalDemoOk"); if(ok)ok.remove();
      const fail=$("#terminalDemoFail"); if(fail)fail.remove(); };
    return;
  }
  const check=async(manual)=>{
    try{
      const r=await mpFunction("status",{attempt_id:attempt.attempt_id||attempt.id});
      if(r.status==="procesada"||r.completed){ await finishTerminalPaid(order,amount); return true; }
      setStatus(terminalStatusText(r.status));
      if(!r.waiting){ stopTerminalPoll(); await refresh(true); render(); return true; }
      return false;
    }catch(e){
      if(manual)toast(e.message);
      setStatus("Esperando confirmación… "+e.message);
      return false;
    }
  };
  $("#terminalCheck").onclick=()=>check(true);
  $("#terminalCancel").onclick=async()=>{
    const btn=$("#terminalCancel"); btn.disabled=true; btn.textContent="Cancelando…";
    try{
      const r=await mpFunction("cancel",{attempt_id:attempt.attempt_id||attempt.id});
      if(r.status==="procesada"||r.completed){ await finishTerminalPaid(order,amount); return; }
      stopTerminalPoll(); setStatus(terminalStatusText(r.status));
      await refresh(true); render();
    }catch(e){ btn.disabled=false; btn.textContent="Cancelar cobro en terminal"; toast(e.message); }
  };
  /* Respaldo del webhook: mientras la ventana está abierta se revisa
     el estado cada 4 segundos; el webhook también marca pagada sola
     aunque se cierre esta ventana. */
  terminalPollTimer=setInterval(()=>check(false),4000);
}
async function chargeWithTerminal(order,button){
  if(chargeInProgress||!order)return;
  const remaining=orderRemaining(order);
  if(!(remaining>0)){toast("Esta comanda ya está pagada por completo.");return;}
  if(DEMO){ showTerminalWaiting(order,{amount:remaining,status:"en_terminal"}); return; }
  if(!mpConfigured()){
    toast("La terminal Mercado Pago Point no está configurada. Actívala en Configuración.");
    return;
  }
  chargeInProgress=true;
  const original=button?.textContent||"";
  if(button){button.disabled=true;button.textContent="Enviando a la terminal…";}
  try{
    const r=await mpFunction("create",{order_id:order.id});
    if(r.status==="procesada"||r.completed){ await finishTerminalPaid(order,roundMoney(r.amount||remaining)); return; }
    await refresh(true);
    showTerminalWaiting(order,r);
    if(r.message)toast(r.message);
  }catch(e){
    toast(e.message);
    if(button&&document.body.contains(button)){button.disabled=false;button.textContent=original;}
  }finally{ chargeInProgress=false; }
}
function applyChargeToOrder(o,p,actor={}){
  if(!o||["pagada","cancelada"].includes(o.status))
    throw new Error("Comanda no disponible para cobrar.");
  o.payments=o.payments||[];
  if(o.is_staff_consumption){
    if(Number(o.total||0)!==0)throw new Error("El consumo del equipo debe cobrarse en $0.");
    o.status="pagada"; o.paid_at=new Date().toISOString();
    o.charged_by=actor.id||o.charged_by||null; o.charged_by_name=actor.name||o.charged_by_name||"";
    return {ok:true,paid_total:0,remaining:0,completed:true,folio:o.folio};
  }
  const remainingBefore=orderRemaining(o);
  if(!(remainingBefore>0)){
    if(orderPaidTotal(o)>0)throw new Error("Esta comanda ya está pagada por completo.");
    o.status="pagada"; o.paid_at=new Date().toISOString();
    o.charged_by=actor.id||o.charged_by||null; o.charged_by_name=actor.name||o.charged_by_name||"";
    return {ok:true,folio:o.folio,paid_total:0,remaining:0,completed:true,message:"Cobro completado."};
  }
  const rawPayments=(p.payments||[]).filter(x=>Number(x.amount)>0);
  if(!rawPayments.length)throw new Error("Escribe un monto mayor a $0 para cobrar.");
  const mode=p.split_mode||rawPayments.find(x=>x.split_mode)?.split_mode||null;
  if(mode&&!["personas","articulos"].includes(mode))
    throw new Error("Elige dividir entre personas o por artículo.");
  if(o.split_mode&&mode&&o.split_mode!==mode)
    throw new Error("Esta comanda ya empezó a dividirse "+(o.split_mode==="personas"?"entre personas":"por artículo")+"; continúa con esa opción para no cobrar de más.");
  const people=mode==="personas"?Number(p.split_people||o.split_people||0):null;
  if(mode==="personas"){
    if(!Number.isInteger(people)||people<2||people>20)
      throw new Error("Elige entre cuántas personas se divide (2 a 20).");
    if(o.split_people&&Number(o.split_people)!==people)
      throw new Error("La división ya empezó entre "+o.split_people+" personas; no se puede cambiar el número.");
  }
  const payments=rawPayments.map(x=>({...x,amount:roundMoney(x.amount),
    split_mode:mode||x.split_mode||null,
    payer_label:String(x.payer_label||"").trim(),
    split_index:x.split_index?Number(x.split_index):null,
    items:Array.isArray(x.items)?x.items.map(i=>({item_id:i.item_id,qty:Number(i.qty||0)})):[]}));
  for(const pay of payments){
    if(!["efectivo","tarjeta","transferencia"].includes(pay.method))
      throw new Error("Método de pago no válido.");
    if(!(pay.amount>0))throw new Error("Cada parte debe ser mayor a $0.");
  }
  const sum=roundMoney(payments.reduce((a,x)=>a+x.amount,0));
  if(sum>remainingBefore+0.001)
    throw new Error("No se puede cobrar de más: faltan "+money(remainingBefore)+" y esta parte suma "+money(sum)+".");
  if(sum<remainingBefore-0.001&&!mode)
    throw new Error("Los pagos deben sumar el saldo restante ("+money(remainingBefore)+") o usa Dividir pago para cobrar por partes.");
  if(mode==="personas"){
    const used=new Set(o.payments.map(x=>Number(x.split_index||0)).filter(Boolean));
    for(const pay of payments){
      if(!pay.split_index&&used.size>=people&&Math.abs(pay.amount-remainingBefore)<=0.001){
        pay.payer_label=pay.payer_label||"Saldo restante"; pay.items=[]; continue;
      }
      if(!Number.isInteger(pay.split_index)||pay.split_index<1||pay.split_index>people)
        throw new Error("Elige qué persona está pagando.");
      if(used.has(pay.split_index))
        throw new Error("La Persona "+pay.split_index+" ya pagó su parte.");
      used.add(pay.split_index);
      pay.payer_label=pay.payer_label||("Persona "+pay.split_index);
      pay.items=[];
    }
  }
  if(mode==="articulos"){
    const allocated=Object.fromEntries((o.items||[]).map(i=>[i.id,paidItemQty(o,i.id)]));
    let remaining=remainingBefore;
    for(const pay of payments){
      if(!pay.items.length){
        const allAllocated=(o.items||[]).every(i=>Number(allocated[i.id]||0)>=Number(i.qty||0));
        if(allAllocated&&Math.abs(pay.amount-remaining)<=0.001){
          pay.payer_label=pay.payer_label||"Saldo restante"; remaining=0; continue;
        }
        throw new Error("Marca al menos un artículo para cobrar esta parte.");
      }
      const grouped={};
      for(const sel of pay.items){
        const item=(o.items||[]).find(i=>String(i.id)===String(sel.item_id));
        if(!item)throw new Error("Un artículo marcado ya no está en la comanda.");
        if(!Number.isInteger(sel.qty)||sel.qty<1)
          throw new Error("La cantidad por artículo debe ser un número entero mayor a 0.");
        grouped[item.id]=(grouped[item.id]||0)+sel.qty;
        if(Number(allocated[item.id]||0)+grouped[item.id]>Number(item.qty||0))
          throw new Error("“"+item.product_name+"” ya se cobró por completo; no se puede cobrar otra vez.");
      }
      pay.items=Object.entries(grouped).map(([item_id,qty])=>({item_id,qty}));
      const expected=splitItemAmount(o,pay.items,remaining,allocated);
      if(Math.abs(pay.amount-expected)>0.01)
        throw new Error("Esta parte por artículos debe ser "+money(expected)+". Actualiza la selección e inténtalo de nuevo.");
      for(const sel of pay.items)allocated[sel.item_id]=Number(allocated[sel.item_id]||0)+sel.qty;
      remaining=roundMoney(remaining-pay.amount);
    }
  }
  const now=new Date().toISOString();
  for(const pay of payments)o.payments.push({id:crypto.randomUUID(),...pay,
    created_by:actor.id||null,created_at:now});
  if(mode)o.split_mode=mode;
  if(mode==="personas")o.split_people=people;
  const paidTotal=orderPaidTotal(o), remaining=orderRemaining(o), completed=remaining<=0.001;
  if(completed){
    o.status="pagada"; o.paid_at=now;
    o.charged_by=actor.id||o.charged_by||null; o.charged_by_name=actor.name||o.charged_by_name||"";
  }
  return {ok:true,folio:o.folio,paid_total:paidTotal,remaining,completed,
    message:completed?"Cobro completado.":"Pago registrado. Faltan "+money(remaining)+"."};
}
function showChargeSuccess({folio,total,payments=[],change=0,isStaffConsumption=false,remaining=0,completed=true,orderId=null}){
  clearTimeout(confirmationTimer);
  const paymentRows=(payments||[]).filter(p=>Number(p.amount)>0).map(p=>
    `<div><span>${esc(paymentLabel(p))}</span><strong>${money(p.amount)}</strong></div>`).join("");
  $("#modalCard").innerHTML=`<div class="charge-success" role="status" aria-live="polite">
    <div class="charge-success-icon" aria-hidden="true">✅</div>
    <h3>${completed?"Cobro exitoso":"Pago registrado"}</h3>
    <div class="charge-success-amount">${money(total)}</div>
    ${folio!==null&&folio!==undefined&&folio!==""?`<p class="charge-success-folio">Folio #${esc(folio)}</p>`:""}
    ${isStaffConsumption?'<p class="muted">Consumo del equipo, sin cobro.</p>':""}
    ${paymentRows?`<div class="charge-success-payments">${paymentRows}</div>`:""}
    ${Number(change)>0?`<p class="charge-success-change">Cambio: ${money(change)}</p>`:""}
    ${!completed?`<p class="charge-success-remaining">Faltan por cobrar: <strong>${money(remaining)}</strong></p>
    <button class="btn green block" id="chargeSuccessContinue">Seguir dividiendo</button>`:""}
    <button class="btn ${completed?"green":"ghost"} block" id="chargeSuccessOk">Entendido</button>
  </div>`;
  $("#modal").classList.remove("hidden");
  const ok=$("#chargeSuccessOk");
  ok.onclick=()=>$("#modal").classList.add("hidden");
  const cont=$("#chargeSuccessContinue");
  if(cont)cont.onclick=()=>splitPaymentModal(orderId);
  (cont||ok).focus();
}
function estimatedMinutes(queueAhead,baseMinutes){
  const ahead=Math.max(0,Number(queueAhead)||0);
  const base=Math.max(1,Number(baseMinutes)||18);
  const extra=ahead===0?0:ahead===1?2:5+3*Math.floor((ahead-2)/2);
  return base+extra;
}
function activeQueueAhead(orders,excludeId){
  return (orders||[]).filter(o=>o.id!==excludeId&&["espera","aceptado","preparacion"].includes(o.status)).length;
}
function orderEstimate(o){
  return Number(o?.estimated_minutes||o?.prep_minutes||S?.settings?.prep_minutes||18);
}
function orderTypeOf(o){ return ["para_llevar","a_domicilio"].includes(o?.order_type)?o.order_type:"comer_aqui"; }
function orderTypeLabel(t){ return t==="para_llevar"?"PARA LLEVAR":t==="a_domicilio"?"A DOMICILIO":"COMER AQUÍ"; }
function orderTypeClass(t){ return t==="para_llevar"?"takeaway":t==="a_domicilio"?"delivery":"dinein"; }
function orderTypeIcon(t){ return t==="para_llevar"?"🥡":t==="a_domicilio"?"🛵":"🍽️"; }
function deliveryOf(o){ return {name:o?.delivery_name||"",phone:o?.delivery_phone||"",address:o?.delivery_address||"",references:o?.delivery_references||"",
  mapsUrl:o?.delivery_maps_url||"",lat:o?.delivery_lat??null,lng:o?.delivery_lng??null,
  locationConfirmed:!!o?.delivery_location_confirmed,coordsSource:"",geocodedFor:""}; }
/* Enlace de Google Maps que manda el cliente: se valida el dominio, se
   extraen las coordenadas cuando el enlace las trae visibles y ese pin
   exacto manda sobre la dirección escrita en Reparto/ruta. Los enlaces
   cortos (maps.app.goo.gl) no traen coordenadas legibles: se guardan y
   se abren tal cual en “Ver ubicación”. */
function normalizeMapsUrl(raw){
  let value=String(raw||"").trim();
  if(!value)return "";
  if(!/^https?:\/\//i.test(value))value="https://"+value;
  let url;
  try{ url=new URL(value); }catch{ return null; }
  const host=url.hostname.toLowerCase();
  const isGoogle=/^(www\.|maps\.)?google\.[a-z]{2,}(?:\.[a-z]{2})?$/.test(host);
  const ok=host==="maps.app.goo.gl"||(host==="goo.gl"&&url.pathname.startsWith("/maps"))
    ||(isGoogle&&(host.startsWith("maps.")||url.pathname.startsWith("/maps")));
  return ok?url.href:null;
}
function validCoords(lat,lng){
  lat=Number(lat); lng=Number(lng);
  return Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180&&!(lat===0&&lng===0)
    ?{lat,lng}:null;
}
function parseMapsCoords(raw){
  let text=String(raw||"").trim();
  if(!text)return null;
  try{ text=decodeURIComponent(text); }catch{}
  const patterns=[
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|destination|ll|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/
  ];
  for(const re of patterns){ const m=text.match(re); if(m){ const c=validCoords(m[1],m[2]); if(c)return c; } }
  return null;
}
function deliveryCoords(d){
  return validCoords(d?.lat,d?.lng)||parseMapsCoords(d?.mapsUrl);
}
function deliveryPointStatus(d){
  const c=deliveryCoords(d);
  if(d?.locationConfirmed)return c
    ?`✅ Punto exacto confirmado: ${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}`
    :"✅ Punto confirmado en el mapa con la dirección/enlace enviado.";
  if(c&&d?.coordsSource==="address")return `📍 Dirección ubicada: ${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}. Toca “Establecer en el mapa” para confirmar el pin exacto dentro de la app.`;
  if(c)return `📍 Pin detectado: ${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}. Toca “Establecer en el mapa” para confirmarlo.`;
  if(d?.mapsUrl)return "🔗 Enlace de Maps guardado. Toca “Establecer en el mapa” para confirmar el punto exacto.";
  return "Sin pin exacto todavía: pega el enlace de Maps del cliente o establece el punto en el mapa.";
}
function haversineMeters(lat,lng){
  const c=validCoords(lat,lng); if(!c)return null;
  const rad=d=>d*Math.PI/180, R=6371000;
  const dLat=rad(c.lat-DELIVERY_ZONE.centerLat), dLng=rad(c.lng-DELIVERY_ZONE.centerLng);
  const a=Math.sin(dLat/2)**2+Math.cos(rad(DELIVERY_ZONE.centerLat))*Math.cos(rad(c.lat))*Math.sin(dLng/2)**2;
  return 2*R*Math.asin(Math.min(1,Math.sqrt(a)));
}
/* Cotización de envío con el pin exacto. purchase = subtotal de
   productos (antes de descuento, propina y envío). Sin coordenadas
   devuelve null: el envío queda por calcular y no se suma todavía. */
function deliveryFeeQuote(coords,subtotal,waived=false){
  const c=validCoords(coords?.lat,coords?.lng);
  const purchase=roundMoney(subtotal);
  const distance=c?haversineMeters(c.lat,c.lng):null;
  if(waived)return {distance_m:distance===null?null:Math.round(distance),fee:0,
    inside:distance===null?null:distance<=DELIVERY_ZONE.freeRadiusM+0.01,waived:true,
    purchase,missing_for_free:0,extra_m:distance===null?null:Math.max(0,distance-DELIVERY_ZONE.freeRadiusM),steps:0};
  if(!c||distance===null)return null;
  const inside=distance<=DELIVERY_ZONE.freeRadiusM+0.01; /* tolerancia de 1 cm por redondeo */
  let fee,steps=0;
  if(inside)fee=purchase>=DELIVERY_ZONE.freeMinSubtotal?0:DELIVERY_ZONE.baseFee;
  else{ const extra=distance-DELIVERY_ZONE.freeRadiusM;
    steps=extra<=DELIVERY_ZONE.baseM+0.01?0
      :Math.ceil((extra-DELIVERY_ZONE.baseM-0.01)/DELIVERY_ZONE.stepM);
    fee=DELIVERY_ZONE.baseFee+steps*DELIVERY_ZONE.stepFee; }
  return {distance_m:Math.round(distance),fee,inside,waived:false,purchase,
    missing_for_free:inside?Math.max(0,roundMoney(DELIVERY_ZONE.freeMinSubtotal-purchase)):0,
    extra_m:Math.max(0,distance-DELIVERY_ZONE.freeRadiusM),steps};
}
function orderDeliveryQuote(o,subtotal){
  if(orderTypeOf(o)!=="a_domicilio"||o?.is_staff_consumption)
    return {distance_m:null,fee:0,inside:null,waived:false,
      purchase:roundMoney(subtotal??orderItemsSubtotal(o)),missing_for_free:0,extra_m:null,steps:0};
  const purchase=subtotal!==undefined?subtotal
    :(o.items?.length?orderItemsSubtotal(o):Number(o.delivery_purchase_subtotal||0));
  return deliveryFeeQuote(deliveryCoords(deliveryOf(o)),purchase,!!o.delivery_fee_waived);
}
function deliveryFeeOf(o){ const q=orderDeliveryQuote(o); return q?q.fee:Number(o?.delivery_fee||0); }
function formatDistance(m){
  if(m===null||m===undefined||!Number.isFinite(Number(m)))return "";
  const n=Number(m); return n<1000?Math.round(n)+" m":(n/1000).toFixed(2)+" km";
}
function deliveryFeeQuoteSummary(q){
  if(!q)return `⚠️ Envío por calcular desde ${DELIVERY_ZONE.centerName}: introduce la dirección, el enlace de Maps o el pin en “Establecer en el mapa” y toca “Calcular ruta” para ver el monto; antes de eso el envío no se suma.`;
  const dist=q.distance_m===null?"":formatDistance(q.distance_m)+" de "+DELIVERY_ZONE.centerName;
  if(q.waived)return `🛵 Envío incluido en la comanda original (cuenta dividida)${dist?" · "+dist:""}.`;
  if(q.inside&&q.fee===0)
    return `🛵 Envío GRATIS · ${dist} (zona gratis hasta ${formatDistance(DELIVERY_ZONE.freeRadiusM)}) · compra ${money(q.purchase)} (mínimo ${money(DELIVERY_ZONE.freeMinSubtotal)}).`;
  if(q.inside)
    return `🛵 Envío ${money(q.fee)} · ${dist}, dentro de la zona gratis, pero la compra es ${money(q.purchase)}: faltan ${money(q.missing_for_free)} para envío gratis (compra mínima ${money(DELIVERY_ZONE.freeMinSubtotal)}).`;
  return `🛵 Envío ${money(q.fee)} · ${dist} · ${formatDistance(q.extra_m)} fuera de la zona gratis de ${formatDistance(DELIVERY_ZONE.freeRadiusM)} (primer kilómetro fuera ${money(DELIVERY_ZONE.baseFee)}, +${money(DELIVERY_ZONE.stepFee)} cada kilómetro extra).`;
}
function deliveryFeeSummary(o,subtotal){
  if(orderTypeOf(o)!=="a_domicilio")return "";
  return deliveryFeeQuoteSummary(orderDeliveryQuote(o,subtotal));
}
function applyDeliveryFee(o,subtotal){
  const q=orderDeliveryQuote(o,subtotal);
  o.delivery_distance_m=q?q.distance_m:null;
  o.delivery_fee=q?q.fee:0;
  return o.delivery_fee;
}
/* Compra para el mínimo de envío gratis: productos de la comanda
   (al agregar, los que ya tenía más los nuevos del carrito). */
function cartPurchaseSubtotal(){
  const cartSub=cart.reduce((a,i)=>a+Number(i.price||0)*Number(i.qty||0),0);
  if(cartFor?.orderId){
    const existing=(S?.orders||[]).find(o=>o.id===cartFor.orderId);
    if(existing)return roundMoney(orderItemsSubtotal(existing)+cartSub);
  }
  return roundMoney(cartSub);
}
function deliveryRouteKey(d=cartDelivery,purchase=cartPurchaseSubtotal()){
  const c=deliveryCoords(d);
  return JSON.stringify([deliveryAddressKey(d?.address),String(d?.mapsUrl||"").trim(),
    c?Number(c.lat.toFixed(6)):null,c?Number(c.lng.toFixed(6)):null,roundMoney(purchase)]);
}
function deliveryRouteIsCalculated(){
  return !!deliveryRouteCalculatedFor&&deliveryRouteCalculatedFor===deliveryRouteKey();
}
function initDeliveryRouteFromExisting(existing){
  deliveryRouteCalculatedFor="";
  if(existing&&orderTypeOf(existing)==="a_domicilio"
     &&(existing.delivery_route_calculated||existing.delivery_distance_m!=null||existing.delivery_fee_waived))
    deliveryRouteCalculatedFor=deliveryRouteKey(cartDelivery,cartPurchaseSubtotal());
}
function cartDeliveryQuote(){
  if(cartOrderType!=="a_domicilio")
    return {distance_m:null,fee:0,inside:null,waived:false,purchase:cartPurchaseSubtotal(),
      missing_for_free:0,extra_m:null,steps:0};
  const existing=cartFor?.orderId?(S?.orders||[]).find(o=>o.id===cartFor.orderId):null;
  if(existing?.delivery_fee_waived)
    return deliveryFeeQuote(deliveryCoords(cartDelivery),cartPurchaseSubtotal(),true);
  if(!deliveryRouteIsCalculated())return null;
  return deliveryFeeQuote(deliveryCoords(cartDelivery),cartPurchaseSubtotal(),false);
}
function updateCartFeeDisplay(){
  const feeEl=$("#cDeliveryFeeStatus"), amountEl=$("#cDeliveryFeeAmount");
  const totalEl=$("#cCartTotal"), subEl=$("#cCartSubtotal");
  if(!feeEl&&!amountEl&&!totalEl)return;
  const q=cartDeliveryQuote(), purchase=cartPurchaseSubtotal();
  const calcKey=deliveryAddressKey(cartDelivery.address);
  const calculando=deliveryGeocodeState==="loading"&&deliveryGeocodeFor===calcKey;
  if(feeEl)feeEl.textContent=calculando
    ?`🧭 Calculando ruta desde ${DELIVERY_ZONE.centerName} con la dirección escrita…`
    :!q&&deliveryGeocodeState==="notfound"&&deliveryGeocodeFor===calcKey
    ?`⚠️ No se encontró esa dirección para calcular la ruta desde ${DELIVERY_ZONE.centerName}. Revisa calle, número y colonia, pega el enlace de Maps o pon el pin en “Establecer en el mapa” y toca “Calcular ruta”.`
    :!q&&deliveryGeocodeState==="error"&&deliveryGeocodeFor===calcKey
    ?`⚠️ No se pudo calcular la ruta desde ${DELIVERY_ZONE.centerName} (¿sin internet?). Toca “Calcular ruta” para reintentar, pega el enlace de Maps o pon el pin en el mapa interno.`
    :deliveryFeeQuoteSummary(q);
  if(amountEl)amountEl.textContent=calculando?"calculando…":q?(q.fee===0?"GRATIS":money(q.fee)):"toca Calcular ruta";
  syncDeliveryFeeButton();
  if(subEl)subEl.textContent=money(purchase);
  if(totalEl){
    const existing=cartFor?.orderId?(S?.orders||[]).find(o=>o.id===cartFor.orderId):null;
    const extra=existing?Number(existing.extra_amount||0):Number($("#cExtra")?.value||0);
    const discount=existing?Number(existing.discount||0):0;
    const tip=existing?Number(existing.tip||0):0;
    totalEl.textContent=money(roundMoney(Math.max(purchase+extra-discount,0)+(q?q.fee:0)+tip));
  }
}
/* Cálculo MANUAL de la ruta: nada se calcula al escribir la
   dirección, pegar el enlace o mover el pin. Solo al tocar
   “Calcular ruta” se ubica la dirección con Photon/OpenStreetMap
   (con sesgo hacia Crepinenas) o se usa el pin ya introducido, y
   recién entonces aparece el monto. Si cambia la ubicación o la
   compra, hay que tocar “Calcular ruta” otra vez. Si el pin viene
   del enlace de Maps, del mapa interno o ya está confirmado, ese
   pin manda y no se sobrescribe con la dirección. Sin internet no
   se puede ubicar una dirección nueva; con pin/enlace con
   coordenadas el cálculo sí funciona sin conexión. Al enviar solo
   viajan las coordenadas y el aviso de ruta calculada: el servidor
   recalcula distancia y envío desde Crepinenas, nunca acepta el
   monto del cliente, y rechaza coordenadas sin “Calcular ruta”. */
let deliveryGeocodeSeq=0;
let deliveryGeocodeState="idle", deliveryGeocodeFor="";
const deliveryGeocodeCache=new Map();
function deliveryAddressKey(address){
  return String(address||"").trim().toLowerCase().replace(/\s+/g," ");
}
function deliveryGeocodeQuery(address){
  const clean=String(address||"").trim().replace(/\s+/g," ");
  return /ixtapaluca/i.test(clean)?clean:clean+", Ixtapaluca, Estado de México, México";
}
async function geocodeDeliveryAddress(address){
  const key=deliveryAddressKey(address);
  if(deliveryGeocodeCache.has(key))return deliveryGeocodeCache.get(key);
  const params=new URLSearchParams({q:deliveryGeocodeQuery(address),limit:"1",lang:"es",
    lat:String(DELIVERY_ZONE.centerLat),lon:String(DELIVERY_ZONE.centerLng)});
  const controller=typeof AbortController!=="undefined"?new AbortController():null;
  const timer=controller?setTimeout(()=>controller.abort(),8000):null;
  try{
    const res=await fetch("https://photon.komoot.io/api/?"+params.toString(),
      {headers:{Accept:"application/json"},signal:controller?.signal});
    if(!res.ok)throw new Error("geocode "+res.status);
    const data=await res.json();
    const pair=data?.features?.[0]?.geometry?.coordinates;
    const coords=Array.isArray(pair)?validCoords(pair[1],pair[0]):null;
    deliveryGeocodeCache.set(key,coords);
    return coords;
  }finally{ if(timer)clearTimeout(timer); }
}
function syncDeliveryFeeButton(){
  const btn=$("#cDeliveryFeeBtn"); if(!btn)return;
  const loading=deliveryGeocodeState==="loading";
  btn.disabled=loading;
  btn.textContent=loading?"Calculando ruta…":"🧭 Calcular ruta";
}
async function calculateDeliveryRoute(options={}){
  if(cartOrderType!=="a_domicilio")return null;
  const d=readDeliveryForm(), key=deliveryAddressKey(d.address);
  const pin=deliveryCoords(d);
  const pinManda=pin&&(d.locationConfirmed||d.coordsSource==="manual"
    ||d.coordsSource==="maps"||parseMapsCoords(d.mapsUrl));
  if(pinManda||(pin&&d.coordsSource==="address"&&d.geocodedFor===key)){
    deliveryGeocodeState="idle"; deliveryGeocodeFor=key;
    deliveryRouteCalculatedFor=deliveryRouteKey();
    const st=$("#cDeliveryPointStatus"); if(st)st.textContent=deliveryPointStatus(cartDelivery);
    updateCartFeeDisplay(); syncDeliveryFeeButton();
    if(options.toast)toast(deliveryFeeQuoteSummary(cartDeliveryQuote()));
    return cartDeliveryQuote();
  }
  if(key.length<8){
    if(options.toast){ toast("Escribe la dirección completa (calle, número y colonia) para calcular la ruta.");
      $("#cDeliveryAddress")?.focus(); }
    return null;
  }
  const seq=++deliveryGeocodeSeq;
  deliveryGeocodeState="loading"; deliveryGeocodeFor=key;
  updateCartFeeDisplay(); syncDeliveryFeeButton();
  try{
    const coords=await geocodeDeliveryAddress(d.address);
    if(seq!==deliveryGeocodeSeq||deliveryAddressKey(cartDelivery.address)!==key)return null;
    if(coords){
      cartDelivery={...cartDelivery,lat:coords.lat,lng:coords.lng,locationConfirmed:false,
        coordsSource:"address",geocodedFor:key};
      deliveryGeocodeState="idle";
      deliveryRouteCalculatedFor=deliveryRouteKey();
    }else deliveryGeocodeState="notfound";
  }catch{
    if(seq!==deliveryGeocodeSeq||deliveryAddressKey(cartDelivery.address)!==key)return null;
    deliveryGeocodeState="error";
  }
  const st=$("#cDeliveryPointStatus"); if(st)st.textContent=deliveryPointStatus(cartDelivery);
  updateCartFeeDisplay(); syncDeliveryFeeButton();
  if(options.toast){
    if(deliveryGeocodeState==="notfound")toast("No se encontró esa dirección. Revisa calle, número y colonia, pega el enlace de Maps o ajusta el pin en el mapa.");
    else if(deliveryGeocodeState==="error")toast("No se pudo calcular la ruta (¿sin internet?). Pega el enlace de Maps o pon el pin en el mapa interno.");
    else toast(deliveryFeeQuoteSummary(cartDeliveryQuote()));
  }
  return cartDeliveryQuote();
}
function parseDeliveryTip(o,p){
  const tip=roundMoney(p.delivery_tip||0);
  if(!(tip>=0)||tip>10000)throw new Error("Propina del repartidor no válida.");
  if(tip>0&&o.delivery_tip_at)throw new Error("La propina del repartidor ya quedó registrada en este pedido.");
  return tip;
}
function applyDeliveryTip(o,tip,actor){
  if(tip>0){ o.delivery_tip=tip; o.delivery_tip_by=actor.id;
    o.delivery_tip_by_name=actor.name; o.delivery_tip_at=new Date().toISOString(); }
}
function deliveryPaymentMethodOf(o){
  return ["efectivo","transferencia"].includes(o?.delivery_payment_method)
    ?o.delivery_payment_method:null;
}
function deliveryCashTendered(o){
  const n=Number(o?.delivery_cash_tendered);
  return Number.isFinite(n)&&n>0?roundMoney(n):null;
}
function deliveryPaymentReady(o){
  const remaining=orderRemaining(o);
  if(remaining<=0.001)return true;
  const method=deliveryPaymentMethodOf(o);
  if(method==="transferencia")return true;
  const tendered=deliveryCashTendered(o);
  return method==="efectivo"&&tendered!==null&&tendered+0.001>=remaining;
}
function deliveryPaymentSummary(o){
  const remaining=orderRemaining(o), method=deliveryPaymentMethodOf(o);
  const tendered=deliveryCashTendered(o);
  if(remaining<=0.001){
    const methods=[...new Set((o.payments||[]).map(p=>paymentMethodLabel(p.method)))];
    return `✅ Pagado${methods.length?" · "+methods.join(" + "):""}. El repartidor solo confirma la entrega.`;
  }
  if(method==="efectivo"&&tendered!==null){
    if(tendered+0.001<remaining)
      return `⚠️ Paga en efectivo con ${money(tendered)}, pero el saldo es ${money(remaining)}: actualiza la indicación antes de salir.`;
    const change=roundMoney(tendered-remaining);
    return `💵 Paga en efectivo con ${money(tendered)} · Cobrar ${money(remaining)} al entregar · Llevar cambio de ${money(change)}.`;
  }
  if(method==="transferencia")
    return `🏦 Ya pagó por transferencia · El repartidor solo confirma la entrega. Saldo por registrar en caja: ${money(remaining)}.`;
  if(["lista","cobrar"].includes(o.status)||deliveryStatusOf(o)==="en_ruta")
    return "⚠️ Antes de salir a reparto indica si paga en efectivo (con cuánto, para llevar cambio) o si ya pagó por transferencia.";
  return "";
}
function deliveryDetailsHtml(o){
  if(orderTypeOf(o)!=="a_domicilio")return "";
  const d=deliveryOf(o), c=deliveryCoords(d), mapsUrl=normalizeMapsUrl(d.mapsUrl);
  const paySummary=deliveryPaymentSummary(o);
  return `<div class="delivery-details" role="status">
    <div><strong>Nombre:</strong> ${esc(d.name||"—")}</div>
    <div><strong>Teléfono:</strong> ${esc(d.phone||"—")}</div>
    <div><strong>Dirección:</strong> ${esc(d.address||"—")}</div>
    ${d.references?`<div><strong>Referencias:</strong> ${esc(d.references)}</div>`:""}
    <div class="delivery-point-status">${esc(deliveryPointStatus(d))}</div>
    <div class="delivery-fee-status">${esc(deliveryFeeSummary(o))}</div>
    ${paySummary?`<div class="delivery-payment-status${orderRemaining(o)<=0.001||deliveryPaymentMethodOf(o)==="transferencia"?" paid":""}">${esc(paySummary)}</div>`:""}
    ${deliveryStatusOf(o)==="entregado"?`<div class="delivery-delivered-status">✅ Entregado${o.delivery_delivered_by_name?" por "+esc(o.delivery_delivered_by_name):""}${o.delivery_delivered_at?" · "+dt(o.delivery_delivered_at):""}</div>`:""}
    ${mapsUrl?`<div><a href="${esc(mapsUrl)}" target="_blank" rel="noopener">🔗 Abrir ubicación enviada en Google Maps</a></div>`:""}
    ${c&&!mapsUrl?`<div><a href="https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}" target="_blank" rel="noopener">📍 Abrir punto exacto en Google Maps</a></div>`:""}
  </div>`;
}
function orderTypeBanner(o){
  const t=orderTypeOf(o);
  return `<div class="order-type ${orderTypeClass(t)}" role="status">${orderTypeIcon(t)} ${orderTypeLabel(t)}</div>${deliveryDetailsHtml(o)}`;
}
function readDeliveryForm(){
  const previous=cartDelivery;
  const mapsUrl=($("#cDeliveryMapsUrl")?.value ?? previous.mapsUrl).trim();
  const address=($("#cDeliveryAddress")?.value ?? previous.address).trim();
  let lat=previous.lat, lng=previous.lng, locationConfirmed=!!previous.locationConfirmed;
  let coordsSource=previous.coordsSource||"", geocodedFor=previous.geocodedFor||"";
  if(mapsUrl!==previous.mapsUrl){
    const c=parseMapsCoords(mapsUrl);
    lat=c?.lat??null; lng=c?.lng??null; locationConfirmed=false;
    coordsSource=c?"maps":""; geocodedFor="";
  }else if(address!==previous.address&&coordsSource!=="manual"
      &&!locationConfirmed&&!parseMapsCoords(mapsUrl)){
    /* Cambió la dirección: el pin anterior ya no corresponde; se
       ubicará solo cuando se toque “Calcular ruta”. */
    lat=null; lng=null; locationConfirmed=false; coordsSource=""; geocodedFor="";
  }
  cartDelivery={
    name:($("#cDeliveryName")?.value ?? previous.name).trim(),
    phone:($("#cDeliveryPhone")?.value ?? previous.phone).trim(),
    address,
    references:($("#cDeliveryReferences")?.value ?? previous.references).trim(),
    mapsUrl,lat,lng,locationConfirmed,coordsSource,geocodedFor
  };
  return cartDelivery;
}
function validateDelivery(){
  if(cartOrderType!=="a_domicilio")return true;
  const d=readDeliveryForm();
  const missing=[];
  if(!d.name)missing.push(["#cDeliveryName","el nombre de la persona"]);
  if(!d.phone||d.phone.replace(/\D/g,"").length<10)missing.push(["#cDeliveryPhone","un teléfono válido de al menos 10 dígitos"]);
  if(!d.address)missing.push(["#cDeliveryAddress","la dirección"]);
  if(d.mapsUrl&&!normalizeMapsUrl(d.mapsUrl))missing.push(["#cDeliveryMapsUrl","un enlace válido de Google Maps"]);
  if((d.lat==null)!==(d.lng==null)||(d.lat!=null&&!validCoords(d.lat,d.lng)))
    missing.push(["#cDeliveryMapsUrl","coordenadas válidas del punto exacto"]);
  document.querySelectorAll(".delivery-field").forEach(el=>el.classList.remove("invalid"));
  if(missing.length){
    missing.forEach(([sel])=>$(sel)?.classList.add("invalid"));
    toast("Para A domicilio falta: "+missing.map(x=>x[1]).join(", ")+".");
    const first=$(missing[0][0]); first?.scrollIntoView({behavior:"smooth",block:"center"}); first?.focus();
    return false;
  }
  return true;
}
function deliveryPayload(){
  if(cartOrderType!=="a_domicilio")return {delivery_name:"",delivery_phone:"",delivery_address:"",delivery_references:"",
    delivery_maps_url:"",delivery_lat:null,delivery_lng:null,delivery_location_confirmed:false,
    delivery_route_calculated:false};
  const d=readDeliveryForm(), c=deliveryCoords(d);
  const existing=cartFor?.orderId?(S?.orders||[]).find(o=>o.id===cartFor.orderId):null;
  return {delivery_name:d.name,delivery_phone:d.phone,delivery_address:d.address,delivery_references:d.references,
    delivery_maps_url:normalizeMapsUrl(d.mapsUrl)||"",delivery_lat:c?.lat??null,delivery_lng:c?.lng??null,
    delivery_location_confirmed:!!d.locationConfirmed,
    delivery_route_calculated:!!existing?.delivery_fee_waived||deliveryRouteIsCalculated()};
}
function resetCartOrderType(){ cartOrderType="comer_aqui";
  cartDelivery={name:"",phone:"",address:"",references:"",mapsUrl:"",lat:null,lng:null,locationConfirmed:false,coordsSource:"",geocodedFor:""};
  deliveryGeocodeState="idle"; deliveryGeocodeFor=""; deliveryRouteCalculatedFor=""; }
/* Mapa INTERNO de la app (teselas OpenStreetMap dibujadas aquí
   mismo): tocar pone el pin, arrastrar mueve el mapa o el pin,
   pellizcar con dos dedos hace zoom táctil y +/− acerca/aleja,
   SIN salir a Google Maps, para poder regresar a “Calcular ruta”
   en la misma ventana. El enlace de Maps del cliente solo se usa
   como dato: si trae coordenadas, el pin nace ahí; si es corto,
   se pone el pin tocando el mapa interno. */
function mercatorPx(lat,lng,zoom){
  const size=256*Math.pow(2,zoom), rad=lat*Math.PI/180;
  return {x:(lng+180)/360*size,
    y:(1-Math.asinh(Math.tan(rad))/Math.PI)/2*size,size};
}
function mercatorLatLng(x,y,zoom){
  const size=256*Math.pow(2,zoom);
  return validCoords(
    Math.atan(Math.sinh(Math.PI*(1-2*y/size)))*180/Math.PI,
    x/size*360-180);
}
function initInternalDeliveryMap(initialPin,onPinChange){
  const box=$("#deliveryInternalMap"); if(!box)return null;
  const tiles=$("#deliveryMapTiles"), pinEl=$("#deliveryMapPin");
  const MIN_ZOOM=14, MAX_ZOOM=19;
  let zoom=17, pin=initialPin?{...initialPin}:null;
  let center=pin?{...pin}:{lat:DELIVERY_ZONE.centerLat,lng:DELIVERY_ZONE.centerLng};
  const clampZoom=z=>Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,z));
  const render=()=>{
    const w=box.clientWidth||600, h=box.clientHeight||360;
    /* Zoom continuo para la pinza de dos dedos: se dibujan las
       teselas del nivel entero más cercano, escaladas. */
    const tileZoom=Math.round(zoom), scale=Math.pow(2,zoom-tileZoom);
    const tileSize=256*scale, n=Math.pow(2,tileZoom);
    const cp=mercatorPx(center.lat,center.lng,tileZoom);
    const left=cp.x-w/(2*scale), top=cp.y-h/(2*scale);
    let html="";
    for(let tx=Math.floor(left/256);tx<=Math.floor((left+w/scale)/256);tx++)
      for(let ty=Math.floor(top/256);ty<=Math.floor((top+h/scale)/256);ty++){
        if(ty<0||ty>=n)continue;
        const wrapped=((tx%n)+n)%n;
        html+=`<img class="delivery-map-tile" alt="" draggable="false" src="https://tile.openstreetmap.org/${tileZoom}/${wrapped}/${ty}.png" style="left:${(tx*256-left)*scale}px;top:${(ty*256-top)*scale}px;width:${tileSize}px;height:${tileSize}px">`;
      }
    tiles.innerHTML=html;
    if(pin){
      const pp=mercatorPx(pin.lat,pin.lng,tileZoom);
      pinEl.classList.remove("hidden");
      pinEl.style.left=((pp.x-left)*scale)+"px";
      pinEl.style.top=((pp.y-top)*scale)+"px";
    }else pinEl.classList.add("hidden");
  };
  const pointLatLng=(clientX,clientY,atZoom=zoom,atCenter=center)=>{
    const r=box.getBoundingClientRect();
    const cp=mercatorPx(atCenter.lat,atCenter.lng,atZoom);
    return mercatorLatLng(cp.x+(clientX-r.left-r.width/2),
      cp.y+(clientY-r.top-r.height/2),atZoom);
  };
  /* Acerca/aleja manteniendo fijo en pantalla el punto indicado
     (centro para +/−, punto medio de los dedos para la pinza). */
  const zoomAt=(nextZoom,clientX,clientY,anchor=null)=>{
    const target=clampZoom(nextZoom);
    const fixed=anchor||pointLatLng(clientX,clientY);
    zoom=target;
    if(fixed){
      const r=box.getBoundingClientRect();
      const fp=mercatorPx(fixed.lat,fixed.lng,zoom);
      const c=mercatorLatLng(fp.x-(clientX-r.left-r.width/2),
        fp.y-(clientY-r.top-r.height/2),zoom);
      if(c)center=c;
    }
    render();
  };
  let drag=null, pinch=null;
  const pointers=new Map(); /* pointerId -> {x,y} activos sobre el mapa */
  const pinchPoints=()=>{
    const pts=[...pointers.values()].slice(0,2);
    if(pts.length<2)return null;
    return {distance:Math.hypot(pts[1].x-pts[0].x,pts[1].y-pts[0].y),
      x:(pts[0].x+pts[1].x)/2,y:(pts[0].y+pts[1].y)/2};
  };
  box.addEventListener("pointerdown",e=>{
    if(e.target.closest("[data-map-zoom]"))return;
    e.preventDefault();
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    try{box.setPointerCapture(e.pointerId);}catch{}
    if(pointers.size>=2){
      /* Segundo dedo: se cancela el toque/arrastre en curso (el pin
         vuelve a donde estaba) y empieza el zoom de pinza. */
      if(drag?.pinDrag){ pin=drag.startPin?{...drag.startPin}:null; render(); }
      drag=null;
      const p=pinchPoints();
      pinch=p&&p.distance>0?{...p,zoom,anchor:pointLatLng(p.x,p.y)}:null;
      return;
    }
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,
      pinDrag:!!e.target.closest("#deliveryMapPin"),center:{...center},
      startPin:pin?{...pin}:null};
  });
  box.addEventListener("pointermove",e=>{
    if(pointers.has(e.pointerId))
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch&&pointers.size>=2){
      e.preventDefault();
      const p=pinchPoints();
      if(p&&p.distance>0)
        zoomAt(pinch.zoom+Math.log2(p.distance/pinch.distance),
          p.x,p.y,pinch.anchor);
      return;
    }
    if(!drag||e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    if(Math.abs(dx)+Math.abs(dy)>7)drag.moved=true;
    if(!drag.moved)return;
    if(drag.pinDrag){
      const c=pointLatLng(e.clientX,e.clientY); if(c){pin=c;render();}
    }else{
      const cp=mercatorPx(drag.center.lat,drag.center.lng,zoom);
      const c=mercatorLatLng(cp.x-dx,cp.y-dy,zoom);
      if(c){center=c;render();}
    }
  });
  const endPointer=e=>{
    const wasPinch=!!pinch;
    pointers.delete(e.pointerId);
    if(wasPinch){
      /* Al soltar un dedo de la pinza, el que queda no arrastra ni
         pone el pin: hay que soltar y volver a tocar. */
      if(pointers.size<2)pinch=null;
      drag=null;
      return;
    }
    if(!drag||e.pointerId!==drag.id)return;
    const wasDrag=drag.moved, wasPin=drag.pinDrag, startPin=drag.startPin;
    drag=null;
    if(e.type==="pointercancel"){
      if(wasPin){ pin=startPin?{...startPin}:null; render(); }
      return;
    }
    if(wasPin){ if(pin&&onPinChange)onPinChange({...pin}); return; }
    if(!wasDrag){
      const c=pointLatLng(e.clientX,e.clientY);
      if(c){pin=c;render();if(onPinChange)onPinChange({...pin});}
    }
  };
  box.addEventListener("pointerup",endPointer);
  box.addEventListener("pointercancel",endPointer);
  box.addEventListener("wheel",e=>{
    e.preventDefault();
    const step=Math.max(-1,Math.min(1,-e.deltaY/100))||(e.deltaY<0?1:-1);
    zoomAt(zoom+step,e.clientX,e.clientY);
  },{passive:false});
  /* +/− responden al toque directo (pointerdown), no solo al click,
     que en el mapa con touch-action:none podía no llegar; el click
     con detail 0 cubre teclado/accesibilidad sin duplicar el zoom. */
  box.querySelectorAll("[data-map-zoom]").forEach(b=>{
    const doZoom=ev=>{
      ev.preventDefault(); ev.stopPropagation();
      const r=box.getBoundingClientRect();
      zoomAt(zoom+Number(b.dataset.mapZoom),
        r.left+r.width/2,r.top+r.height/2);
    };
    b.addEventListener("pointerdown",doZoom);
    b.addEventListener("click",ev=>{
      ev.preventDefault(); ev.stopPropagation();
      if(ev.detail===0)doZoom(ev);
    });
  });
  render();
  return {
    setPin(c,centerOnIt=true){ pin=c?{...c}:null;
      if(pin&&centerOnIt)center={...pin}; render(); },
    getPin(){ return pin?{...pin}:null; },
    getZoom(){ return zoom; },
    getCenter(){ return {...center}; },
    render
  };
}
/* “Establecer en el mapa”: mapa interno con pin tocable/arrastrable
   (no sale a Google Maps). Introducir/mover el pin NO calcula nada:
   el monto aparece solo al tocar “Calcular ruta”. */
function showDeliveryMapPicker(order){
  const editable=!order;
  const d=editable?readDeliveryForm():deliveryOf(order);
  if(editable&&!d.address&&!d.mapsUrl&&!deliveryCoords(d)){
    toast("Primero escribe la dirección o pega el enlace de ubicación de Google Maps.");
    $("#cDeliveryAddress")?.focus(); return;
  }
  if(d.mapsUrl&&!normalizeMapsUrl(d.mapsUrl)){
    toast("Ese enlace no parece de Google Maps. Revisa el enlace pegado.");
    $("#cDeliveryMapsUrl")?.classList.add("invalid"); $("#cDeliveryMapsUrl")?.focus(); return;
  }
  const c=deliveryCoords(d);
  $("#modalCard").innerHTML=`<div class="delivery-map-picker">
    <h3>📍 Establecer en el mapa</h3>
    <p class="muted">Mapa dentro de la app, sin salir a Google Maps: toca para poner el pin exacto, arrastra el pin o el mapa para ajustarlo, pellizca con dos dedos o usa +/− para acercar o alejar. El monto aparece solo cuando toques “Calcular monto de envío”.</p>
    ${d.address?`<p><strong>Dirección:</strong> ${esc(d.address)}${d.references?`<br><strong>Referencias:</strong> ${esc(d.references)}`:""}</p>`:""}
    <div class="delivery-internal-map" id="deliveryInternalMap" role="application"
      aria-label="Mapa interno para poner el pin exacto de entrega sin salir de la app">
      <div class="delivery-map-tiles" id="deliveryMapTiles"></div>
      <div class="delivery-map-pin ${c?"":"hidden"}" id="deliveryMapPin" aria-hidden="true">📍</div>
      <div class="delivery-map-zoom">
        <button type="button" data-map-zoom="1" aria-label="Acercar mapa">+</button>
        <button type="button" data-map-zoom="-1" aria-label="Alejar mapa">−</button>
      </div>
      <div class="delivery-map-hint">${editable?"Toca para poner el pin · pellizca o +/− para zoom":"Pin de entrega"}</div>
      <div class="delivery-map-attribution">© OpenStreetMap</div>
    </div>
    ${editable?'<button class="btn primary block delivery-map-route-btn" type="button" id="deliveryMapFeeBtnTop">🧭 Calcular monto de envío</button>':""}
    <p class="delivery-point-status" id="deliveryMapStatus">${esc(deliveryPointStatus(d))}</p>
    ${editable?`<label for="deliveryMapUrl">Enlace de ubicación de Google Maps</label>
    <input id="deliveryMapUrl" type="url" inputmode="url" autocomplete="off" value="${esc(d.mapsUrl)}"
      placeholder="Pega aquí el enlace que mandó el cliente…">
    <label for="deliveryMapCoords">Coordenadas del pin (se llenan al tocar el mapa)</label>
    <input id="deliveryMapCoords" inputmode="decimal" autocomplete="off"
      value="${c?esc(c.lat+", "+c.lng):""}" placeholder="Toca el mapa o pega latitud, longitud">
    <p class="muted">Si el enlace es corto y no trae coordenadas, pon el pin tocando este mapa interno; no necesitas salir a Google Maps.</p>`:""}
    <div class="row delivery-map-actions">
      ${editable?'<button class="btn primary" id="deliveryMapFeeBtn">🧭 Calcular monto de envío</button>':""}
      ${editable?'<button class="btn green" id="deliveryMapConfirm">✅ Confirmar punto exacto</button>':""}
      <button class="btn ghost" id="deliveryMapClose">${editable?"Cancelar":"Cerrar"}</button>
    </div>
  </div>`;
  $("#modal").classList.remove("hidden");
  $("#deliveryMapClose").onclick=()=>$("#modal").classList.add("hidden");
  if(!editable){ initInternalDeliveryMap(c,null); return; }
  let pickerCalculatedFor="";
  const pendingText=next=>deliveryPointStatus(next)
    +" Toca “Calcular monto de envío” para ver el monto.";
  const currentNext=()=>{
    const url=$("#deliveryMapUrl").value.trim(), coordsText=$("#deliveryMapCoords").value.trim();
    const next={...cartDelivery,mapsUrl:normalizeMapsUrl(url)||url};
    const parsed=parseMapsCoords(coordsText)||parseMapsCoords(url);
    if(parsed){ next.lat=parsed.lat; next.lng=parsed.lng;
      next.coordsSource=coordsText?"manual":"maps"; }
    else { next.lat=null; next.lng=null; next.coordsSource=""; }
    return next;
  };
  const refresh=()=>{
    const next=currentNext(), parsed=deliveryCoords(next);
    map?.setPin(parsed,false);
    $("#deliveryMapStatus").textContent=
      pickerCalculatedFor&&pickerCalculatedFor===deliveryRouteKey(next)
        ?deliveryPointStatus(next)+" "+deliveryFeeQuoteSummary(
            deliveryFeeQuote(parsed,cartPurchaseSubtotal()))
        :pendingText(next);
    return next;
  };
  const map=initInternalDeliveryMap(c,pin=>{
    $("#deliveryMapCoords").value=pin.lat.toFixed(6)+", "+pin.lng.toFixed(6);
    pickerCalculatedFor="";
    refresh();
  });
  $("#deliveryMapUrl").oninput=()=>{
    pickerCalculatedFor="";
    const parsed=parseMapsCoords($("#deliveryMapUrl").value.trim());
    if(parsed)$("#deliveryMapCoords").value=parsed.lat+", "+parsed.lng;
    refresh();
    if(parsed)map?.setPin(parsed,true);
  };
  $("#deliveryMapCoords").oninput=()=>{ pickerCalculatedFor=""; refresh(); };
  /* Mismo cálculo desde el botón pegado debajo del mapa y desde el
     de abajo de la ventana; ambos dicen “Calcular monto de envío”. */
  const calculateMapFee=async()=>{
    const next=currentNext();
    if(deliveryCoords(next)){
      cartDelivery={...next,locationConfirmed:cartDelivery.locationConfirmed
        &&deliveryCoords(cartDelivery)?.lat===next.lat
        &&deliveryCoords(cartDelivery)?.lng===next.lng};
      deliveryRouteCalculatedFor=deliveryRouteKey();
      pickerCalculatedFor=deliveryRouteCalculatedFor;
      refresh();
      toast(deliveryFeeQuoteSummary(cartDeliveryQuote()));
      return;
    }
    /* Sin pin: solo ahora, al tocar “Calcular ruta”, se ubica la
       dirección escrita. */
    cartDelivery={...cartDelivery,mapsUrl:$("#deliveryMapUrl").value.trim(),
      lat:null,lng:null,coordsSource:"",geocodedFor:""};
    const feeBtns=[$("#deliveryMapFeeBtnTop"),$("#deliveryMapFeeBtn")].filter(Boolean);
    feeBtns.forEach(b=>{b.disabled=true;b.textContent="Calculando monto de envío…";});
    $("#deliveryMapStatus").textContent=`🧭 Calculando monto de envío desde ${DELIVERY_ZONE.centerName} con la dirección escrita…`;
    await calculateDeliveryRoute();
    feeBtns.forEach(b=>{b.disabled=false;b.textContent="🧭 Calcular monto de envío";});
    const c2=deliveryCoords(cartDelivery);
    if(c2){
      $("#deliveryMapCoords").value=c2.lat+", "+c2.lng;
      map?.setPin(c2,true);
      pickerCalculatedFor=deliveryRouteCalculatedFor;
    }
    refresh();
  };
  $("#deliveryMapFeeBtnTop").onclick=calculateMapFee;
  $("#deliveryMapFeeBtn").onclick=calculateMapFee;
  $("#deliveryMapConfirm").onclick=()=>{
    const url=$("#deliveryMapUrl").value.trim(), coordsText=$("#deliveryMapCoords").value.trim();
    const normalized=normalizeMapsUrl(url);
    if(url&&!normalized){ toast("Ese enlace no parece de Google Maps. Revisa el enlace pegado."); return; }
    const fromText=parseMapsCoords(coordsText), fromUrl=parseMapsCoords(normalized);
    const parsed=fromText||fromUrl
      ||(cartDelivery.coordsSource==="address"?deliveryCoords(cartDelivery):null);
    if(coordsText&&!fromText){ toast("Esas coordenadas no son válidas. Pégalas como latitud, longitud."); return; }
    cartDelivery={...cartDelivery,mapsUrl:normalized||"",lat:parsed?.lat??null,lng:parsed?.lng??null,
      locationConfirmed:true,
      coordsSource:fromText?"manual":fromUrl?"maps":parsed?"address":"",
      geocodedFor:parsed&&!fromText&&!fromUrl?deliveryAddressKey(cartDelivery.address):""};
    /* Confirmar el pin no calcula: solo se conserva el monto si ya
       se tocó “Calcular ruta” para este mismo punto y compra. */
    if(pickerCalculatedFor&&pickerCalculatedFor===deliveryRouteKey())
      deliveryRouteCalculatedFor=pickerCalculatedFor;
    else if(!deliveryRouteIsCalculated())deliveryRouteCalculatedFor="";
    const formUrl=$("#cDeliveryMapsUrl"); if(formUrl)formUrl.value=cartDelivery.mapsUrl;
    const status=$("#cDeliveryPointStatus"); if(status)status.textContent=deliveryPointStatus(cartDelivery);
    updateCartFeeDisplay();
    $("#modal").classList.add("hidden");
    toast(parsed?(deliveryRouteIsCalculated()
      ?"Punto exacto confirmado, con ruta ya calculada."
      :"Punto exacto confirmado. Toca “Calcular monto de envío” para ver el monto.")
      :"Punto confirmado con la dirección/enlace enviado.");
  };
}
function showOrderConfirmation(result,options={}){
  if(!result)return;
  const autoReturn=!!options.autoReturn;
  const minutes=Number(result.estimated_minutes||0);
  const message=result.message||(minutes?`Pedido recibido, tiempo estimado: ${minutes} minutos`:"Pedido recibido");
  clearTimeout(confirmationTimer);
  $("#modalCard").innerHTML=`<div class="order-confirmation" role="status" aria-live="polite">
    <div style="font-size:44px" aria-hidden="true">✅</div>
    <h3>${esc(message)}</h3>
    ${result.folio?`<p class="muted">Folio #${esc(result.folio)}</p>`:""}
    ${result.order_type?orderTypeBanner(result):""}
    ${Number.isFinite(Number(result.queue_ahead))?`<p class="muted">${Number(result.queue_ahead)===0?"No había pedidos activos adelante.":`Había ${Number(result.queue_ahead)} pedido(s) activo(s) adelante.`}</p>`:""}
    ${autoReturn?'<p class="muted">Regresando a Venta…</p>':'<button class="btn green block" id="orderConfirmOk">Entendido</button>'}</div>`;
  $("#modal").classList.remove("hidden");
  if(autoReturn){
    confirmationTimer=setTimeout(()=>{
      $("#modal").classList.add("hidden");
      view="venta"; window.scrollTo(0,0); render();
    },5000);
  }else{
    $("#orderConfirmOk").onclick=()=>$("#modal").classList.add("hidden");
  }
}
function ordersBy(status){ return (S?.orders||[]).filter(o=>Array.isArray(status)?status.includes(o.status):o.status===status); }
const ROLE_LABELS={super_administrador:"Súper administrador",administrador:"Administrador",gerencia:"Gerencia",servicio:"Servicio"};
const roleLabel=r=>ROLE_LABELS[r]||r;
function isSuper(){ return S?.me?.role==="super_administrador"; }
function isAdmin(){ return ["super_administrador","administrador"].includes(S?.me?.role); }
function canManage(){ return ["super_administrador","administrador","gerencia"].includes(S?.me?.role); }
function isGerencia(){ return S?.me?.role==="gerencia"; }
function isServicio(){ return S?.me?.role==="servicio"; }
function canDeliver(){ return !!S?.me?.can_deliver; }
function deliveryStatusOf(o){ return ["en_ruta","entregado"].includes(o?.delivery_status)?o.delivery_status:"pendiente"; }
function mapsDestination(o){ const d=deliveryOf(o), c=deliveryCoords(d);
  return c?`${c.lat},${c.lng}`:(d.address||d.references||""); }
function mapsSearchUrl(o){ const d=deliveryOf(o);
  if(d.mapsUrl)return d.mapsUrl;
  return "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(mapsDestination(o)); }
function mapsRouteUrl(o){ return "https://www.google.com/maps/dir/?api=1&destination="+encodeURIComponent(mapsDestination(o))+"&travelmode=driving"; }

/* ---------------- Modo sin internet ----------------
   La página se cachea con el service worker, el último estado conocido
   se guarda en este equipo y las acciones de venta se encolan con una
   referencia única (client_ref). Al volver la red se sincronizan en
   orden; el servidor ignora duplicados con la misma referencia, así un
   reintento no crea dos comandas ni cobra dos veces. */
const OFFLINE_QUEUE_KEY="crepi_offline_queue";
const OFFLINE_FAILED_KEY="crepi_offline_failed";
const STATE_CACHE_KEY="crepi_state_cache";
const QUEUEABLE_ACTIONS=new Set(["create_order","add_items","set_status","charge","update_order",
  "table_move","table_join","table_merge","table_split","product_update","expense_create","cash_open",
  "delivery_assign","delivery_start","delivery_done","delivery_payment_set","delivery_collect_done","settings_update"]);
function offlineQueue(){ try{ return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY))||[]; }catch(e){ return []; } }
function saveOfflineQueue(q){ localStorage.setItem(OFFLINE_QUEUE_KEY,JSON.stringify(q)); updateOfflineBar(); }
function offlineFailed(){ try{ return JSON.parse(localStorage.getItem(OFFLINE_FAILED_KEY))||[]; }catch(e){ return []; } }
function isNetworkError(e){ return !navigator.onLine || /failed to fetch|network|load failed|fetch/i.test(String(e?.message||e)); }
function cacheState(){ try{ if(S)localStorage.setItem(STATE_CACHE_KEY,JSON.stringify(S)); }catch(e){} }
function loadCachedState(){ try{ return JSON.parse(localStorage.getItem(STATE_CACHE_KEY)); }catch(e){ return null; } }
function updateOfflineBar(){
  const bar=$("#offlineBar"); if(!bar)return;
  const q=offlineQueue(), f=offlineFailed();
  const reallyOffline=!navigator.onLine;
  if(!reallyOffline&&!q.length&&!f.length){ bar.classList.add("hidden"); bar.innerHTML=""; return; }
  bar.classList.remove("hidden");
  bar.innerHTML=`<span>${reallyOffline?"📴 Sin internet: sigues vendiendo en este equipo.":"🌐 Cambios por sincronizar."}
    ${q.length?` <strong>${q.length} cambio(s) por sincronizar.</strong>`:""}
    ${f.length?` <strong>${f.length} cambio(s) rechazado(s) al sincronizar.</strong>`:""}</span>
    <span class="row">${q.length?'<button class="btn primary" id="offlineSyncBtn">Sincronizar ahora</button>':""}
    ${f.length?'<button class="btn ghost" id="offlineFailedBtn">Ver rechazados</button>':""}</span>`;
  const sb=$("#offlineSyncBtn"); if(sb)sb.onclick=()=>syncOfflineQueue(true);
  const fb=$("#offlineFailedBtn"); if(fb)fb.onclick=()=>{
    $("#modalCard").innerHTML=`<h3>Cambios rechazados al sincronizar</h3>
      <p class="muted">El servidor no los aceptó (por ejemplo, la comanda ya se cobró en otro equipo).
      Revisa la comanda antes de descartarlos.</p>
      ${f.map(x=>`<div class="card"><strong>${esc(x.action)}</strong> · ${dt(x.at)}<br>
        <span class="muted">${esc(x.error||"")}</span></div>`).join("")}
      <button class="btn danger block" id="offlineFailedClear">Descartar rechazados</button>
      <button class="btn ghost block" id="offlineFailedClose">Cerrar</button>`;
    $("#modal").classList.remove("hidden");
    $("#offlineFailedClose").onclick=()=>$("#modal").classList.add("hidden");
    $("#offlineFailedClear").onclick=()=>{localStorage.removeItem(OFFLINE_FAILED_KEY);
      $("#modal").classList.add("hidden");updateOfflineBar();};
  };
}
function localRecalc(o){
  const sub=(o.items||[]).reduce((a,i)=>a+Number(i.unit_price)*Number(i.qty),0);
  const fee=applyDeliveryFee(o,sub);
  o.reference_total=roundMoney(sub+Number(o.extra_amount||0)+fee);
  o.total=o.is_staff_consumption?0:roundMoney(Math.max(sub+Number(o.extra_amount||0)-Number(o.discount||0),0)+fee+Number(o.tip||0));
}
function localItems(items,isNew){
  return (items||[]).map(i=>{ validateComboItemOptions(i.name,i.qty||1,i.options||[]);
    const pr=(S.products||[]).find(x=>x.name===i.name);
    return {id:crypto.randomUUID(),product_name:i.name,category:pr?.category||"",
      unit_price:Number(pr?.price??i.price??0),qty:i.qty||1,options:i.options||[],
      note:i.note||"",is_new:!!isNew,created_at:new Date().toISOString()}; });
}
function requireDeliveryRouteCalculated(orderType,lat,lng,calculated,waived=false){
  if(orderType==="a_domicilio"&&lat!=null&&lng!=null&&!calculated&&!waived)
    throw new Error("Toca “Calcular ruta” para ver el monto del envío antes de enviar.");
}
/* Aplica la acción sobre el estado local para seguir operando sin red.
   Devuelve la respuesta que la pantalla espera (confirmación, folio…). */
function applyLocalAction(action,p){
  if(!S)throw new Error("Sin datos locales todavía.");
  if(action==="settings_update"){
    const {client_ref,queued_at,...fields}=p;
    if(fields.hours!==undefined)fields.hours=validateHours(fields.hours);
    if(fields.holidays!==undefined)fields.holidays=validateHolidays(fields.holidays);
    Object.assign(S.settings,fields);
    return {ok:true,message:"Configuración guardada. Se sincroniza al volver la red."};
  }
  const find=()=> (S.orders||[]).find(o=>o.id===p.order_id);
  if(action==="create_order"){
    requireDeliveryRouteCalculated(p.order_type,p.delivery_lat,p.delivery_lng,
      !!p.delivery_route_calculated);
    const queueAhead=activeQueueAhead(S.orders||[]);
    const estimated=estimatedMinutes(queueAhead,S.settings.prep_minutes);
    const o={id:p.client_ref||crypto.randomUUID(),folio:"sin conexión",customer:p.customer||"",
      table_label:p.table_no?"Mesa "+p.table_no:(p.table_label||""),table_no:p.table_no||null,
      joined_table_nos:[],table_log:[],
      order_type:p.order_type||"comer_aqui",delivery_name:p.delivery_name||"",
      delivery_phone:p.delivery_phone||"",delivery_address:p.delivery_address||"",
      delivery_references:p.delivery_references||"",delivery_maps_url:p.delivery_maps_url||"",
      delivery_lat:p.delivery_lat??null,delivery_lng:p.delivery_lng??null,
      delivery_location_confirmed:!!p.delivery_location_confirmed,
      delivery_distance_m:null,delivery_fee:0,delivery_fee_waived:false,
      delivery_route_calculated:!!p.delivery_route_calculated,
      delivery_payment_method:null,delivery_cash_tendered:null,
      delivery_payment_set_by:null,delivery_payment_set_by_name:"",delivery_payment_set_at:null,
      delivery_assigned_to:null,delivery_assigned_name:"",delivery_status:"pendiente",
      delivery_started_at:null,delivery_delivered_at:null,delivery_delivered_by:null,
      delivery_delivered_by_name:"",delivery_tip:0,delivery_tip_by:null,delivery_tip_by_name:"",delivery_tip_at:null,is_test:testModeOn(),status:"espera",
      special_request:p.special_request||"",extra_amount:p.extra_amount||0,
      extra_concept:p.extra_concept||"",discount:p.discount||0,tip:p.tip||0,
      is_staff_consumption:false,created_by:S.me.id,created_by_name:S.me.name,source:"pos",
      estimated_minutes:estimated,queue_ahead:queueAhead,prep_minutes:estimated,prep_extra_minutes:0,
      items:localItems(p.items,false),payments:[],created_at:new Date().toISOString(),pending_sync:true};
    localRecalc(o); S.orders.unshift(o);
    return {ok:true,order_id:o.id,folio:o.folio,queue_ahead:queueAhead,estimated_minutes:estimated,
      order_type:o.order_type,delivery_name:o.delivery_name,delivery_phone:o.delivery_phone,
      delivery_address:o.delivery_address,delivery_references:o.delivery_references,
      delivery_maps_url:o.delivery_maps_url,delivery_lat:o.delivery_lat,delivery_lng:o.delivery_lng,
      delivery_location_confirmed:o.delivery_location_confirmed,
      delivery_distance_m:o.delivery_distance_m,delivery_fee:o.delivery_fee,
      delivery_fee_waived:!!o.delivery_fee_waived,delivery_route_calculated:!!o.delivery_route_calculated,
      delivery_purchase_subtotal:orderItemsSubtotal(o),total:o.total,offline:true,
      message:`Pedido guardado sin internet, tiempo estimado: ${estimated} minutos`};
  }
  if(action==="add_items"){ const o=find(); if(!o)throw new Error("Comanda no disponible.");
    requireDeliveryRouteCalculated(p.order_type||o.order_type,
      p.delivery_lat!==undefined?p.delivery_lat:o.delivery_lat,
      p.delivery_lng!==undefined?p.delivery_lng:o.delivery_lng,
      p.delivery_route_calculated!==undefined?!!p.delivery_route_calculated:!!o.delivery_route_calculated,
      !!o.delivery_fee_waived);
    const snapshot=JSON.stringify(o);
    o.items.push(...localItems(p.items,true));
    if(p.order_type)o.order_type=p.order_type;
    if(orderTypeOf(o)==="a_domicilio"){
      o.delivery_name=p.delivery_name??o.delivery_name; o.delivery_phone=p.delivery_phone??o.delivery_phone;
      o.delivery_address=p.delivery_address??o.delivery_address; o.delivery_references=p.delivery_references??o.delivery_references;
      o.delivery_maps_url=p.delivery_maps_url??o.delivery_maps_url??"";
      o.delivery_lat=p.delivery_lat??null; o.delivery_lng=p.delivery_lng??null;
      o.delivery_location_confirmed=!!p.delivery_location_confirmed;
      o.delivery_route_calculated=p.delivery_route_calculated!==undefined
        ?!!p.delivery_route_calculated:!!o.delivery_route_calculated;
    }else{
      o.delivery_name="";o.delivery_phone="";o.delivery_address="";o.delivery_references="";
      o.delivery_maps_url="";o.delivery_lat=null;o.delivery_lng=null;o.delivery_location_confirmed=false;
      o.delivery_fee_waived=false;o.delivery_route_calculated=false;
      o.delivery_payment_method=null;o.delivery_cash_tendered=null;
      o.delivery_payment_set_by=null;o.delivery_payment_set_by_name="";o.delivery_payment_set_at=null;
    }
    if(p.special_request)o.special_request=(o.special_request+" · "+p.special_request).replace(/^ · /,"");
    if(["lista","cobrar"].includes(o.status)){o.status="espera";o.prep_started_at=null;o.ready_at=null;
      if(deliveryStatusOf(o)==="entregado"){o.delivery_status="pendiente";
        o.delivery_delivered_at=null;o.delivery_delivered_by=null;o.delivery_delivered_by_name="";}}
    o.pending_sync=true; localRecalc(o);
    if(orderPaidTotal(o)>Number(o.total||0)+0.001){
      Object.assign(o,JSON.parse(snapshot));
      throw new Error("Con ese cambio el total quedaría menor a lo ya pagado. Revisa la comanda antes de agregar.");
    }
    const queueAhead=activeQueueAhead(S.orders,o.id);
    const estimated=estimatedMinutes(queueAhead,S.settings.prep_minutes);
    o.queue_ahead=queueAhead;o.estimated_minutes=estimated;
    return {ok:true,order_id:o.id,folio:o.folio,queue_ahead:queueAhead,estimated_minutes:estimated,
      order_type:o.order_type,delivery_name:o.delivery_name,delivery_phone:o.delivery_phone,
      delivery_address:o.delivery_address,delivery_references:o.delivery_references,
      delivery_maps_url:o.delivery_maps_url||"",delivery_lat:o.delivery_lat??null,delivery_lng:o.delivery_lng??null,
      delivery_location_confirmed:!!o.delivery_location_confirmed,
      delivery_distance_m:o.delivery_distance_m,delivery_fee:o.delivery_fee,
      delivery_fee_waived:!!o.delivery_fee_waived,delivery_route_calculated:!!o.delivery_route_calculated,
      delivery_purchase_subtotal:orderItemsSubtotal(o),total:o.total,offline:true,
      message:`Pedido guardado sin internet, tiempo estimado: ${estimated} minutos`};
  }
  if(action==="set_status"){ const o=find(); if(!o)throw new Error("Comanda no encontrada.");
    if(p.status==="cancelada"&&orderPaidTotal(o)>0)
      throw new Error("No se puede cancelar: esta comanda ya tiene pagos registrados.");
    if(p.status==="cerrar")o.status=o.status==="lista"?"cobrar":"lista";
    else if(p.status==="add_minutes"){ const extra=Number(p.minutes)||5;
      o.prep_minutes=Number(o.prep_minutes||0)+extra;
      o.prep_extra_minutes=Number(o.prep_extra_minutes||0)+extra; }
    else if(p.status==="aceptado"||p.status==="preparacion"){
      /* Aceptar = pasar automático a En preparación con 18 minutos;
         ya no hay paso “Iniciar preparación”. El tiempo extra se
         agrega después con +5/+10/+15. */
      o.status="preparacion";o.prep_started_at=new Date().toISOString();
      o.prep_minutes=18;o.prep_extra_minutes=0;o.items.forEach(i=>i.is_new=false);
    }
    else { o.status=p.status;
      if(p.status==="lista")o.ready_at=new Date().toISOString(); }
    o.pending_sync=true; return {ok:true,offline:true};
  }
  if(action==="charge"){ const o=find(); if(!o)throw new Error("Comanda no disponible.");
    localRecalc(o);
    const r=applyChargeToOrder(o,p,S.me);
    o.pending_sync=true;
    return {...r,offline:true};
  }
  if(action==="update_order"){ const o=find(); if(!o)throw new Error("Comanda no disponible.");
    if(orderPaidTotal(o)>0&&((p.discount!==undefined&&Number(p.discount)!==Number(o.discount||0))
      ||(p.tip!==undefined&&Number(p.tip)!==Number(o.tip||0))
      ||(p.extra_amount!==undefined&&Number(p.extra_amount)!==Number(o.extra_amount||0))))
      throw new Error("Ya hay pagos registrados: no se puede cambiar descuento, propina ni extra.");
    Object.assign(o,{discount:p.discount??o.discount,tip:p.tip??o.tip,
      extra_amount:p.extra_amount??o.extra_amount,extra_concept:p.extra_concept??o.extra_concept,
      special_request:p.special_request??o.special_request,pending_sync:true});
    localRecalc(o); return {ok:true,offline:true};
  }
  if(action==="table_move"||action==="table_join"){
    const o=find(); if(!o)throw new Error("Comanda no encontrada.");
    const others=new Set((S.orders||[]).filter(x=>x.id!==o.id&&!["pagada","cancelada"].includes(x.status))
      .flatMap(x=>orderTables(x)));
    (S.occupied_tables||[]).map(Number).forEach(n=>{ if(!orderTables(o).includes(n))others.add(n); });
    if(action==="table_move"){
      const n=p.table_no?Number(p.table_no):null;
      if(n&&(n<1||n>tableCount()))throw new Error("Esa mesa no existe.");
      if(n&&joinedTables(o).includes(n))throw new Error("Esa mesa ya está juntada a esta comanda.");
      if(n&&others.has(n))throw new Error(`La Mesa ${n} está ocupada (roja). Elige una mesa libre (verde).`);
      if(n===Number(o.table_no||0)||(!n&&!o.table_no))
        return {ok:true,offline:true,message:n?`La comanda ya está en la Mesa ${n}.`:"La comanda ya está sin mesa."};
      const from=o.table_no?Number(o.table_no):null;
      o.table_no=n; o.table_label=tableLabelOf(o);
      if(n){o.order_type="comer_aqui";o.delivery_fee_waived=false;o.delivery_route_calculated=false;localRecalc(o);}
      pushTableLog(o,"cambio",from&&n?`El comensal se movió de la Mesa ${from} a la Mesa ${n}.`
        :from?`El comensal se movió de la Mesa ${from} a sin mesa.`
        :`La comanda se asignó a la Mesa ${n}.`,S.me);
      o.pending_sync=true;
      return {ok:true,offline:true,message:n?`Comanda movida a Mesa ${n}. Quedó registrado.`:"Comanda sin mesa. Quedó registrado."};
    }
    if(!o.table_no)throw new Error("Primero asigna una mesa principal para poder juntar mesas.");
    const wanted=[...new Set((p.table_nos||[]).map(Number).filter(Boolean))].sort((a,b)=>a-b);
    for(const n of wanted){
      if(n<1||n>tableCount())throw new Error("Esa mesa no existe.");
      if(n===Number(o.table_no))throw new Error("La mesa principal ya es de esta comanda.");
      if(others.has(n))throw new Error(`La Mesa ${n} está ocupada (roja). Solo se juntan mesas libres (verde).`);
    }
    const before=joinedTables(o);
    const added=wanted.filter(n=>!before.includes(n));
    const removed=before.filter(n=>!wanted.includes(n));
    if(!added.length&&!removed.length)
      return {ok:true,offline:true,message:"Sin cambios en las mesas juntadas."};
    o.joined_table_nos=wanted; o.table_label=tableLabelOf(o); o.pending_sync=true;
    const parts=[];
    if(added.length)parts.push(`Se juntó ${added.map(n=>"la Mesa "+n).join(", ")} a la Mesa ${o.table_no} (grupo grande).`);
    if(removed.length)parts.push(`Se separó ${removed.map(n=>"la Mesa "+n).join(", ")} de la Mesa ${o.table_no}.`);
    pushTableLog(o,added.length?"juntar":"separar",parts.join(" "),S.me);
    return {ok:true,offline:true,message:parts.join(" ")+" Quedó registrado."};
  }
  if(action==="table_merge"){ const src=(S.orders||[]).find(o=>o.id===p.source_order_id);
    const dst=(S.orders||[]).find(o=>o.id===p.target_order_id);
    if(!src||!dst)throw new Error("Comanda no encontrada.");
    if(orderPaidTotal(src)>0||orderPaidTotal(dst)>0)
      throw new Error("No se pueden unir cuentas con pagos parciales registrados.");
    dst.items.push(...src.items.map(i=>({...i,is_new:true})));
    dst.extra_amount=Number(dst.extra_amount||0)+Number(src.extra_amount||0);
    dst.discount=Number(dst.discount||0)+Number(src.discount||0);
    dst.tip=Number(dst.tip||0)+Number(src.tip||0);
    if(src.special_request)dst.special_request=(dst.special_request+" · "+src.special_request).replace(/^ · /,"");
    src.status="cancelada";src.pending_sync=true;dst.pending_sync=true;localRecalc(dst);
    return {ok:true,offline:true,message:"Cuentas unidas."};
  }
  if(action==="table_split"){ const o=find(); if(!o)throw new Error("Comanda no encontrada.");
    if(orderPaidTotal(o)>0)
      throw new Error("No se puede dividir la cuenta en mesas: ya tiene pagos parciales registrados.");
    const moved=[];
    for(const sel of (p.items||[])){ const it=o.items.find(i=>i.id===sel.item_id); if(!it)continue;
      const qty=Math.min(Number(sel.qty)||it.qty,it.qty);
      moved.push({...it,id:crypto.randomUUID(),qty,is_new:false});
      it.qty-=qty; }
    o.items=o.items.filter(i=>i.qty>0);
    const no={...o,id:p.client_ref||crypto.randomUUID(),folio:"sin conexión",
      table_no:p.table_no||null,table_label:p.table_no?"Mesa "+p.table_no:"",
      joined_table_nos:[],table_log:[],
      delivery_fee_waived:orderTypeOf(o)==="a_domicilio"?true:!!o.delivery_fee_waived,
      delivery_payment_method:null,delivery_cash_tendered:null,
      delivery_payment_set_by:null,delivery_payment_set_by_name:"",delivery_payment_set_at:null,
      delivery_assigned_to:null,delivery_assigned_name:"",delivery_status:"pendiente",
      delivery_started_at:null,delivery_delivered_at:null,delivery_delivered_by:null,
      delivery_delivered_by_name:"",
      items:moved,payments:[],status:o.status==="pagada"?"cobrar":o.status,
      extra_amount:0,discount:0,tip:0,created_at:new Date().toISOString(),pending_sync:true};
    o.pending_sync=true;localRecalc(o);localRecalc(no);S.orders.unshift(no);
    return {ok:true,order_id:no.id,offline:true,message:"Cuenta dividida."};
  }
  if(action==="product_update"){ const pr=(S.products||[]).find(x=>x.name===p.name);
    if(pr){ if(p.price!==undefined)pr.price=p.price;
      if(p.available!==undefined)pr.available=p.available; }
    return {ok:true,offline:true};
  }
  if(action==="cash_open"){
    if(!canManage())throw new Error("Solo administrador, súper administrador o gerencia abre la caja.");
    if(p.amount===null||p.amount===undefined||p.amount===""||Number.isNaN(Number(p.amount))||Number(p.amount)<0)
      throw new Error("Escribe con cuánto se inicia la caja (puede ser $0).");
    if(!cashOpeningToday())
      S.cash_opening={business_date:businessToday(),opening_amount:Number(p.amount),
        opened_by:S.me.id,opened_by_name:S.me.name,opened_at:new Date().toISOString(),pending_sync:true};
    return {ok:true,offline:true,cash_opening:S.cash_opening,
      message:`Caja abierta con ${money(S.cash_opening.opening_amount)} (sin internet, se sincroniza al volver la red).`};
  }
  if(action==="delivery_assign"||action==="delivery_start"||action==="delivery_done"
      ||action==="delivery_payment_set"||action==="delivery_collect_done"){
    const o=find(); if(!o)throw new Error("Pedido no encontrado.");
    if(orderTypeOf(o)!=="a_domicilio"||o.status==="cancelada")
      throw new Error("Solo los pedidos a domicilio van a reparto.");
    localRecalc(o);
    const remaining=orderRemaining(o);
    if(action==="delivery_payment_set"){
      if(!canManage()&&!canDeliver())throw new Error("No tienes permiso de reparto.");
      if(!canManage()&&o.delivery_assigned_to&&o.delivery_assigned_to!==S.me.id)
        throw new Error("Este reparto ya lo tomó otra persona.");
      if(deliveryStatusOf(o)==="entregado")throw new Error("Ese pedido ya se entregó.");
      if(!["lista","cobrar","en_ruta"].includes(o.status)&&deliveryStatusOf(o)!=="en_ruta")
        throw new Error("Indica el pago/cambio cuando la orden esté terminada y antes de salir a reparto.");
      if(remaining<=0.001)throw new Error("Este pedido ya está pagado; el repartidor solo confirma la entrega.");
      const method=p.method;
      if(!["efectivo","transferencia"].includes(method))
        throw new Error("Indica si paga en efectivo al entregar o si ya pagó por transferencia.");
      let tendered=null;
      if(method==="efectivo"){
        tendered=roundMoney(p.cash_tendered);
        if(!(tendered>0)||tendered+0.001<remaining)
          throw new Error(`Escribe con cuánto paga: debe cubrir el saldo de ${money(remaining)} para calcular el cambio.`);
      }
      o.delivery_payment_method=method; o.delivery_cash_tendered=tendered;
      o.delivery_payment_set_by=S.me.id; o.delivery_payment_set_by_name=S.me.name;
      o.delivery_payment_set_at=new Date().toISOString(); o.pending_sync=true;
      return {ok:true,offline:true,order_id:o.id,folio:o.folio,
        delivery_payment_method:method,delivery_cash_tendered:tendered,
        change_due:method==="efectivo"?roundMoney(tendered-remaining):0,
        message:method==="efectivo"
          ?`Indicado: paga con ${money(tendered)} · llevar cambio de ${money(tendered-remaining)}.`
          :"Indicado: ya pagó por transferencia; el repartidor solo confirma la entrega."};
    }
    if(action==="delivery_assign"){
      const target=(S.users||[]).find(u=>u.id===(p.user_id||S.me.id));
      if(!canManage()&&(p.user_id&&p.user_id!==S.me.id))
        throw new Error("Solo puedes tomar el reparto para ti.");
      if(!canDeliver()&&!canManage())throw new Error("No tienes permiso de reparto.");
      o.delivery_assigned_to=p.user_id||S.me.id;
      o.delivery_assigned_name=target?.name||S.me.name;
      if(deliveryStatusOf(o)==="entregado"){o.delivery_status="pendiente";
        o.delivery_delivered_at=null;o.delivery_delivered_by=null;o.delivery_delivered_by_name="";}
      o.pending_sync=true;
      return {ok:true,offline:true,message:`Reparto asignado a ${o.delivery_assigned_name}.`};
    }
    if(action==="delivery_start"){
      if(!canDeliver())throw new Error("No tienes permiso de reparto.");
      if(o.delivery_assigned_to&&o.delivery_assigned_to!==S.me.id&&!canManage())
        throw new Error("Este reparto ya lo tomó otra persona.");
      if(deliveryStatusOf(o)==="entregado")throw new Error("Ese pedido ya se entregó.");
      if(!["lista","cobrar","pagada"].includes(o.status))
        throw new Error("El pedido todavía no está terminado: sale a reparto cuando esté listo.");
      if(!deliveryPaymentReady(o))
        throw new Error("Antes de salir a reparto indica si paga en efectivo (con cuánto, para llevar cambio) o si ya pagó por transferencia.");
      o.delivery_assigned_to=S.me.id; o.delivery_assigned_name=S.me.name;
      o.delivery_status="en_ruta"; o.delivery_started_at=new Date().toISOString();
      o.pending_sync=true;
      return {ok:true,offline:true,message:`Ruta iniciada: pedido #${o.folio} en camino.`};
    }
    if(action==="delivery_collect_done"){
      if(!canDeliver()&&!canManage())throw new Error("No tienes permiso de reparto.");
      if(o.delivery_assigned_to&&o.delivery_assigned_to!==S.me.id&&!canManage())
        throw new Error("Solo quien lleva el reparto puede cobrarlo y confirmar la entrega.");
      if(deliveryStatusOf(o)!=="en_ruta")
        throw new Error("Primero empieza el reparto; el cobro se confirma al entregar.");
      if(deliveryPaymentMethodOf(o)!=="efectivo")
        throw new Error("Este pedido no va en efectivo: si fue transferencia, solo confirma la entrega.");
      if(!(remaining>0.001))throw new Error("Este pedido ya está pagado; solo confirma la entrega.");
      const tip=parseDeliveryTip(o,p);
      const received=roundMoney(p.cash_received);
      if(!(received>0)||received+0.001<remaining+tip)
        throw new Error(`El monto recibido es menor al saldo de ${money(remaining)}${tip?` más propina de ${money(tip)}`:""}. No se puede cobrar.`);
      const now=new Date().toISOString();
      applyDeliveryTip(o,tip,S.me);
      o.payments=o.payments||[];
      o.payments.push({id:crypto.randomUUID(),method:"efectivo",amount:remaining,
        split_mode:null,payer_label:"Reparto · efectivo",split_index:null,items:[],
        created_by:S.me.id,created_at:now});
      o.status="pagada"; o.paid_at=now; o.charged_by=S.me.id; o.charged_by_name=S.me.name;
      o.delivery_status="entregado"; o.delivery_delivered_at=now;
      o.delivery_delivered_by=S.me.id; o.delivery_delivered_by_name=S.me.name;
      o.pending_sync=true;
      return {ok:true,offline:true,order_id:o.id,folio:o.folio,paid_total:orderPaidTotal(o),
        remaining:0,completed:true,change:roundMoney(received-remaining-tip),delivery_tip:tip,
        message:`Pedido #${o.folio} cobrado en efectivo y entregado${tip?` · propina del repartidor ${money(tip)}`:"."} ¡Buen trabajo!`};
    }
    if(!canDeliver()&&!canManage())throw new Error("No tienes permiso de reparto.");
    if(o.delivery_assigned_to&&o.delivery_assigned_to!==S.me.id&&!canManage())
      throw new Error("Solo quien lleva el reparto puede marcarlo entregado.");
    if(remaining>0.001&&deliveryPaymentMethodOf(o)==="efectivo")
      throw new Error("Este pedido va en efectivo: cobra el saldo y confirma la entrega.");
    if(remaining>0.001&&!deliveryPaymentMethodOf(o))
      throw new Error("Antes de entregar indica si paga en efectivo o si ya pagó por transferencia.");
    applyDeliveryTip(o,parseDeliveryTip(o,p),S.me);
    o.delivery_status="entregado"; o.delivery_delivered_at=new Date().toISOString();
    o.delivery_delivered_by=S.me.id; o.delivery_delivered_by_name=S.me.name;
    if(o.status==="lista")o.status="cobrar";
    o.pending_sync=true;
    return {ok:true,offline:true,message:`Pedido #${o.folio} entregado. ¡Buen trabajo!`};
  }
  if(action==="expense_create"){ S.expenses.unshift({id:crypto.randomUUID(),concept:p.concept,
    category:p.category||"gasto",amount:p.amount,is_test:testModeOn(),created_at:new Date().toISOString()});
    return {ok:true,offline:true};
  }
  throw new Error("Esa acción necesita internet.");
}
async function syncOfflineQueue(manual){
  if(DEMO||syncingQueue||!token)return;
  const q=offlineQueue(); if(!q.length){updateOfflineBar();return;}
  syncingQueue=true;
  try{
    while(offlineQueue().length){
      const item=offlineQueue()[0];
      try{
        const rr=await rpc("pos_action",{p_token:token,p_action:item.action,p_payload:item.payload});
        if(rr&&rr.ok===false)throw new Error(rr.error||"Acción rechazada por el servidor.");
        saveOfflineQueue(offlineQueue().slice(1));
      }catch(e){
        if(isNetworkError(e)){ offlineMode=true; updateOfflineBar(); return; }
        /* Rechazo del servidor: se aparta para revisión, no se reintenta solo. */
        const failed=offlineFailed();
        failed.push({...item,error:e.message,at:new Date().toISOString()});
        localStorage.setItem(OFFLINE_FAILED_KEY,JSON.stringify(failed));
        saveOfflineQueue(offlineQueue().slice(1));
        toast("Un cambio sin internet fue rechazado al sincronizar. Revisa el aviso superior.");
      }
    }
    offlineMode=false;
    toast("✅ Cambios sin internet sincronizados.");
    await refresh(true);
  }finally{ syncingQueue=false; updateOfflineBar(); }
}
window.addEventListener("online",()=>{ offlineMode=false; updateOfflineBar(); syncOfflineQueue(); });
window.addEventListener("offline",()=>{ offlineMode=true; updateOfflineBar(); });

let pendingSyncRender=false;
let drawerOpenedAt=0;
function userIsInteracting(){
  const ae=document.activeElement;
  if(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)&&!ae.disabled)return true;
  const modal=$("#modal"); if(modal&&!modal.classList.contains("hidden"))return true;
  const drawer=$("#drawer"); if(drawer&&!drawer.classList.contains("hidden"))return true;
  return false;
}
document.addEventListener("focusout",()=>{
  setTimeout(()=>{ if(pendingSyncRender&&!userIsInteracting()){
    pendingSyncRender=false; const y=window.scrollY; render(); if(y)window.scrollTo(0,y);
  }},60);
});
async function refresh(silent){
  if(!token) return;
  try{
    if(DEMO){ const db=Demo.load(); if(!db) throw new Error("demo");
      if(db.sessionSetupExpiresAt&&Date.now()>new Date(db.sessionSetupExpiresAt).getTime()){
        endSetupSession(); return; }
      S=demoState(db); }
    else {
      if(offlineQueue().length)await syncOfflineQueue();
      S = await rpc("pos_get_state",{p_token:token});
      offlineMode=false; cacheState();
    }
    if(pendingWelcome){
      pendingWelcome=false;
      view=isServicio()?"venta":"preparacion"; window.scrollTo(0,0);
      render(); await showWelcome(); render();
    }else if(silent&&userIsInteracting()){
      /* Sincronización en segundo plano: NO re-renderizar mientras la
         persona escribe o tiene un modal abierto, porque innerHTML
         destruye el campo enfocado, borra lo tecleado y cierra el
         teclado (Chris: "no me deja escribir nada"). El estado S ya
         quedó actualizado; se pinta al salir del campo. */
      pendingSyncRender=true; updateOfflineBar();
    }else{
      const y=window.scrollY; render();
      if(silent&&y)window.scrollTo(0,y);
    }
    armSetupTimer();
    checkConsumptionPopup(); checkNewOrderNotifications(); checkPrepTimerNotifications(); checkCreatorOrderNotifications(); checkDeliveryDeliveredNotifications();
  }catch(e){
    if(!DEMO&&isNetworkError(e)){
      offlineMode=true;
      if(!S)S=loadCachedState();
      if(S){ render(); updateOfflineBar(); return; }
    }
    if(/configuración terminó|Sesión vencida/.test(e.message)&&S?.me?.setup_only){ endSetupSession(e.message); return; }
    if(!silent){ token=""; pendingWelcome=false; localStorage.removeItem("crepi_token"); renderAuth(); toast(e.message); }
    else updateOfflineBar();
  }
}
async function act(action,payload,options){
  payload={...(payload||{})};
  if(!DEMO&&QUEUEABLE_ACTIONS.has(action)&&!payload.client_ref)
    payload.client_ref=crypto.randomUUID();
  /* Sin red conocida: se guarda local y se encola sin esperar al servidor. */
  if(!DEMO&&(offlineMode||!navigator.onLine)&&QUEUEABLE_ACTIONS.has(action)){
    const r=applyLocalAction(action,payload);
    const q=offlineQueue(); q.push({action,payload:{...payload,queued_at:new Date().toISOString()},at:new Date().toISOString()});
    saveOfflineQueue(q); cacheState();
    if(r.message&&!options?.quietMessage)toast(r.message);
    render(); updateOfflineBar(); checkCreatorOrderNotifications(); checkDeliveryDeliveredNotifications(); return r;
  }
  try{
    const r = DEMO ? demoAction(action,payload) : await rpc("pos_action",{p_token:token,p_action:action,p_payload:payload});
    if(r&&r.ok===false)throw new Error(r.error||"Acción rechazada por el servidor.");
    if(r && r.message && !options?.quietMessage) toast(r.message);
    await refresh(true); return r;
  }catch(e){
    if(!DEMO&&isNetworkError(e)&&QUEUEABLE_ACTIONS.has(action)){
      offlineMode=true;
      const r=applyLocalAction(action,payload);
      const q=offlineQueue(); q.push({action,payload:{...payload,queued_at:new Date().toISOString()},at:new Date().toISOString()});
      saveOfflineQueue(q); cacheState();
      if(r.message&&!options?.quietMessage)toast(r.message);
      render(); updateOfflineBar(); checkCreatorOrderNotifications(); checkDeliveryDeliveredNotifications(); return r;
    }
    toast(e.message); throw e;
  }
}

/* ---------------- Demo: estado y acciones mínimas ---------------- */
function demoMe(db){ return db.users.find(u=>u.id===db.sessionUser) || null; }
function demoEnsure(db){
  db.settings={table_count:8,qr_enabled:true,qr_token:"demo-qr-token",mp_point_enabled:false,mp_terminal_id:"",test_mode:false,hours:JSON.parse(JSON.stringify(DEFAULT_HOURS)),holidays:[],...db.settings};
  db.settings.hours=normalizeHours(db.settings.hours);
  db.settings.holidays=normalizeHolidays(db.settings.holidays);
  db.accessRequests=db.accessRequests||[];
  db.activityLog=db.activityLog||[];
  db.terminalPayments=db.terminalPayments||[];
  db.productOverrides=db.productOverrides||{};
  db.cashOpenings=db.cashOpenings||[];
  return db;
}

/* ---------------- Informe de registros (registro de actividad) ----------------
   Dentro de Usuarios, subcategoría "Informe de registros", solo súper
   administrador y administradores. Guarda entradas, intentos, PIN
   incorrecto, accesos fuera de horario, PIN/avatar, configuración,
   horarios/feriados, usuarios/permisos, modo prueba, comandas, cobros,
   propinas, entregas, gastos, almacén/agotados, mesas y caja.
   Retención 90 días con limpieza automática. Nunca PINs ni secretos. */
const ACTIVITY_CATEGORIES=[["","Todos los tipos"],["acceso","Acceso / entradas"],
 ["usuarios","Usuarios y permisos"],["configuracion","Configuración / horarios"],
 ["pedidos","Comandas"],["cobros","Cobros y propinas"],["reparto","Reparto"],
 ["almacen","Almacén / agotados"],["mesas","Mesas"],["caja","Caja y gastos"],
 ["sistema","Sistema / modo prueba"]];
const ACTIVITY_CATEGORY_LABELS=Object.fromEntries(ACTIVITY_CATEGORIES);
function activityDetails(p,r){
  const keys=["status","minutes","amount","total","method","concept","category",
   "name","email","role","active","can_deliver","avatar","enabled","approve",
   "available","price","qty","total_cost","product_name","table_no","to_table_no",
   "discount","tip","extra_amount","extra_concept","delivery_tip","cash_received",
   "cash_tendered","order_type","prep_minutes","table_count","qr_enabled",
   "mp_point_enabled","business_name","whatsapp","accept","folio","change",
   "remaining","paid_total","completed","estimated_minutes","queue_ahead","already_opened"];
  const d={};
  for(const k of keys){ if(p&&p[k]!==undefined)d[k]=p[k];
    else if(r&&r[k]!==undefined)d[k]=r[k]; }
  if(Array.isArray(p?.payments))d.payments=p.payments.map(x=>({method:x.method,amount:x.amount}));
  if(Array.isArray(p?.items))d.items=p.items.map(x=>({name:x.name,qty:x.qty}));
  return d;
}
function activityDescribe(action,p,r,db,namesBefore){
  p=p||{}; r=r||{};
  const order=db?.orders?.find(o=>o.id===(p.order_id||r.order_id));
  const folio=order?.folio??r.folio??null;
  const targetId=p.user_id||p.worker_id||p.delivery_assigned_to;
  let target=(targetId&&(namesBefore?.[targetId]||db?.users?.find(u=>u.id===targetId)?.name))||p.name||p.email||"";
  if(action==="access_request_decide"){
    const req=db?.accessRequests?.find(x=>x.id===p.request_id);
    target=(req&&(namesBefore?.[req.user_id]||db?.users?.find(u=>u.id===req.user_id)?.name))||target;
  }
  let event=action,cat="sistema",desc="Acción: "+action;
  const M={
   cash_open:["apertura_caja","caja",`Abrió la caja del día con ${money(p.amount)}`],
   create_order:["comanda_creada","pedidos","Creó una comanda"],
   add_items:["comanda_productos_agregados","pedidos","Agregó productos a una comanda"],
   update_order:["comanda_editada","pedidos","Editó una comanda (descuento/propina/extra/nota)"],
   charge:["cobro","cobros","Cobró una comanda"],
   terminal_demo_paid:["cobro_terminal","cobros","Cobró con terminal (demo)"],
   invite_user:["usuario_invitado","usuarios","Invitó a un usuario"],
   update_user:["usuario_editado","usuarios","Editó un usuario o sus permisos"],
   delete_user:["usuario_eliminado","usuarios","Eliminó un usuario"],
   reset_pin:["pin_restablecido","usuarios","Restableció el PIN de un usuario"],
   approve_device:["primer_acceso_aprobado","acceso","Aprobó el primer acceso de un usuario"],
   release_device:["dispositivo_liberado","usuarios","Liberó el dispositivo de un usuario"],
   set_avatar:["avatar_elegido","usuarios",`Eligió su avatar (${p.avatar||""})`],
   product_update:["producto_editado","almacen","Editó un producto"],
   inventory_upsert:["insumo_editado","almacen",`Agregó o editó un insumo: ${p.name||""}`],
   inventory_delete:["insumo_eliminado","almacen","Eliminó un insumo del almacén"],
   purchase:["compra_insumo","almacen","Registró compra de insumo"],
   recipe_set:["receta_editada","almacen",`Editó la receta de: ${p.product_name||""}`],
   expense_create:["gasto_registrado","caja",`Registró un gasto: ${p.concept||""} ${money(p.amount)}`],
   expense_delete:["gasto_eliminado","caja","Eliminó un gasto"],
   create_consumption:["consumo_equipo_creado","pedidos","Creó un consumo del equipo"],
   cancel_consumption:["consumo_equipo_cancelado","pedidos","Canceló un consumo del equipo"],
   delivery_assign:["reparto_asignado","reparto","Asignó o tomó un reparto"],
   delivery_payment_set:["reparto_pago_indicado","reparto",`Indicó cómo paga el cliente a domicilio (${p.method||""})`],
   delivery_start:["reparto_iniciado","reparto","Salió a repartir un pedido"],
   delivery_collect_done:["reparto_cobrado_entregado","reparto","Cobró en domicilio y confirmó entregado"],
   delivery_done:["reparto_entregado","reparto","Confirmó un pedido entregado"],
   table_move:["mesa_cambiada","mesas","Cambió una comanda de mesa"],
   table_join:["mesas_juntadas","mesas","Juntó mesas"],
   table_merge:["cuentas_unidas","mesas","Unió cuentas de mesas"],
   table_split:["mesas_separadas","mesas","Separó mesas o dividió la cuenta"]};
  if(M[action])[event,cat,desc]=M[action];
  if(action==="set_status"){ cat="pedidos";
    const S2={aceptado:["comanda_aceptada","Aceptó una comanda (a preparación)"],
     preparacion:["comanda_aceptada","Aceptó una comanda (a preparación)"],
     add_minutes:["comanda_tiempo_agregado",`Agregó ${p.minutes||""} minutos de preparación`],
     lista:["comanda_lista","Marcó una comanda como lista"],
     cobrar:["comanda_por_cobrar","Pasó una comanda a Cobrar"],
     cerrar:["comanda_cerrada","Cerró su comanda"],
     cancelada:["comanda_cancelada","Canceló una comanda"]};
    [event,desc]=S2[p.status]||["comanda_estado",`Cambió el estado de una comanda a ${p.status||""}`];
  }
  if(action==="access_request_decide"){ cat="acceso";
    event=p.approve?"acceso_fuera_horario_aprobado":"acceso_fuera_horario_rechazado";
    desc=p.approve?"Aprobó un acceso fuera de horario":"Rechazó un acceso fuera de horario"; }
  if(action==="test_mode_set"){ cat="sistema";
    event=p.enabled?"modo_prueba_activado":"modo_prueba_desactivado";
    desc=p.enabled?"Activó el modo prueba":"Desactivó el modo prueba (se borró lo de prueba)"; }
  if(action==="settings_update"){ cat="configuracion";
    if(p.hours!==undefined&&p.holidays!==undefined){event="horarios_y_feriados_editados";desc="Editó horarios de operación y feriados/festivos";}
    else if(p.hours!==undefined){event="horarios_editados";desc="Editó los horarios de operación";}
    else if(p.holidays!==undefined){event="feriados_editados";desc="Editó los horarios feriados/festivos";}
    else{event="configuracion_editada";desc="Editó la configuración";} }
  if(action==="product_update"){ cat="almacen";
    if(p.available===false){event="producto_agotado";desc=`Marcó como agotado: ${p.name||""}`;}
    else if(p.available===true){event="producto_disponible";desc=`Marcó disponible de nuevo: ${p.name||""}`;}
    else{event="producto_precio_editado";desc=`Editó el precio de: ${p.name||""}`;} }
  if(action==="respond_consumption"){ cat="pedidos";
    event=p.accept?"consumo_equipo_confirmado":"consumo_equipo_rechazado";
    desc=p.accept?"Confirmó su consumo del equipo con su PIN":"Rechazó su consumo del equipo"; }
  const details=activityDetails(p,r);
  if(action==="settings_update")details.campos=Object.keys(p).filter(k=>!["client_ref","queued_at"].includes(k));
  if(folio){desc+=` · Pedido #${folio}`;details.folio=folio;}
  if(target){desc+=` · ${target}`;details.usuario_afectado=target;}
  if(Number(p.delivery_tip)>0)desc+=` · propina del repartidor ${money(p.delivery_tip)}`;
  if(Number(p.tip)>0&&["charge","update_order"].includes(action))desc+=` · propina ${money(p.tip)}`;
  return {event_type:event,category:cat,description:desc,details};
}
function demoLog(db,user,event,cat,desc,details){
  demoEnsure(db);
  const cutoff=Date.now()-90*24*3600*1000;
  db.activityLog=(db.activityLog||[]).filter(a=>new Date(a.created_at).getTime()>=cutoff);
  const clean={...(details||{})};
  for(const k of ["pin","pin_hash","password","token","setup_token","secret","qr_token","access_token","client_ref"])delete clean[k];
  db.activityLog.unshift({id:crypto.randomUUID(),created_at:new Date().toISOString(),
    user_id:user?.id||null,user_name:user?.name||"",user_email:user?.email||"",
    user_role:user?.role||"",event_type:event,category:cat,description:desc,
    details:clean,device_id:deviceId,is_test:!!db.settings?.test_mode});
  if(db.activityLog.length>5000)db.activityLog.length=5000;
}

function demoState(db){
  demoEnsure(db);
  const me=demoMe(db);
  const admin=["super_administrador","administrador"].includes(me.role);
  const today=new Date(); today.setHours(0,0,0,0);
  return {me:{id:me.id,name:me.name,email:me.email,role:me.role,can_deliver:!!me.can_deliver,avatar:me.avatar||"",setup_only:!!db.sessionSetupExpiresAt,setup_expires_at:db.sessionSetupExpiresAt||null,pending_approval:!me.approved}, settings:db.settings, access_requests:admin?(db.accessRequests||[]).filter(r=>r.status==="pendiente").map(r=>({...r,user_name:(db.users.find(u=>u.id===r.user_id)||{}).name||"",user_email:(db.users.find(u=>u.id===r.user_id)||{}).email||"",user_role:(db.users.find(u=>u.id===r.user_id)||{}).role||""})):[], terminal_payments:db.terminalPayments||[],
    cash_opening: ["super_administrador","administrador","gerencia"].includes(me.role)
      ? (db.cashOpenings.find(c=>c.business_date===businessToday())||null) : null,
    products:Demo.products(db),
    orders: me.role==="servicio" ? db.orders.filter(o=>(o.created_by===me.id&&[...SERVICIO_ACTIVE_STATUSES,...SERVICIO_FINISHED_STATUSES].includes(o.status))
        ||(me.can_deliver&&o.order_type==="a_domicilio"&&o.status!=="cancelada")) : db.orders,
    occupied_tables:[...new Set(db.orders.filter(o=>!["pagada","cancelada"].includes(o.status)).flatMap(o=>orderTables(o)))],
    inventory: admin?db.inventory:[], recipes: admin?db.recipes:[],
    expenses: admin?db.expenses : me.role==="gerencia" ? db.expenses.filter(e=>new Date(e.created_at)>=today) : [],
    consumptions: admin?db.consumptions:db.consumptions.filter(c=>c.worker_id===me.id),
    users: ["super_administrador","administrador"].includes(me.role) ? db.users.map(u=>({id:u.id,name:u.name,email:u.email,role:u.role,active:u.active,can_deliver:!!u.can_deliver,avatar:u.avatar||"",has_pin:!!u.pin,device_id:u.device,device_approved:u.approved,device_label:"demo"}))
                                     : me.role==="gerencia" ? db.users.filter(u=>u.active).map(u=>({id:u.id,name:u.name,role:u.role,can_deliver:!!u.can_deliver,avatar:u.avatar||""}))
                                     : [{id:me.id,name:me.name,role:me.role,can_deliver:!!me.can_deliver,avatar:me.avatar||""}]};
}
function demoRecalc(db,o){
  const sub=o.items.reduce((a,i)=>a+i.unit_price*i.qty,0);
  const fee=applyDeliveryFee(o,sub);
  o.reference_total=roundMoney(sub+Number(o.extra_amount||0)+fee);
  o.total=o.is_staff_consumption?0:roundMoney(Math.max(sub+Number(o.extra_amount||0)-Number(o.discount||0),0)+fee+Number(o.tip||0));
}
function demoItems(items,isNew,db){
  const prods=Demo.products(db);
  return items.map(i=>{ const p=prods.find(x=>x.name===i.name);
    if(!p||p.available===false) throw new Error("Producto agotado o no disponible: "+i.name);
    validateComboItemOptions(p.name,i.qty||1,i.options||[]);
    return {id:crypto.randomUUID(),product_name:p.name,category:p.category,unit_price:p.price,qty:i.qty||1,options:i.options||[],note:i.note||"",is_new:!!isNew,created_at:new Date().toISOString()}; });
}
function demoActionImpl(action,p){
  const db=demoEnsure(Demo.load()); const me=demoMe(db);
  const admin=["super_administrador","administrador"].includes(me.role);
  const sup=me.role==="super_administrador";
  const manage=["super_administrador","administrador","gerencia"].includes(me.role);
  const needAdmin=()=>{ if(!admin) throw new Error("Solo el administrador o súper administrador."); };
  const needManage=()=>{ if(!manage) throw new Error("Tu rol solo puede agregar comandas nuevas para cocina."); };
  const guardTarget=id=>{ const t=db.users.find(x=>x.id===id);
    if(t&&["super_administrador","administrador"].includes(t.role)&&!sup&&t.id!==me.id)
      throw new Error("Solo el súper administrador modifica administradores."); return t; };
  const findOrder=()=>db.orders.find(o=>o.id===p.order_id);
  let r={ok:true};
  if(db.sessionSetupExpiresAt){
    if(Date.now()>new Date(db.sessionSetupExpiresAt).getTime())
      throw new Error("Tu tiempo de configuración terminó. Vuelve a iniciar sesión.");
    if(action!=="set_avatar")
      throw new Error("Estás en tus 2 minutos de configuración: solo puedes elegir tu avatar y datos iniciales.");
  }
  if(!me.approved&&action!=="set_avatar")
    throw new Error("Tu primer acceso está pendiente de aprobación del administrador.");
  if(manage&&["create_order","add_items","set_status","charge","delivery_collect_done","update_order",
      "table_move","table_join","table_merge","table_split","expense_create",
      "expense_delete","create_consumption","cancel_consumption","purchase"].includes(action)
      &&!db.cashOpenings.some(c=>c.business_date===businessToday()))
    throw new Error("Primero abre la caja del día: sin abrir caja no se puede continuar operaciones.");
  if(action==="cash_open"){
    needManage();
    if(p.amount===null||p.amount===undefined||p.amount===""||Number.isNaN(Number(p.amount))||Number(p.amount)<0)
      throw new Error("Escribe con cuánto se inicia la caja (puede ser $0).");
    let co=db.cashOpenings.find(c=>c.business_date===businessToday());
    const already=!!co;
    if(!co){ co={id:crypto.randomUUID(),business_date:businessToday(),opening_amount:Number(p.amount),
      opened_by:me.id,opened_by_name:me.name,opened_at:new Date().toISOString()};
      db.cashOpenings.push({...co,is_test:!!db.settings.test_mode}); co=db.cashOpenings[db.cashOpenings.length-1]; }
    Demo.save(db);
    return {ok:true,already_opened:already,cash_opening:co,
      message:already?`La caja de hoy ya estaba abierta con ${money(co.opening_amount)} por ${co.opened_by_name||"otro usuario"}.`
                     :`Caja abierta con ${money(co.opening_amount)}.`};
  }
  if(action==="create_order"){
    const queueAhead=activeQueueAhead(db.orders);
    const estimated=estimatedMinutes(queueAhead,db.settings.prep_minutes);
    const orderType=["para_llevar","a_domicilio"].includes(p.order_type)?p.order_type:"comer_aqui";
    const delivery={name:String(p.delivery_name||"").trim(),phone:String(p.delivery_phone||"").trim(),
      address:String(p.delivery_address||"").trim(),references:String(p.delivery_references||"").trim(),
      mapsUrl:String(p.delivery_maps_url||"").trim(),lat:p.delivery_lat??null,lng:p.delivery_lng??null,
      locationConfirmed:!!p.delivery_location_confirmed};
    if(orderType==="a_domicilio"&&(!delivery.name||delivery.phone.replace(/\D/g,"").length<10||!delivery.address))
      throw new Error("Para A domicilio se requiere nombre, teléfono válido y dirección.");
    if(orderType==="a_domicilio"&&delivery.mapsUrl&&!normalizeMapsUrl(delivery.mapsUrl))
      throw new Error("El enlace de ubicación debe ser de Google Maps.");
    if(orderType==="a_domicilio"&&((delivery.lat==null)!==(delivery.lng==null)||(delivery.lat!=null&&!validCoords(delivery.lat,delivery.lng))))
      throw new Error("Las coordenadas del punto exacto no son válidas.");
    requireDeliveryRouteCalculated(orderType,deliveryCoords(delivery)?.lat,
      deliveryCoords(delivery)?.lng,!!p.delivery_route_calculated);
    if(p.client_ref){ const dup=db.orders.find(x=>x.client_ref===p.client_ref);
      if(dup)return {ok:true,order_id:dup.id,folio:dup.folio,queue_ahead:dup.queue_ahead,
        estimated_minutes:dup.estimated_minutes,order_type:dup.order_type,
        message:`Pedido recibido, tiempo estimado: ${dup.estimated_minutes} minutos`}; }
    const tableNo=p.table_no?Number(p.table_no):null;
    if(tableNo&&(tableNo<1||tableNo>Number(db.settings.table_count||0)))throw new Error("Esa mesa no existe.");
    const o={id:p.client_ref||crypto.randomUUID(),client_ref:p.client_ref||null,folio:++db.folio,customer:p.customer||"",
      table_no:orderType==="a_domicilio"?null:tableNo,
      table_label:orderType==="a_domicilio"?"":(tableNo?"Mesa "+tableNo:(p.table_label||"")),order_type:orderType,
      joined_table_nos:[],table_log:[],
      source:p.source==="qr"?"qr":"pos",
      delivery_name:orderType==="a_domicilio"?delivery.name:"",delivery_phone:orderType==="a_domicilio"?delivery.phone:"",
      delivery_address:orderType==="a_domicilio"?delivery.address:"",delivery_references:orderType==="a_domicilio"?delivery.references:"",
      delivery_maps_url:orderType==="a_domicilio"?(normalizeMapsUrl(delivery.mapsUrl)||""):"",
      delivery_lat:orderType==="a_domicilio"?(deliveryCoords(delivery)?.lat??null):null,
      delivery_lng:orderType==="a_domicilio"?(deliveryCoords(delivery)?.lng??null):null,
      delivery_location_confirmed:orderType==="a_domicilio"&&delivery.locationConfirmed,
      delivery_distance_m:null,delivery_fee:0,delivery_fee_waived:false,delivery_route_calculated:orderType==="a_domicilio"&&!!p.delivery_route_calculated,status:"espera",
      special_request:p.special_request||"",
      extra_amount:me.role==="servicio"?0:(p.extra_amount||0),extra_concept:me.role==="servicio"?"":(p.extra_concept||""),
      discount:me.role==="servicio"?0:(p.discount||0),tip:me.role==="servicio"?0:(p.tip||0),is_staff_consumption:false,created_by:me.id,created_by_name:me.name,
      estimated_minutes:estimated,queue_ahead:queueAhead,prep_minutes:estimated,prep_extra_minutes:0,delivery_payment_method:null,delivery_cash_tendered:null,delivery_payment_set_by:null,delivery_payment_set_by_name:"",delivery_payment_set_at:null,delivery_assigned_to:null,delivery_assigned_name:"",delivery_status:"pendiente",delivery_started_at:null,delivery_delivered_at:null,delivery_delivered_by:null,delivery_delivered_by_name:"",items:demoItems(p.items,false,db),payments:[],is_test:!!db.settings.test_mode,delivery_tip:0,delivery_tip_by:null,delivery_tip_by_name:"",delivery_tip_at:null,created_at:new Date().toISOString()};
    demoRecalc(db,o); db.orders.unshift(o);
    r={ok:true,order_id:o.id,folio:o.folio,queue_ahead:queueAhead,estimated_minutes:estimated,order_type:o.order_type,
       delivery_name:o.delivery_name,delivery_phone:o.delivery_phone,delivery_address:o.delivery_address,delivery_references:o.delivery_references,
       delivery_maps_url:o.delivery_maps_url,delivery_lat:o.delivery_lat,delivery_lng:o.delivery_lng,
       delivery_location_confirmed:o.delivery_location_confirmed,
       delivery_distance_m:o.delivery_distance_m,delivery_fee:o.delivery_fee,
       delivery_fee_waived:!!o.delivery_fee_waived,delivery_route_calculated:!!o.delivery_route_calculated,
       delivery_purchase_subtotal:orderItemsSubtotal(o),total:o.total,
       message:`Pedido recibido, tiempo estimado: ${estimated} minutos`};
  } else if(action==="add_items"){ const o=findOrder();
    if(!o)throw new Error("Comanda no disponible.");
    if(me.role==="servicio"){
      if(o.created_by!==me.id||!SERVICIO_ACTIVE_STATUSES.includes(o.status))
        throw new Error("Solo puedes agregar productos a tus comandas activas.");
    }else{
      needManage();
      if(["pagada","cancelada"].includes(o.status))throw new Error("Comanda no disponible.");
    }
    const nextOrderType=["comer_aqui","para_llevar","a_domicilio"].includes(p.order_type)?p.order_type:orderTypeOf(o);
    const nextDelivery={
      name:String(p.delivery_name??o.delivery_name??"").trim(),
      phone:String(p.delivery_phone??o.delivery_phone??"").trim(),
      address:String(p.delivery_address??o.delivery_address??"").trim(),
      references:String(p.delivery_references??o.delivery_references??"").trim(),
      mapsUrl:String(p.delivery_maps_url??o.delivery_maps_url??"").trim(),
      lat:p.delivery_lat!==undefined?p.delivery_lat:(o.delivery_lat??null),
      lng:p.delivery_lng!==undefined?p.delivery_lng:(o.delivery_lng??null),
      locationConfirmed:p.delivery_location_confirmed!==undefined?!!p.delivery_location_confirmed:!!o.delivery_location_confirmed};
    if(nextOrderType==="a_domicilio"&&(!nextDelivery.name||nextDelivery.phone.replace(/\D/g,"").length<10||!nextDelivery.address))
      throw new Error("Para A domicilio se requiere nombre, teléfono válido y dirección.");
    if(nextOrderType==="a_domicilio"&&nextDelivery.mapsUrl&&!normalizeMapsUrl(nextDelivery.mapsUrl))
      throw new Error("El enlace de ubicación debe ser de Google Maps.");
    if(nextOrderType==="a_domicilio"&&((nextDelivery.lat==null)!==(nextDelivery.lng==null)||(nextDelivery.lat!=null&&!validCoords(nextDelivery.lat,nextDelivery.lng))))
      throw new Error("Las coordenadas del punto exacto no son válidas.");
    requireDeliveryRouteCalculated(nextOrderType,deliveryCoords(nextDelivery)?.lat,
      deliveryCoords(nextDelivery)?.lng,
      p.delivery_route_calculated!==undefined?!!p.delivery_route_calculated:!!o.delivery_route_calculated,
      !!o.delivery_fee_waived);
    o.order_type=nextOrderType;
    o.delivery_name=nextOrderType==="a_domicilio"?nextDelivery.name:"";
    o.delivery_phone=nextOrderType==="a_domicilio"?nextDelivery.phone:"";
    o.delivery_address=nextOrderType==="a_domicilio"?nextDelivery.address:"";
    o.delivery_references=nextOrderType==="a_domicilio"?nextDelivery.references:"";
    o.delivery_maps_url=nextOrderType==="a_domicilio"?(normalizeMapsUrl(nextDelivery.mapsUrl)||""):"";
    o.delivery_lat=nextOrderType==="a_domicilio"?(deliveryCoords(nextDelivery)?.lat??null):null;
    o.delivery_lng=nextOrderType==="a_domicilio"?(deliveryCoords(nextDelivery)?.lng??null):null;
    o.delivery_location_confirmed=nextOrderType==="a_domicilio"&&nextDelivery.locationConfirmed;
    o.delivery_route_calculated=nextOrderType==="a_domicilio"
      &&(p.delivery_route_calculated!==undefined?!!p.delivery_route_calculated:!!o.delivery_route_calculated);
    if(nextOrderType!=="a_domicilio"){
      o.delivery_fee_waived=false;
      o.delivery_payment_method=null;o.delivery_cash_tendered=null;
      o.delivery_payment_set_by=null;o.delivery_payment_set_by_name="";o.delivery_payment_set_at=null;
    }
    o.items.push(...demoItems(p.items,true,db));
    if(p.special_request) o.special_request=(o.special_request+" · "+p.special_request).replace(/^ · /,"");
    const queueAhead=activeQueueAhead(db.orders,o.id);
    const estimated=estimatedMinutes(queueAhead,db.settings.prep_minutes);
    o.queue_ahead=queueAhead; o.estimated_minutes=estimated;
    if(["lista","cobrar"].includes(o.status)){
      o.status="espera";o.prep_started_at=null;o.ready_at=null;o.prep_minutes=estimated;
      if(deliveryStatusOf(o)==="entregado"){o.delivery_status="pendiente";
        o.delivery_delivered_at=null;o.delivery_delivered_by=null;o.delivery_delivered_by_name="";}
    }else if(o.status==="preparacion"){
      o.prep_minutes=Math.max(Number(o.prep_minutes||0),estimated);
    }else{
      o.prep_minutes=estimated;
    }
    demoRecalc(db,o);
    if(orderPaidTotal(o)>Number(o.total||0)+0.001)
      throw new Error("Con ese cambio el total quedaría menor a lo ya pagado. Revisa la comanda antes de agregar.");
    r={ok:true,order_id:o.id,folio:o.folio,queue_ahead:queueAhead,estimated_minutes:estimated,order_type:o.order_type||"comer_aqui",
       delivery_name:o.delivery_name||"",delivery_phone:o.delivery_phone||"",delivery_address:o.delivery_address||"",delivery_references:o.delivery_references||"",
       delivery_maps_url:o.delivery_maps_url||"",delivery_lat:o.delivery_lat??null,delivery_lng:o.delivery_lng??null,
       delivery_location_confirmed:!!o.delivery_location_confirmed,
       delivery_distance_m:o.delivery_distance_m,delivery_fee:o.delivery_fee,
       delivery_fee_waived:!!o.delivery_fee_waived,delivery_route_calculated:!!o.delivery_route_calculated,
       delivery_purchase_subtotal:orderItemsSubtotal(o),total:o.total,
       message:`Pedido recibido, tiempo estimado: ${estimated} minutos`};
  } else if(action==="set_status"){ const o=findOrder();
    if(!o)throw new Error("Comanda no encontrada.");
    if(p.status==="cerrar"){
      if(me.role==="servicio"&&(o.created_by!==me.id||!SERVICIO_ACTIVE_STATUSES.includes(o.status)))
        throw new Error("Solo puedes cerrar tus comandas activas.");
      if(me.role!=="servicio")needManage();
      if(["espera","aceptado","preparacion"].includes(o.status)){
        o.status="lista";o.ready_at=new Date().toISOString();
        r.message="Comanda cerrada y pasada a Órdenes listas.";
      }else if(o.status==="lista"){
        o.status="cobrar";
        r.message="Comanda cerrada y pasada a Cobrar. Servicio no cobra.";
      }else throw new Error("Esa comanda ya no está activa.");
    }
    else if(!manage)throw new Error("Tu rol no gestiona pedidos; solo agrega comandas y cierra las tuyas activas.");
    else if(p.status==="aceptado"||p.status==="preparacion"){
      /* Aceptar = En preparación automático, 18 minutos, sin paso
         intermedio; +5/+10/+15 sigue disponible en preparación. */
      o.status="preparacion";o.prep_started_at=new Date().toISOString();
      o.prep_minutes=18;o.prep_extra_minutes=0;o.items.forEach(i=>i.is_new=false);
    }
    else if(p.status==="add_minutes"){ const extra=Number(p.minutes)||5;
      o.prep_minutes+=extra; o.prep_extra_minutes=Number(o.prep_extra_minutes||0)+extra; }
    else if(p.status==="lista"){o.status="lista";o.ready_at=new Date().toISOString();}
    else if(p.status==="cobrar")o.status="cobrar";
    else if(p.status==="cancelada"){ if(orderPaidTotal(o)>0)throw new Error("No se puede cancelar: esta comanda ya tiene pagos registrados."); o.status="cancelada";db.consumptions.forEach(c=>{if(c.order_id===o.id&&c.status==="confirmado")c.status="cancelado";});}
  } else if(action==="update_order"){ needManage(); const o=findOrder();
    if(orderPaidTotal(o)>0&&((p.discount!==undefined&&Number(p.discount)!==Number(o.discount||0))
      ||(p.tip!==undefined&&Number(p.tip)!==Number(o.tip||0))
      ||(p.extra_amount!==undefined&&Number(p.extra_amount)!==Number(o.extra_amount||0))))
      throw new Error("Ya hay pagos registrados: no se puede cambiar descuento, propina ni extra.");
    Object.assign(o,{discount:p.discount??o.discount,tip:p.tip??o.tip,extra_amount:p.extra_amount??o.extra_amount,extra_concept:p.extra_concept??o.extra_concept,special_request:p.special_request??o.special_request}); demoRecalc(db,o);
  } else if(action==="charge"){ needManage(); const o=findOrder(); demoRecalc(db,o);
    r=applyChargeToOrder(o,p,me);
    if(r.completed)for(const i of o.items) for(const rec of db.recipes.filter(x=>x.product_name===i.product_name)){
      const inv=db.inventory.find(x=>x.id===rec.inventory_id); if(inv) inv.stock-=rec.qty_per_unit*i.qty; }
  } else if(action==="invite_user"){ needAdmin();
    if(!ROLE_LABELS[p.role])throw new Error("Rol no válido.");
    if(p.role==="super_administrador"&&!sup)throw new Error("Solo el súper administrador puede crear otro súper administrador.");
    const existing=db.users.find(u=>u.email===p.email.toLowerCase());
    if(existing&&["super_administrador","administrador"].includes(existing.role)&&!sup)
      throw new Error("Solo el súper administrador modifica administradores.");
    const ex=db.users.find(u=>u.email===p.email.toLowerCase());
    if(ex)Object.assign(ex,{name:p.name,role:p.role,active:true,can_deliver:!!p.can_deliver});
    else db.users.push({id:crypto.randomUUID(),name:p.name,email:p.email.toLowerCase(),role:p.role,active:true,can_deliver:!!p.can_deliver,pin:null,device:null,approved:false});
    r.message="Usuario invitado (demo).";
  } else if(action==="update_user"){ needAdmin(); const u=guardTarget(p.user_id);
    if(p.role&&!ROLE_LABELS[p.role])throw new Error("Rol no válido.");
    if(p.role==="super_administrador"&&!sup)throw new Error("Solo el súper administrador puede asignar ese rol.");
    if(u.id===me.id&&((p.role&&p.role!==u.role)||(p.active!==undefined&&p.active!==u.active)))
      throw new Error("No puedes cambiar tu propio rol ni desactivarte.");
    Object.assign(u,{name:p.name||u.name,email:(p.email||u.email).toLowerCase(),role:p.role||u.role,active:p.active??u.active,can_deliver:p.can_deliver??!!u.can_deliver});
  } else if(action==="delete_user"){ needAdmin(); if(p.user_id===me.id)throw new Error("No puedes eliminarte.");
    const t=guardTarget(p.user_id);
    if(t.role==="super_administrador"&&db.users.filter(x=>x.role==="super_administrador"&&x.active).length<=1)
      throw new Error("Debe quedar al menos un súper administrador activo.");
    db.users=db.users.filter(x=>x.id!==p.user_id);
  } else if(action==="reset_pin"){ needAdmin(); const u=guardTarget(p.user_id); u.pin=null; r.message="PIN restablecido (demo).";
  } else if(action==="approve_device"){ needAdmin(); guardTarget(p.user_id).approved=true;
  } else if(action==="release_device"){ needAdmin(); const u=guardTarget(p.user_id); u.device=null; u.approved=false;
  } else if(action==="create_consumption"){ needAdmin(); const w=db.users.find(x=>x.id===p.worker_id);
    const items=demoItems(p.items,false,db); const ref=items.reduce((a,i)=>a+i.unit_price*i.qty,0);
    db.consumptions.unshift({id:crypto.randomUUID(),worker_id:w.id,worker_name:w.name,created_by:me.id,created_by_name:me.name,
      status:"pendiente",items:p.items,special_request:p.special_request||"",reference_total:ref,created_at:new Date().toISOString()});
  } else if(action==="respond_consumption"){ const c=db.consumptions.find(x=>x.id===p.consumption_id);
    if(!c||c.worker_id!==me.id)throw new Error("Solo el trabajador seleccionado puede confirmar.");
    if(me.pin!==p.pin)throw new Error("PIN incorrecto.");
    if(p.accept){
      const queueAhead=activeQueueAhead(db.orders);
      const estimated=estimatedMinutes(queueAhead,db.settings.prep_minutes);
      const o={id:crypto.randomUUID(),folio:++db.folio,customer:"Consumo del equipo · "+me.name,table_label:"",table_no:null,source:"pos",order_type:"comer_aqui",delivery_name:"",delivery_phone:"",delivery_address:"",delivery_references:"",delivery_maps_url:"",delivery_lat:null,delivery_lng:null,delivery_location_confirmed:false,delivery_distance_m:null,delivery_fee:0,delivery_fee_waived:false,status:"espera",
      special_request:c.special_request,extra_amount:0,extra_concept:"",discount:0,tip:0,is_staff_consumption:true,staff_user_id:me.id,staff_name:me.name,
      created_by:c.created_by,created_by_name:c.created_by_name,estimated_minutes:estimated,queue_ahead:queueAhead,
      prep_minutes:estimated,prep_extra_minutes:0,items:demoItems(c.items,false,db),payments:[],is_test:!!db.settings.test_mode,created_at:new Date().toISOString()};
      demoRecalc(db,o); db.orders.unshift(o); c.status="confirmado"; c.order_id=o.id;
      r={ok:true,order_id:o.id,folio:o.folio,queue_ahead:queueAhead,estimated_minutes:estimated,
         message:`Pedido recibido, tiempo estimado: ${estimated} minutos`}; }
    else c.status="rechazado";
  } else if(action==="cancel_consumption"){ needAdmin(); db.consumptions.find(x=>x.id===p.consumption_id).status="cancelado";
  } else if(action==="inventory_upsert"){ needAdmin(); const ex=db.inventory.find(x=>x.name===p.name);
    if(ex)Object.assign(ex,p); else db.inventory.push({id:crypto.randomUUID(),...p});
  } else if(action==="inventory_delete"){ needAdmin(); db.inventory=db.inventory.filter(x=>x.id!==p.id);
  } else if(action==="purchase"){ needAdmin(); const inv=db.inventory.find(x=>x.id===p.inventory_id);
    inv.stock=Number(inv.stock)+Number(p.qty); if(p.qty>0)inv.cost=p.total_cost/p.qty;
    db.expenses.unshift({id:crypto.randomUUID(),concept:"Compra de insumo: "+inv.name,category:"insumos",amount:p.total_cost,is_test:!!db.settings.test_mode,created_at:new Date().toISOString()});
  } else if(action==="recipe_set"){ needAdmin(); db.recipes=db.recipes.filter(x=>x.product_name!==p.product_name);
    for(const l of p.lines)db.recipes.push({product_name:p.product_name,inventory_id:l.inventory_id,qty_per_unit:l.qty});
  } else if(action==="expense_create"){ needManage(); db.expenses.unshift({id:crypto.randomUUID(),concept:p.concept,category:p.category||"gasto",amount:p.amount,is_test:!!db.settings.test_mode,created_at:new Date().toISOString()});
  } else if(action==="expense_delete"){ needAdmin(); db.expenses=db.expenses.filter(x=>x.id!==p.id);
  } else if(action==="terminal_demo_paid"){ needManage(); const o=findOrder(); demoRecalc(db,o);
    r=applyChargeToOrder(o,{payments:[{method:"tarjeta",amount:roundMoney(p.amount),
      payer_label:"Mercado Pago Point",provider:"mercado_pago_point",
      provider_order_id:"DEMO-"+crypto.randomUUID(),provider_payment_id:"",
      provider_terminal_id:db.settings.mp_terminal_id||"demo"}]},me);
  } else if(action==="set_avatar"){
    if(!AVATARS.some(a=>a.id===p.avatar))throw new Error("Avatar no válido.");
    me.avatar=p.avatar; r.message="Avatar guardado 🦄";
  } else if(action==="test_mode_set"){
    if(!sup)throw new Error("Solo el súper administrador activa el modo prueba.");
    const on=!!p.enabled;
    if(on&&!db.settings.test_mode){
      db.testSnapshot={inventory:JSON.parse(JSON.stringify(db.inventory)),
        recipes:JSON.parse(JSON.stringify(db.recipes)),
        productOverrides:JSON.parse(JSON.stringify(db.productOverrides||{})),
        table_count:db.settings.table_count};
      db.settings.test_mode=true;
      r.message="Modo prueba activado: lo que se haga no suma a finanzas.";
    }else if(!on&&db.settings.test_mode){
      db.orders=db.orders.filter(o=>!o.is_test);
      db.expenses=db.expenses.filter(e=>!e.is_test);
      db.cashOpenings=db.cashOpenings.filter(c=>!c.is_test);
      db.consumptions=db.consumptions.filter(c=>!c.is_test);
      if(db.testSnapshot){
        db.inventory=db.testSnapshot.inventory; db.recipes=db.testSnapshot.recipes;
        db.productOverrides=db.testSnapshot.productOverrides;
        db.settings.table_count=db.testSnapshot.table_count;
        db.testSnapshot=null;
      }
      db.settings.test_mode=false;
      r.message="Modo prueba desactivado: se borró lo de prueba y el registro vuelve a normal.";
    }else r.message=on?"El modo prueba ya estaba activado.":"El modo prueba ya estaba desactivado.";
  } else if(action==="access_request_decide"){ needAdmin();
    const req=(db.accessRequests||[]).find(r=>r.id===p.request_id&&r.status==="pendiente");
    if(!req)throw new Error("Esa solicitud ya no está pendiente.");
    req.status=p.approve?"aprobada":"rechazada"; req.decided_by=me.id;
    req.decided_at=new Date().toISOString();
    req.expires_at=new Date(Date.now()+12*3600*1000).toISOString();
    r.message=p.approve?"Acceso fuera de horario aprobado.":"Acceso fuera de horario rechazado.";
  } else if(action==="settings_update"){ needAdmin();
    const {client_ref,queued_at,...fields}=p;
    if(fields.hours!==undefined)fields.hours=validateHours(fields.hours);
    if(fields.holidays!==undefined)fields.holidays=validateHolidays(fields.holidays);
    Object.assign(db.settings,fields); r.message="Configuración guardada.";
  } else if(action==="product_update"){ needAdmin();
    db.productOverrides[p.name]={...(db.productOverrides[p.name]||{}),
      ...(p.price!==undefined?{price:Number(p.price)}:{}),
      ...(p.available!==undefined?{available:!!p.available}:{})};
    r.message=p.available===false?"Producto marcado como agotado.":p.available===true?"Producto disponible de nuevo.":"Precio guardado.";
  } else if(action==="delivery_assign"||action==="delivery_start"||action==="delivery_done"
      ||action==="delivery_payment_set"||action==="delivery_collect_done"){
    const o=findOrder();
    if(!o||o.order_type!=="a_domicilio"||o.status==="cancelada")
      throw new Error("Solo los pedidos a domicilio van a reparto.");
    demoRecalc(db,o);
    const remaining=orderRemaining(o);
    if(action==="delivery_payment_set"){
      if(!manage&&!me.can_deliver)throw new Error("No tienes permiso de reparto.");
      if(!manage&&o.delivery_assigned_to&&o.delivery_assigned_to!==me.id)
        throw new Error("Este reparto ya lo tomó otra persona.");
      if(deliveryStatusOf(o)==="entregado")throw new Error("Ese pedido ya se entregó.");
      if(!["lista","cobrar"].includes(o.status)&&deliveryStatusOf(o)!=="en_ruta")
        throw new Error("Indica el pago/cambio cuando la orden esté terminada y antes de salir a reparto.");
      if(remaining<=0.001)throw new Error("Este pedido ya está pagado; el repartidor solo confirma la entrega.");
      const method=p.method;
      if(!["efectivo","transferencia"].includes(method))
        throw new Error("Indica si paga en efectivo al entregar o si ya pagó por transferencia.");
      let tendered=null;
      if(method==="efectivo"){
        tendered=roundMoney(p.cash_tendered);
        if(!(tendered>0)||tendered+0.001<remaining)
          throw new Error(`Escribe con cuánto paga: debe cubrir el saldo de ${money(remaining)} para calcular el cambio.`);
      }
      o.delivery_payment_method=method; o.delivery_cash_tendered=tendered;
      o.delivery_payment_set_by=me.id; o.delivery_payment_set_by_name=me.name;
      o.delivery_payment_set_at=new Date().toISOString();
      r={ok:true,order_id:o.id,folio:o.folio,delivery_payment_method:method,
        delivery_cash_tendered:tendered,
        change_due:method==="efectivo"?roundMoney(tendered-remaining):0,
        message:method==="efectivo"
          ?`Indicado: paga con ${money(tendered)} · llevar cambio de ${money(tendered-remaining)}.`
          :"Indicado: ya pagó por transferencia; el repartidor solo confirma la entrega."};
    }else if(action==="delivery_assign"){
      const target=db.users.find(x=>x.id===(p.user_id||me.id)&&x.active);
      if(!target||!target.can_deliver)
        throw new Error("Esa persona no tiene permiso de reparto. Actívalo en Usuarios.");
      if(!manage&&target.id!==me.id)
        throw new Error("Solo puedes tomar el reparto para ti.");
      o.delivery_assigned_to=target.id; o.delivery_assigned_name=target.name;
      if(deliveryStatusOf(o)==="entregado"){o.delivery_status="pendiente";
        o.delivery_delivered_at=null;o.delivery_delivered_by=null;o.delivery_delivered_by_name="";}
      r.message=`Reparto asignado a ${target.name}.`;
    }else if(action==="delivery_start"){
      if(!me.can_deliver)throw new Error("No tienes permiso de reparto.");
      if(o.delivery_assigned_to&&o.delivery_assigned_to!==me.id&&!manage)
        throw new Error("Este reparto ya lo tomó otra persona.");
      if(deliveryStatusOf(o)==="entregado")throw new Error("Ese pedido ya se entregó.");
      if(!["lista","cobrar","pagada"].includes(o.status))
        throw new Error("El pedido todavía no está terminado: sale a reparto cuando esté listo.");
      if(!deliveryPaymentReady(o))
        throw new Error("Antes de salir a reparto indica si paga en efectivo (con cuánto, para llevar cambio) o si ya pagó por transferencia.");
      o.delivery_assigned_to=me.id; o.delivery_assigned_name=me.name;
      o.delivery_status="en_ruta"; o.delivery_started_at=new Date().toISOString();
      r.message=`Ruta iniciada: pedido #${o.folio} en camino.`;
    }else if(action==="delivery_collect_done"){
      if(!me.can_deliver&&!manage)throw new Error("No tienes permiso de reparto.");
      if(o.delivery_assigned_to&&o.delivery_assigned_to!==me.id&&!manage)
        throw new Error("Solo quien lleva el reparto puede cobrarlo y confirmar la entrega.");
      if(deliveryStatusOf(o)!=="en_ruta")
        throw new Error("Primero empieza el reparto; el cobro se confirma al entregar.");
      if(deliveryPaymentMethodOf(o)!=="efectivo")
        throw new Error("Este pedido no va en efectivo: si fue transferencia, solo confirma la entrega.");
      if(!(remaining>0.001))throw new Error("Este pedido ya está pagado; solo confirma la entrega.");
      const tip=parseDeliveryTip(o,p);
      const received=roundMoney(p.cash_received);
      if(!(received>0)||received+0.001<remaining+tip)
        throw new Error(`El monto recibido es menor al saldo de ${money(remaining)}${tip?` más propina de ${money(tip)}`:""}. No se puede cobrar.`);
      const now=new Date().toISOString();
      applyDeliveryTip(o,tip,me);
      o.payments=o.payments||[];
      o.payments.push({id:crypto.randomUUID(),method:"efectivo",amount:remaining,
        split_mode:null,payer_label:"Reparto · efectivo",split_index:null,items:[],
        created_by:me.id,created_at:now});
      o.status="pagada"; o.paid_at=now; o.charged_by=me.id; o.charged_by_name=me.name;
      o.delivery_status="entregado"; o.delivery_delivered_at=now;
      o.delivery_delivered_by=me.id; o.delivery_delivered_by_name=me.name;
      for(const i of o.items) for(const rec of db.recipes.filter(x=>x.product_name===i.product_name)){
        const inv=db.inventory.find(x=>x.id===rec.inventory_id); if(inv) inv.stock-=rec.qty_per_unit*i.qty; }
      r={ok:true,order_id:o.id,folio:o.folio,paid_total:orderPaidTotal(o),remaining:0,
        completed:true,change:roundMoney(received-remaining-tip),delivery_tip:tip,
        message:`Pedido #${o.folio} cobrado en efectivo y entregado. ¡Buen trabajo!`};
    }else{
      if(!me.can_deliver&&!manage)throw new Error("No tienes permiso de reparto.");
      if(o.delivery_assigned_to&&o.delivery_assigned_to!==me.id&&!manage)
        throw new Error("Solo quien lleva el reparto puede marcarlo entregado.");
      if(remaining>0.001&&deliveryPaymentMethodOf(o)==="efectivo")
        throw new Error("Este pedido va en efectivo: cobra el saldo y confirma la entrega.");
      if(remaining>0.001&&!deliveryPaymentMethodOf(o))
        throw new Error("Antes de entregar indica si paga en efectivo o si ya pagó por transferencia.");
      applyDeliveryTip(o,parseDeliveryTip(o,p),me);
      o.delivery_status="entregado"; o.delivery_delivered_at=new Date().toISOString();
      o.delivery_delivered_by=me.id; o.delivery_delivered_by_name=me.name;
      if(o.status==="lista")o.status="cobrar";
      r.message=`Pedido #${o.folio} entregado. ¡Buen trabajo!`;
    }
  } else if(action==="table_move"||action==="table_join"||action==="table_merge"||action==="table_split"){
    const own=o=>me.role!=="servicio"||o.created_by===me.id;
    const active=o=>o&&!["pagada","cancelada"].includes(o.status);
    const checkTable=n=>{ if(n&&(n<1||n>Number(db.settings.table_count||0)))throw new Error("Esa mesa no existe."); };
    const occupiedByOthers=self=>new Set(db.orders.filter(x=>active(x)&&x.id!==self.id).flatMap(x=>orderTables(x)));
    if(action==="table_move"){ const o=findOrder();
      if(!active(o)||!own(o))throw new Error("Comanda no disponible.");
      const n=p.table_no?Number(p.table_no):null; checkTable(n);
      if(n&&joinedTables(o).includes(n))throw new Error("Esa mesa ya está juntada a esta comanda.");
      if(n&&occupiedByOthers(o).has(n))
        throw new Error(`La Mesa ${n} está ocupada (roja). Elige una mesa libre (verde).`);
      if(n===Number(o.table_no||0)||(!n&&!o.table_no)){
        r.message=n?`La comanda ya está en la Mesa ${n}.`:"La comanda ya está sin mesa.";
      }else{
        const from=o.table_no?Number(o.table_no):null;
        o.table_no=n; o.table_label=tableLabelOf(o);
        if(n){o.order_type="comer_aqui";o.delivery_fee_waived=false;o.delivery_route_calculated=false;demoRecalc(db,o);}
        pushTableLog(o,"cambio",from&&n?`El comensal se movió de la Mesa ${from} a la Mesa ${n}.`
          :from?`El comensal se movió de la Mesa ${from} a sin mesa.`
          :`La comanda se asignó a la Mesa ${n}.`,me);
        r.message=n?`Comanda movida a Mesa ${n}. Quedó registrado.`:"Comanda sin mesa. Quedó registrado.";
      }
    }else if(action==="table_join"){ const o=findOrder();
      if(!active(o)||!own(o))throw new Error("Comanda no disponible.");
      if(!o.table_no)throw new Error("Primero asigna una mesa principal para poder juntar mesas.");
      const wanted=[...new Set((p.table_nos||[]).map(Number).filter(Boolean))].sort((a,b)=>a-b);
      const others=occupiedByOthers(o);
      for(const n of wanted){ checkTable(n);
        if(n===Number(o.table_no))throw new Error("La mesa principal ya es de esta comanda.");
        if(others.has(n))throw new Error(`La Mesa ${n} está ocupada (roja). Solo se juntan mesas libres (verde).`);
      }
      const before=joinedTables(o);
      const added=wanted.filter(n=>!before.includes(n));
      const removed=before.filter(n=>!wanted.includes(n));
      if(!added.length&&!removed.length){ r.message="Sin cambios en las mesas juntadas."; }
      else{
        o.joined_table_nos=wanted; o.table_label=tableLabelOf(o);
        const parts=[];
        if(added.length)parts.push(`Se juntó ${added.map(n=>"la Mesa "+n).join(", ")} a la Mesa ${o.table_no} (grupo grande).`);
        if(removed.length)parts.push(`Se separó ${removed.map(n=>"la Mesa "+n).join(", ")} de la Mesa ${o.table_no}.`);
        pushTableLog(o,added.length?"juntar":"separar",parts.join(" "),me);
        r.message=parts.join(" ")+" Quedó registrado.";
      }
    }else if(action==="table_merge"){
      const src=db.orders.find(o=>o.id===p.source_order_id);
      const dst=db.orders.find(o=>o.id===p.target_order_id);
      if(!active(src)||!active(dst)||src.id===dst.id||!own(src)||!own(dst))
        throw new Error("Esas cuentas no se pueden unir.");
      if(src.is_staff_consumption||dst.is_staff_consumption)
        throw new Error("El consumo del equipo no se une a otra cuenta.");
      if(orderPaidTotal(src)>0||orderPaidTotal(dst)>0)
        throw new Error("No se pueden unir cuentas con pagos parciales registrados.");
      dst.items.push(...src.items.map(i=>({...i,id:crypto.randomUUID(),is_new:true})));
      dst.extra_amount=Number(dst.extra_amount||0)+Number(src.extra_amount||0);
      dst.discount=Number(dst.discount||0)+Number(src.discount||0);
      dst.tip=Number(dst.tip||0)+Number(src.tip||0);
      if(src.special_request)dst.special_request=(dst.special_request+" · "+src.special_request).replace(/^ · /,"");
      src.status="cancelada"; demoRecalc(db,dst);
      r={ok:true,order_id:dst.id,message:"Cuentas unidas en la comanda #"+dst.folio+"."};
    }else{ const o=findOrder();
      if(!active(o)||!own(o))throw new Error("Comanda no disponible.");
      if(orderPaidTotal(o)>0)
        throw new Error("No se puede dividir la cuenta en mesas: ya tiene pagos parciales registrados.");
      const n=p.table_no?Number(p.table_no):null; checkTable(n);
      if(n&&n!==Number(o.table_no)&&occupiedByOthers(o).has(n))
        throw new Error(`La Mesa ${n} está ocupada (roja). Elige una mesa libre (verde) o la misma mesa.`);
      const moved=[];
      for(const sel of (p.items||[])){ const it=o.items.find(i=>i.id===sel.item_id);
        if(!it)throw new Error("Producto no encontrado en la comanda.");
        const qty=Math.min(Math.max(Number(sel.qty)||it.qty,1),it.qty);
        moved.push({...it,id:crypto.randomUUID(),qty,is_new:false}); it.qty-=qty; }
      if(!moved.length)throw new Error("Elige al menos un producto para dividir.");
      o.items=o.items.filter(i=>i.qty>0);
      if(!o.items.length)throw new Error("No puedes pasar todos los productos; usa Cambiar de mesa.");
      const no={...o,id:p.client_ref||crypto.randomUUID(),client_ref:p.client_ref||null,
        folio:++db.folio,table_no:n,table_label:n?"Mesa "+n:"",joined_table_nos:[],table_log:[],
        delivery_fee_waived:orderTypeOf(o)==="a_domicilio"?true:!!o.delivery_fee_waived,
        delivery_payment_method:null,delivery_cash_tendered:null,
        delivery_payment_set_by:null,delivery_payment_set_by_name:"",delivery_payment_set_at:null,
        delivery_assigned_to:null,delivery_assigned_name:"",delivery_status:"pendiente",
        delivery_started_at:null,delivery_delivered_at:null,delivery_delivered_by:null,
        delivery_delivered_by_name:"",
        items:moved,payments:[],extra_amount:0,extra_concept:"",discount:0,tip:0,
        created_at:new Date().toISOString()};
      demoRecalc(db,o); demoRecalc(db,no); db.orders.unshift(no);
      r={ok:true,order_id:no.id,folio:no.folio,message:"Cuenta dividida: nueva comanda #"+no.folio+"."};
    }
  } else throw new Error("Acción no reconocida");
  Demo.save(db); return r;
}

function demoAction(action,p){
  const dbBefore=demoEnsure(Demo.load()||Demo.fresh());
  const meBefore=demoMe(dbBefore);
  const namesBefore=Object.fromEntries((dbBefore.users||[]).map(u=>[u.id,u.name]));
  try{
    const r=demoActionImpl(action,p);
    const db=demoEnsure(Demo.load()||dbBefore);
    const me=db.users.find(u=>u.id===meBefore?.id)||meBefore;
    const info=activityDescribe(action,p,r,db,namesBefore);
    demoLog(db,me,info.event_type,info.category,info.description,info.details);
    Demo.save(db);
    return r;
  }catch(e){
    const db=demoEnsure(Demo.load()||dbBefore);
    demoLog(db,meBefore,"accion_rechazada","sistema",
      `Acción rechazada (${action}): ${e.message}`,{accion:action});
    Demo.save(db);
    throw e;
  }
}

/* ---------------- Autenticación ---------------- */
let boot = {has_users:true};
async function init(){
  registerServiceWorker();
  const params=new URLSearchParams(location.search);
  if(params.has("menu")||params.has("pedir")){ renderPublicMenu(params.get("menu")||params.get("pedir")||""); return; }
  if(DEMO){ const db=Demo.load(); boot={has_users:!!(db&&db.users.length)}; }
  else { try{ boot=await rpc("pos_bootstrap_status",{}); }catch(e){ boot={has_users:true,error:e.message}; } }
  if(token){ await refresh(true); if(S) { setInterval(()=>refresh(true),6000); return; } }
  renderAuth();
}
let setupTimer=null;
function endSetupSession(message){
  if(setupTimer){clearTimeout(setupTimer);setupTimer=null;}
  const wasSetup=!!S?.me?.setup_only;
  token=""; S=null; pendingWelcome=false;
  localStorage.removeItem("crepi_token"); localStorage.removeItem(STATE_CACHE_KEY);
  if(DEMO){ const db=Demo.load(); if(db){db.sessionUser=null;db.sessionSetupExpiresAt=null;Demo.save(db);} }
  renderAuth();
  toast(message||"Tu tiempo de configuración terminó. Vuelve a iniciar sesión con tu correo y PIN.");
  return wasSetup;
}
function armSetupTimer(){
  if(setupTimer){clearTimeout(setupTimer);setupTimer=null;}
  if(!S?.me?.setup_only||!S.me.setup_expires_at)return;
  const ms=new Date(S.me.setup_expires_at).getTime()-Date.now();
  if(ms<=0){ endSetupSession(); return; }
  setupTimer=setTimeout(()=>endSetupSession(),ms);
}
let accessPollTimer=null;
function stopAccessPoll(){ if(accessPollTimer){clearInterval(accessPollTimer);accessPollTimer=null;} }
function renderAccessWaiting(email,pin,requestId,message){
  document.body.dataset.view="auth";
  $("#topbar").classList.add("hidden"); $("#tabs").classList.add("hidden");
  $("#app").innerHTML=`<div class="auth card">
    <img src="assets/logo.png" alt="Las Crepinenas">
    <h3>⏰ Fuera de horario</h3>
    <p>${esc(message||"Tu solicitud de acceso fue enviada a un administrador.")}</p>
    <p class="muted">Espera aquí: en cuanto un administrador o el súper administrador apruebe,
    entras automáticamente. Si la rechaza, te avisamos en esta pantalla.</p>
    <button class="btn ghost block" id="aCancelWait">Cancelar y volver</button></div>`;
  $("#aCancelWait").onclick=()=>{stopAccessPoll();renderAuth();};
  stopAccessPoll();
  const check=async()=>{
    try{
      let status;
      if(DEMO){
        const db=demoEnsure(Demo.load()||Demo.fresh());
        const req=(db.accessRequests||[]).find(r=>r.id===requestId);
        status=req?req.status:"expirada";
      }else{
        const r=await rpc("pos_access_status",{p_request_id:requestId,p_device:deviceId});
        status=r.status;
      }
      if(status==="aprobada"){
        stopAccessPoll();
        await doLogin(email,pin);
      }else if(status==="rechazada"){
        stopAccessPoll(); renderAuth();
        toast("Un administrador rechazó tu acceso fuera de horario.");
      }else if(status==="expirada"||status==="usada"){
        stopAccessPoll(); renderAuth();
        toast("La solicitud venció. Vuelve a intentar entrar.");
      }
    }catch(e){ /* sigue esperando; un fallo de red no cancela */ }
  };
  accessPollTimer=setInterval(check,8000);
}
async function doLogin(email,pin){
  if(DEMO){
    let db=demoEnsure(Demo.load()||Demo.fresh());
    const u=db.users.find(x=>x.email===email&&x.active);
    if(!u){demoLog(db,null,"intento_entrada","acceso","Intento de entrada con correo no invitado o desactivado",{});Demo.save(db);throw new Error("Correo no invitado o desactivado.");}
    if(!u.pin){demoLog(db,u,"intento_entrada","acceso","Intento de entrada sin haber creado su PIN",{});Demo.save(db);throw new Error("Primero crea tu PIN.");}
    if(u.pin!==pin){u.failedAttempts=(u.failedAttempts||0)+1;demoLog(db,u,"pin_incorrecto","acceso",`PIN incorrecto al intentar entrar (intento ${u.failedAttempts})`,{failed_attempts:u.failedAttempts});Demo.save(db);throw new Error("PIN incorrecto.");}
    if(u.device&&u.device!==deviceId)throw new Error("Ya tienes un dispositivo vinculado.");
    if(db.users.some(x=>x.device===deviceId&&x.id!==u.id))throw new Error("Este dispositivo ya está vinculado a otro usuario.");
    u.device=deviceId;
    if(!u.approved){demoLog(db,u,"intento_entrada","acceso","Intento de entrada con primer acceso pendiente de aprobación",{});Demo.save(db);throw new Error("Tu primer acceso está pendiente de aprobación del administrador.");}
    const isAdminRole=["super_administrador","administrador"].includes(u.role);
    if(!isAdminRole&&!withinHours(db.settings.hours,db.settings.holidays)){
      const now=Date.now();
      const grant=(db.accessRequests||[]).find(r=>r.user_id===u.id&&r.device_id===deviceId
        &&r.status==="aprobada"&&!r.used_at&&new Date(r.expires_at).getTime()>now);
      if(grant){ grant.used_at=new Date().toISOString(); db._usedGrant=true; }
      else{
        let req=(db.accessRequests||[]).find(r=>r.user_id===u.id&&r.device_id===deviceId
          &&r.status==="pendiente"&&now-new Date(r.requested_at).getTime()<2*3600*1000);
        if(!req){
          const recentReject=(db.accessRequests||[]).some(r=>r.user_id===u.id
            &&r.status==="rechazada"&&now-new Date(r.decided_at||0).getTime()<15*60*1000);
          if(recentReject){demoLog(db,u,"intento_entrada","acceso","Intento de entrada fuera de horario tras un rechazo reciente",{});Demo.save(db);throw new Error("Un administrador rechazó tu acceso fuera de horario. Espera unos minutos para volver a pedirlo.");}
          req={id:crypto.randomUUID(),user_id:u.id,device_id:deviceId,status:"pendiente",
            requested_at:new Date().toISOString(),decided_by:null,decided_at:null,expires_at:null,used_at:null};
          db.accessRequests.push(req);
          demoLog(db,u,"solicitud_acceso_fuera_horario","acceso","Pidió autorización para entrar fuera de horario",{request_id:req.id});
        }else{
          demoLog(db,u,"intento_entrada","acceso","Intentó entrar fuera de horario (solicitud ya pendiente)",{request_id:req.id});
        }
        Demo.save(db);
        renderAccessWaiting(email,pin,req.id,
          "Estás fuera del horario de operación. Tu solicitud de acceso fue enviada a un administrador.");
        return;
      }
    }
    db.sessionUser=u.id; db.sessionSetupExpiresAt=null; u.failedAttempts=0;
    demoLog(db,u,"entrada","acceso",db._usedGrant?"Entró fuera de horario con autorización de un administrador":"Entró al punto de venta",{fuera_de_horario_autorizado:!!db._usedGrant});
    delete db._usedGrant; Demo.save(db); token="demo";
  }else{
    const r=await rpc("pos_login",{p_email:email,p_pin:pin,p_device:deviceId,p_label:deviceLabel});
    if(r&&r.ok===false)throw new Error(r.error||"No se pudo entrar.");
    if(r.needs_authorization){
      renderAccessWaiting(email,pin,r.request_id,r.message);
      return;
    }
    token=r.token;
  }
  localStorage.setItem("crepi_token",token); boot.has_users=true; pendingWelcome=true;
  await refresh(); setInterval(()=>refresh(true),6000);
}
function renderAuth(mode){
  document.body.dataset.view="auth";
  $("#topbar").classList.add("hidden"); $("#tabs").classList.add("hidden");
  const first=!boot.has_users;
  $("#app").innerHTML=`
  <div class="auth card">
    <img src="assets/logo.png" alt="Las Crepinenas">
    <h2>Las Crepinenas</h2><p class="muted">El dulce sabor a tu paladar · Punto de venta</p>
    ${DEMO?'<p class="tag staff">MODO DEMO local — pega tu Supabase en config.js para uso real</p>':""}
    ${boot.error?`<p class="muted">⚠️ ${esc(boot.error)} Revisa config.js y que pegaste el SQL.</p>`:""}
    ${first?`
      <h3>Registro del súper administrador</h3>
      <label>Tu nombre</label><input id="aName" autocomplete="name">
      <label>Tu correo</label><input id="aEmail" type="email" autocomplete="email" placeholder="lascrepinenas@gmail.com">
      <label>Crea tu PIN (4 a 6 dígitos)</label><input id="aPin" inputmode="numeric" type="password" maxlength="6">
      <label>Confirma tu PIN</label><input id="aPin2" inputmode="numeric" type="password" maxlength="6">
      <button class="btn green block" id="aGo">Crear súper administrador y entrar</button>`
    : mode==="create"?`
      <h3>Primera vez aquí: crear mi PIN</h3>
      <p class="muted">Usa el correo que te invitó el administrador. Si estás dentro del horario laboral, al crear tu PIN continúas sin cerrar sesión y eliges tu avatar. Si estás fuera de horario, entras 2 minutos para crear tu PIN y avatar; luego se cierra la sesión y al ingresar de nuevo se pide autorización a un administrador (salvo administradores y súper administrador).</p>
      <label>Correo invitado</label><input id="aEmail" type="email" autocomplete="email">
      <label>Crea tu PIN (4 a 6 dígitos)</label><input id="aPin" inputmode="numeric" type="password" maxlength="6">
      <label>Confirma tu PIN</label><input id="aPin2" inputmode="numeric" type="password" maxlength="6">
      <button class="btn green block" id="aGo">Crear mi PIN</button>
      <button class="btn ghost block" id="aBack">Ya tengo PIN, entrar</button>`
    :`
      <h3>Entrar</h3>
      <label>Correo</label><input id="aEmail" type="email" autocomplete="email">
      <label>PIN</label><input id="aPin" inputmode="numeric" type="password" maxlength="6">
      <button class="btn green block" id="aGo">Entrar</button>
      <button class="btn ghost block" id="aCreate">Primera vez aquí: crear mi PIN</button>`}
    <p class="muted small">Contacto: lascrepinenas@gmail.com · WhatsApp +52 55 7834 4918</p>
  </div>`;
  const pinOk=()=>{ const p=$("#aPin").value.trim();
    if(!/^[0-9]{4,6}$/.test(p)){toast("Crea un PIN de 4 a 6 dígitos, solo números");return null;}
    if($("#aPin2")&&$("#aPin2").value.trim()!==p){toast("Los PIN no coinciden");return null;} return p; };
  $("#aGo").onclick=async()=>{
    const email=$("#aEmail").value.trim().toLowerCase(); const pin=pinOk(); if(!email||!pin)return;
    try{
      if(DEMO){
        let db=Demo.load()||Demo.fresh();
        if(first){ const u={id:crypto.randomUUID(),name:$("#aName").value.trim()||"Súper administrador",email,role:"super_administrador",active:true,can_deliver:true,pin,device:deviceId,approved:true};
          db.users.push(u); db.sessionUser=u.id; demoEnsure(db);
          demoLog(db,u,"super_admin_creado","acceso","Se registró el súper administrador y entró",{});
          Demo.save(db); token="demo"; }
        else if(mode==="create"){ const u=db.users.find(x=>x.email===email&&x.active);
          if(!u){demoEnsure(db);demoLog(db,null,"intento_crear_pin","acceso","Intento de crear PIN rechazado: correo no invitado",{});Demo.save(db);throw new Error("Ese correo no está invitado.");}
          if(u.pin){demoEnsure(db);demoLog(db,u,"intento_crear_pin","acceso","Intento de crear PIN rechazado: ya tenía PIN",{});Demo.save(db);throw new Error("Ya creaste tu PIN.");}
          if(db.users.some(x=>x.device===deviceId&&x.id!==u.id))throw new Error("Este dispositivo ya está vinculado a otro usuario.");
          u.pin=pin; u.device=deviceId; u.approved=false;
          db=demoEnsure(db);
          const exempt=["super_administrador","administrador"].includes(u.role)
            ||withinHours(db.settings.hours,db.settings.holidays);
          db.sessionUser=u.id;
          db.sessionSetupExpiresAt=exempt?null:new Date(Date.now()+2*60*1000).toISOString();
          demoLog(db,u,"pin_creado","acceso",exempt?"Creó su PIN dentro de horario (o administrador) y continuó sin cerrar sesión · primer acceso pendiente de aprobación":"Creó su PIN fuera de horario: 2 minutos de configuración y luego se cierra la sesión",{pending_approval:true,setup_minutes:exempt?0:2});
          Demo.save(db); token="demo";
          localStorage.setItem("crepi_token",token); pendingWelcome=true;
          toast(exempt?"PIN creado. Continúas sin cerrar sesión; elige tu avatar."
                      :"PIN creado. Tienes 2 minutos para elegir tu avatar y datos iniciales.");
          await refresh(); setInterval(()=>refresh(true),6000); return; }
        else { await doLogin(email,pin); return; }
        localStorage.setItem("crepi_token",token); pendingWelcome=true;
        await refresh(); setInterval(()=>refresh(true),6000); return;
      }
      if(first){ const r=await rpc("pos_create_first_admin",{p_name:$("#aName").value.trim(),p_email:email,p_pin:pin,p_device:deviceId,p_label:deviceLabel});
        if(r&&r.ok===false)throw new Error(r.error||"No se pudo crear el súper administrador.");
        token=r.token; }
      else if(mode==="create"){ const r=await rpc("pos_create_pin",{p_email:email,p_pin:pin,p_device:deviceId,p_label:deviceLabel});
        if(r&&r.ok===false)throw new Error(r.error||"No se pudo crear tu PIN.");
        if(r.setup_token||r.token){ token=r.setup_token||r.token;
          localStorage.setItem("crepi_token",token); boot.has_users=true; pendingWelcome=true;
          toast(r.message||(r.setup_token?"PIN creado. Tienes 2 minutos para tu configuración inicial."
                                         :"PIN creado. Continúas sin cerrar sesión; elige tu avatar."));
          await refresh(); setInterval(()=>refresh(true),6000); return; }
        toast(r.message); renderAuth(); return; }
      else { await doLogin(email,pin); return; }
      localStorage.setItem("crepi_token",token); boot.has_users=true; pendingWelcome=true;
      await refresh(); setInterval(()=>refresh(true),6000);
    }catch(e){ toast(e.message); }
  };
  const c=$("#aCreate"); if(c)c.onclick=()=>renderAuth("create");
  const b=$("#aBack"); if(b)b.onclick=()=>renderAuth();
}

/* ---------------- Render principal ---------------- */
function render(){
  if(!S)return;
  $("#topbar").classList.remove("hidden"); $("#tabs").classList.remove("hidden");
  $("#who").innerHTML=`<button type="button" id="whoAvatar" class="who-avatar" title="Cambiar mi avatar" aria-label="Cambiar mi avatar">${avatarSvg(S.me.avatar,"avatar-svg avatar-mini")}</button>
    <span>${esc(S.me.name)} · ${esc(roleLabel(S.me.role))}${DEMO?" · DEMO":""}${testModeOn()?' · <strong class="test-badge">MODO PRUEBA</strong>':""}</span>`;
  const wa=$("#whoAvatar"); if(wa)wa.onclick=openAvatarPicker;
  if(S.me.setup_only){
    const secs=Math.max(0,Math.round((new Date(S.me.setup_expires_at).getTime()-Date.now())/1000));
    $("#app").innerHTML=`<div class="card" style="text-align:center">
      <h2>🦄 ¡Bienvenid@, ${esc(S.me.name)}!</h2>
      <p>Tienes <strong>2 minutos</strong> para completar tu configuración inicial
      (te quedan ${Math.floor(secs/60)}:${String(secs%60).padStart(2,"0")}).
      Elige tu avatar tocándolo junto a tu nombre.</p>
      <p class="muted">Al terminar el tiempo se cierra esta sesión y tendrás que volver a
      iniciar sesión con tu correo y PIN. Si estás fuera de horario, ese ingreso pedirá
      autorización de un administrador (salvo administradores y súper administrador).</p>
      <button class="btn primary block" id="setupAvatar">Elegir mi avatar</button></div>`;
    $("#setupAvatar").onclick=openAvatarPicker;
    return;
  }
  if(S.me.pending_approval){
    $("#app").innerHTML=`<div class="card" style="text-align:center">
      <h2>🦄 ¡Bienvenid@, ${esc(S.me.name)}!</h2>
      <p>Tu PIN quedó creado y continúas en esta misma sesión, sin cerrarla.
      Elige tu avatar tocándolo junto a tu nombre.</p>
      <p class="muted">Tu primer acceso está pendiente de aprobación del administrador.
      En cuanto lo apruebe en Usuarios, entras automáticamente sin volver a iniciar sesión.</p>
      <button class="btn primary block" id="setupAvatar">Elegir mi avatar</button></div>`;
    $("#setupAvatar").onclick=openAvatarPicker;
    return;
  }
  $("#contactInfo").textContent=`${S.settings.email} · WhatsApp ${S.settings.whatsapp}`;
  updateFooterHours(S.settings);
  if(needsCashOpening()){ renderCashGate(); return; }
  $("#menuBtn").classList.remove("hidden");
  const ownOrders=(S.orders||[]).filter(o=>o.created_by===S.me.id);
  const counts={venta:cart.length,mesas:occupiedTables().length,espera:ordersBy(["espera","aceptado"]).length,preparacion:ordersBy("preparacion").length,
    lista:ordersBy("lista").length,cobrar:ordersBy("cobrar").length,historial:ordersBy("pagada").length,
    reparto:(S.orders||[]).filter(o=>orderTypeOf(o)==="a_domicilio"&&o.status!=="cancelada"&&deliveryStatusOf(o)!=="entregado").length,
    activa:ownOrders.filter(o=>SERVICIO_ACTIVE_STATUSES.includes(o.status)).length,
    terminadas:ownOrders.filter(o=>SERVICIO_FINISHED_STATUSES.includes(o.status)).length};
  const myTabs=(isServicio()?SERVICIO_TABS:TABS).flatMap(t=>
    t[0]==="mesas"&&canDeliver()?[t,["reparto","Reparto"]]:[t]);
  if(!myTabs.some(([k])=>k===view)&&!["consumo","almacen","finanzas","usuarios","config","mesas","reparto"].includes(view))view="venta";
  $("#tabs").innerHTML=myTabs.map(([k,label])=>
    `<button data-tab="${k}" class="${view===k?"active":""}">${label}${counts[k]?`<span class="badge">${counts[k]}</span>`:""}</button>`).join("");
  document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{view=b.dataset.tab;window.scrollTo(0,0);render();});
  $("#tabs .active")?.scrollIntoView({block:"nearest",inline:"center",behavior:"auto"});
  let links=[["preparacion","En preparación"],["venta","Venta"],["mesas","Mesas"],["espera","Pedidos en espera"],["lista","Órdenes listas"],["cobrar","Cobrar"],["historial","Historial de pedidos"]];
  if(isServicio())links=[["venta","Venta"],["mesas","Mesas"],["activa","Comanda activa"],["terminadas","Comandas terminadas"]];
  if(canDeliver())links.splice(links.findIndex(([k])=>k==="mesas")+1,0,["reparto","Reparto"]);
  if(isAdmin())links.push(["consumo","Consumo del equipo"],["almacen","Almacén"],["finanzas","Finanzas"],["usuarios","Usuarios"],["config","Configuración"]);
  else if(isGerencia())links.push(["finanzas","Corte del día"]);
  const allowed=new Set(links.map(([k])=>k));
  if(!allowed.has(view))view=isServicio()?"venta":"preparacion";
  document.body.dataset.view=view;
  $("#drawerLinks").innerHTML=links.map(([k,l])=>`<a href="#" data-view="${k}">${l}</a>`).join("");
  document.querySelectorAll("[data-view]").forEach(a=>a.onclick=e=>{e.preventDefault();if(Date.now()-drawerOpenedAt<400)return;view=a.dataset.view;$("#drawer").classList.add("hidden");window.scrollTo(0,0);render();});
  const views={venta:viewVenta,mesas:viewMesas,reparto:viewReparto,activa:viewServicioActiva,terminadas:viewServicioTerminadas,
    espera:()=>viewOrders(["espera","aceptado"],"Pedidos en espera"),
    preparacion:()=>viewOrders(["preparacion"],"En preparación"),lista:()=>viewOrders(["lista"],"Órdenes listas"),
    cobrar:viewCobrar,historial:viewHistorial,consumo:viewConsumo,almacen:viewAlmacen,
    finanzas:viewFinanzas,usuarios:viewUsuarios,config:viewConfig};
  (views[view]||views.preparacion)();
  maybeShowNotifBanner(); updateOfflineBar();
  const muteBtn=$("#notifMuteBtn");
  if(muteBtn){ muteBtn.classList.toggle("hidden",!canManage());
    muteBtn.textContent=notifPrefs().muted?"🔇 Avisos de pedido silenciados · reactivar":"🔔 Avisos de pedido activados · silenciar"; }
}
$("#menuBtn").onclick=e=>{e.stopPropagation();drawerOpenedAt=Date.now();
  $("#drawer").classList.remove("hidden");};
document.querySelector("[data-close-drawer]").onclick=()=>$("#drawer").classList.add("hidden");
$("#drawer").onclick=e=>{
  /* Toque fantasma: el mismo toque que abre el menú genera un segundo
     click que cae sobre el drawer recién abierto y lo cerraba al
     instante (Chris: "intenté entrar al menú y no hace nada"). */
  if(Date.now()-drawerOpenedAt<400)return;
  if(e.target.id==="drawer")e.target.classList.add("hidden");};
$("#notifMuteBtn").onclick=()=>{ const muted=!notifPrefs().muted; saveNotifPrefs({muted});
  if(muted)stopNotifVoiceAlert();
  toast(muted?"🔇 Avisos de pedido silenciados en este equipo.":"🔔 Avisos de pedido reactivados en este equipo."); render(); };
$("#logoutBtn").onclick=async()=>{ stopNotifVoiceAlert(); usuariosSection="usuarios"; activityRows=null;
  if(DEMO){ const db=Demo.load(); if(db){ const me=demoMe(demoEnsure(db));
    if(me)demoLog(db,me,"salida","acceso","Cerró sesión",{});
    db.sessionUser=null; db.sessionSetupExpiresAt=null; Demo.save(db); } }
  try{ if(!DEMO)await rpc("pos_logout",{p_token:token}); }catch(e){}
  token="";S=null;pendingWelcome=false;cashOpenDraft="";notifSeen.clear();prepAlertSeen.clear();resetCreatorOrderNotifications();document.title="Punto de venta · Las Crepinenas";localStorage.removeItem("crepi_token");localStorage.removeItem(STATE_CACHE_KEY);$("#drawer").classList.add("hidden");renderAuth(); };

function itemLine(i){
  const opts=(i.options||[]).map(o=>typeof o==="string"?o:`${o.label}: ${o.value}`).join(", ");
  return `<div class="item-line"><span class="item-main">${i.qty} × ${esc(i.product_name)}${i.is_new?'<span class="tag new">Nuevo</span>':""}
    ${opts?`<br><small class="muted">${esc(opts)}</small>`:""}${i.note?`<br><small class="muted">Nota: ${esc(i.note)}</small>`:""}</span>
    <span class="item-price">${money(i.unit_price*i.qty)}</span></div>`;
}
function tableCount(){ return Math.max(0,Number(S?.settings?.table_count??8)||0); }
function openOrders(){ return (S?.orders||[]).filter(o=>!["pagada","cancelada"].includes(o.status)); }
function joinedTables(o){ return [...new Set((o?.joined_table_nos||[]).map(Number).filter(Boolean))].sort((a,b)=>a-b); }
function orderTables(o){ return [...new Set([o?.table_no,...joinedTables(o)].map(Number).filter(Boolean))]; }
function tableLabelOf(o){
  if(!o?.table_no)return o?.table_label||"";
  const j=joinedTables(o);
  return j.length?`Mesas ${o.table_no} + ${j.join(" + ")}`:"Mesa "+o.table_no;
}
function pushTableLog(o,type,message,by){
  o.table_log=[...(o.table_log||[]),{at:new Date().toISOString(),by:by?.id||null,
    by_name:by?.name||"",type,message}];
}
function occupiedTables(){ return [...new Set([...(S?.occupied_tables||[]),...openOrders().flatMap(o=>orderTables(o))].map(Number).filter(Boolean))]; }
function freeTables(){ const occ=occupiedTables();
  return Array.from({length:tableCount()},(_,i)=>i+1).filter(n=>!occ.includes(n)); }
function productAvailable(p){ return p&&p.available!==false; }
function orderCard(o,actionsHtml){
  const mins=o.prep_started_at?Math.floor((Date.now()-new Date(o.prep_started_at))/60000):null;
  const left=mins===null?null:o.prep_minutes-mins;
  const deliveryPaid=orderTypeOf(o)==="a_domicilio"&&deliveryStatusOf(o)!=="entregado"
    &&(orderRemaining(o)<=0.001||deliveryPaymentMethodOf(o)==="transferencia");
  return `<div class="card">
    <div class="order-head"><strong class="order-title">Pedido #${o.folio}</strong>
    <span class="order-tags"><span class="tag">${esc(STATUS_LABELS[o.status]||o.status)}</span>${deliveryPaid?'<span class="tag paid-delivery">Pagado · falta confirmar entregado</span>':""}${o.is_staff_consumption?'<span class="tag staff">Consumo del equipo</span>':""}${o.table_no?`<span class="tag table">${esc(tableLabelOf(o))}${joinedTables(o).length?" · juntadas":""}</span>`:""}${orderTypeOf(o)==="a_domicilio"?`<span class="tag delivery-tag">${esc(DELIVERY_STATUSES[deliveryStatusOf(o)])}${o.delivery_assigned_name?" · "+esc(o.delivery_assigned_name):""}</span>`:""}${o.is_test?'<span class="tag test-tag">Prueba</span>':""}${o.pending_sync?'<span class="tag pending">Sin sincronizar</span>':""}</span>
    <span class="muted order-date">${dt(o.created_at)}</span></div>
    ${orderTypeBanner(o)}
    <div class="muted order-meta">${esc(o.customer||"Sin nombre")}${tableLabelOf(o)?" · "+esc(tableLabelOf(o)):""}${o.created_by_name?` <span class="order-took">· Tomó: ${esc(o.created_by_name)}</span>`:""}</div>
    <div class="muted">⏱ <strong>Tiempo estimado: ${orderEstimate(o)} minutos</strong>${o.queue_ahead!==null&&o.queue_ahead!==undefined?` · ${Number(o.queue_ahead)===0?"sin pedidos adelante":Number(o.queue_ahead)+" pedido(s) adelante al recibirse"}`:""}</div>
    ${o.status==="preparacion"?`<div class="timer ${left<0?"late":""}">⏱ ${left>=0?"Faltan "+left+" min":"Atrasado "+(-left)+" min"} (tiempo de preparación ${o.prep_minutes} min)</div>`:""}
    <hr>${(o.items||[]).map(itemLine).join("")}
    ${orderTypeOf(o)==="a_domicilio"?(()=>{const q=orderDeliveryQuote(o);
      return `<div class="row between"><span>Envío a domicilio${q&&q.distance_m!==null?" · "+esc(formatDistance(q.distance_m)):""}</span><span>${q?(q.fee===0?"GRATIS":money(q.fee)):"por calcular"}</span></div>`;})():""}
    ${Number(o.extra_amount)?`<div class="row between"><span>Extra${o.extra_concept?": "+esc(o.extra_concept):""}</span><span>${money(o.extra_amount)}</span></div>`:""}
    ${Number(o.discount)?`<div class="row between"><span>Descuento</span><span>−${money(o.discount)}</span></div>`:""}
    ${Number(o.tip)?`<div class="row between"><span>Propina</span><span>${money(o.tip)}</span></div>`:""}
    ${Number(o.delivery_tip)?`<div class="row between"><span>🛵 Propina del repartidor${o.delivery_tip_by_name?" · "+esc(o.delivery_tip_by_name):""}</span><span>${money(o.delivery_tip)}</span></div>`:""}
    ${o.special_request?`<p>📝 <strong>Petición especial:</strong> ${esc(o.special_request)}</p>`:""}
    ${(o.table_log||[]).length?`<div class="table-log"><strong class="table-log-title">Bitácora de mesas</strong>
      ${(o.table_log||[]).map(e=>`<div class="table-log-entry">
        <span class="table-log-badge ${esc(e.type||"cambio")}">${esc({cambio:"Cambio de mesa",juntar:"Mesas juntadas",separar:"Mesa separada"}[e.type]||"Registro")}</span>
        <span class="table-log-message">🪑 ${esc(e.message||"")}</span>
        <span class="table-log-meta muted">${dt(e.at)}${e.by_name?" · "+esc(e.by_name):""}</span>
      </div>`).join("")}</div>`:""}
    <div class="row between"><span class="total">Total</span><span class="total">${money(o.total)}${o.is_staff_consumption?` <small class="muted">(ref. ${money(o.reference_total)})</small>`:""}</span></div>
    ${orderPaidTotal(o)>0&&o.status!=="pagada"?`<div class="partial-payment" role="status">
      <strong>Pago parcial${o.split_mode==="personas"?" entre personas":o.split_mode==="articulos"?" por artículo":""}:</strong>
      pagado ${money(orderPaidTotal(o))} · <strong>faltan ${money(orderRemaining(o))}</strong>
      ${(o.payments||[]).map(p=>`<div>${esc(paymentLabel(p))}: ${money(p.amount)}${(p.items||[]).length?` <span class="muted">(${(p.items||[]).map(x=>{const it=(o.items||[]).find(i=>String(i.id)===String(x.item_id));return esc((x.qty||0)+" × "+(it?.product_name||"artículo"));}).join(", ")})</span>`:""}</div>`).join("")}
    </div>`:""}
    ${o.status==="pagada"?`<div class="muted">Pago: ${(o.payments||[]).length?(o.payments||[]).map(p=>`${esc(paymentLabel(p))} ${money(p.amount)}`).join(" + "):"sin cobro"}${o.charged_by_name?" · Cobró: "+esc(o.charged_by_name):""}${o.paid_at?" · "+dt(o.paid_at):""}</div>`:""}
    <div class="row" style="margin-top:10px">${actionsHtml||""}</div>
  </div>`;
}

/* ---------------- Código QR propio (sin librerías ni servicios) ----------------
   Codificador QR modo byte, corrección M, versiones 1 a 10: suficiente
   para el enlace de pedidos. Se dibuja como SVG en este equipo; el
   enlace/token no se manda a ningún servicio externo de QR. */
const QR_ECC_M={perBlock:[-1,10,16,26,18,24,16,18,22,22,26],
  blocks:[-1,1,1,1,2,2,4,4,4,5,5]};
const QR_ALIGN=[[],[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],
  [6,24,42],[6,26,46],[6,28,50]];
const QR_REMAINDER=[0,0,7,7,7,7,7,0,0,0,0];
function qrRawModules(ver){
  let result=(16*ver+128)*ver+64;
  if(ver>=2){ const numAlign=Math.floor(ver/7)+2;
    result-=(25*numAlign-10)*numAlign-55;
    if(ver>=7)result-=36; }
  return result;
}
function qrDataCodewords(ver){
  return Math.floor(qrRawModules(ver)/8)-QR_ECC_M.perBlock[ver]*QR_ECC_M.blocks[ver];
}
function qrGfMultiply(x,y){
  let z=0;
  for(let i=7;i>=0;i--){ z=(z<<1)^((z>>>7)*0x11D);
    if(((y>>>i)&1)!==0)z^=x; }
  return z;
}
function qrRsDivisor(degree){
  const result=Array(degree-1).fill(0); result.push(1);
  let root=1;
  for(let i=0;i<degree;i++){
    for(let j=0;j<result.length;j++){
      result[j]=qrGfMultiply(result[j],root);
      if(j+1<result.length)result[j]^=result[j+1];
    }
    root=qrGfMultiply(root,0x02);
  }
  return result;
}
function qrRsRemainder(data,divisor){
  const result=Array(divisor.length).fill(0);
  for(const b of data){
    const factor=b^result.shift(); result.push(0);
    divisor.forEach((coef,i)=>{ result[i]^=qrGfMultiply(coef,factor); });
  }
  return result;
}
function qrMatrix(text){
  const bytes=[...new TextEncoder().encode(text)];
  let ver=0;
  for(let v=1;v<=10;v++){
    const lenBits=v<=9?8:16;
    if(4+lenBits+bytes.length*8<=qrDataCodewords(v)*8){ver=v;break;}
  }
  if(!ver)throw new Error("Enlace demasiado largo para el código QR.");
  const bits=[];
  const push=(val,len)=>{ for(let i=len-1;i>=0;i--)bits.push((val>>>i)&1); };
  push(0b0100,4); push(bytes.length,ver<=9?8:16);
  bytes.forEach(b=>push(b,8));
  const dataCw=qrDataCodewords(ver);
  push(0,Math.min(4,dataCw*8-bits.length));
  push(0,(8-bits.length%8)%8);
  for(let pad=0xEC;bits.length<dataCw*8;pad^=0xEC^0x11)push(pad,8);
  const data=[];
  for(let i=0;i<bits.length;i+=8)
    data.push(bits.slice(i,i+8).reduce((a,b)=>(a<<1)|b,0));
  /* Bloques e intercalado */
  const numBlocks=QR_ECC_M.blocks[ver], eccLen=QR_ECC_M.perBlock[ver];
  const totalCw=Math.floor(qrRawModules(ver)/8);
  const shortBlockLen=Math.floor(totalCw/numBlocks)-eccLen;
  const longBlocks=totalCw%numBlocks;
  const divisor=qrRsDivisor(eccLen);
  const blocks=[]; let k=0;
  for(let i=0;i<numBlocks;i++){
    const datLen=shortBlockLen+(i>=numBlocks-longBlocks?1:0);
    const block=data.slice(k,k+datLen); k+=datLen;
    blocks.push({data:block,ecc:qrRsRemainder(block,divisor)});
  }
  const resultBits=[];
  const maxData=Math.max(...blocks.map(b=>b.data.length));
  for(let i=0;i<maxData;i++)for(const b of blocks)
    if(i<b.data.length)for(let j=7;j>=0;j--)resultBits.push((b.data[i]>>>j)&1);
  for(let i=0;i<eccLen;i++)for(const b of blocks)
    for(let j=7;j>=0;j--)resultBits.push((b.ecc[i]>>>j)&1);
  for(let i=0;i<QR_REMAINDER[ver];i++)resultBits.push(0);
  /* Dibujo */
  const size=ver*4+17;
  const mod=Array.from({length:size},()=>Array(size).fill(false));
  const fn=Array.from({length:size},()=>Array(size).fill(false));
  const set=(x,y,v)=>{ if(x>=0&&x<size&&y>=0&&y<size){mod[y][x]=!!v;fn[y][x]=true;} };
  for(let i=0;i<size;i++){ set(6,i,i%2===0); set(i,6,i%2===0); }
  const finder=(x,y)=>{
    for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){
      const dist=Math.max(Math.abs(dx),Math.abs(dy));
      set(x+dx,y+dy,dist!==2&&dist!==4);
    } };
  finder(3,3); finder(size-4,3); finder(3,size-4);
  const align=QR_ALIGN[ver];
  align.forEach((y,iy)=>align.forEach((x,ix)=>{
    if((ix===0&&iy===0)||(ix===0&&iy===align.length-1)||
       (ix===align.length-1&&iy===0))return;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)
      set(x+dx,y+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);
  }));
  const drawFormat=mask=>{
    const dataFmt=mask; /* nivel M = 00 */
    let rem=dataFmt;
    for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);
    const bitsFmt=((dataFmt<<10)|rem)^0x5412;
    const get=i=>((bitsFmt>>>i)&1)!==0;
    for(let i=0;i<=5;i++)set(8,i,get(i));
    set(8,7,get(6)); set(8,8,get(7)); set(7,8,get(8));
    for(let i=9;i<15;i++)set(14-i,8,get(i));
    for(let i=0;i<8;i++)set(size-1-i,8,get(i));
    for(let i=8;i<15;i++)set(8,size-15+i,get(i));
    set(8,size-8,true);
  };
  drawFormat(0);
  if(ver>=7){
    let rem=ver;
    for(let i=0;i<12;i++)rem=(rem<<1)^((rem>>>11)*0x1F25);
    const bitsVer=(ver<<12)|rem;
    for(let i=0;i<18;i++){
      const bit=((bitsVer>>>i)&1)!==0;
      set(size-11+i%3,Math.floor(i/3),bit);
      set(Math.floor(i/3),size-11+i%3,bit);
    }
  }
  /* Datos en zigzag desde la esquina inferior derecha */
  let i=0;
  for(let right=size-1;right>=1;right-=2){
    if(right===6)right=5;
    for(let vert=0;vert<size;vert++){
      for(let j=0;j<2;j++){
        const x=right-j;
        const upward=((right+1)&2)===0;
        const y=upward?size-1-vert:vert;
        if(!fn[y][x]&&i<resultBits.length)mod[y][x]=resultBits[i++]===1;
      }
    }
  }
  const maskBit=(mask,x,y)=>{
    switch(mask){
      case 0:return (x+y)%2===0;
      case 1:return y%2===0;
      case 2:return x%3===0;
      case 3:return (x+y)%3===0;
      case 4:return (Math.floor(y/2)+Math.floor(x/3))%2===0;
      case 5:return (x*y)%2+(x*y)%3===0;
      case 6:return ((x*y)%2+(x*y)%3)%2===0;
      default:return ((x+y)%2+(x*y)%3)%2===0;
    } };
  const applyMask=mask=>{
    for(let y=0;y<size;y++)for(let x=0;x<size;x++)
      if(!fn[y][x]&&maskBit(mask,x,y))mod[y][x]=!mod[y][x];
  };
  const penalty=()=>{
    let score=0;
    const lines=[];
    for(let y=0;y<size;y++)lines.push(mod[y]);
    for(let x=0;x<size;x++)lines.push(mod.map(r=>r[x]));
    for(const line of lines){
      let runColor=line[0],runLen=1;
      for(let j=1;j<=size;j++){
        if(j<size&&line[j]===runColor)runLen++;
        else{ if(runLen>=5)score+=3+(runLen-5);
          runColor=line[j];runLen=1; }
      }
      const str=line.map(v=>v?"1":"0").join("");
      for(let j=0;j+11<=size;j++){
        const w=str.slice(j,j+11);
        if(w==="10111010000"||w==="00001011101")score+=40;
      }
    }
    for(let y=0;y<size-1;y++)for(let x=0;x<size-1;x++)
      if(mod[y][x]===mod[y][x+1]&&mod[y][x]===mod[y+1][x]&&mod[y][x]===mod[y+1][x+1])score+=3;
    const dark=mod.flat().filter(Boolean).length,total=size*size;
    const k=Math.max(0,Math.ceil(Math.abs(dark*20-total*10)/total)-1);
    score+=k*10;
    return score;
  };
  let bestMask=0,bestScore=Infinity;
  for(let mask=0;mask<8;mask++){
    applyMask(mask); drawFormat(mask);
    const score=penalty();
    if(score<bestScore){bestScore=score;bestMask=mask;}
    applyMask(mask);
  }
  applyMask(bestMask); drawFormat(bestMask);
  return mod;
}
function qrSvg(text,px=260){
  const mod=qrMatrix(text),size=mod.length,quiet=4,dim=size+quiet*2;
  let d="";
  mod.forEach((row,y)=>row.forEach((v,x)=>{ if(v)d+=`M${x+quiet} ${y+quiet}h1v1h-1z`; }));
  return `<svg class="qr-svg" width="${px}" height="${px}" viewBox="0 0 ${dim} ${dim}"
    role="img" aria-label="Código QR para ver el menú" xmlns="http://www.w3.org/2000/svg">
    <rect width="${dim}" height="${dim}" fill="#fff"/><path d="${d}" fill="#4a2545"/></svg>`;
}

/* ---------------- Venta ---------------- */
function viewVenta(){
  const cats=[...new Set(S.products.map(p=>p.category))];
  const q=searchQ.toLowerCase();
  $("#app").innerHTML=`
  <h2>${cartFor?.consumption?"Consumo del equipo":cartFor?.orderId?"Agregar productos a la comanda":"Venta"}</h2>
  <input id="q" placeholder="Buscar producto…" value="${esc(searchQ)}">
  <section class="catalog" aria-label="Productos">
  ${cats.map(cat=>{
    const prods=S.products.filter(p=>p.category===cat&&(!q||p.name.toLowerCase().includes(q)));
    if(q&&!prods.length)return "";
    const open=openCats.has(cat)||!!q;
    return `<div class="cat"><button data-cat="${esc(cat)}"><span>${esc(cat)}</span><span>${open?"▾":"▸"}</span></button>
    ${open?prods.map(p=>{const agotado=!productAvailable(p);return `<div class="prod ${agotado?"sold-out":""}"><span><strong>${esc(p.name)}</strong>${agotado?'<span class="tag soldout">AGOTADO</span>':""}
      ${p.description?`<br><small class="muted">${esc(p.description)}</small>`:""}<br><span class="price">${money(p.price)}</span></span>
      ${agotado?"":`<span class="row"><button class="btn primary" data-add="${esc(p.name)}">Agregar</button></span>`}</div>`;}).join(""):""}</div>`;
  }).join("")}
  </section>
  <aside class="card" id="cartCard">
    <h3>Comanda ${cartFor?.orderId?"(productos nuevos)":""}</h3>
    ${cart.length?cart.map((i,idx)=>`<div class="row between"><span>${i.qty} × ${esc(i.name)}
      ${i.options.length?`<br><small class="muted">${esc(i.options.map(o=>o.label+": "+o.value).join(", "))}</small>`:""}
      ${i.note?`<br><small class="muted">${esc(i.note)}</small>`:""}</span>
      <span>${money(i.price*i.qty)} <button class="btn ghost" data-del="${idx}">✕</button></span></div>`).join("")
      :'<p class="muted">Toca “Agregar” en los productos.</p>'}
    ${cartFor?.consumption?`<label>Trabajador</label><select id="cWorker">
      ${S.users.filter(u=>u.active!==false).map(u=>`<option value="${u.id}">${esc(u.name)} (${esc(roleLabel(u.role))})</option>`).join("")}</select>`:""}
    ${cartFor?.consumption?"":`<label>Tipo de pedido</label>
    <select id="cOrderType" aria-label="Tipo de pedido">
      <option value="comer_aqui" ${cartOrderType==="comer_aqui"?"selected":""}>🍽️ Comer aquí</option>
      <option value="para_llevar" ${cartOrderType==="para_llevar"?"selected":""}>🥡 Para llevar</option>
      <option value="a_domicilio" ${cartOrderType==="a_domicilio"?"selected":""}>🛵 A domicilio</option>
    </select>
    ${cartOrderType==="a_domicilio"?`<div class="delivery-form" aria-label="Datos de entrega a domicilio">
      <p class="delivery-required-note">Datos obligatorios para enviar a domicilio.</p>
      <label for="cDeliveryName">Nombre de la persona *</label>
      <input id="cDeliveryName" class="delivery-field" autocomplete="name" required value="${esc(cartDelivery.name)}" placeholder="Nombre completo">
      <label for="cDeliveryPhone">Número de teléfono *</label>
      <input id="cDeliveryPhone" class="delivery-field" type="tel" inputmode="tel" autocomplete="tel" required value="${esc(cartDelivery.phone)}" placeholder="55 1234 5678">
      <label for="cDeliveryAddress">Dirección *</label>
      <textarea id="cDeliveryAddress" class="delivery-field" rows="2" autocomplete="street-address" required placeholder="Calle, número, colonia">${esc(cartDelivery.address)}</textarea>
      <label for="cDeliveryReferences">Referencias</label>
      <textarea id="cDeliveryReferences" class="delivery-field" rows="2" placeholder="Entre calles, color de casa, indicaciones…">${esc(cartDelivery.references)}</textarea>
      <label for="cDeliveryMapsUrl">Enlace de ubicación de Google Maps</label>
      <input id="cDeliveryMapsUrl" class="delivery-field" type="url" inputmode="url" autocomplete="off"
        value="${esc(cartDelivery.mapsUrl)}" placeholder="Pega aquí el enlace que mandó el cliente…">
      <p class="muted delivery-map-help">Nada se calcula en automático: introduce la dirección o el enlace de ubicación, o pon el pin en el mapa interno, y toca “Calcular ruta” para ver el monto desde ${esc(DELIVERY_ZONE.centerName)}.</p>
      <div class="grid2 delivery-actions">
        <button class="btn green block" type="button" id="cDeliveryFeeBtn">🧭 Calcular ruta</button>
        <button class="btn primary block" type="button" id="cDeliveryMapBtn">📍 Establecer en el mapa</button>
      </div>
      <p class="delivery-point-status" id="cDeliveryPointStatus" aria-live="polite">${esc(deliveryPointStatus(cartDelivery))}</p>
      <p class="delivery-fee-status" id="cDeliveryFeeStatus" aria-live="polite">${esc(deliveryFeeQuoteSummary(cartDeliveryQuote()))}</p>
    </div>`:""}`}
    ${!cartFor?`<div class="grid2"><div><label>Cliente</label><input id="cCustomer" placeholder="Nombre"></div>
      <div><label>Mesa</label><select id="cTableNo">
        <option value="">Sin mesa</option>
        ${Array.from({length:tableCount()},(_,i)=>i+1).map(n=>
          `<option value="${n}" ${cartTableNo===n?"selected":""}>Mesa ${n}${occupiedTables().includes(n)?" · ocupada":""}</option>`).join("")}
      </select></div></div>
    ${isServicio()?"":`<div class="grid2"><div><label>Monto extra ($)</label><input id="cExtra" type="number" min="0" step="0.01" value="0"></div>
      <div><label>Concepto del extra</label><input id="cExtraConcept" placeholder="Petición especial cobrada"></div></div>`}`:""}
    <label>Petición especial</label>
    <textarea id="cSpecial" rows="2" placeholder="Ej. que se doble más, sin crema, término…"></textarea>
    ${cartOrderType==="a_domicilio"&&!cartFor?.consumption?`<div class="row between"><span>Subtotal de productos${cartFor?.orderId?" (comanda + nuevos)":""}</span><span id="cCartSubtotal">${money(cartPurchaseSubtotal())}</span></div>
    <div class="row between"><span>Envío a domicilio</span><span id="cDeliveryFeeAmount">${(()=>{const q=cartDeliveryQuote();return q?(q.fee===0?"GRATIS":money(q.fee)):"toca Calcular ruta";})()}</span></div>`:""}
    <div class="row between"><span class="total">Total${cartFor?.orderId&&cartOrderType==="a_domicilio"?" de la comanda":""}</span><span class="total" id="cCartTotal">${money(cartOrderType==="a_domicilio"&&!cartFor?.consumption?roundMoney(Math.max(cartPurchaseSubtotal()+(cartFor?.orderId?Number((S.orders||[]).find(o=>o.id===cartFor.orderId)?.extra_amount||0):0)-(cartFor?.orderId?Number((S.orders||[]).find(o=>o.id===cartFor.orderId)?.discount||0):0),0)+(cartDeliveryQuote()?.fee||0)+(cartFor?.orderId?Number((S.orders||[]).find(o=>o.id===cartFor.orderId)?.tip||0):0)):cart.reduce((a,i)=>a+i.price*i.qty,0))}</span></div>
    <button class="btn green block" id="sendOrder" ${cart.length?"":"disabled"}>
      ${cartFor?.consumption?"Enviar al trabajador para confirmar con su PIN":cartFor?.orderId?"Agregar y mandar a cocina":"Enviar a cocina"}</button>
    ${cartFor?'<button class="btn ghost block" id="cancelCart">Cancelar</button>':""}
  </aside>`;
  $("#q").oninput=e=>{searchQ=e.target.value;const v=e.target.value;viewVenta();const el=$("#q");el.focus();el.setSelectionRange(v.length,v.length);};
  document.querySelectorAll("[data-cat]").forEach(b=>b.onclick=()=>{
    const c=b.dataset.cat; openCats.has(c)?openCats.delete(c):openCats.add(c); render();
    document.querySelector(`[data-cat="${CSS.escape(c)}"]`)?.scrollIntoView({block:"start"}); });
  document.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>addProduct(b.dataset.add));
  document.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>{cart.splice(+b.dataset.del,1);render();});
  const tn=$("#cTableNo"); if(tn)tn.onchange=()=>{cartTableNo=tn.value?Number(tn.value):null;};
  const ot=$("#cOrderType"); if(ot)ot.onchange=()=>{readDeliveryForm();cartOrderType=ot.value;render();
    if(cartOrderType==="a_domicilio")$("#cDeliveryName")?.focus();};
  [["#cDeliveryName","name"],["#cDeliveryPhone","phone"],["#cDeliveryAddress","address"],["#cDeliveryReferences","references"]]
    .forEach(([sel,key])=>{const el=$(sel); if(el)el.oninput=()=>{cartDelivery[key]=el.value;el.classList.remove("invalid");
      if(key==="address"){
        /* Dirección nueva: si el pin no es del enlace de Maps, manual
           o confirmado, se descarta. No se calcula nada hasta tocar
           “Calcular ruta”. */
        if(!parseMapsCoords(cartDelivery.mapsUrl)&&cartDelivery.coordsSource!=="manual"
            &&!cartDelivery.locationConfirmed){
          cartDelivery.lat=null; cartDelivery.lng=null;
          cartDelivery.coordsSource=""; cartDelivery.geocodedFor="";
        }
        deliveryGeocodeState="idle"; deliveryGeocodeFor="";
        const st=$("#cDeliveryPointStatus"); if(st)st.textContent=deliveryPointStatus(cartDelivery);
        updateCartFeeDisplay();
      }};});
  const mapsInput=$("#cDeliveryMapsUrl");
  if(mapsInput)mapsInput.oninput=()=>{
    cartDelivery.mapsUrl=mapsInput.value.trim();
    const c=parseMapsCoords(cartDelivery.mapsUrl);
    cartDelivery.lat=c?.lat??null; cartDelivery.lng=c?.lng??null; cartDelivery.locationConfirmed=false;
    cartDelivery.coordsSource=c?"maps":""; cartDelivery.geocodedFor="";
    deliveryGeocodeState="idle"; deliveryGeocodeFor="";
    mapsInput.classList.remove("invalid");
    const st=$("#cDeliveryPointStatus"); if(st)st.textContent=deliveryPointStatus(cartDelivery);
    updateCartFeeDisplay();
  };
  const extraInput=$("#cExtra"); if(extraInput)extraInput.oninput=updateCartFeeDisplay;
  const feeBtn=$("#cDeliveryFeeBtn");
  if(feeBtn){ syncDeliveryFeeButton(); updateCartFeeDisplay();
    feeBtn.onclick=()=>calculateDeliveryRoute({toast:true}); }
  const mapBtn=$("#cDeliveryMapBtn"); if(mapBtn)mapBtn.onclick=()=>showDeliveryMapPicker();
  const cc=$("#cancelCart"); if(cc)cc.onclick=()=>{const wasOrder=!!cartFor?.orderId;cart=[];cartFor=null;cartTableNo=null;resetCartOrderType();
    view=isServicio()?(wasOrder?"activa":"venta"):"preparacion";window.scrollTo(0,0);render();};
  $("#sendOrder").onclick=async()=>{
    if(!cartFor?.consumption&&!validateDelivery())return;
    if(!cartFor?.consumption&&cartOrderType==="a_domicilio"&&!cartDeliveryQuote()){
      const existingWaived=cartFor?.orderId&&(S.orders||[]).find(o=>o.id===cartFor.orderId)?.delivery_fee_waived;
      const routeAttemptFailed=["notfound","error"].includes(deliveryGeocodeState)
        &&deliveryGeocodeFor===deliveryAddressKey(cartDelivery.address);
      if(!existingWaived&&!routeAttemptFailed){
        toast("Toca “Calcular ruta” para ver el monto del envío antes de enviar.");
        const btn=$("#cDeliveryFeeBtn");
        btn?.scrollIntoView({behavior:"smooth",block:"center"}); btn?.focus();
        return;
      }
      if(!existingWaived&&routeAttemptFailed
         &&!confirm("No se pudo ubicar la dirección: el envío queda por calcular y no se suma al total. ¿Enviar así de todos modos?"))return;
    }
    const items=cart.map(i=>({name:i.name,qty:i.qty,options:i.options,note:i.note}));
    const special=$("#cSpecial").value.trim();
    const sendButton=$("#sendOrder");
    const sendingToKitchen=!cartFor?.consumption;
    if(sendButton){ sendButton.disabled=true; sendButton.textContent=sendingToKitchen?"Enviando a cocina…":"Enviando…"; }
    if(sendingToKitchen)showUnicornRun();
    try{
      if(cartFor?.consumption){ await act("create_consumption",{worker_id:$("#cWorker").value,items,special_request:special});
        toast("Solicitud enviada. El trabajador confirma con su PIN."); view="consumo"; }
      else if(cartFor?.orderId){ const r=await act("add_items",{order_id:cartFor.orderId,items,special_request:special,order_type:$("#cOrderType")?.value||cartOrderType,...deliveryPayload()},{quietMessage:true});
        await finishUnicornRun();
        view=isServicio()?"venta":"espera"; cart=[];cartFor=null;cartTableNo=null;resetCartOrderType();window.scrollTo(0,0);render();
        if(r?.estimated_minutes)showOrderConfirmation(r,{autoReturn:isServicio()});
        else toast("Productos agregados, de vuelta a cocina.");
        return; }
      else { const r=await act("create_order",{customer:cartOrderType==="a_domicilio"?cartDelivery.name:$("#cCustomer").value.trim(),table_no:cartOrderType==="a_domicilio"?null:($("#cTableNo")?.value?Number($("#cTableNo").value):cartTableNo),table_label:"",order_type:$("#cOrderType")?.value||cartOrderType,...deliveryPayload(),
        special_request:special,extra_amount:Number($("#cExtra")?.value||0),extra_concept:$("#cExtraConcept")?.value.trim()||"",items},{quietMessage:true});
        await finishUnicornRun();
        view=isServicio()?"venta":"espera"; cart=[];cartFor=null;cartTableNo=null;resetCartOrderType();window.scrollTo(0,0);render();
        showOrderConfirmation(r,{autoReturn:isServicio()}); return; }
      cart=[];cartFor=null;window.scrollTo(0,0);render();
    }catch(e){
      hideUnicornRun();
      if(sendButton&&document.body.contains(sendButton)){
        sendButton.disabled=false;
        sendButton.textContent=cartFor?.consumption?"Enviar al trabajador para confirmar con su PIN":cartFor?.orderId?"Agregar y mandar a cocina":"Enviar a cocina";
      }
    }
  };
}
function addProduct(name){
  const p=S.products.find(x=>x.name===name);
  if(!productAvailable(p)){toast("Ese producto está agotado.");return;}
  const components=comboComponents(p);
  const groups=components?[]:productOptions(p);
  let qty=1; const chosen={};
  const comboChosen={},comboNotes={};
  let generalNote="";
  const captureInputs=()=>{
    generalNote=$("#pNote")?.value??generalNote;
    document.querySelectorAll("[data-combo-note]").forEach(el=>{
      comboNotes[el.dataset.comboNote]=el.value;});
  };
  const draw=()=>{
    const card=$("#modalCard");
    const scrollTop=card?.scrollTop||0;
    const qtyHtml=`<label>Cantidad${components?" de combos":""}</label>
      <div class="row"><button class="btn" id="qMinus">−</button><strong>${qty}</strong>
      <button class="btn" id="qPlus">+</button></div>`;
    const comboHasChoices=components?.some(c=>c.groups.length);
    const comboHtml=components?`
      <p class="muted">${comboHasChoices
        ?`Elige solo las variantes que el menú deja abiertas; lo marcado fijo va como dice el menú y no se cambia. Son ${components.length} producto(s) por combo${qty>1?` y ${qty} combos`:""}.`
        :`Este combo ya viene definido por el menú: no hay sabores a elegir. Son ${components.length} producto(s) por combo${qty>1?` y ${qty} combos`:""}; solo deja nota de preparación si hace falta.`}</p>
      ${Array.from({length:qty},(_,ui)=>`
      <section class="combo-unit" aria-label="Combo ${ui+1}">
        ${qty>1?`<h4 class="combo-unit-title">Combo ${ui+1} de ${qty}</h4>`:""}
        ${components.map(c=>`
        <section class="combo-component" id="combo-${ui+1}-${c.index}"
          aria-label="${esc(c.displayName)}">
          <h5>${esc(c.displayName)}</h5>
          ${c.fixed?`<p class="combo-fixed">🔒 ${esc(c.fixed)} · no se cambia</p>`:""}
          ${c.groups.map((g,gi)=>`
            <label>${esc(g.label)}</label>
            <div class="combo-options">${g.opts.map(o=>`
              <button class="btn opt ${comboChosen[`${ui+1}:${c.index}:${gi}`]===o?"sel":""}"
                data-combo-unit="${ui+1}" data-combo-component="${c.index}"
                data-combo-group="${gi}" data-o="${esc(o)}">${esc(o)}</button>`).join("")}
            </div>`).join("")}
          <label>Nota para ${esc(c.displayName)} (opcional)</label>
          <input data-combo-note="${ui+1}:${c.index}" maxlength="200"
            placeholder="${c.fixed?"Ej. sin crema, menos dulce…":"Ej. sin crema, menos dulce, bien dorada…"}"
            value="${esc(comboNotes[`${ui+1}:${c.index}`]||"")}">
        </section>`).join("")}
      </section>`).join("")}`:"";
    card.innerHTML=`<h3>${esc(p.name)} · ${money(p.price)}</h3>
    ${p.description?`<p class="muted">${esc(p.description)}</p>`:""}
    ${components?qtyHtml:""}
    ${comboHtml}
    ${groups.map((g,gi)=>`<label>${esc(g.label)}</label>${g.opts.map(o=>
      `<button class="btn opt ${chosen[gi]===o?"sel":""}" data-g="${gi}" data-o="${esc(o)}">${esc(o)}</button>`).join("")}`).join("")}
    ${components?"":qtyHtml}
    <label>${components?"Nota general del combo":"Nota del producto"}</label>
    <input id="pNote" placeholder="Opcional" value="${esc(generalNote)}">
    <button class="btn green block" id="pAdd">Agregar · ${money(p.price*qty)}</button>
    <button class="btn ghost block" id="pCancel">Cancelar</button>`;
    $("#modal").classList.remove("hidden");
    card.scrollTop=scrollTop;
    document.querySelectorAll("[data-g]").forEach(b=>b.onclick=()=>{
      captureInputs(); chosen[b.dataset.g]=b.dataset.o; draw();});
    document.querySelectorAll("[data-combo-unit]").forEach(b=>b.onclick=()=>{
      captureInputs();
      comboChosen[`${b.dataset.comboUnit}:${b.dataset.comboComponent}:${b.dataset.comboGroup}`]=b.dataset.o;
      draw();});
    $("#qMinus").onclick=()=>{captureInputs();qty=Math.max(1,qty-1);draw();};
    $("#qPlus").onclick=()=>{captureInputs();qty++;draw();};
    $("#pCancel").onclick=()=>$("#modal").classList.add("hidden");
    $("#pAdd").onclick=()=>{
      captureInputs();
      if(components){
        /* Una línea de comanda por combo, cada una con la
           personalización de todos sus productos. */
        const lines=[];
        for(let unit=1;unit<=qty;unit++){
          const options=[];
          for(const c of components){
            const choices=[];
            for(let gi=0;gi<c.groups.length;gi++){
              const value=comboChosen[`${unit}:${c.index}:${gi}`];
              if(!value){
                toast(`Selecciona ${c.groups[gi].label} para ${qty>1?`Combo ${unit} · `:""}${c.displayName}`);
                document.getElementById(`combo-${unit}-${c.index}`)
                  ?.scrollIntoView({behavior:"smooth",block:"center"});
                return;
              }
              choices.push({label:c.groups[gi].label,value});
            }
            options.push(comboOptionEntry(1,c,choices,
              comboNotes[`${unit}:${c.index}`],1));
          }
          lines.push({name:p.name,price:Number(p.price),qty:1,options,
            note:generalNote.trim()});
        }
        cart.push(...lines);
      }else{
        for(let gi=0;gi<groups.length;gi++)
          if(!chosen[gi]){toast("Selecciona: "+groups[gi].label);return;}
        cart.push({name:p.name,price:Number(p.price),qty,
          options:groups.map((g,gi)=>({label:g.label,value:chosen[gi]})),
          note:generalNote.trim()});
      }
      $("#modal").classList.add("hidden"); render();
      $("#cartCard")?.scrollIntoView({behavior:"smooth"});
    };
  };
  if(!components&&!groups.length){
    cart.push({name:p.name,price:Number(p.price),qty:1,options:[],note:""});
    render(); toast(p.name+" agregado"); return;
  }
  draw();
}

/* ---------------- Mesas ---------------- */
function tableOrders(n){ return openOrders().filter(o=>orderTables(o).includes(n)); }
function viewMesas(){
  const n=tableCount();
  const noTable=openOrders().filter(o=>!o.table_no);
  const card=(num)=>{
    const list=num?tableOrders(num):noTable;
    const total=list.reduce((a,o)=>a+Number(o.total||0),0);
    const occupied=num?occupiedTables().includes(num):list.length>0;
    return `<div class="card table-card ${occupied?"occupied":"free"}"${num?` id="mesa-card-${num}"`:""}>
      <div class="row between"><strong class="table-title">${num?"Mesa "+num:"Sin mesa"}</strong>
      <span class="tag ${occupied?"occupied":"free"}">${occupied?"Ocupada":"Libre"}</span></div>
      ${list.length?list.map(o=>`<div class="table-order">
          <div class="row between"><span><strong>#${o.folio}</strong> ${esc(o.customer||"Sin nombre")}
            </span><span>${money(o.total)}</span></div>
          <div class="muted">${esc(STATUS_LABELS[o.status]||o.status)} · ${(o.items||[]).reduce((a,i)=>a+i.qty,0)} producto(s)</div>
          <div class="row">
            <button class="btn primary" data-table-add="${o.id}">Agregar</button>
            <button class="btn" data-table-move="${o.id}">Cambiar mesa</button>
            ${o.table_no?`<button class="btn" data-table-join="${o.id}">Juntar mesas</button>`:""}
            <button class="btn" data-table-split="${o.id}">Dividir</button>
            <button class="btn" data-table-merge="${o.id}">Unir cuenta</button>
            ${canManage()&&o.status==="lista"?`<button class="btn green" data-st="cobrar" data-id="${o.id}">Terminar</button>`:""}
            ${canManage()&&o.status==="cobrar"?`<button class="btn green" data-table-charge="${o.id}">Cobrar</button>`:""}
          </div></div>`).join("")+
        `<div class="row between"><span class="total">Total mesa</span><span class="total">${money(total)}</span></div>`
      :`<p class="muted">${occupied?"Comanda activa en esta mesa.":"Sin cuentas abiertas."}</p>`}
      ${num?`<button class="btn ${occupied?"":"green"} block" data-table-open="${num}">
        ${occupied?"Abrir otra comanda en esta mesa":"Abrir comanda"}</button>`:""}
    </div>`;
  };
  /* Plano del local (distribución de Chris): barra/cocina arriba,
     Mesa 2 normal a la izquierda, Mesa 1 a la derecha arriba,
     Mesa 4 a la izquierda abajo y Mesa 3 a la derecha abajo. */
  const planTable=(num,cls)=>{
    if(num>n)return `<div class="plan-table missing ${cls}" aria-hidden="true"></div>`;
    const list=tableOrders(num);
    const total=list.reduce((a,o)=>a+Number(o.total||0),0);
    const occupied=occupiedTables().includes(num);
    const decor='<span class="plan-chair c-top"></span><span class="plan-chair c-bottom"></span>';
    return `<button type="button" class="plan-table ${cls} ${occupied?"occupied":"free"}"
      data-plan-table="${num}" aria-label="Mesa ${num}, ${occupied?"ocupada, ver su cuenta":"libre, abrir comanda"}">
      ${decor}
      <span class="plan-table-name">Mesa ${num}</span>
      <span class="plan-table-state">${occupied?"Ocupada":"Libre"}</span>
      ${list.length?`<span class="plan-table-total">${money(total)}</span>`:""}
    </button>`;
  };
  const extraTables=n>4?Array.from({length:n-4},(_,i)=>i+5):[];
  const floorPlan=n?`<section class="card floor-plan-card" aria-label="Plano del local">
    <div class="row between"><strong>Plano del local</strong>
      <span class="plan-legend"><span class="plan-dot free"></span>Libre
      <span class="plan-dot occupied"></span>Ocupada</span></div>
    <div class="floor-plan">
      <div class="plan-kitchen"><span class="plan-stove" aria-hidden="true"></span>
        <span>Barra / cocina</span></div>
      <span class="plan-plant p1" aria-hidden="true"></span>
      <span class="plan-plant p2" aria-hidden="true"></span>
      <span class="plan-plant p3" aria-hidden="true"></span>
      <span class="plan-plant p4" aria-hidden="true"></span>
      <span class="plan-window w1" aria-hidden="true"></span>
      <span class="plan-window w2" aria-hidden="true"></span>
      ${planTable(2,"plan-mesa-2")}
      ${planTable(1,"plan-mesa-1")}
      ${planTable(4,"plan-mesa-4")}
      ${planTable(3,"plan-mesa-3")}
    </div>
    ${extraTables.length?`<div class="row plan-extra"><span class="muted">Más mesas:</span>
      ${extraTables.map(num=>`<button type="button"
        class="btn plan-chip ${occupiedTables().includes(num)?"occupied":"free"}"
        data-plan-table="${num}">Mesa ${num}</button>`).join("")}</div>`:""}
    <p class="muted">Toca una mesa verde para abrir su comanda; una roja te lleva a su cuenta.</p>
  </section>`:"";
  $("#app").innerHTML=`<h2>Mesas</h2>
    <p class="muted">${occupiedTables().length} de ${n} mesas ocupadas. Toca una mesa libre para abrir su comanda.</p>
    ${floorPlan}
    ${n?Array.from({length:n},(_,i)=>card(i+1)).join("")
      :'<div class="card"><p class="muted">No hay mesas configuradas. El administrador pone cuántas hay en Configuración.</p></div>'}
    ${noTable.length?card(null):""}`;
  document.querySelectorAll("[data-plan-table]").forEach(b=>b.onclick=()=>{
    const num=Number(b.dataset.planTable);
    if(occupiedTables().includes(num)){
      document.getElementById("mesa-card-"+num)?.scrollIntoView({behavior:"smooth",block:"start"});
    }else{
      cart=[];cartFor=null;cartTableNo=num;
      cartOrderType="comer_aqui";view="venta";window.scrollTo(0,0);render();
    }});
  document.querySelectorAll("[data-table-open]").forEach(b=>b.onclick=()=>{
    cart=[];cartFor=null;cartTableNo=Number(b.dataset.tableOpen);
    cartOrderType="comer_aqui";view="venta";window.scrollTo(0,0);render();});
  document.querySelectorAll("[data-table-add]").forEach(b=>b.onclick=()=>{
    const existing=openOrders().find(o=>o.id===b.dataset.tableAdd);
    cart=[];cartFor={orderId:b.dataset.tableAdd};cartOrderType=orderTypeOf(existing);
    cartDelivery=deliveryOf(existing);initDeliveryRouteFromExisting(existing);cartTableNo=existing?.table_no||null;
    view="venta";window.scrollTo(0,0);render();});
  document.querySelectorAll("[data-table-charge]").forEach(b=>b.onclick=()=>{
    chargeOpen=b.dataset.tableCharge;view="cobrar";window.scrollTo(0,0);render();});
  document.querySelectorAll("[data-table-move]").forEach(b=>b.onclick=()=>tableMoveModal(b.dataset.tableMove));
  document.querySelectorAll("[data-table-join]").forEach(b=>b.onclick=()=>tableJoinModal(b.dataset.tableJoin));
  document.querySelectorAll("[data-table-split]").forEach(b=>b.onclick=()=>tableSplitModal(b.dataset.tableSplit));
  document.querySelectorAll("[data-table-merge]").forEach(b=>b.onclick=()=>tableMergeModal(b.dataset.tableMerge));
  bindOrderButtons();
}
function tableSelectHtml(id,selected,extra=[]){
  /* Solo mesas libres (verde), más las de extra (p. ej. la misma mesa
     al dividir). Las ocupadas (rojo) no se ofrecen. */
  const opts=[...new Set([...extra.map(Number).filter(Boolean),...freeTables()])].sort((a,b)=>a-b);
  return `<select id="${id}"><option value="">Sin mesa</option>
    ${opts.map(n=>
      `<option value="${n}" ${Number(selected)===n?"selected":""}>Mesa ${n} · libre</option>`).join("")}</select>`;
}
function tableMoveModal(orderId){
  const o=openOrders().find(x=>x.id===orderId); if(!o)return;
  const free=freeTables();
  $("#modalCard").innerHTML=`<h3>Cambiar de mesa · #${o.folio}</h3>
    <p class="muted">Ahora está en <strong>${esc(tableLabelOf(o)||"sin mesa")}</strong>.
    Solo se puede cambiar a una mesa <strong>libre (verde)</strong>; toda la comanda
    se mueve a la nueva mesa y el movimiento del comensal queda registrado
    en la bitácora de la comanda.</p>
    ${free.length?`<label>Nueva mesa (libre)</label>${tableSelectHtml("moveTableNo",null)}
    <button class="btn green block" id="moveTableGo">Cambiar toda la comanda</button>`
    :'<p class="muted">No hay mesas libres (verde) en este momento.</p>'}
    <button class="btn ghost block" id="moveTableCancel">Cancelar</button>`;
  $("#modal").classList.remove("hidden");
  $("#moveTableCancel").onclick=()=>$("#modal").classList.add("hidden");
  const go=$("#moveTableGo"); if(go)go.onclick=async()=>{
    const v=$("#moveTableNo").value;
    await act("table_move",{order_id:orderId,table_no:v?Number(v):null});
    $("#modal").classList.add("hidden"); render(); };
}
function tableJoinModal(orderId){
  const o=openOrders().find(x=>x.id===orderId); if(!o||!o.table_no)return;
  const joined=joinedTables(o), free=freeTables();
  const choices=[...new Set([...joined,...free])].sort((a,b)=>a-b);
  $("#modalCard").innerHTML=`<h3>Juntar mesas · #${o.folio}</h3>
    <p class="muted">Para grupos grandes: junta mesas <strong>libres (verde)</strong>
    a la <strong>Mesa ${o.table_no}</strong>. Quedan ocupadas (rojo) bajo esta misma
    comanda y el movimiento queda registrado en la bitácora. Desmarca una
    mesa juntada para separarla y dejarla libre.</p>
    ${choices.length?choices.map(n=>`<label class="notif-check join-row">
      <input type="checkbox" data-join-table="${n}" ${joined.includes(n)?"checked":""}>
      <span>Mesa ${n} · ${joined.includes(n)?"ya juntada a esta comanda":"libre"}</span></label>`).join("")
    :'<p class="muted">No hay mesas libres (verde) para juntar.</p>'}
    ${choices.length?'<button class="btn green block" id="joinTablesGo">Guardar mesas juntadas</button>':""}
    <button class="btn ghost block" id="joinTablesCancel">Cancelar</button>`;
  $("#modal").classList.remove("hidden");
  $("#joinTablesCancel").onclick=()=>$("#modal").classList.add("hidden");
  const go=$("#joinTablesGo"); if(go)go.onclick=async()=>{
    const table_nos=[...document.querySelectorAll("[data-join-table]:checked")]
      .map(c=>Number(c.dataset.joinTable));
    await act("table_join",{order_id:orderId,table_nos});
    $("#modal").classList.add("hidden"); render(); };
}
function tableMergeModal(orderId){
  const src=openOrders().find(x=>x.id===orderId); if(!src)return;
  const targets=openOrders().filter(o=>o.id!==orderId&&!o.is_staff_consumption&&
    (!isServicio()||o.created_by===S.me.id));
  $("#modalCard").innerHTML=`<h3>Unir cuenta · #${src.folio}</h3>
    <p class="muted">Sus productos pasan a la cuenta elegida y esta comanda se cancela como unida.</p>
    ${targets.length?`<label>Unir con</label><select id="mergeTarget">
      ${targets.map(o=>`<option value="${o.id}">#${o.folio} · ${o.table_no?"Mesa "+o.table_no:"Sin mesa"} · ${esc(o.customer||"Sin nombre")} · ${money(o.total)}</option>`).join("")}
      </select>
      <button class="btn green block" id="mergeGo">Unir cuentas</button>`
    :'<p class="muted">No hay otra cuenta abierta para unir.</p>'}
    <button class="btn ghost block" id="mergeCancel">Cancelar</button>`;
  $("#modal").classList.remove("hidden");
  $("#mergeCancel").onclick=()=>$("#modal").classList.add("hidden");
  const go=$("#mergeGo"); if(go)go.onclick=async()=>{
    if(!confirm("¿Unir esta cuenta con la elegida?"))return;
    await act("table_merge",{source_order_id:orderId,target_order_id:$("#mergeTarget").value});
    $("#modal").classList.add("hidden"); render(); };
}
function tableSplitModal(orderId){
  const o=openOrders().find(x=>x.id===orderId); if(!o)return;
  $("#modalCard").innerHTML=`<h3>Dividir cuenta · #${o.folio}</h3>
    <p class="muted">Marca los productos que pasan a la nueva cuenta y cuántos.</p>
    ${(o.items||[]).map(i=>`<div class="row between split-row">
      <label class="notif-check"><input type="checkbox" data-split-item="${i.id}">
        <span>${i.qty} × ${esc(i.product_name)}</span></label>
      <span><input type="number" min="1" max="${i.qty}" value="${i.qty}"
        data-split-qty="${i.id}" style="width:76px;display:inline"> ${money(i.unit_price)}</span>
    </div>`).join("")}
    <label>Mesa de la nueva cuenta (libre o la misma)</label>${tableSelectHtml("splitTableNo",o.table_no,[o.table_no])}
    <button class="btn green block" id="splitGo">Dividir cuenta</button>
    <button class="btn ghost block" id="splitCancel">Cancelar</button>`;
  $("#modal").classList.remove("hidden");
  $("#splitCancel").onclick=()=>$("#modal").classList.add("hidden");
  $("#splitGo").onclick=async()=>{
    const items=[...document.querySelectorAll("[data-split-item]:checked")].map(c=>({
      item_id:c.dataset.splitItem,
      qty:Number(document.querySelector(`[data-split-qty="${CSS.escape(c.dataset.splitItem)}"]`).value||1)}));
    if(!items.length){toast("Marca al menos un producto.");return;}
    const v=$("#splitTableNo").value;
    await act("table_split",{order_id:orderId,table_no:v?Number(v):null,items});
    $("#modal").classList.add("hidden"); render(); };
}

/* ---------------- Cocina / listas ---------------- */
/* Unicornio chef permanente de En preparación: va en el flujo, junto al
   título, pequeño y sin interceptar toques; no tapa tarjetas ni scroll. */
function chefUnicornHtml(){
  return `<div class="prep-chef" aria-hidden="true">
    <svg class="prep-chef-svg" viewBox="0 0 180 118" focusable="false">
      <defs>
        <linearGradient id="chefMane" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#f472b6"/><stop offset=".55" stop-color="#c084fc"/><stop offset="1" stop-color="#818cf8"/>
        </linearGradient>
        <linearGradient id="chefHorn" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stop-color="#f9a8d4"/><stop offset="1" stop-color="#fde68a"/>
        </linearGradient>
      </defs>
      <g class="chef-sparkles" fill="#e879f9">
        <path class="chef-sparkle" d="M18 22l2.4 6 6 2.4-6 2.4L18 39l-2.4-6.2-6-2.4 6-2.4z"/>
        <path class="chef-sparkle chef-sparkle-b" d="M164 18l1.8 4.6 4.6 1.8-4.6 1.8-1.8 4.6-1.8-4.6-4.6-1.8 4.6-1.8z"/>
      </g>
      <g class="chef-unicorn">
        <path class="chef-tail" d="M43 67C24 55 12 66 18 82c3 9-3 14-9 19 14 2 29-7 37-22 4-7 3-10-3-12z" fill="url(#chefMane)"/>
        <path d="M48 88c-4 8-3 15 3 20h9c-3-7-2-13 2-18z" fill="#f3e8ff"/>
        <path d="M76 90c0 8 3 14 9 18h9c-5-6-7-12-6-19z" fill="#fff"/>
        <ellipse cx="67" cy="72" rx="34" ry="25" fill="#fff" stroke="#f0abfc" stroke-width="2"/>
        <path class="chef-mane" d="M96 30c-14 2-22 15-20 31 1 11-2 19-10 26 13 1 24-6 30-18 5-11 6-24 3-35-1-3-2-4-3-4z" fill="url(#chefMane)"/>
        <path d="M92 43c13-10 31-6 39 8 6 10 3 22-6 27-10 6-27 2-35-9-7-9-6-20 2-26z" fill="#fff" stroke="#f0abfc" stroke-width="2"/>
        <ellipse cx="126" cy="66" rx="13" ry="9" fill="#fdf2f8"/>
        <circle cx="121" cy="65" r="1.7" fill="#be185d"/><circle cx="132" cy="65" r="1.7" fill="#be185d"/>
        <path d="M119 72c4 3 10 3 14 0" fill="none" stroke="#be185d" stroke-width="2" stroke-linecap="round"/>
        <circle cx="108" cy="54" r="3.2" fill="#4a2545"/><circle cx="109.2" cy="52.8" r="1" fill="#fff"/>
        <circle cx="100" cy="65" r="5" fill="#fbcfe8" opacity=".85"/>
        <path d="M94 39l-5-13 12 7z" fill="#fbcfe8" stroke="#f0abfc" stroke-width="1.5"/>
        <path d="M116 38l8-24 7 22c-5 3-10 4-15 2z" fill="url(#chefHorn)" stroke="#f59e0b" stroke-width="1.2"/>
        <g class="chef-hat">
          <path d="M82 36c-8-3-10-14-3-20 4-4 10-4 14-1 3-6 12-8 18-3 5-3 12 0 14 6 7 2 9 11 4 16-3 4-9 5-14 3H91c-3 1-6 1-9-1z" fill="#fff" stroke="#e9b8dd" stroke-width="2"/>
          <rect x="84" y="34" width="43" height="10" rx="5" fill="#fdf2f8" stroke="#e9b8dd" stroke-width="2"/>
        </g>
        <path class="chef-arm" d="M88 82c13 2 24 8 31 17l-7 6c-8-7-17-11-27-13z" fill="#fff" stroke="#f0abfc" stroke-width="2"/>
      </g>
      <g class="chef-pan">
        <path d="M112 101h54l-6 10H119z" fill="#4a2545"/>
        <ellipse cx="139" cy="101" rx="28" ry="6" fill="#6d3566"/>
        <ellipse class="chef-crepe" cx="139" cy="99" rx="21" ry="4.5" fill="#fde68a" stroke="#f59e0b" stroke-width="1.2"/>
        <path d="M164 102l13 4" stroke="#4a2545" stroke-width="5" stroke-linecap="round"/>
      </g>
      <g class="chef-steam" fill="none" stroke="#c084fc" stroke-width="3" stroke-linecap="round">
        <path class="chef-steam-a" d="M126 90c-4-6 4-8 0-15"/>
        <path class="chef-steam-b" d="M141 91c-4-7 5-9 1-17"/>
        <path class="chef-steam-c" d="M154 90c-3-6 4-8 0-14"/>
      </g>
    </svg>
  </div>`;
}
function viewOrders(statuses,title){
  const list=ordersBy(statuses).slice().reverse();
  const heading=statuses.length===1&&statuses[0]==="preparacion"
    ?`<div class="prep-heading"><h2>${title}</h2>${chefUnicornHtml()}</div>`
    :`<h2>${title}</h2>`;
  $("#app").innerHTML=heading+`${isServicio()?'<p class="muted">Tus comandas en curso. Solo consulta: cocina/gerencia las gestiona.</p>':""}`+(list.length?list.map(o=>{
    let a="";
    if(!canManage())return orderCard(o,"");
    if(o.status==="espera"||o.status==="aceptado")
      a=`<span><button class="btn green" data-st="aceptado" data-id="${o.id}">Aceptar pedido</button>
          <br><small class="muted">Al aceptarlo pasa directo a En preparación · 18 minutos</small></span>`;
    if(o.status==="preparacion")a=`<button class="btn" data-addmin="5" data-id="${o.id}">+5 min</button>
      <button class="btn" data-addmin="10" data-id="${o.id}">+10 min</button>
      <button class="btn" data-addmin="15" data-id="${o.id}">+15 min</button>
      <button class="btn green" data-st="lista" data-id="${o.id}">Pedido completo</button>`;
    if(o.status==="lista")a=`<button class="btn" data-addprod="${o.id}">Agregar productos</button>
      ${orderTypeOf(o)==="a_domicilio"&&orderRemaining(o)>0.001?`<button class="btn primary" data-delivery-payment="${o.id}">💵 ${deliveryPaymentMethodOf(o)?"Cambiar indicación de pago":"Indicar pago / cambio"}</button>`:""}
      <button class="btn green" data-st="cobrar" data-id="${o.id}">Terminar comanda</button>`;
    a+=`<button class="btn ghost" data-print="${o.id}">Imprimir comanda</button>
        <button class="btn danger" data-st="cancelada" data-id="${o.id}">Cancelar</button>`;
    return orderCard(o,a);
  }).join(""):`<div class="card"><img src="assets/logo.png" style="width:110px;border-radius:50%"><p class="muted">No hay pedidos aquí por ahora.</p></div>`);
  bindOrderButtons();
}
/* Unicornio en moto de Reparto: SVG/CSS propio, sin GIF. */
function motoUnicornHtml(){
  return `<div class="delivery-moto" aria-hidden="true">
    <svg class="delivery-moto-svg" viewBox="0 0 220 118" focusable="false">
      <defs>
        <linearGradient id="motoMane" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#f472b6"/><stop offset=".55" stop-color="#c084fc"/><stop offset="1" stop-color="#818cf8"/>
        </linearGradient>
        <linearGradient id="motoHorn" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stop-color="#f9a8d4"/><stop offset="1" stop-color="#fde68a"/>
        </linearGradient>
      </defs>
      <g class="moto-sparkles" fill="#e879f9">
        <path class="chef-sparkle" d="M16 18l2.2 5.6 5.6 2.2-5.6 2.2L16 34l-2.2-6-5.6-2.2 5.6-2.2z"/>
        <path class="chef-sparkle chef-sparkle-b" d="M198 14l1.8 4.6 4.6 1.8-4.6 1.8-1.8 4.6-1.8-4.6-4.6-1.8 4.6-1.8z"/>
      </g>
      <path class="moto-road" d="M6 106h208" stroke="#e9b8dd" stroke-width="5" stroke-linecap="round" stroke-dasharray="20 16"/>
      <g class="moto-bob">
        <!-- Caja de reparto -->
        <rect x="18" y="34" width="42" height="38" rx="8" fill="#ec4899" stroke="#be185d" stroke-width="2.5"/>
        <rect x="18" y="34" width="42" height="12" rx="6" fill="#f9a8d4"/>
        <path d="M31 60c3-7 8-10 14-8-1 6-6 10-12 10z" fill="#fff"/>
        <path d="M34 66c5 2 11 1 15-3" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
        <!-- Moto -->
        <path d="M58 82c18-16 38-22 60-18l24 8c12 4 20 12 24 22l-14 3c-8-10-20-16-34-18-18-2-36 3-48 14z" fill="#a855f7" stroke="#7e22ce" stroke-width="2.5"/>
        <path d="M132 66l18-22 10 5-14 20z" fill="#c084fc" stroke="#7e22ce" stroke-width="2.5"/>
        <path d="M150 46l14-6" stroke="#4a2545" stroke-width="5" stroke-linecap="round"/>
        <circle cx="168" cy="52" r="7" fill="#fef9c3" stroke="#f59e0b" stroke-width="2"/>
        <g class="moto-wheel"><circle cx="66" cy="94" r="17" fill="#fff" stroke="#4a2545" stroke-width="6"/>
          <path d="M66 80v28M52 94h28M56 84l20 20M76 84L56 104" stroke="#c084fc" stroke-width="3"/></g>
        <g class="moto-wheel"><circle cx="164" cy="94" r="17" fill="#fff" stroke="#4a2545" stroke-width="6"/>
          <path d="M164 80v28M150 94h28M154 84l20 20M174 84l-20 20" stroke="#c084fc" stroke-width="3"/></g>
        <!-- Unicornio conduciendo -->
        <path class="chef-tail" d="M76 48C58 38 46 48 52 62c2 8-3 12-8 16 12 2 25-6 32-19 3-6 2-9-0-11z" fill="url(#motoMane)"/>
        <ellipse cx="98" cy="58" rx="30" ry="21" fill="#fff" stroke="#f0abfc" stroke-width="2"/>
        <path d="M104 72c10 6 22 8 34 6l-4 10c-12 1-24-3-32-10z" fill="#fdf2f8"/>
        <path class="chef-mane" d="M118 22c-12 2-19 13-17 26 1 9-2 16-8 22 11 1 20-5 25-15 4-9 5-20 3-29-1-3-2-4-3-4z" fill="url(#motoMane)"/>
        <path d="M114 34c11-9 27-6 34 6 5 9 2 19-6 24-9 5-23 2-30-8-6-8-5-17 2-22z" fill="#fff" stroke="#f0abfc" stroke-width="2"/>
        <ellipse cx="144" cy="55" rx="11" ry="8" fill="#fdf2f8"/>
        <circle cx="140" cy="54" r="1.5" fill="#be185d"/><circle cx="150" cy="54" r="1.5" fill="#be185d"/>
        <circle cx="128" cy="45" r="3" fill="#4a2545"/><circle cx="129" cy="44" r="1" fill="#fff"/>
        <circle cx="121" cy="55" r="4.5" fill="#fbcfe8" opacity=".85"/>
        <path d="M116 31l-4-11 10 6z" fill="#fbcfe8" stroke="#f0abfc" stroke-width="1.5"/>
        <path d="M135 30l7-20 6 19c-4 2-9 3-13 1z" fill="url(#motoHorn)" stroke="#f59e0b" stroke-width="1.2"/>
        <!-- Casco -->
        <path d="M108 36c2-12 14-19 26-15 10 3 15 12 13 21-12-5-26-7-39-6z" fill="#ec4899" stroke="#be185d" stroke-width="2"/>
        <path d="M110 34c12-2 24 0 35 5" fill="none" stroke="#fbcfe8" stroke-width="3" stroke-linecap="round"/>
        <!-- Brazo al manubrio y pierna -->
        <path d="M112 64c14-4 28-9 40-17l5 7c-13 9-28 15-43 18z" fill="#fff" stroke="#f0abfc" stroke-width="2"/>
        <path d="M96 74c8 8 18 13 30 15l-2 9c-13-2-25-8-34-17z" fill="#fff" stroke="#f0abfc" stroke-width="2"/>
        <ellipse cx="128" cy="96" rx="8" ry="4.5" fill="#d946ef"/>
      </g>
    </svg>
  </div>`;
}
function deliveryOrders(){
  const rank=o=>deliveryStatusOf(o)==="en_ruta"&&o.delivery_assigned_to===S.me.id?0
    :deliveryStatusOf(o)==="en_ruta"?1:o.status==="lista"?2:o.status==="cobrar"?3
    :deliveryStatusOf(o)==="entregado"?6:4;
  return (S.orders||[]).filter(o=>orderTypeOf(o)==="a_domicilio"&&o.status!=="cancelada")
    .slice().sort((a,b)=>rank(a)-rank(b)||new Date(b.created_at)-new Date(a.created_at));
}
/* Antes de salir a reparto se indica cómo paga el cliente: efectivo
   al entregar (con cuánto paga, para que el repartidor lleve el
   cambio) o transferencia ya pagada (solo confirma la entrega). */
function deliveryPaymentModal(orderId,afterStart=false){
  const o=(S?.orders||[]).find(x=>x.id===orderId);
  if(!o){toast("Pedido no encontrado.");return;}
  const remaining=orderRemaining(o);
  if(remaining<=0.001){
    $("#modalCard").innerHTML=`<h3>💵 Pago del reparto · Folio #${esc(o.folio)}</h3>
      <p class="delivery-payment-status">${esc(deliveryPaymentSummary(o))}</p>
      <button class="btn green block" id="deliveryPayClose">Entendido</button>`;
    $("#modal").classList.remove("hidden");
    $("#deliveryPayClose").onclick=()=>$("#modal").classList.add("hidden");
    return;
  }
  const current=deliveryPaymentMethodOf(o)||"efectivo";
  const tendered=deliveryCashTendered(o)||remaining;
  $("#modalCard").innerHTML=`<div class="delivery-payment-modal">
    <h3>💵 Pago antes de salir a reparto · Folio #${esc(o.folio)}</h3>
    <p class="muted">Saldo a cobrar: <strong>${money(remaining)}</strong>. Indica cómo paga el cliente para que el repartidor salga preparado.</p>
    <label class="delivery-pay-choice">
      <input type="radio" name="deliveryPayMethod" value="efectivo" ${current==="efectivo"?"checked":""}>
      <span><strong>💵 Efectivo al entregar</strong><br>
      <small class="muted">El repartidor cobra al entregar. Escribe con cuánto paga para llevar el cambio.</small></span>
    </label>
    <div id="deliveryPayCashWrap">
      <label for="deliveryPayTendered">¿Con cuánto paga?</label>
      <input id="deliveryPayTendered" type="number" min="0" step="0.01" inputmode="decimal"
        value="${tendered}" aria-label="Con cuánto paga en efectivo">
      <div class="cash-suggestions" id="deliveryPaySuggestions" role="group"
        aria-label="Sugerencias de monto con el que paga">${cashSuggestionButtons(remaining)}</div>
      <p class="muted cash-feedback" id="deliveryPayFeedback" aria-live="polite"></p>
    </div>
    <label class="delivery-pay-choice">
      <input type="radio" name="deliveryPayMethod" value="transferencia" ${current==="transferencia"?"checked":""}>
      <span><strong>🏦 Ya pagó por transferencia</strong><br>
      <small class="muted">El repartidor no cobra: solo confirma “Pedido entregado”.</small></span>
    </label>
    <button class="btn green block" id="deliveryPaySave">${afterStart?"Guardar y empezar reparto":"Guardar indicación"}</button>
    <button class="btn ghost block" id="deliveryPayCancel">Cancelar</button>
  </div>`;
  $("#modal").classList.remove("hidden");
  const input=$("#deliveryPayTendered"), wrap=$("#deliveryPayCashWrap");
  const suggestions=$("#deliveryPaySuggestions"), save=$("#deliveryPaySave");
  const methodOf=()=>document.querySelector('input[name="deliveryPayMethod"]:checked')?.value||"efectivo";
  const refresh=()=>{
    const isCash=methodOf()==="efectivo";
    wrap.classList.toggle("hidden",!isCash);
    if(!isCash){save.disabled=false;return {valid:true,change:0};}
    const result=updateCashFeedback(input,$("#deliveryPayFeedback"),remaining);
    if(result.valid&&result.change>0)
      $("#deliveryPayFeedback").textContent=`Llevar cambio de ${money(result.change)} (paga con ${money(result.received)}).`;
    else if(result.valid)
      $("#deliveryPayFeedback").textContent="Paga exacto: no hay que llevar cambio.";
    markCashChip(suggestions,input);
    save.disabled=!result.valid;
    return result;
  };
  document.querySelectorAll('input[name="deliveryPayMethod"]').forEach(r=>r.onchange=refresh);
  input.oninput=refresh;
  bindCashSuggestions(suggestions,input,refresh);
  refresh();
  $("#deliveryPayCancel").onclick=()=>$("#modal").classList.add("hidden");
  save.onclick=async()=>{
    const method=methodOf();
    const result=refresh();
    if(method==="efectivo"&&!result.valid){input.focus();return;}
    save.disabled=true; save.textContent="Guardando…";
    const mapsWin=afterStart?window.open("about:blank","_blank"):null;
    try{
      await act("delivery_payment_set",{order_id:o.id,method,
        cash_tendered:method==="efectivo"?Number(input.value||0):null});
      $("#modal").classList.add("hidden");
      if(afterStart)await startDelivery(o.id,mapsWin);
      else render();
    }catch(e){ if(mapsWin)mapsWin.close(); save.disabled=false;
      save.textContent=afterStart?"Guardar y empezar reparto":"Guardar indicación"; }
  };
  if(current==="efectivo")input.focus();
}
/* Cobro del repartidor al entregar: registra el efectivo, marca
   pagada y entregada en una sola acción, y el sistema avisa a los
   demás equipos de que el pedido se entregó correctamente. */
function deliveryCollectModal(orderId){
  const o=(S?.orders||[]).find(x=>x.id===orderId);
  if(!o){toast("Pedido no encontrado.");return;}
  const remaining=orderRemaining(o);
  const tendered=deliveryCashTendered(o)||remaining;
  $("#modalCard").innerHTML=`<div class="delivery-payment-modal">
    <h3>💵 Cobrar y confirmar entregado · Folio #${esc(o.folio)}</h3>
    <p class="delivery-payment-status">${esc(deliveryPaymentSummary(o))}</p>
    <label for="deliveryCollectReceived">Monto recibido en efectivo</label>
    <input id="deliveryCollectReceived" type="number" min="0" step="0.01" inputmode="decimal"
      value="${tendered}" aria-label="Monto recibido en efectivo">
    <div class="cash-suggestions" id="deliveryCollectSuggestions" role="group"
      aria-label="Sugerencias de monto recibido">${cashSuggestionButtons(remaining)}</div>
    <p class="muted cash-feedback" id="deliveryCollectFeedback" aria-live="polite"></p>
    ${o.delivery_tip_at?`<p class="muted">🛵 Propina del repartidor ya registrada: ${money(o.delivery_tip)}</p>`:`
    <label for="deliveryCollectTip">🛵 Propina del repartidor ($, opcional)</label>
    <input id="deliveryCollectTip" type="number" min="0" step="0.01" inputmode="decimal" value="0"
      aria-label="Propina del repartidor">
    <div class="cash-suggestions" role="group" aria-label="Propina rápida">
      ${[0,10,20,30,50].map(n=>`<button type="button" class="btn cash-chip" data-tip-chip="${n}">${n===0?"Sin propina":money(n)}</button>`).join("")}
      <button type="button" class="btn cash-chip" id="deliveryTipLeaveChange">Dejar el cambio como propina</button>
    </div>`}
    <button class="btn green block" id="deliveryCollectGo">Cobrar ${money(remaining)} y confirmar entregado</button>
    <button class="btn ghost block" id="deliveryCollectCancel">Cancelar</button>
  </div>`;
  $("#modal").classList.remove("hidden");
  const input=$("#deliveryCollectReceived"), suggestions=$("#deliveryCollectSuggestions");
  const tipInput=$("#deliveryCollectTip");
  const go=$("#deliveryCollectGo");
  const tipOf=()=>Math.max(roundMoney(tipInput?.value||0),0);
  const refresh=()=>{
    const tip=tipOf(), due=roundMoney(remaining+tip);
    const result=updateCashFeedback(input,$("#deliveryCollectFeedback"),due);
    if(result.valid)$("#deliveryCollectFeedback").textContent=
      `Pedido ${money(remaining)}${tip?` + propina ${money(tip)}`:""} · cambio ${money(result.change)}.`;
    markCashChip(suggestions,input);
    go.textContent=`Cobrar ${money(due)} y confirmar entregado`;
    go.disabled=chargeInProgress||!result.valid;
    return {...result,tip,due};
  };
  input.oninput=refresh;
  if(tipInput)tipInput.oninput=refresh;
  document.querySelectorAll("[data-tip-chip]").forEach(b=>b.onclick=()=>{
    if(tipInput)tipInput.value=b.dataset.tipChip; refresh(); });
  const leave=$("#deliveryTipLeaveChange");
  if(leave)leave.onclick=()=>{
    const received=roundMoney(input.value||0);
    if(tipInput)tipInput.value=Math.max(roundMoney(received-remaining),0);
    refresh(); };
  bindCashSuggestions(suggestions,input,refresh);
  refresh();
  $("#deliveryCollectCancel").onclick=()=>$("#modal").classList.add("hidden");
  go.onclick=async()=>{
    const result=refresh();
    if(!result.valid){input.focus();return;}
    if(chargeInProgress)return;
    chargeInProgress=true;
    go.disabled=true; go.textContent="Cobrando…";
    showUnicornMoney();
    try{
      const r=await act("delivery_collect_done",{order_id:o.id,
        cash_received:Number(input.value||0),delivery_tip:result.tip},{quietMessage:true});
      await finishUnicornMoney();
      $("#modal").classList.add("hidden");
      view="reparto"; window.scrollTo(0,0); render();
      showChargeSuccess({folio:o.folio,total:result.due,
        payments:[{method:"efectivo",amount:remaining,payer_label:"Reparto · efectivo"},
          ...(result.tip?[{method:"efectivo",amount:result.tip,payer_label:"Propina del repartidor"}]:[])],
        change:Number(r?.change??result.change),remaining:0,completed:true});
    }catch(e){
      hideUnicornMoney();
      go.disabled=false; go.textContent=`Cobrar ${money(remaining)} y confirmar entregado`;
    }finally{ chargeInProgress=false; }
  };
  input.focus();
}
function deliveryDoneModal(orderId){
  const o=(S?.orders||[]).find(x=>x.id===orderId);
  if(!o){toast("Pedido no encontrado.");return;}
  $("#modalCard").innerHTML=`<div class="delivery-payment-modal">
    <h3>✅ Pedido entregado · Folio #${esc(o.folio)}</h3>
    <p class="delivery-payment-status">${esc(deliveryPaymentSummary(o))}</p>
    ${o.delivery_tip_at?`<p class="muted">🛵 Propina del repartidor ya registrada: ${money(o.delivery_tip)}</p>`:`
    <label for="deliveryDoneTip">🛵 ¿Te dejaron propina? ($, opcional)</label>
    <input id="deliveryDoneTip" type="number" min="0" step="0.01" inputmode="decimal" value="0"
      aria-label="Propina del repartidor">
    <div class="cash-suggestions" role="group" aria-label="Propina rápida">
      ${[0,10,20,30,50].map(n=>`<button type="button" class="btn cash-chip" data-done-tip-chip="${n}">${n===0?"Sin propina":money(n)}</button>`).join("")}
    </div>`}
    <button class="btn green block" id="deliveryDoneGo">Confirmar pedido entregado</button>
    <button class="btn ghost block" id="deliveryDoneCancel">Cancelar</button>
  </div>`;
  $("#modal").classList.remove("hidden");
  const tipInput=$("#deliveryDoneTip");
  document.querySelectorAll("[data-done-tip-chip]").forEach(b=>b.onclick=()=>{
    if(tipInput)tipInput.value=b.dataset.doneTipChip; });
  $("#deliveryDoneCancel").onclick=()=>$("#modal").classList.add("hidden");
  $("#deliveryDoneGo").onclick=async()=>{
    const go=$("#deliveryDoneGo"); go.disabled=true; go.textContent="Confirmando…";
    try{
      await act("delivery_done",{order_id:o.id,
        delivery_tip:Math.max(roundMoney(tipInput?.value||0),0)});
      $("#modal").classList.add("hidden"); view="reparto"; render();
    }catch(e){ go.disabled=false; go.textContent="Confirmar pedido entregado"; }
  };
}
async function startDelivery(orderId,mapsWin=null){
  const o=(S?.orders||[]).find(x=>x.id===orderId);
  if(!o){ if(mapsWin)mapsWin.close(); toast("Pedido no encontrado.");return; }
  if(!["lista","cobrar","pagada"].includes(o.status)){
    if(mapsWin)mapsWin.close();
    toast("El pedido todavía no está terminado: sale a reparto cuando esté listo.");return;
  }
  if(!deliveryPaymentReady(o)){
    if(mapsWin)mapsWin.close();
    deliveryPaymentModal(orderId,true); return;
  }
  try{
    await act("delivery_start",{order_id:orderId});
  }catch(e){ if(mapsWin)mapsWin.close(); throw e; }
  view="reparto"; render();
  if(mapsWin)mapsWin.location.href=mapsRouteUrl(o);
  else window.open(mapsRouteUrl(o),"_blank","noopener");
}
function viewReparto(){
  if(!canDeliver()){
    $("#app").innerHTML='<div class="card"><h3>Reparto</h3><p class="muted">No tienes permiso de reparto. El administrador puede activarlo en Usuarios.</p></div>';
    return;
  }
  const list=deliveryOrders();
  const riders=(S.users||[]).filter(u=>u.can_deliver&&u.active!==false);
  $("#app").innerHTML=`<div class="prep-heading delivery-heading"><h2>Reparto a domicilio</h2>${motoUnicornHtml()}</div>
  <p class="muted">Pedidos a domicilio con dirección, punto exacto y ruta en Google Maps.
  Antes de salir indica el pago: si es efectivo, con cuánto paga para llevar el cambio;
  si ya pagó por transferencia, solo confirma la entrega.</p>
  ${list.length?list.map(o=>{
    const d=deliveryOf(o), ds=deliveryStatusOf(o), mine=o.delivery_assigned_to===S.me.id;
    const remaining=orderRemaining(o), method=deliveryPaymentMethodOf(o);
    let actions=`
      <a class="btn" href="${esc(mapsSearchUrl(o))}" target="_blank" rel="noopener">📍 Ver ubicación</a>
      <button class="btn" type="button" data-delivery-map="${o.id}">🗺️ Establecer en el mapa</button>
      <a class="btn green" href="${esc(mapsRouteUrl(o))}" target="_blank" rel="noopener">🧭 Iniciar ruta en Maps</a>
      ${d.phone?`<a class="btn ghost" href="tel:${esc(d.phone.replace(/[^0-9+]/g,""))}">📞 Llamar</a>`:""}`;
    if(ds!=="entregado"){
      if(remaining>0.001&&["lista","cobrar"].includes(o.status)&&ds!=="en_ruta")
        actions+=`<button class="btn primary" data-delivery-payment="${o.id}">💵 ${method?"Cambiar indicación de pago":"Indicar pago / cambio"}</button>`;
      if(!o.delivery_assigned_to)
        actions+=`<button class="btn primary" data-delivery-take="${o.id}">🛵 Tomar reparto</button>`;
      if(ds!=="en_ruta"&&(mine||!o.delivery_assigned_to))
        actions+=`<button class="btn primary" data-delivery-start="${o.id}">▶️ Empezar reparto</button>`;
      if(ds==="en_ruta"&&(mine||canManage())){
        if(remaining>0.001)
          actions+=`<button class="btn" data-delivery-payment="${o.id}">💵 ${method?"Cambiar indicación de pago":"Indicar pago / cambio"}</button>`;
        if(remaining>0.001&&method==="efectivo")
          actions+=`<button class="btn green delivery-confirm-btn" data-delivery-collect="${o.id}">💵 Cobrar ${money(remaining)} y confirmar entregado</button>`;
        else if(remaining<=0.001||method==="transferencia")
          actions+=`<button class="btn green delivery-confirm-btn" data-delivery-done="${o.id}">✅ Pedido entregado</button>`;
        else if(remaining>0.001){ /* sin indicación: primero el botón de arriba */ }
      }
      if(canManage()&&riders.length)
        actions+=`<span class="delivery-assign"><select id="rider-${o.id}" aria-label="Asignar repartidor">
          <option value="">Asignar a…</option>
          ${riders.map(u=>`<option value="${u.id}" ${o.delivery_assigned_to===u.id?"selected":""}>${esc(u.name)}</option>`).join("")}
          </select><button class="btn" data-delivery-assign="${o.id}">Asignar</button></span>`;
    }
    return orderCard(o,actions);
  }).join(""):'<div class="card"><p class="muted">No hay pedidos a domicilio por ahora.</p></div>'}`;
  document.querySelectorAll("[data-delivery-map]").forEach(b=>b.onclick=()=>{
    const o=(S.orders||[]).find(x=>x.id===b.dataset.deliveryMap);
    if(o)showDeliveryMapPicker(o); });
  document.querySelectorAll("[data-delivery-payment]").forEach(b=>b.onclick=()=>
    deliveryPaymentModal(b.dataset.deliveryPayment));
  document.querySelectorAll("[data-delivery-collect]").forEach(b=>b.onclick=()=>
    deliveryCollectModal(b.dataset.deliveryCollect));
  document.querySelectorAll("[data-delivery-take]").forEach(b=>b.onclick=async()=>{
    await act("delivery_assign",{order_id:b.dataset.deliveryTake,user_id:S.me.id});
    view="reparto"; render(); });
  document.querySelectorAll("[data-delivery-start]").forEach(b=>b.onclick=()=>
    startDelivery(b.dataset.deliveryStart));
  document.querySelectorAll("[data-delivery-done]").forEach(b=>b.onclick=()=>
    deliveryDoneModal(b.dataset.deliveryDone));
  document.querySelectorAll("[data-delivery-assign]").forEach(b=>b.onclick=async()=>{
    const sel=$("#rider-"+CSS.escape(b.dataset.deliveryAssign));
    if(!sel?.value){toast("Elige a quién se asigna el reparto.");return;}
    await act("delivery_assign",{order_id:b.dataset.deliveryAssign,user_id:sel.value});
    view="reparto"; render(); });
}
function viewServicioActiva(){
  if(!isServicio()){view="preparacion";render();return;}
  const list=(S.orders||[]).filter(o=>o.created_by===S.me.id&&SERVICIO_ACTIVE_STATUSES.includes(o.status)).slice().reverse();
  $("#app").innerHTML=`<h2>Comanda activa</h2>
  <p class="muted">Tus comandas en espera, aceptadas, en preparación o listas. Puedes agregar productos o cerrar la comanda; Servicio no cobra.</p>
  ${list.length?list.map(o=>orderCard(o,`
    <button class="btn primary" data-addprod="${o.id}">Agregar productos</button>
    <button class="btn green" data-close-order="${o.id}" data-close-status="${o.status}">
      ${o.status==="lista"?"Cerrar comanda · pasar a Cobrar":"Cerrar comanda · pasar a Órdenes listas"}
    </button>`)).join("")
    :'<div class="card"><img src="assets/logo.png" style="width:110px;border-radius:50%"><p class="muted">No tienes comandas activas por ahora.</p></div>'}`;
  bindOrderButtons();
  document.querySelectorAll("[data-close-order]").forEach(b=>b.onclick=async()=>{
    const destination=b.dataset.closeStatus==="lista"?"Cobrar":"Órdenes listas";
    if(!confirm(`¿Cerrar esta comanda y pasarla a ${destination}? Tú no la cobrarás.`))return;
    await act("set_status",{order_id:b.dataset.closeOrder,status:"cerrar"});
    view="activa"; window.scrollTo(0,0); render();
  });
}
function viewServicioTerminadas(){
  if(!isServicio()){view="preparacion";render();return;}
  const list=(S.orders||[]).filter(o=>o.created_by===S.me.id&&SERVICIO_FINISHED_STATUSES.includes(o.status));
  $("#app").innerHTML=`<h2>Comandas terminadas</h2>
  <p class="muted">Tus comandas terminadas, cobradas o canceladas. Solo consulta.</p>
  ${list.length?list.map(o=>orderCard(o,"")).join("")
    :'<div class="card"><p class="muted">Aún no tienes comandas terminadas.</p></div>'}`;
}
function bindOrderButtons(){
  document.querySelectorAll("[data-st]").forEach(b=>b.onclick=async()=>{
    if(b.dataset.st==="cancelada"&&!confirm("¿Cancelar esta comanda?"))return;
    await act("set_status",{order_id:b.dataset.id,status:b.dataset.st});
    window.scrollTo(0,0);
  });
  document.querySelectorAll("[data-addmin]").forEach(b=>b.onclick=()=>act("set_status",{order_id:b.dataset.id,status:"add_minutes",minutes:+b.dataset.addmin}));
  document.querySelectorAll("[data-addprod]").forEach(b=>b.onclick=()=>{const existing=(S.orders||[]).find(o=>o.id===b.dataset.addprod);
    cart=[];cartFor={orderId:b.dataset.addprod};cartOrderType=orderTypeOf(existing);cartDelivery=deliveryOf(existing);initDeliveryRouteFromExisting(existing);cartTableNo=existing?.table_no||null;
    view="venta";window.scrollTo(0,0);render();});
  document.querySelectorAll("[data-print]").forEach(b=>b.onclick=()=>printOrder(b.dataset.print));
  document.querySelectorAll("[data-delivery-payment]").forEach(b=>b.onclick=()=>
    deliveryPaymentModal(b.dataset.deliveryPayment));
}
/* ---------------- Impresora de tickets Bluetooth (Web Bluetooth) ----------------
   El navegador pide los permisos (Bluetooth / dispositivos cercanos) al
   tocar “Buscar y enlazar impresora”; la página no puede pedirlos antes ni
   en silencio. Web Bluetooth solo habla con impresoras BLE (Bluetooth 4.0+):
   las de Bluetooth clásico (SPP) no aparecen o no se pueden enlazar desde
   el navegador. La impresora preferida y el ancho se guardan solo en este
   navegador/dispositivo, porque cada equipo enlaza la suya. */
const BT_PRINTER_SERVICES=[
  0x18f0,0xff00,0xfff0,0xffe0,0xff10,0xff30,
  "49535343-fe7d-4ae5-8fa9-9fafd205e455", /* ISSC / transparent UART */
  "6e400001-b5a3-f393-e0a9-e50e24dcca9e", /* Nordic UART */
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "000018f0-0000-1000-8000-00805f9b34fb"
];
const BT_PREFERRED_WRITE_CHARS=[
  "00002af1-0000-1000-8000-00805f9b34fb",
  "0000ff02-0000-1000-8000-00805f9b34fb",
  "0000fff2-0000-1000-8000-00805f9b34fb",
  "0000fff1-0000-1000-8000-00805f9b34fb",
  "0000ffe1-0000-1000-8000-00805f9b34fb",
  "49535343-8841-43f4-a8d4-ecbe34729bb3",
  "6e400002-b5a3-f393-e0a9-e50e24dcca9e",
  "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f"
];
let btDevice=null, btCharacteristic=null, btBusy=false, btLastError="";
function btPrefs(){ try{ return JSON.parse(localStorage.getItem("crepi_bt_printer"))||{}; }catch(e){ return {}; } }
function saveBtPrefs(p){ localStorage.setItem("crepi_bt_printer",JSON.stringify({...btPrefs(),...p})); }
function btPaperWidth(){ return btPrefs().width==="80"?"80":"58"; }
function btColumns(){ return btPaperWidth()==="80"?48:32; }
function btSupported(){ return !!(navigator.bluetooth && window.isSecureContext); }
function btConnected(){ return !!(btDevice?.gatt?.connected && btCharacteristic); }
function btFriendlyError(e){
  if(e?.name==="NotFoundError")return "No se eligió ninguna impresora (o no se encontró ninguna cercana).";
  if(e?.name==="NotAllowedError")return "El navegador o el sistema no dio el permiso de Bluetooth/dispositivos cercanos.";
  if(e?.name==="SecurityError")return "Bluetooth web requiere HTTPS y tocar el botón para buscar.";
  if(e?.name==="NetworkError")return "No se pudo conectar con la impresora. Revisa que esté encendida, con papel y cerca.";
  return e?.message||"Error de Bluetooth.";
}
function btStatusText(){
  const pref=btPrefs();
  if(!window.isSecureContext)return "⚠️ Esta página no está en HTTPS: el navegador no permite Bluetooth web. Publicada en GitHub Pages (HTTPS) sí funciona.";
  if(!navigator.bluetooth)return "⚠️ Este navegador no soporta Web Bluetooth. Usa Chrome en Android o PC (o Edge en PC). En iPhone/iPad, Safari no tiene Web Bluetooth.";
  if(btConnected())return `✅ Conectada: ${btDevice.name||pref.name||"Impresora Bluetooth"} · papel ${btPaperWidth()} mm (${btColumns()} caracteres por línea).`;
  if(pref.name)return `Impresora preferida guardada en este equipo: ${pref.name} · papel ${btPaperWidth()} mm. Estado: no conectada.${btLastError?" "+btLastError:""}`;
  return "Aún no hay impresora enlazada en este equipo. Enciende la impresora, déjala cerca y toca “Buscar y enlazar impresora”; el navegador pedirá permiso de Bluetooth/dispositivos cercanos y mostrará la lista para elegirla.";
}
async function btFindWriteCharacteristic(server){
  const pref=btPrefs();
  if(pref.serviceUuid&&pref.characteristicUuid){
    try{
      const service=await server.getPrimaryService(pref.serviceUuid);
      const ch=await service.getCharacteristic(pref.characteristicUuid);
      if(ch.properties.write||ch.properties.writeWithoutResponse)return ch;
    }catch(e){ /* se busca de nuevo abajo */ }
  }
  const services=await server.getPrimaryServices();
  let fallback=null;
  for(const service of services){
    let chars=[];
    try{ chars=await service.getCharacteristics(); }catch(e){ continue; }
    for(const ch of chars){
      if(!(ch.properties.write||ch.properties.writeWithoutResponse))continue;
      if(BT_PREFERRED_WRITE_CHARS.includes(String(ch.uuid).toLowerCase()))return ch;
      if(!fallback)fallback=ch;
    }
  }
  return fallback;
}
function btOnDisconnected(){
  btCharacteristic=null;
  btLastError="La impresora se desconectó. Revisa que esté encendida y cerca; toca “Reconectar”.";
  if(view==="config")render();
}
async function btConnectDevice(device){
  btDevice=device;
  if(device.addEventListener&&!device._crepiBtListener){
    device._crepiBtListener=true;
    device.addEventListener("gattserverdisconnected",btOnDisconnected);
  }
  const server=await Promise.race([
    device.gatt.connect(),
    new Promise((_,reject)=>setTimeout(()=>reject(new Error("La impresora tardó demasiado en conectar. Revisa que esté encendida y cerca.")),12000))
  ]);
  const ch=await btFindWriteCharacteristic(server);
  if(!ch)throw new Error("Se enlazó el dispositivo, pero no se encontró un canal de escritura ESC/POS. Puede ser una impresora de Bluetooth clásico (SPP) o no compatible con Web Bluetooth.");
  btCharacteristic=ch;
  saveBtPrefs({id:device.id,name:device.name||"Impresora Bluetooth",
    serviceUuid:ch.service.uuid,characteristicUuid:ch.uuid,width:btPaperWidth()});
  btLastError="";
  return ch;
}
async function btPairPrinter(){
  if(!window.isSecureContext)throw new Error("Bluetooth web requiere HTTPS (GitHub Pages ya es HTTPS).");
  if(!navigator.bluetooth)throw new Error("Este navegador no soporta Web Bluetooth. Usa Chrome en Android o PC; en iPhone/iPad Safari no lo tiene.");
  const device=await navigator.bluetooth.requestDevice({
    acceptAllDevices:true,
    optionalServices:BT_PRINTER_SERVICES
  });
  await btConnectDevice(device);
  return device;
}
async function btReconnectPrinter(){
  if(btConnected())return true;
  if(btDevice){ await btConnectDevice(btDevice); return true; }
  const pref=btPrefs();
  if(pref.id&&navigator.bluetooth?.getDevices){
    const devices=await navigator.bluetooth.getDevices().catch(()=>[]);
    const device=(devices||[]).find(d=>d.id===pref.id);
    if(device){ await btConnectDevice(device); return true; }
  }
  throw new Error("El navegador no conservó el permiso de la impresora. Toca “Buscar y enlazar impresora” y elígela de nuevo.");
}
async function btWrite(bytes){
  if(!btConnected())await btReconnectPrinter();
  const ch=btCharacteristic;
  const without=!!ch.properties.writeWithoutResponse;
  /* Trozos chicos: el MTU BLE varía por impresora y escribir de más
     puede truncar el ticket sin avisar. */
  const chunkSize=50;
  for(let i=0;i<bytes.length;i+=chunkSize){
    const chunk=bytes.slice(i,i+chunkSize);
    if(without&&ch.writeValueWithoutResponse)await ch.writeValueWithoutResponse(chunk);
    else if(ch.writeValueWithResponse)await ch.writeValueWithResponse(chunk);
    else await ch.writeValue(chunk);
    if(without)await new Promise(resolve=>setTimeout(resolve,20));
  }
}
/* Texto ESC/POS en WPC1252 (ESC t 16): cubre á é í ó ú ñ ¡ ¿ × · */
function btEncodeText(text){
  const map={"—":0x97,"–":0x96,"“":0x93,"”":0x94,"‘":0x91,"’":0x92,"€":0x80,"•":0x95,"…":0x85};
  const out=[];
  for(const ch of String(text??"")){
    const code=ch.codePointAt(0);
    if(map[ch]!==undefined)out.push(map[ch]);
    else if(code<256)out.push(code);
    else out.push(0x3f); /* ? para emoji y demás símbolos */
  }
  return out;
}
function btWrap(text,width,indent=""){
  const words=String(text??"").replace(/\s+/g," ").trim().split(" ").filter(Boolean);
  if(!words.length)return indent?[indent.trimEnd()]:[];
  const lines=[]; let line=indent;
  for(const word of words){
    let rest=word;
    while(rest.length>width-indent.length){
      const room=width-line.length-(line.trim()?1:0);
      if(room<=0){ lines.push(line.trimEnd()); line=indent; continue; }
      const take=rest.slice(0,room);
      line+=(line.trim()?" ":"")+take;
      rest=rest.slice(take.length);
      lines.push(line.trimEnd()); line=indent;
    }
    if(!rest)continue;
    if(line.trim()&&line.length+1+rest.length>width){ lines.push(line.trimEnd()); line=indent+rest; }
    else line+=(line.trim()?" ":"")+rest;
  }
  if(line.trim())lines.push(line.trimEnd());
  return lines;
}
function btAmountLines(label,amount,width){
  const right=String(amount);
  const maxLabel=Math.max(8,width-right.length-1);
  const lines=btWrap(label,maxLabel);
  if(!lines.length)lines.push("");
  const last=lines[lines.length-1];
  lines[lines.length-1]=last+" ".repeat(Math.max(1,width-last.length-right.length))+right;
  return lines;
}
function escposBuilder(){
  const w=btColumns(); const b=[];
  const raw=(...bytes)=>b.push(...bytes);
  const text=(t="")=>{ b.push(...btEncodeText(t),0x0a); };
  const wrapped=(t,indent="")=>btWrap(t,w,indent).forEach(line=>text(line));
  const center=on=>raw(0x1b,0x61,on?1:0);
  const bold=on=>raw(0x1b,0x45,on?1:0);
  const size=n=>raw(0x1d,0x21,n);
  const rule=()=>text("-".repeat(w));
  raw(0x1b,0x40);      /* ESC @ inicializar */
  raw(0x1b,0x74,16);   /* ESC t 16: WPC1252 */
  const header=()=>{
    center(true); bold(true); size(0x11); text("Las Crepinenas"); size(0); bold(false);
    text("El dulce sabor a tu paladar");
    wrapped(S.settings.email);
    wrapped("WhatsApp "+S.settings.whatsapp);
    wrapped("Calamus Mz-20 Lt-2 Casa 2, CP 56535, Las Palmas III Sección");
    bold(true); text("Horarios"); bold(false);
    hoursLines(S.settings).forEach(l=>wrapped(l));
    center(false); rule();
  };
  const finish=()=>{
    rule(); center(true); wrapped("Este no es un comprobante fiscal."); center(false);
    raw(0x1b,0x64,4);    /* ESC d 4: avanzar papel */
    raw(0x1d,0x56,66,0); /* GS V 66 0: corte parcial si tiene cuchilla */
    return new Uint8Array(b);
  };
  return {w,raw,text,wrapped,center,bold,size,rule,header,finish};
}
function escposTicket(o){
  const p=escposBuilder();
  p.header();
  p.bold(true); p.text(`Folio #${o.folio}`); p.bold(false);
  p.text(dt(o.created_at));
  /* Igual que el ticket del navegador: sin tipo de pedido ni datos de
     domicilio, y sin tiempo de espera. */
  if(orderTypeOf(o)!=="a_domicilio"&&(o.customer||o.table_label))
    p.wrapped([o.customer,o.table_label].filter(Boolean).join(" · "));
  p.rule();
  (o.items||[]).forEach(i=>{
    btAmountLines(`${i.qty} × ${i.product_name}`,money(i.unit_price*i.qty),p.w).forEach(line=>p.text(line));
    const opts=(i.options||[]).map(x=>typeof x==="string"?x:`${x.label}: ${x.value}`).join(", ");
    if(opts)p.wrapped(opts,"  ");
    if(i.note)p.wrapped(i.note,"  ");
  });
  if(orderTypeOf(o)==="a_domicilio"){ const q=orderDeliveryQuote(o);
    btAmountLines("Envío",q?(q.fee===0?"GRATIS":money(q.fee)):"por calcular",p.w).forEach(line=>p.text(line)); }
  if(Number(o.extra_amount))
    btAmountLines("Extra"+(o.extra_concept?": "+o.extra_concept:""),money(o.extra_amount),p.w).forEach(line=>p.text(line));
  if(Number(o.discount))
    btAmountLines("Descuento","-"+money(o.discount),p.w).forEach(line=>p.text(line));
  if(Number(o.tip))
    btAmountLines("Propina",money(o.tip),p.w).forEach(line=>p.text(line));
  if(o.special_request){ p.rule(); p.wrapped("Petición especial: "+o.special_request); }
  p.rule();
  p.bold(true); p.size(0x01);
  btAmountLines("TOTAL",money(o.total),p.w).forEach(line=>p.text(line));
  p.size(0); p.bold(false);
  if(o.is_staff_consumption)p.wrapped("(consumo del equipo, sin cobro)");
  (o.payments||[]).forEach(pay=>
    btAmountLines(paymentLabel(pay),money(pay.amount),p.w).forEach(line=>p.text(line)));
  if(orderPaidTotal(o)>0&&o.status!=="pagada"){
    p.bold(true);
    btAmountLines("FALTAN POR COBRAR",money(orderRemaining(o)),p.w).forEach(line=>p.text(line));
    p.bold(false);
  }
  return p.finish();
}
function escposTest(){
  const p=escposBuilder();
  p.header();
  p.center(true); p.bold(true); p.text("PRUEBA DE IMPRESORA"); p.bold(false); p.center(false);
  p.wrapped(`Impresora: ${btDevice?.name||btPrefs().name||"Bluetooth"}`);
  p.wrapped(`Papel: ${btPaperWidth()} mm · ${p.w} caracteres por línea`);
  p.text(new Date().toLocaleString("es-MX"));
  p.text("1234567890".repeat(Math.ceil(p.w/10)).slice(0,p.w));
  p.wrapped("Acentos: á é í ó ú ñ ¡ ¿ × ·");
  p.wrapped("Si esta línea se corta o sobra papel a los lados, cambia el ancho 58/80 mm en Configuración.");
  return p.finish();
}
function btPrinterCardHtml(){
  const pref=btPrefs();
  const unsupported=!btSupported();
  return `<div class="card" id="btPrinterCard">
    <h3>🖨️ Impresora de tickets Bluetooth</h3>
    <p class="muted" id="btStatus" role="status">${esc(btStatusText())}</p>
    <div class="grid2">
      <div><label>Ancho de papel</label>
        <select id="btWidth" aria-label="Ancho de papel de la impresora">
          <option value="58" ${btPaperWidth()==="58"?"selected":""}>58 mm · 32 caracteres</option>
          <option value="80" ${btPaperWidth()==="80"?"selected":""}>80 mm · 48 caracteres</option>
        </select></div>
      <div><label>Impresora preferida (este equipo)</label>
        <input id="btName" value="${esc(pref.name||"")}" placeholder="Sin enlazar" disabled></div>
    </div>
    <div class="row">
      <button class="btn primary" id="btPair" ${unsupported||btBusy?"disabled":""}>Buscar y enlazar impresora</button>
      <button class="btn" id="btReconnect" ${unsupported||btBusy||(!pref.id&&!btDevice)?"disabled":""}>Reconectar</button>
      <button class="btn green" id="btTest" ${unsupported||btBusy?"disabled":""}>Imprimir prueba</button>
      ${pref.id?`<button class="btn danger" id="btForget" ${btBusy?"disabled":""}>Olvidar impresora</button>`:""}
    </div>
    <p class="muted">Al buscar, el navegador pide permiso de <strong>Bluetooth / dispositivos cercanos</strong> y muestra la lista: elige tu impresora. La preferida y el ancho quedan guardados solo en este navegador/dispositivo; cada equipo que imprima debe enlazarla una vez. Ya conectada, “Imprimir comanda” y “Reimprimir ticket” mandan el ticket ESC/POS directo a la impresora; sin conexión se usa la impresión del navegador.</p>
    <ul class="muted bt-limits">
      <li>Funciona en <strong>Chrome Android y Chrome/Edge en PC</strong>, con la página en <strong>HTTPS</strong> (GitHub Pages ya lo es).</li>
      <li><strong>iPhone/iPad (Safari) no tiene Web Bluetooth</strong>: ahí solo queda la impresión del navegador/AirPrint.</li>
      <li>La impresora debe ser <strong>BLE (Bluetooth 4.0+)</strong>. Muchas impresoras de tickets son Bluetooth clásico (SPP) y no se pueden enlazar desde el navegador, aunque el teléfono sí las vea en Ajustes.</li>
      <li>Déjala encendida, con papel y cerca. Si el navegador no conserva el permiso, habrá que elegirla de nuevo con “Buscar y enlazar impresora”.</li>
    </ul>
  </div>`;
}
function bindBtPrinterCard(){
  const widthSel=$("#btWidth");
  if(widthSel)widthSel.onchange=()=>{
    saveBtPrefs({width:widthSel.value==="80"?"80":"58"});
    const status=$("#btStatus"); if(status)status.textContent=btStatusText();
    toast(`Ancho de papel guardado: ${btPaperWidth()} mm.`);
  };
  const run=async(fn,okMsg)=>{
    if(btBusy)return;
    btBusy=true; render();
    try{ await fn(); btLastError=""; if(okMsg)toast(okMsg); }
    catch(e){ btLastError=btFriendlyError(e); toast(btLastError); }
    finally{ btBusy=false; if(view==="config")render(); }
  };
  const pair=$("#btPair");
  if(pair)pair.onclick=()=>run(async()=>{ await btPairPrinter(); },
    "Impresora enlazada y guardada como preferida en este equipo.");
  const reconnect=$("#btReconnect");
  if(reconnect)reconnect.onclick=()=>run(async()=>{ await btReconnectPrinter(); },"Impresora reconectada.");
  const test=$("#btTest");
  if(test)test.onclick=()=>run(async()=>{
    if(!btConnected()&&!btPrefs().id&&!btDevice)
      throw new Error("Primero toca “Buscar y enlazar impresora” y elige tu impresora.");
    await btWrite(escposTest());
  },"Prueba enviada a la impresora.");
  const forget=$("#btForget");
  if(forget)forget.onclick=()=>{
    if(!confirm("¿Olvidar la impresora guardada en este equipo?"))return;
    try{ btDevice?.gatt?.disconnect(); }catch(e){}
    btDevice=null; btCharacteristic=null; btLastError="";
    localStorage.removeItem("crepi_bt_printer");
    render(); toast("Impresora olvidada en este equipo.");
  };
}
async function printOrder(id){
  const o=S.orders.find(x=>x.id===id); if(!o)return;
  if(btConnected()||btPrefs().id){
    try{
      await btWrite(escposTicket(o));
      toast("Ticket enviado a la impresora Bluetooth.");
      return;
    }catch(e){
      btLastError=btFriendlyError(e);
      toast("No se pudo imprimir por Bluetooth: "+btLastError+" Se abre la impresión del navegador.");
    }
  }
  const w=window.open("","_blank");
  if(!w){ toast("El navegador bloqueó la ventana de impresión. Permite ventanas emergentes para este sitio e inténtalo de nuevo."); return; }
  w.document.write(`<html><head><title>Comanda #${o.folio}</title><style>body{font-family:sans-serif;max-width:320px;margin:auto}hr{border:1px dashed #999}</style></head><body>
  <div style="text-align:center"><img src="assets/logo.png" width="90"><h3>Las Crepinenas</h3><small>El dulce sabor a tu paladar<br>${esc(S.settings.email)}<br>WhatsApp ${esc(S.settings.whatsapp)}<br>Calamus Mz-20 Lt-2 Casa 2, CP 56535, Las Palmas III Sección<br><strong>Horarios</strong><br>${hoursLines(S.settings).map(l=>esc(l)).join("<br>")}</small></div>
  <hr><strong>Folio #${o.folio}</strong> · ${dt(o.created_at)}${orderTypeOf(o)==="a_domicilio"?"":`<br>${esc(o.customer||"")}${o.table_label?" · "+esc(o.table_label):""}`}<hr>
  ${o.items.map(i=>`${i.qty} × ${esc(i.product_name)} — ${money(i.unit_price*i.qty)}${(i.options||[]).length?`<br><small>${esc(i.options.map(x=>x.label+": "+x.value).join(", "))}</small>`:""}${i.note?`<br><small>${esc(i.note)}</small>`:""}<br>`).join("")}
  ${orderTypeOf(o)==="a_domicilio"?(()=>{const q=orderDeliveryQuote(o);
    return `Envío — ${q?(q.fee===0?"GRATIS":money(q.fee)):"por calcular"}<br>`;})():""}
  ${Number(o.extra_amount)?`Extra ${esc(o.extra_concept)} — ${money(o.extra_amount)}<br>`:""}
  ${o.special_request?`<hr>Petición especial: ${esc(o.special_request)}<br>`:""}
  <hr><strong>Total: ${money(o.total)}</strong>${o.is_staff_consumption?" (consumo del equipo, sin cobro)":""}
  ${(o.payments||[]).map(p=>`<br>${esc(paymentLabel(p))}: ${money(p.amount)}`).join("")}
  ${orderPaidTotal(o)>0&&o.status!=="pagada"?`<br><strong>Faltan por cobrar: ${money(orderRemaining(o))}</strong>`:""}
  <hr><div style="text-align:center"><small>Este no es un comprobante fiscal.</small></div>
  <script>window.print()<\/script></body></html>`);
  w.document.close();
}

/* ---------------- Cobrar ---------------- */
const CHARGE_BUTTON_SELECTOR="[data-charge-zero],[data-charge-direct],[data-charge-mixed],[data-charge-split],[data-split-confirm]";
async function performCharge(button,order,payments,change=0,options={}){
  /* Guard global: aunque la pantalla se vuelva a dibujar por la
     sincronización, un segundo toque no puede duplicar el cobro. */
  if(chargeInProgress||!order)return;
  chargeInProgress=true;
  const cleanPayments=(payments||[]).map(p=>({...p,amount:roundMoney(p.amount)}));
  const amount=roundMoney(cleanPayments.reduce((a,p)=>a+p.amount,0));
  const snapshot={
    orderId:order.id,
    folio:order.folio,
    total:amount,
    payments:cleanPayments,
    change:Number(change||0),
    isStaffConsumption:!!order.is_staff_consumption
  };
  const originalText=button?.textContent||"";
  document.querySelectorAll(CHARGE_BUTTON_SELECTOR).forEach(b=>{b.disabled=true;});
  if(button)button.textContent="Cobrando…";
  showUnicornMoney();
  try{
    const result=await act("charge",{order_id:order.id,payments:cleanPayments,
      split_mode:options.splitMode||null,split_people:options.splitPeople||null},
      {quietMessage:true});
    await finishUnicornMoney();
    const updated=(S?.orders||[]).find(x=>x.id===order.id);
    const remaining=result&&result.remaining!==undefined?roundMoney(result.remaining)
      :updated?orderRemaining(updated):Math.max(roundMoney(orderRemaining(order)-amount),0);
    const completed=result&&result.completed!==undefined?!!result.completed:remaining<=0.001;
    if(completed){ chargeOpen=null; view="historial"; }
    else { chargeOpen=order.id; view="cobrar"; }
    window.scrollTo(0,0); render();
    showChargeSuccess({...snapshot,remaining,completed});
  }catch(e){
    hideUnicornMoney();
    document.querySelectorAll(CHARGE_BUTTON_SELECTOR).forEach(b=>{b.disabled=false;});
    if(button&&document.body.contains(button))button.textContent=originalText;
  }finally{
    chargeInProgress=false;
  }
}
function viewCobrar(){
  if(!canManage()){$("#app").innerHTML='<div class="card">Tu rol no puede cobrar.</div>';return;}
  const list=ordersBy("cobrar").slice().reverse();
  $("#app").innerHTML=`<h2>Cobrar</h2>`+(list.length?list.map(o=>{
    let a=`<button class="btn" data-addprod="${o.id}">Agregar productos</button>
           ${orderTypeOf(o)==="a_domicilio"&&orderRemaining(o)>0.001?`<button class="btn primary" data-delivery-payment="${o.id}">💵 ${deliveryPaymentMethodOf(o)?"Cambiar indicación de pago":"Indicar pago / cambio"}</button>`:""}
           <button class="btn green" data-charge-open="${o.id}">Cobrar</button>`;
    let html=orderCard(o,a);
    if(chargeOpen===o.id)html+=chargePanel(o);
    return html;
  }).join(""):'<div class="card"><p class="muted">No hay comandas por cobrar.</p></div>');
  bindOrderButtons();
  document.querySelectorAll("[data-charge-open]").forEach(b=>b.onclick=()=>{chargeOpen=chargeOpen===b.dataset.chargeOpen?null:b.dataset.chargeOpen;render();});
  bindChargePanels();
}
/* Sugerencias rápidas de billetes según el monto en efectivo a cubrir:
   $38 → 50/100/200/500, $80 → 100/200/500, $180 → 200/500/1000. */
function cashSuggestions(amount){
  const total=Math.round(Number(amount||0)*100)/100;
  if(!(total>0))return [];
  const count=total<50?4:3;
  const out=[20,50,100,200,500,1000].filter(v=>v>total).slice(0,count);
  let next=Math.ceil((total+1)/500)*500;
  while(out.length<count){ if(!out.includes(next))out.push(next); next+=500; }
  return out;
}
function cashSuggestionButtons(amount){
  const total=Math.round(Number(amount||0)*100)/100;
  if(!(total>0))return '<span class="muted">Escribe primero cuánto va en efectivo para ver sugerencias.</span>';
  return [`<button type="button" class="btn cash-chip" data-cash-value="${total}">Exacto ${money(total)}</button>`,
    ...cashSuggestions(total).map(v=>`<button type="button" class="btn cash-chip" data-cash-value="${v}">$${v.toLocaleString("es-MX")}</button>`)].join("");
}
function markCashChip(container,input){
  const received=Number(input.value||0);
  container.querySelectorAll("[data-cash-value]").forEach(b=>
    b.classList.toggle("sel",input.value.trim()!==""&&Math.abs(Number(b.dataset.cashValue)-received)<0.005));
}
function bindCashSuggestions(container,input,onChange){
  container.querySelectorAll("[data-cash-value]").forEach(b=>b.onclick=()=>{
    input.value=b.dataset.cashValue; onChange(); });
}
function updateCashFeedback(input,feedback,amountDue){
  const due=Math.round(Number(amountDue||0)*100)/100;
  const raw=String(input.value??"").trim();
  const received=Number(raw||0);
  feedback.classList.remove("ok","warn");
  if(!(due>0)){ feedback.textContent=""; input.removeAttribute("aria-invalid");
    return {received:0,change:0,valid:true}; }
  if(raw===""||!Number.isFinite(received)){
    feedback.textContent=`Escribe o toca el monto recibido. En efectivo son ${money(due)}.`;
    feedback.classList.add("warn"); input.setAttribute("aria-invalid","true");
    return {received:0,change:0,valid:false};
  }
  if(received+0.001<due){
    feedback.textContent=`Faltan ${money(due-received)} para completar ${money(due)}.`;
    feedback.classList.add("warn"); input.setAttribute("aria-invalid","true");
    return {received,change:0,valid:false};
  }
  const change=Math.round((received-due)*100)/100;
  feedback.textContent=change>0?`Cambio: ${money(change)}`:"Pago exacto, sin cambio.";
  feedback.classList.add("ok"); input.removeAttribute("aria-invalid");
  return {received,change,valid:true};
}
function chargePanel(o){
  if(o.is_staff_consumption)return `<div class="card"><p>Consumo del equipo de <strong>${esc(o.staff_name||o.customer)}</strong>. Sin cobro.</p>
    <button class="btn green block" data-charge-zero="${o.id}">Confirmar cobro $0 · consumo del equipo</button></div>`;
  const paid=orderPaidTotal(o), remaining=orderRemaining(o);
  return `<div class="card" data-panel="${o.id}">
    ${paid>0?`<div class="partial-payment" role="status">
      <strong>División en curso${o.split_mode==="personas"?" entre personas":o.split_mode==="articulos"?" por artículo":""}.</strong><br>
      Total ${money(o.total)} · Pagado ${money(paid)} · <strong>Faltan ${money(remaining)}</strong>
    </div>`:""}
    <div class="grid2">
      <div><label>Descuento ($)</label><input type="number" min="0" step="0.01" class="ch-discount" value="${o.discount||0}" ${paid>0?"disabled":""}></div>
      <div><label>Propina ($)</label><input type="number" min="0" step="0.01" class="ch-tip" value="${o.tip||0}" ${paid>0?"disabled":""}></div>
    </div>
    ${paid>0?'<p class="muted">Descuento y propina ya no se cambian porque hay pagos registrados.</p>':""}
    <button class="btn block" data-apply-adj="${o.id}" ${paid>0?"disabled":""}>Aplicar descuento / propina</button>
    <hr>
    ${(()=>{const tp=terminalAttemptFor(o.id);return tp
      ?`<div class="partial-payment" role="status"><strong>💳 Cobro en terminal esperando:</strong>
        ${money(tp.amount)} · ${esc(terminalStatusText(tp.status))}</div>
        <button class="btn primary block" data-terminal-wait="${o.id}">Ver cobro en terminal</button>`
      :`<button class="btn primary block" data-terminal-charge="${o.id}" ${(!DEMO&&!mpConfigured())?"disabled":""}>💳 Cobrar con terminal ${money(remaining)}</button>
        <p class="muted">${DEMO?"Modo demo: se simula la Point Smart 2, sin token real ni cobro real."
          :mpConfigured()?"Manda el saldo a la Point Smart 2 y marca pagada solo al confirmarse el pago."
          :"Terminal Mercado Pago Point sin configurar: actívala en Configuración → Terminal Mercado Pago Point."}</p>`;})()}
    <hr>
    <label>Método de pago directo</label>
    <select class="ch-method"><option value="efectivo">Efectivo</option><option value="tarjeta">Tarjeta</option><option value="transferencia">Transferencia</option></select>
    <div class="ch-cash-wrap">
      <label>Monto recibido en efectivo</label>
      <input type="number" min="0" step="0.01" inputmode="decimal" class="ch-cash" aria-label="Monto recibido en efectivo" placeholder="Escribe con cuánto paga">
      <div class="cash-suggestions ch-cash-suggestions" role="group" aria-label="Sugerencias de monto recibido">${cashSuggestionButtons(remaining)}</div>
      <p class="muted ch-change cash-feedback" aria-live="polite"></p>
    </div>
    <button class="btn green block" data-charge-direct="${o.id}">${paid>0?"Cobrar saldo restante":"Cobrar"} ${money(remaining)}</button>
    <hr>
    <button class="btn block" data-toggle="mixed">Pago mixto</button>
    <div class="hidden ch-mixed">
      <label>Efectivo</label><input type="number" min="0" step="0.01" class="mx-efectivo" value="0">
      <label>Tarjeta</label><input type="number" min="0" step="0.01" class="mx-tarjeta" value="0">
      <label>Transferencia</label><input type="number" min="0" step="0.01" class="mx-transferencia" value="0">
      <p class="muted">Deben sumar exactamente ${money(remaining)}${paid>0?" (el saldo restante)":""}. El cambio solo se calcula sobre el efectivo que entregue.</p>
      <label>Monto recibido en efectivo</label>
      <input type="number" min="0" step="0.01" inputmode="decimal" class="mx-cash" aria-label="Monto recibido en efectivo del pago mixto" placeholder="Escribe con cuánto paga">
      <div class="cash-suggestions mx-cash-suggestions" role="group" aria-label="Sugerencias de monto recibido del pago mixto">${cashSuggestionButtons(0)}</div>
      <p class="muted ch-mixed-change cash-feedback" aria-live="polite"></p>
      <button class="btn green block" data-charge-mixed="${o.id}">Cobrar pago mixto</button>
    </div>
    <button class="btn primary block" data-split-open="${o.id}" style="margin-top:8px">${paid>0?"Continuar división · faltan "+money(remaining):"Dividir pago"}</button>
  </div>`;
}
function bindChargePanels(){
  document.querySelectorAll("[data-charge-zero]").forEach(b=>b.onclick=()=>{
    const order=S.orders.find(x=>x.id===b.dataset.chargeZero);
    performCharge(b,order,[]); });
  document.querySelectorAll("[data-split-open]").forEach(b=>b.onclick=()=>splitPaymentModal(b.dataset.splitOpen));
  document.querySelectorAll("[data-terminal-charge]").forEach(b=>b.onclick=()=>{
    const order=S.orders.find(x=>x.id===b.dataset.terminalCharge);
    chargeWithTerminal(order,b); });
  document.querySelectorAll("[data-terminal-wait]").forEach(b=>b.onclick=()=>{
    const order=S.orders.find(x=>x.id===b.dataset.terminalWait);
    const tp=terminalAttemptFor(order.id);
    if(tp)showTerminalWaiting(order,{...tp,attempt_id:tp.id}); });
  document.querySelectorAll("[data-panel]").forEach(panel=>{
    const id=panel.dataset.panel; const o=S.orders.find(x=>x.id===id);
    const remaining=orderRemaining(o);
    panel.querySelector("[data-apply-adj]").onclick=()=>act("update_order",{order_id:id,
      discount:Number(panel.querySelector(".ch-discount").value||0),tip:Number(panel.querySelector(".ch-tip").value||0)});
    const methodSel=panel.querySelector(".ch-method");
    const cashWrap=panel.querySelector(".ch-cash-wrap");
    const cash=panel.querySelector(".ch-cash");
    const cashSuggestionsEl=panel.querySelector(".ch-cash-suggestions");
    const directBtn=panel.querySelector("[data-charge-direct]");
    const refreshDirectCash=()=>{
      const isCash=methodSel.value==="efectivo";
      cashWrap.classList.toggle("hidden",!isCash);
      if(!isCash){ directBtn.disabled=chargeInProgress; return {valid:true,change:0}; }
      const result=updateCashFeedback(cash,panel.querySelector(".ch-change"),remaining);
      markCashChip(cashSuggestionsEl,cash);
      directBtn.disabled=chargeInProgress||!result.valid;
      return result;
    };
    methodSel.onchange=refreshDirectCash;
    cash.oninput=refreshDirectCash;
    bindCashSuggestions(cashSuggestionsEl,cash,refreshDirectCash);
    refreshDirectCash();
    directBtn.onclick=e=>{
      const method=methodSel.value;
      let change=0;
      if(method==="efectivo"){
        const result=refreshDirectCash();
        if(!result.valid){
          toast(`El monto recibido es menor al saldo de ${money(remaining)}. No se puede cobrar.`);
          cash.focus(); return;
        }
        change=result.change;
      }
      performCharge(e.currentTarget,o,[{method,amount:remaining}],change);};
    panel.querySelectorAll("[data-toggle]").forEach(b=>b.onclick=()=>{
      panel.querySelector(".ch-mixed").classList.toggle("hidden");});
    const mxCashPart=panel.querySelector(".mx-efectivo");
    const mxCash=panel.querySelector(".mx-cash");
    const mxSuggestionsEl=panel.querySelector(".mx-cash-suggestions");
    const refreshMixedCash=()=>{
      const cashPart=Number(mxCashPart.value||0);
      mxSuggestionsEl.innerHTML=cashSuggestionButtons(cashPart);
      bindCashSuggestions(mxSuggestionsEl,mxCash,refreshMixedCash);
      const result=updateCashFeedback(mxCash,panel.querySelector(".ch-mixed-change"),cashPart);
      markCashChip(mxSuggestionsEl,mxCash);
      return {...result,cashPart};
    };
    mxCashPart.oninput=refreshMixedCash;
    mxCash.oninput=refreshMixedCash;
    refreshMixedCash();
    panel.querySelector("[data-charge-mixed]").onclick=e=>{
      const payments=["efectivo","tarjeta","transferencia"].map(m=>({method:m,amount:Number(panel.querySelector(".mx-"+m).value||0)})).filter(p=>p.amount>0);
      const sum=payments.reduce((a,p)=>a+p.amount,0);
      if(Math.round(sum*100)!==Math.round(remaining*100)){toast("El pago mixto debe sumar "+money(remaining)+" (va "+money(sum)+")");return;}
      const result=refreshMixedCash();
      if(result.cashPart>0&&!result.valid){
        toast(`El monto recibido en efectivo es menor a los ${money(result.cashPart)} que van en efectivo. No se puede cobrar.`);
        mxCash.focus(); return;
      }
      performCharge(e.currentTarget,o,payments,result.cashPart>0?result.change:0);};
  });
}

/* Ventana emergente de Dividir pago: entre personas o por artículo.
   Cada parte se cobra por separado y queda registrada; la comanda
   solo se completa cuando el saldo llega a $0. */
function splitSummaryHtml(o){
  const paid=orderPaidTotal(o), remaining=orderRemaining(o);
  return `<div class="split-summary" role="status">
    <span>Total <strong>${money(o.total)}</strong></span>
    <span>Pagado <strong>${money(paid)}</strong></span>
    <span>Faltan <strong>${money(remaining)}</strong></span>
  </div>`;
}
function splitPaymentModal(orderId){
  const o=(S?.orders||[]).find(x=>x.id===orderId);
  if(!o){toast("Comanda no disponible.");return;}
  if(orderRemaining(o)<=0){toast("Esta comanda ya está pagada por completo.");return;}
  if(o.split_mode==="personas")return splitPeopleModal(o.id,Number(o.split_people||2));
  if(o.split_mode==="articulos")return splitItemsModal(o.id);
  $("#modalCard").innerHTML=`<h3>Dividir pago · Folio #${esc(o.folio)}</h3>
    ${splitSummaryHtml(o)}
    <p class="muted">Elige cómo se va a dividir. Cada parte se cobra por separado y la comanda queda en Cobrar hasta completar el total.</p>
    <button class="btn block split-choice" id="splitByPeople">
      <strong>👥 Dividir entre personas</strong>
      <span>Partes iguales entre el número de comensales.</span>
    </button>
    <button class="btn block split-choice" id="splitByItems">
      <strong>🧾 Dividir por artículo</strong>
      <span>Cada comensal paga solo los artículos que marque.</span>
    </button>
    <button class="btn ghost block" id="splitClose">Cancelar</button>`;
  $("#modal").classList.remove("hidden");
  $("#splitClose").onclick=()=>$("#modal").classList.add("hidden");
  $("#splitByPeople").onclick=()=>splitPeopleModal(o.id,2);
  $("#splitByItems").onclick=()=>splitItemsModal(o.id);
  $("#splitByPeople").focus();
}
function splitPeopleModal(orderId,peopleDraft=2){
  const o=(S?.orders||[]).find(x=>x.id===orderId);
  if(!o)return;
  const paidByIndex=new Map((o.payments||[]).filter(p=>p.split_index)
    .map(p=>[Number(p.split_index),p]));
  const locked=orderPaidTotal(o)>0;
  let people=locked?Number(o.split_people||peopleDraft):Math.min(20,Math.max(2,Number(peopleDraft)||2));
  const draw=()=>{
    const remaining=orderRemaining(o);
    const unpaid=Array.from({length:people},(_,i)=>i+1).filter(i=>!paidByIndex.has(i));
    const totalCents=Math.round(remaining*100);
    const baseCents=unpaid.length?Math.floor(totalCents/unpaid.length):0;
    const extraCents=unpaid.length?totalCents-baseCents*unpaid.length:0;
    const shares=new Map(unpaid.map((idx,pos)=>[idx,
      (baseCents+(pos<extraCents?1:0))/100]));
    $("#modalCard").innerHTML=`<h3>Dividir entre personas · Folio #${esc(o.folio)}</h3>
      ${splitSummaryHtml(o)}
      <label>¿Entre cuántas personas?</label>
      <input id="splitPeopleCount" type="number" min="2" max="20" step="1" value="${people}" ${locked?"disabled":""}>
      ${locked?'<p class="muted">La división ya empezó; el número de personas no se puede cambiar.</p>':""}
      <div class="split-parts">
      ${Array.from({length:people},(_,i)=>i+1).map(idx=>{
        const paid=paidByIndex.get(idx);
        if(paid)return `<div class="split-part paid">
          <span><strong>${esc(paid.payer_label||("Persona "+idx))}</strong><br>
          <small class="muted">${esc(paymentMethodLabel(paid.method))} · ya pagó</small></span>
          <strong>${money(paid.amount)} ✓</strong></div>`;
        return `<div class="split-part">
          <span><strong>Persona ${idx}</strong><br><small class="muted">Parte igual del saldo</small></span>
          <span class="split-part-actions"><strong>${money(shares.get(idx)||0)}</strong>
          <button class="btn green" data-split-person="${idx}" data-amount="${shares.get(idx)||0}">Cobrar</button></span>
        </div>`;
      }).join("")}
      </div>
      ${!unpaid.length&&remaining>0?`<button class="btn green block" id="splitPeopleRemaining">Cobrar saldo restante ${money(remaining)}</button>`:""}
      ${locked?"":'<button class="btn ghost block" id="splitPeopleBack">← Elegir otra forma de dividir</button>'}
      <button class="btn ghost block" id="splitPeopleClose">Cerrar</button>`;
    $("#modal").classList.remove("hidden");
    const count=$("#splitPeopleCount");
    if(count&&!locked)count.oninput=()=>{
      const raw=count.value.trim();
      if(raw===""||Number(raw)<2)return; // deja teclear 10, 12, etc.
      const n=Math.min(20,Math.floor(Number(raw)));
      if(n!==people){people=n;draw();const el=$("#splitPeopleCount");
        el.focus();el.setSelectionRange(el.value.length,el.value.length);}
    };
    document.querySelectorAll("[data-split-person]").forEach(b=>b.onclick=()=>{
      const idx=Number(b.dataset.splitPerson), amount=roundMoney(b.dataset.amount);
      splitPayStep(o.id,{amount,payerLabel:"Persona "+idx,splitMode:"personas",
        splitPeople:people,splitIndex:idx,back:()=>splitPeopleModal(o.id,people)});
    });
    const rem=$("#splitPeopleRemaining");
    if(rem)rem.onclick=()=>splitPayStep(o.id,{amount:remaining,payerLabel:"Saldo restante",
      splitMode:"personas",splitPeople:people,splitIndex:null,
      back:()=>splitPeopleModal(o.id,people)});
    const back=$("#splitPeopleBack"); if(back)back.onclick=()=>splitPaymentModal(o.id);
    $("#splitPeopleClose").onclick=()=>$("#modal").classList.add("hidden");
  };
  draw();
}
function splitItemsModal(orderId,payerDraft=""){
  const o=(S?.orders||[]).find(x=>x.id===orderId);
  if(!o)return;
  const locked=orderPaidTotal(o)>0;
  const rows=(o.items||[]).map(item=>{
    const paidQty=paidItemQty(o,item.id), left=itemRemainingQty(o,item);
    const opts=(item.options||[]).map(x=>typeof x==="string"?x:`${x.label}: ${x.value}`).join(", ");
    return `<div class="split-item ${left<=0?"paid":""}" data-split-row="${esc(item.id)}">
      <label class="split-item-main">
        <input type="checkbox" data-split-check="${esc(item.id)}" ${left<=0?"disabled":""}>
        <span><strong>${esc(item.product_name)}</strong>
        ${opts?`<br><small class="muted">${esc(opts)}</small>`:""}
        ${item.note?`<br><small class="muted">Nota: ${esc(item.note)}</small>`:""}
        <br><small class="muted">${money(item.unit_price)} c/u · quedan ${left} de ${item.qty}${paidQty?` · ya pagado ${paidQty}`:""}</small></span>
      </label>
      <span class="split-qty-wrap"><label>Cant.</label>
        <input type="number" min="0" max="${left}" step="1" value="0"
          data-split-qty="${esc(item.id)}" ${left<=0?"disabled":""} aria-label="Cantidad de ${esc(item.product_name)} que paga este comensal">
      </span>
      <strong>${left>0?money(item.unit_price*left):"Pagado ✓"}</strong>
    </div>`;
  }).join("");
  const adjustment=roundMoney(Number(o.total||0)-orderItemsSubtotal(o));
  $("#modalCard").innerHTML=`<h3>Dividir por artículo · Folio #${esc(o.folio)}</h3>
    ${splitSummaryHtml(o)}
    <p class="muted">Marca los artículos y cantidades que paga este comensal. Al cobrar, esos artículos quedan pagados y ya no se pueden volver a cobrar.</p>
    ${adjustment!==0?`<p class="muted">Extra, descuento y propina (${money(adjustment)}) se reparten proporcionalmente entre los artículos; la última parte ajusta los centavos para completar exacto.</p>`:""}
    <label>Nombre del comensal (opcional)</label>
    <input id="splitPayerName" placeholder="Ej. Ana" value="${esc(payerDraft)}">
    <div class="split-items">${rows||'<p class="muted">Esta comanda no tiene artículos.</p>'}</div>
    <div class="split-summary" aria-live="polite">
      <span>Esta parte <strong id="splitItemsAmount">${money(0)}</strong></span>
      <span>Quedarían <strong id="splitItemsRemaining">${money(orderRemaining(o))}</strong></span>
    </div>
    <button class="btn green block" id="splitItemsContinue" disabled>Continuar a cobrar</button>
    ${locked?"":'<button class="btn ghost block" id="splitItemsBack">← Elegir otra forma de dividir</button>'}
    <button class="btn ghost block" id="splitItemsClose">Cerrar</button>`;
  $("#modal").classList.remove("hidden");
  const allocations=()=>[...document.querySelectorAll("[data-split-qty]")]
    .map(input=>({item_id:input.dataset.splitQty,qty:Math.floor(Number(input.value)||0)}))
    .filter(x=>x.qty>0);
  const refresh=()=>{
    const alloc=allocations();
    let amount=0;
    try{ amount=alloc.length?splitItemAmount(o,alloc):0; }catch(e){ amount=0; }
    $("#splitItemsAmount").textContent=money(amount);
    $("#splitItemsRemaining").textContent=money(Math.max(orderRemaining(o)-amount,0));
    $("#splitItemsContinue").disabled=!alloc.length||!(amount>0);
    return {alloc,amount};
  };
  document.querySelectorAll("[data-split-check]").forEach(check=>{
    check.onchange=()=>{
      const input=document.querySelector(`[data-split-qty="${CSS.escape(check.dataset.splitCheck)}"]`);
      input.value=check.checked?input.max:"0";
      refresh();
    };
  });
  document.querySelectorAll("[data-split-qty]").forEach(input=>{
    input.oninput=()=>{
      const max=Number(input.max||0);
      let qty=Math.floor(Number(input.value)||0);
      if(qty<0)qty=0; if(qty>max)qty=max;
      if(String(qty)!==input.value&&input.value!=="")input.value=qty;
      const check=document.querySelector(`[data-split-check="${CSS.escape(input.dataset.splitQty)}"]`);
      if(check)check.checked=qty>0;
      refresh();
    };
  });
  $("#splitItemsContinue").onclick=()=>{
    const {alloc,amount}=refresh();
    if(!alloc.length||!(amount>0)){toast("Marca al menos un artículo.");return;}
    const payer=$("#splitPayerName").value.trim();
    splitPayStep(o.id,{amount,payerLabel:payer||"Por artículo",splitMode:"articulos",
      items:alloc,back:()=>splitItemsModal(o.id,payer)});
  };
  const back=$("#splitItemsBack"); if(back)back.onclick=()=>splitPaymentModal(o.id);
  $("#splitItemsClose").onclick=()=>$("#modal").classList.add("hidden");
  refresh();
}
function splitPayStep(orderId,{amount,payerLabel,splitMode,splitPeople=null,splitIndex=null,items=[],back}){
  const o=(S?.orders||[]).find(x=>x.id===orderId);
  if(!o)return;
  amount=roundMoney(amount);
  $("#modalCard").innerHTML=`<h3>Cobrar esta parte · Folio #${esc(o.folio)}</h3>
    ${splitSummaryHtml(o)}
    <div class="split-pay-amount">${money(amount)}</div>
    <label>Nombre / etiqueta de quien paga</label>
    <input id="splitPayLabel" value="${esc(payerLabel||"")}">
    <label>Método de pago</label>
    <select id="splitPayMethod"><option value="efectivo">Efectivo</option>
      <option value="tarjeta">Tarjeta</option><option value="transferencia">Transferencia</option></select>
    <div id="splitCashWrap">
      <label>Monto recibido en efectivo</label>
      <input id="splitCash" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Escribe con cuánto paga">
      <div class="cash-suggestions" id="splitCashSuggestions" role="group" aria-label="Sugerencias de monto recibido">${cashSuggestionButtons(amount)}</div>
      <p class="muted cash-feedback" id="splitCashFeedback" aria-live="polite"></p>
    </div>
    <button class="btn green block" data-split-confirm>Cobrar ${money(amount)}</button>
    <button class="btn ghost block" id="splitPayBack">← Volver</button>
    <button class="btn ghost block" id="splitPayClose">Cerrar sin cobrar</button>`;
  $("#modal").classList.remove("hidden");
  const method=$("#splitPayMethod"), cash=$("#splitCash"),
    wrap=$("#splitCashWrap"), suggestions=$("#splitCashSuggestions"),
    confirmBtn=document.querySelector("[data-split-confirm]");
  const refreshCash=()=>{
    const isCash=method.value==="efectivo";
    wrap.classList.toggle("hidden",!isCash);
    if(!isCash){confirmBtn.disabled=chargeInProgress;return {valid:true,change:0};}
    const result=updateCashFeedback(cash,$("#splitCashFeedback"),amount);
    markCashChip(suggestions,cash);
    confirmBtn.disabled=chargeInProgress||!result.valid;
    return result;
  };
  method.onchange=refreshCash;
  cash.oninput=refreshCash;
  bindCashSuggestions(suggestions,cash,refreshCash);
  refreshCash();
  confirmBtn.onclick=e=>{
    let change=0;
    if(method.value==="efectivo"){
      const result=refreshCash();
      if(!result.valid){toast("El monto recibido es menor a esta parte de "+money(amount)+".");cash.focus();return;}
      change=result.change;
    }
    const label=$("#splitPayLabel").value.trim()||payerLabel||"";
    performCharge(e.currentTarget,o,[{method:method.value,amount,payer_label:label,
      split_mode:splitMode,split_index:splitIndex,items}],change,
      {splitMode,splitPeople});
  };
  $("#splitPayBack").onclick=()=>back&&back();
  $("#splitPayClose").onclick=()=>$("#modal").classList.add("hidden");
}

/* ---------------- Historial ---------------- */
function viewHistorial(){
  if(!canManage()){$("#app").innerHTML='<div class="card">Tu rol no accede al historial.</div>';return;}
  const q=searchQ.toLowerCase();
  const list=ordersBy("pagada").filter(o=>!q||String(o.folio).includes(q)||(o.customer||"").toLowerCase().includes(q)
    ||(o.table_label||"").toLowerCase().includes(q)||tableLabelOf(o).toLowerCase().includes(q)
    ||(o.table_log||[]).some(e=>(e.message||"").toLowerCase().includes(q))
    ||orderTypeLabel(orderTypeOf(o)).toLowerCase().includes(q)
    ||[o.delivery_name,o.delivery_phone,o.delivery_address,o.delivery_references,o.delivery_maps_url,o.delivery_payment_method,o.delivery_delivered_by_name].some(v=>(v||"").toLowerCase().includes(q))||o.items.some(i=>i.product_name.toLowerCase().includes(q)));
  $("#app").innerHTML=`<h2>Historial de pedidos</h2>
  <input id="q" placeholder="Buscar por folio, cliente, mesa, domicilio o producto…" value="${esc(searchQ)}">
  ${list.length?list.map(o=>{
    const head=`<div class="card"><div class="row between"><strong>Folio #${o.folio}${o.is_staff_consumption?'<span class="tag staff">Consumo del equipo</span>':""}</strong>
      <span>${money(o.total)}</span></div>
      ${orderTypeBanner(o)}
      <div class="muted">${esc(o.customer||"Sin nombre")} · ${dt(o.paid_at||o.created_at)} · ${(o.payments||[]).map(p=>esc(paymentLabel(p))).join(", ")||"sin cobro"} · Tiempo estimado: ${orderEstimate(o)} min</div>
      <button class="btn ghost" data-hist="${o.id}">${historyOpen===o.id?"Ocultar":"Ver comanda completa"}</button></div>`;
    return head+(historyOpen===o.id?orderCard(o,`<button class="btn" data-print="${o.id}">Reimprimir ticket</button>`):"");
  }).join(""):'<div class="card"><p class="muted">Aún no hay comandas cobradas.</p></div>'}`;
  $("#q").oninput=e=>{searchQ=e.target.value;const v=e.target.value;viewHistorial();const el=$("#q");el.focus();el.setSelectionRange(v.length,v.length);};
  document.querySelectorAll("[data-hist]").forEach(b=>b.onclick=()=>{historyOpen=historyOpen===b.dataset.hist?null:b.dataset.hist;render();});
  bindOrderButtons();
}

/* ---------------- Consumo del equipo ---------------- */
function viewConsumo(){
  if(!isAdmin()){$("#app").innerHTML='<div class="card">Solo el administrador o súper administrador registra consumo del equipo.</div>';return;}
  $("#app").innerHTML=`<h2>Consumo del equipo</h2>
  <button class="btn green block" id="newConsumption">Registrar consumo de un trabajador</button>
  <p class="muted">Armas la comanda, eliges al trabajador y le llega una ventana emergente para confirmar con su PIN.
  Si confirma, entra a Pedidos en espera y sigue todo el proceso con cobro $0.</p>
  ${(S.consumptions||[]).map(c=>`<div class="card">
    <div class="row between"><strong>${esc(c.worker_name||"")}</strong><span class="tag ${c.status==="confirmado"?"new":""}">${esc(c.status)}</span></div>
    <div class="muted">${dt(c.created_at)} · Registró ${esc(c.created_by_name||"")} · Referencia ${money(c.reference_total)} · sin cobro</div>
    ${(c.items||[]).map(i=>`<div>${i.qty} × ${esc(i.name)}${(i.options||[]).length?` <small class="muted">${esc(i.options.map(o=>o.label+": "+o.value).join(", "))}</small>`:""}</div>`).join("")}
    ${c.special_request?`<p>📝 ${esc(c.special_request)}</p>`:""}
    ${c.status==="pendiente"?`<button class="btn danger" data-cancel-cons="${c.id}">Cancelar solicitud</button>`:""}
  </div>`).join("")||'<div class="card"><p class="muted">Sin consumos registrados.</p></div>'}`;
  $("#newConsumption").onclick=()=>{cart=[];cartFor={consumption:true};view="venta";window.scrollTo(0,0);render();};
  document.querySelectorAll("[data-cancel-cons]").forEach(b=>b.onclick=()=>act("cancel_consumption",{consumption_id:b.dataset.cancelCons}));
}
let popupShownFor=null;
function checkConsumptionPopup(){
  if(!S)return;
  const c=(S.consumptions||[]).find(x=>x.status==="pendiente"&&x.worker_id===S.me.id);
  if(!c||popupShownFor===c.id)return;
  popupShownFor=c.id;
  $("#modalCard").innerHTML=`<h3>🍦 Consumo del equipo</h3>
  <p>${esc(c.created_by_name||"El administrador")} registró este consumo para ti:</p>
  ${(c.items||[]).map(i=>`<div>${i.qty} × ${esc(i.name)}${(i.options||[]).length?` <small class="muted">${esc(i.options.map(o=>o.label+": "+o.value).join(", "))}</small>`:""}</div>`).join("")}
  ${c.special_request?`<p>📝 ${esc(c.special_request)}</p>`:""}
  <p class="muted">No se te cobrará. Confirma con tu PIN que sí lo estás solicitando.</p>
  <label>Tu PIN</label><input id="consPin" inputmode="numeric" type="password" maxlength="6">
  <button class="btn green block" id="consYes">Confirmar con mi PIN</button>
  <button class="btn danger block" id="consNo">No lo pedí / rechazar</button>`;
  $("#modal").classList.remove("hidden");
  const respond=async accept=>{
    const pin=$("#consPin").value.trim();
    if(!/^[0-9]{4,6}$/.test(pin)){toast("Escribe tu PIN de 4 a 6 dígitos");return;}
    try{ const r=await act("respond_consumption",{consumption_id:c.id,pin,accept},{quietMessage:true});
      $("#modal").classList.add("hidden"); popupShownFor=null;
      view=isServicio()?"venta":"espera"; window.scrollTo(0,0); render();
      if(accept&&r?.estimated_minutes)showOrderConfirmation(r,{autoReturn:isServicio()});
      else toast(accept?"Confirmado. Tu consumo entró a cocina.":"Solicitud rechazada.");
    }catch(e){}
  };
  $("#consYes").onclick=()=>respond(true);
  $("#consNo").onclick=()=>respond(false);
}

/* ---------------- Almacén ---------------- */
function viewAlmacen(){
  if(!isAdmin()){$("#app").innerHTML='<div class="card">Tu rol no accede a almacén.</div>';return;}
  const low=S.inventory.filter(i=>Number(i.stock)<=Number(i.min_stock));
  $("#app").innerHTML=`<h2>Almacén</h2>
  ${low.length?`<div class="card">⚠️ <strong>Existencia baja:</strong> ${low.map(i=>esc(i.name)).join(", ")}</div>`:""}
  <div class="card"><table><tr><th>Insumo</th><th>Existencia</th><th>Mínimo</th><th>Costo</th><th>Valor</th><th></th></tr>
  ${S.inventory.map(i=>`<tr><td>${esc(i.name)}</td><td>${i.stock} ${esc(i.unit)}</td><td>${i.min_stock}</td>
    <td>${money(i.cost)}</td><td>${money(i.stock*i.cost)}</td>
    <td>${isAdmin()?`<button class="btn ghost" data-buy="${i.id}">Comprar</button>
    <button class="btn ghost" data-del-inv="${i.id}">✕</button>`:""}</td></tr>`).join("")}
  </table><p class="muted">Valor total en almacén: ${money(S.inventory.reduce((a,i)=>a+i.stock*i.cost,0))}</p></div>
  ${isAdmin()?`<div class="card"><h3>Agregar / editar insumo</h3>
    <div class="grid2"><div><label>Nombre</label><input id="invName"></div>
    <div><label>Unidad</label><input id="invUnit" value="pz"></div>
    <div><label>Existencia</label><input id="invStock" type="number" step="0.001" value="0"></div>
    <div><label>Mínimo</label><input id="invMin" type="number" step="0.001" value="0"></div>
    <div><label>Costo por unidad ($)</label><input id="invCost" type="number" step="0.01" value="0"></div></div>
    <button class="btn primary block" id="invSave">Guardar insumo</button></div>
  <div class="card"><h3>Receta (descuento automático al cobrar)</h3>
    <label>Producto</label><select id="recProduct">${S.products.map(p=>`<option>${esc(p.name)}</option>`).join("")}</select>
    <div id="recLines"></div>
    <button class="btn block" id="recAdd">+ Insumo</button>
    <button class="btn primary block" id="recSave">Guardar receta</button>
    <p class="muted">${S.recipes.length?[...new Set(S.recipes.map(r=>r.product_name))].length+" productos con receta.":"Sin recetas capturadas: no se descuenta nada hasta capturarlas."}</p></div>`:""}`;
  if(!isAdmin())return;
  $("#invSave").onclick=()=>act("inventory_upsert",{name:$("#invName").value.trim(),unit:$("#invUnit").value.trim()||"pz",
    stock:Number($("#invStock").value||0),min_stock:Number($("#invMin").value||0),cost:Number($("#invCost").value||0)});
  document.querySelectorAll("[data-del-inv]").forEach(b=>b.onclick=()=>{if(confirm("¿Eliminar insumo?"))act("inventory_delete",{id:b.dataset.delInv});});
  document.querySelectorAll("[data-buy]").forEach(b=>b.onclick=()=>{
    const inv=S.inventory.find(i=>i.id===b.dataset.buy);
    $("#modalCard").innerHTML=`<h3>Compra: ${esc(inv.name)}</h3>
    <label>Cantidad (${esc(inv.unit)})</label><input id="buyQty" type="number" step="0.001" min="0">
    <label>Costo total ($)</label><input id="buyCost" type="number" step="0.01" min="0">
    <button class="btn green block" id="buyGo">Registrar compra</button>
    <button class="btn ghost block" onclick="document.querySelector('#modal').classList.add('hidden')">Cancelar</button>`;
    $("#modal").classList.remove("hidden");
    $("#buyGo").onclick=async()=>{await act("purchase",{inventory_id:inv.id,name:inv.name,
      qty:Number($("#buyQty").value||0),total_cost:Number($("#buyCost").value||0)});
      $("#modal").classList.add("hidden");};
  });
  const lineHtml=()=>`<div class="grid2 rec-line"><div><label>Insumo</label><select class="rec-inv">
    ${S.inventory.map(i=>`<option value="${i.id}">${esc(i.name)} (${esc(i.unit)})</option>`).join("")}</select></div>
    <div><label>Cantidad por producto</label><input type="number" step="0.001" min="0" class="rec-qty" value="1"></div></div>`;
  $("#recAdd").onclick=()=>{$("#recLines").insertAdjacentHTML("beforeend",lineHtml());};
  if(S.inventory.length)$("#recLines").innerHTML=lineHtml();
  $("#recSave").onclick=()=>{
    const lines=[...document.querySelectorAll(".rec-line")].map(l=>({inventory_id:l.querySelector(".rec-inv").value,qty:Number(l.querySelector(".rec-qty").value||0)})).filter(l=>l.qty>0);
    act("recipe_set",{product_name:$("#recProduct").value,lines});
  };
}

/* ---------------- Finanzas ---------------- */
function periodRange(){
  const now=new Date(); const start=new Date(now); start.setHours(0,0,0,0);
  if(finPeriod==="ayer"){start.setDate(start.getDate()-1);const end=new Date(start);end.setDate(end.getDate()+1);return[start,end];}
  if(finPeriod==="7dias"){start.setDate(start.getDate()-6);const end=new Date();end.setHours(23,59,59);return[start,end];}
  if(finPeriod==="mes"){start.setDate(1);const end=new Date();end.setHours(23,59,59);return[start,end];}
  const end=new Date();end.setHours(23,59,59);return[start,end];
}
function viewFinanzas(){
  if(isServicio()){$("#app").innerHTML='<div class="card">Tu rol no accede a finanzas.</div>';return;}
  if(isGerencia())return viewCorteDia();
  const [a,b]=periodRange(); const len=b-a;
  const paid=S.orders.filter(o=>!o.is_test&&o.status==="pagada"&&new Date(o.paid_at||o.created_at)>=a&&new Date(o.paid_at||o.created_at)<=b);
  const sales=paid.filter(o=>!o.is_staff_consumption), staff=paid.filter(o=>o.is_staff_consumption);
  const prev=S.orders.filter(o=>!o.is_test&&o.status==="pagada"&&!o.is_staff_consumption&&new Date(o.paid_at||o.created_at)>=new Date(a-len)&&new Date(o.paid_at||o.created_at)<a);
  const sum=(arr,f)=>arr.reduce((x,o)=>x+f(o),0);
  const gross=sum(sales,o=>Number(o.reference_total)), net=sum(sales,o=>Number(o.total));
  const prevNet=sum(prev,o=>Number(o.total));
  const byMethod={},byCat={},byProd={},byHour={},byUser={};
  for(const o of S.orders.filter(o=>!o.is_test&&!o.is_staff_consumption))
    for(const p of o.payments||[])if(new Date(p.created_at||o.paid_at||o.created_at)>=a&&new Date(p.created_at||o.paid_at||o.created_at)<=b)
      byMethod[p.method]=(byMethod[p.method]||0)+Number(p.amount);
  for(const o of sales){ byUser[o.charged_by_name||"—"]=(byUser[o.charged_by_name||"—"]||0)+Number(o.total);
    const h=new Date(o.paid_at||o.created_at).getHours(); byHour[h]=(byHour[h]||0)+Number(o.total);
    for(const i of o.items){ byCat[i.category]=(byCat[i.category]||0)+i.unit_price*i.qty;
      byProd[i.product_name]=byProd[i.product_name]||{qty:0,amount:0};
      byProd[i.product_name].qty+=i.qty; byProd[i.product_name].amount+=i.unit_price*i.qty; } }
  const expenses=S.expenses.filter(e=>!e.is_test&&new Date(e.created_at)>=a&&new Date(e.created_at)<=b);
  const expTotal=sum(expenses,e=>Number(e.amount));
  const top=Object.entries(byProd).sort((x,y)=>y[1].qty-x[1].qty).slice(0,15);
  const maxQty=top[0]?.[1].qty||1;
  const staffBy={}; for(const o of staff)staffBy[o.staff_name||o.customer]=(staffBy[o.staff_name||o.customer]||0)+Number(o.reference_total);
  const riderTips={};
  for(const o of S.orders.filter(o=>!o.is_test&&Number(o.delivery_tip)>0
      &&new Date(o.delivery_tip_at||o.paid_at||o.created_at)>=a
      &&new Date(o.delivery_tip_at||o.paid_at||o.created_at)<=b))
    riderTips[o.delivery_tip_by_name||o.delivery_delivered_by_name||"—"]=
      (riderTips[o.delivery_tip_by_name||o.delivery_delivered_by_name||"—"]||0)+Number(o.delivery_tip);
  const table=(obj,fmt)=>Object.entries(obj).sort((x,y)=>y[1]-x[1]).map(([k,v])=>
    `<tr><td>${esc(k)}</td><td>${fmt?fmt(v):money(v)}</td></tr>`).join("")||'<tr><td class="muted">Sin datos</td><td></td></tr>';
  $("#app").innerHTML=`<h2>Finanzas</h2>
  <div class="row">${[["hoy","Hoy"],["ayer","Ayer"],["7dias","Últimos 7 días"],["mes","Este mes"]].map(([k,l])=>
    `<button class="btn ${finPeriod===k?"primary":""}" data-period="${k}">${l}</button>`).join("")}</div>
  <div class="card"><h3>Resumen</h3><table>
    <tr><td>Ventas brutas</td><td>${money(gross)}</td></tr>
    <tr><td>Descuentos</td><td>−${money(sum(sales,o=>Number(o.discount||0)))}</td></tr>
    <tr><td>Propinas</td><td>${money(sum(sales,o=>Number(o.tip||0)))}</td></tr>
    <tr><td>Extras</td><td>${money(sum(sales,o=>Number(o.extra_amount||0)))}</td></tr>
    <tr><td>Envíos a domicilio</td><td>${money(sum(sales,o=>Number(o.delivery_fee||0)))}</td></tr>
    <tr><td><strong>Ventas netas cobradas</strong></td><td><strong>${money(net)}</strong></td></tr>
    <tr><td>Periodo anterior</td><td>${money(prevNet)} ${prevNet?`(${net>=prevNet?"▲":"▼"} ${Math.abs(Math.round((net-prevNet)/prevNet*100))}%)`:""}</td></tr>
    <tr><td>Comandas</td><td>${sales.length}</td></tr>
    <tr><td>Ticket promedio</td><td>${sales.length?money(net/sales.length):money(0)}</td></tr>
    <tr><td>Canceladas (periodo)</td><td>${S.orders.filter(o=>o.status==="cancelada"&&new Date(o.created_at)>=a&&new Date(o.created_at)<=b).length}</td></tr>
    <tr><td>Gastos e insumos</td><td>−${money(expTotal)}</td></tr>
    <tr><td><strong>Neto tras gastos</strong></td><td><strong>${money(net-expTotal)}</strong></td></tr>
    <tr><td>Consumo del equipo (sin cobro)</td><td>${staff.length} comandas · ref. ${money(sum(staff,o=>Number(o.reference_total)))}</td></tr>
  </table></div>
  <div class="grid2">
    <div class="card"><h3>Por método de pago</h3><table>${table(byMethod)}</table></div>
    <div class="card"><h3>Por categoría</h3><table>${table(byCat)}</table></div>
    <div class="card"><h3>Por usuario que cobró</h3><table>${table(byUser)}</table></div>
    <div class="card"><h3>Horas pico</h3><table>${table(Object.fromEntries(Object.entries(byHour).map(([h,v])=>[h+":00",v])))}</table></div>
  </div>
  <div class="card"><h3>Más vendidos</h3>
  ${top.map(([name,v])=>`<div class="row between"><span>${esc(name)}</span><span>${v.qty} · ${money(v.amount)}</span></div>
    <div class="bar"><i style="width:${Math.round(v.qty/maxQty*100)}%"></i></div>`).join("")||'<p class="muted">Sin ventas en el periodo.</p>'}</div>
  <div class="card"><h3>🛵 Propinas del repartidor por repartidor</h3><table>${table(riderTips)}</table>
  <p class="muted">Total de propinas de reparto en el periodo: ${money(Object.values(riderTips).reduce((a,v)=>a+v,0))}. No suman a ventas: son del repartidor.</p></div>
  <div class="card"><h3>Consumo del equipo por trabajador</h3><table>${table(staffBy)}</table></div>
  <div class="card"><h3>Gastos del periodo</h3>
  ${expenses.map(e=>`<div class="row between"><span>${esc(e.concept)} <small class="muted">${dt(e.created_at)}</small></span>
    <span>${money(e.amount)} ${isAdmin()?`<button class="btn ghost" data-del-exp="${e.id}">✕</button>`:""}</span></div>`).join("")||'<p class="muted">Sin gastos.</p>'}
  <div class="grid2"><div><label>Concepto</label><input id="expConcept"></div>
  <div><label>Monto ($)</label><input id="expAmount" type="number" step="0.01" min="0"></div></div>
  <button class="btn primary block" id="expSave">Registrar gasto</button></div>
  <div class="card no-print"><h3>Cierre del día (corte Z) y exportación</h3>
    <label>Fondo de caja ($)</label><input id="zFund" type="number" step="0.01" value="${cashOpeningToday()?.opening_amount??0}">
    ${cashOpeningToday()?`<p class="muted">Caja abierta hoy con ${money(cashOpeningToday().opening_amount)} por ${esc(cashOpeningToday().opened_by_name||"")} · ${dt(cashOpeningToday().opened_at)}</p>`:""}
    <label>Efectivo contado ($)</label><input id="zCounted" type="number" step="0.01" value="0">
    <div id="zOut" class="muted"></div>
    <button class="btn block" id="zCalc">Calcular corte Z</button>
    <button class="btn block" id="zPrint">Imprimir / guardar PDF</button>
    <button class="btn block" id="csvSales">Exportar ventas CSV</button>
    <button class="btn block" id="csvItems">Exportar artículos CSV</button>
    <button class="btn block" id="csvExpenses">Exportar gastos e insumos CSV</button>
  </div>`;
  document.querySelectorAll("[data-period]").forEach(b=>b.onclick=()=>{finPeriod=b.dataset.period;render();});
  document.querySelectorAll("[data-del-exp]").forEach(b=>b.onclick=()=>act("expense_delete",{id:b.dataset.delExp}));
  $("#expSave").onclick=()=>act("expense_create",{concept:$("#expConcept").value.trim(),amount:Number($("#expAmount").value||0)});
  const zcalc=()=>{
    const cash=byMethod.efectivo||0, fund=Number($("#zFund").value||0), counted=Number($("#zCounted").value||0);
    const expected=fund+cash-expTotal, diff=counted-expected;
    $("#zOut").innerHTML=`Fondo ${money(fund)} + efectivo ${money(cash)} − gastos ${money(expTotal)}
      = esperado <strong>${money(expected)}</strong>. Contado ${money(counted)}.
      Diferencia: <strong>${money(diff)}</strong> ${diff===0?"✓ cuadra":diff>0?"(sobra)":"(falta)"}<br>
      Tarjeta ${money(byMethod.tarjeta||0)} · Transferencia ${money(byMethod.transferencia||0)} · Total neto ${money(net)}`;
    return diff;
  };
  $("#zCalc").onclick=zcalc;
  $("#zPrint").onclick=()=>{zcalc();window.print();};
  const csv=(name,rows)=>{
    const txt=rows.map(r=>r.map(c=>`"${String(c??"").replace(/"/g,'""')}"`).join(",")).join("\n");
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+txt],{type:"text/csv"}));a.download=name;a.click();
  };
  $("#csvSales").onclick=()=>csv("ventas-crepinenas.csv",[["folio","fecha","cliente","mesa","tipo_pedido","nombre_domicilio","telefono_domicilio","direccion_domicilio","referencias_domicilio","enlace_maps_domicilio","latitud_domicilio","longitud_domicilio","punto_exacto_confirmado","pago_reparto","paga_con","entregado_por","entregado_en","distancia_envio_m","envio","envio_incluido_cuenta_dividida","total","referencia","descuento","propina","extra","consumo_equipo","cobro"],
    ...paid.map(o=>[o.folio,o.paid_at||o.created_at,o.customer,o.table_label,orderTypeLabel(orderTypeOf(o)),o.delivery_name||"",o.delivery_phone||"",o.delivery_address||"",o.delivery_references||"",o.delivery_maps_url||"",o.delivery_lat??"",o.delivery_lng??"",o.delivery_location_confirmed?"sí":"no",o.delivery_payment_method||"",o.delivery_cash_tendered??"",o.delivery_delivered_by_name||"",o.delivery_delivered_at||"",o.delivery_distance_m??"",o.delivery_fee??"",o.delivery_fee_waived?"sí":"no",o.total,o.reference_total,o.discount,o.tip,o.extra_amount,o.is_staff_consumption?"sí":"no",(o.payments||[]).map(p=>paymentLabel(p)+" "+p.amount).join(" + ")])]);
  $("#csvItems").onclick=()=>csv("articulos-crepinenas.csv",[["producto","cantidad","importe"],...Object.entries(byProd).map(([k,v])=>[k,v.qty,v.amount])]);
  $("#csvExpenses").onclick=()=>csv("gastos-crepinenas.csv",[["fecha","concepto","categoría","monto"],...expenses.map(e=>[e.created_at,e.concept,e.category,e.amount])]);
}

/* Gerencia: solo corte del día, sin finanzas completas ni exportación */
function viewCorteDia(){
  const a=new Date(); a.setHours(0,0,0,0); const b=new Date(); b.setHours(23,59,59);
  const paid=S.orders.filter(o=>!o.is_test&&o.status==="pagada"&&!o.is_staff_consumption
    &&new Date(o.paid_at||o.created_at)>=a&&new Date(o.paid_at||o.created_at)<=b);
  const byMethod={}; let net=0;
  for(const o of paid)net+=Number(o.total);
  for(const o of S.orders.filter(o=>!o.is_test&&!o.is_staff_consumption))
    for(const pay of o.payments||[])if(new Date(pay.created_at||o.paid_at||o.created_at)>=a&&new Date(pay.created_at||o.paid_at||o.created_at)<=b)
      byMethod[pay.method]=(byMethod[pay.method]||0)+Number(pay.amount);
  const expTotal=(S.expenses||[]).filter(e=>!e.is_test).reduce((x,e)=>x+Number(e.amount),0);
  $("#app").innerHTML=`<h2>Corte del día</h2>
  <div class="card"><table>
    <tr><td>Comandas cobradas hoy</td><td>${paid.length}</td></tr>
    <tr><td>Efectivo</td><td>${money(byMethod.efectivo||0)}</td></tr>
    <tr><td>Tarjeta</td><td>${money(byMethod.tarjeta||0)}</td></tr>
    <tr><td>Transferencia</td><td>${money(byMethod.transferencia||0)}</td></tr>
    <tr><td><strong>Total neto cobrado</strong></td><td><strong>${money(net)}</strong></td></tr>
    <tr><td>Envíos a domicilio de hoy (incluidos en el total)</td><td>${money(paid.reduce((a,o)=>a+Number(o.delivery_fee||0),0))}</td></tr>
    <tr><td>Gastos de hoy</td><td>−${money(expTotal)}</td></tr>
  </table>
  <label>Fondo de caja ($)</label><input id="zFund" type="number" step="0.01" value="${cashOpeningToday()?.opening_amount??0}">
  ${cashOpeningToday()?`<p class="muted">Caja abierta hoy con ${money(cashOpeningToday().opening_amount)} por ${esc(cashOpeningToday().opened_by_name||"")} · ${dt(cashOpeningToday().opened_at)}</p>`:""}
  <label>Efectivo contado ($)</label><input id="zCounted" type="number" step="0.01" value="0">
  <div id="zOut" class="muted"></div>
  <button class="btn block" id="zCalc">Calcular corte</button>
  <button class="btn block" id="zPrint">Imprimir / guardar PDF</button>
  <p class="muted">Gerencia solo ve el corte del día y el historial de pedidos; las finanzas completas son del administrador.</p></div>
  <div class="card"><h3>Gasto de hoy</h3>
  ${(S.expenses||[]).map(e=>`<div class="row between"><span>${esc(e.concept)} <small class="muted">${dt(e.created_at)}</small></span><span>${money(e.amount)}</span></div>`).join("")||'<p class="muted">Sin gastos hoy.</p>'}
  <div class="grid2"><div><label>Concepto</label><input id="expConcept"></div>
  <div><label>Monto ($)</label><input id="expAmount" type="number" step="0.01" min="0"></div></div>
  <button class="btn primary block" id="expSave">Registrar gasto</button></div>`;
  const zcalc=()=>{ const cash=byMethod.efectivo||0, fund=Number($("#zFund").value||0), counted=Number($("#zCounted").value||0);
    const expected=fund+cash-expTotal, diff=counted-expected;
    $("#zOut").innerHTML=`Fondo ${money(fund)} + efectivo ${money(cash)} − gastos ${money(expTotal)}
      = esperado <strong>${money(expected)}</strong>. Contado ${money(counted)}.
      Diferencia: <strong>${money(diff)}</strong> ${diff===0?"✓ cuadra":diff>0?"(sobra)":"(falta)"}`; };
  $("#zCalc").onclick=zcalc;
  $("#zPrint").onclick=()=>{zcalc();window.print();};
  $("#expSave").onclick=()=>act("expense_create",{concept:$("#expConcept").value.trim(),amount:Number($("#expAmount").value||0)});
}

/* ---------------- Usuarios ---------------- */
let usuariosSection="usuarios"; // usuarios | informe
let activityRows=null, activityLoading=false, activityError="";
let activityFilters={user_id:"",date:"",category:"",search:""};
async function loadActivityLog(){
  if(activityLoading||!isAdmin())return;
  activityLoading=true; activityError="";
  try{
    if(DEMO){
      const db=demoEnsure(Demo.load()||Demo.fresh());
      const cutoff=Date.now()-90*24*3600*1000;
      const q=activityFilters.search.trim().toLowerCase();
      activityRows=(db.activityLog||[])
        .filter(a=>new Date(a.created_at).getTime()>=cutoff)
        .filter(a=>!activityFilters.user_id||a.user_id===activityFilters.user_id)
        .filter(a=>!activityFilters.date||new Date(a.created_at).toLocaleDateString("en-CA")===activityFilters.date)
        .filter(a=>!activityFilters.category||a.category===activityFilters.category||a.event_type===activityFilters.category)
        .filter(a=>!q||[a.description,a.user_name,a.user_email,a.event_type].join(" ").toLowerCase().includes(q))
        .slice(0,500);
    }else{
      const r=await rpc("pos_activity_log",{p_token:token,
        p_user_id:activityFilters.user_id||null,
        p_date:activityFilters.date||"",p_category:activityFilters.category||"",
        p_search:activityFilters.search.trim(),p_limit:500});
      if(r&&r.ok===false)throw new Error(r.error||"No se pudo cargar el informe.");
      activityRows=r.rows||[];
    }
  }catch(e){ activityError=e.message; activityRows=activityRows||[]; }
  activityLoading=false;
  if(view==="usuarios"&&usuariosSection==="informe")render();
}
function activityDetailsText(d){
  if(!d||typeof d!=="object")return "";
  const skip=new Set(["folio","usuario_afectado"]);
  const parts=Object.entries(d).filter(([k,v])=>!skip.has(k)&&v!==null&&v!=="")
    .map(([k,v])=>`${k}: ${typeof v==="object"?JSON.stringify(v):v}`);
  return parts.join(" · ");
}
function viewInformeRegistros(){
  if(activityRows===null&&!activityLoading)setTimeout(loadActivityLog,0);
  const f=activityFilters;
  const rows=activityRows||[];
  return `<div class="card"><h3>📋 Informe de registros</h3>
    <p class="muted">Todo lo que pasa en la aplicación: entradas, intentos y PIN incorrecto,
    accesos fuera de horario, PIN/avatar, configuración, horarios y feriados, usuarios y permisos,
    modo prueba, comandas, cobros, propinas, entregas, gastos, almacén/agotados, mesas y caja.
    Se guarda <strong>90 días</strong> y lo anterior se borra solo. Nunca se guardan PINs ni secretos.</p>
    <div class="grid2">
      <div><label>Empleado</label><select id="actUser">
        <option value="">Todos los empleados</option>
        ${(S.users||[]).map(u=>`<option value="${u.id}" ${f.user_id===u.id?"selected":""}>${esc(u.name)} (${esc(roleLabel(u.role))})</option>`).join("")}
      </select></div>
      <div><label>Fecha</label><input id="actDate" type="date" value="${esc(f.date)}"></div>
      <div><label>Tipo de evento</label><select id="actCategory">
        ${ACTIVITY_CATEGORIES.map(([k,l])=>`<option value="${k}" ${f.category===k?"selected":""}>${l}</option>`).join("")}
      </select></div>
      <div><label>Buscar</label><input id="actSearch" value="${esc(f.search)}" placeholder="Nombre, pedido, cobro, PIN…"></div>
    </div>
    <div class="row">
      <button class="btn primary" id="actApply">Buscar</button>
      <button class="btn" id="actRefresh">↻ Actualizar</button>
      <button class="btn ghost" id="actClear">Limpiar filtros</button>
    </div>
    <p class="muted">${activityLoading?"Cargando registros…":
      activityError?`⚠️ ${esc(activityError)}`:
      `${rows.length} registro(s)${rows.length>=500?" (se muestran los 500 más recientes)":""}`}</p>
  </div>
  ${rows.map(a=>`<div class="card activity-row">
    <div class="row between"><strong>${esc(a.user_name||a.user_email||"Sin usuario")}</strong>
      <span><span class="tag">${esc(ACTIVITY_CATEGORY_LABELS[a.category]||a.category||"")}</span>${a.is_test?'<span class="tag test-tag">Prueba</span>':""}</span></div>
    <div>${esc(a.description||a.event_type||"")}</div>
    <div class="muted small">${dt(a.created_at)}${a.user_role?` · ${esc(roleLabel(a.user_role))}`:""}${a.user_email?` · ${esc(a.user_email)}`:""} · ${esc(a.event_type||"")}</div>
    ${activityDetailsText(a.details)?`<div class="muted small">${esc(activityDetailsText(a.details))}</div>`:""}
  </div>`).join("")||(activityLoading?"":'<div class="card"><p class="muted">Sin registros con esos filtros.</p></div>')}`;
}
function bindInformeRegistros(){
  const read=()=>{ activityFilters={user_id:$("#actUser")?.value||"",
    date:$("#actDate")?.value||"",category:$("#actCategory")?.value||"",
    search:$("#actSearch")?.value||""}; };
  const apply=()=>{ read(); activityRows=null; loadActivityLog(); render(); };
  const b=$("#actApply"); if(b)b.onclick=apply;
  const rf=$("#actRefresh"); if(rf)rf.onclick=apply;
  const cl=$("#actClear"); if(cl)cl.onclick=()=>{activityFilters={user_id:"",date:"",category:"",search:""};
    activityRows=null; loadActivityLog(); render();};
  const search=$("#actSearch");
  if(search)search.onkeydown=e=>{ if(e.key==="Enter")apply(); };
  for(const id of ["#actUser","#actDate","#actCategory"]){
    const el=$(id); if(el)el.onchange=apply;
  }
}
function viewUsuarios(){
  if(!isAdmin()){$("#app").innerHTML=`<div class="card"><h3>Usuarios</h3>
    <p>${esc(S.me.name)} · ${esc(S.me.email)} · ${esc(roleLabel(S.me.role))}</p>
    <p class="muted">Tu rol no modifica usuarios.</p></div>`;return;}
  const roleOptions=sel=>Object.entries(ROLE_LABELS)
    .filter(([r])=>r!=="super_administrador"||isSuper()||sel==="super_administrador")
    .map(([r,l])=>`<option value="${r}" ${sel===r?"selected":""} ${r==="super_administrador"&&!isSuper()?"disabled":""}>${l}</option>`).join("");
  const subnav=`<div class="row subnav" role="tablist" aria-label="Secciones de Usuarios">
    <button class="btn ${usuariosSection==="usuarios"?"primary":""}" id="secUsuarios">Usuarios</button>
    <button class="btn ${usuariosSection==="informe"?"primary":""}" id="secInforme">Informe de registros</button>
  </div>`;
  if(usuariosSection==="informe"){
    $("#app").innerHTML=`<h2>Usuarios</h2>${subnav}${viewInformeRegistros()}`;
    $("#secUsuarios").onclick=()=>{usuariosSection="usuarios";render();};
    $("#secInforme").onclick=()=>{usuariosSection="informe";render();};
    bindInformeRegistros();
    return;
  }
  $("#app").innerHTML=`<h2>Usuarios</h2>${subnav}
  ${(S.access_requests||[]).length?`<div class="card"><h3>⏰ Solicitudes de acceso fuera de horario</h3>
    ${(S.access_requests||[]).map(r=>`<div class="row between" style="flex-wrap:wrap;gap:8px">
      <span><strong>${esc(r.user_name||"")}</strong> · ${esc(roleLabel(r.user_role||"servicio"))}<br>
      <small class="muted">${esc(r.user_email||"")} · pidió entrar ${dt(r.requested_at)}</small></span>
      <span><button class="btn green" data-access-approve="${r.id}">Aprobar</button>
      <button class="btn danger" data-access-reject="${r.id}">Rechazar</button></span></div>`).join("")}
    <p class="muted">Al aprobar, la persona entra en su teléfono sin volver a teclear el PIN. La aprobación vale para un ingreso en las siguientes 12 horas.</p>
  </div>`:""}
  <div class="card"><h3>Invitar usuario (solo por correo)</h3>
    <div class="grid2"><div><label>Nombre</label><input id="uName"></div>
    <div><label>Correo</label><input id="uEmail" type="email"></div>
    <div><label>Rol</label><select id="uRole">${roleOptions("servicio")}</select></div>
    <label class="notif-check"><input type="checkbox" id="uDeliver"><span>🛵 Puede repartir a domicilio</span></label></div>
    <p class="muted">Súper administrador: todo, elimina administradores. Administrador: todo menos eliminar administradores ni súper administradores.
    Gerencia: pedidos, cobros, corte del día e historial. Servicio: Venta, Mesas, Comanda activa y Comandas terminadas; agrega productos o cierra solo sus comandas activas, sin cobrar. El permiso de reparto es por usuario: quien lo tiene ve la pestaña Reparto con dirección y ruta en Google Maps.</p>
    <button class="btn green block" id="uInvite">Invitar</button>
    <p class="muted">La persona crea su PIN de 4 a 6 dígitos con ese correo en su teléfono y tú apruebas su primer acceso aquí.
    Confirmación preparada para enviar desde ${esc(S.settings.email)}.</p></div>
  ${S.users.map(u=>`<div class="card">
    <div class="row between"><strong>${esc(u.name)}</strong><span><span class="tag">${esc(roleLabel(u.role))}</span>${u.can_deliver?'<span class="tag delivery-tag">🛵 Reparto</span>':""}</span></div>
    <div class="muted">${esc(u.email||"")} · ${u.active?"Activo":"Desactivado"} · ${u.has_pin?"Con PIN":"Sin PIN aún"}
    ${u.device_id?` · Dispositivo ${u.device_approved?"aprobado ✓":"<strong>pendiente de aprobación</strong>"}`:" · Sin dispositivo"}</div>
    <div class="grid2" style="margin-top:8px">
      <div><label>Nombre</label><input id="name-${u.id}" value="${esc(u.name)}"></div>
      <div><label>Correo</label><input id="email-${u.id}" value="${esc(u.email||"")}"></div>
      <div><label>Rol</label><select id="role-${u.id}">${roleOptions(u.role)}</select></div>
      <div><label>Estado</label><select id="active-${u.id}">
        <option value="true" ${u.active?"selected":""}>Activo</option>
        <option value="false" ${!u.active?"selected":""}>Desactivado</option></select></div>
      <label class="notif-check"><input type="checkbox" id="deliver-${u.id}" ${u.can_deliver?"checked":""}>
        <span>🛵 Puede repartir a domicilio</span></label>
    </div>
    ${(!isSuper()&&["super_administrador","administrador"].includes(u.role)&&u.id!==S.me.id)
      ?'<p class="muted">Solo el súper administrador modifica o elimina administradores.</p>':""}
    <div class="row">
      ${(!isSuper()&&["super_administrador","administrador"].includes(u.role)&&u.id!==S.me.id)?"":`
      <button class="btn primary" data-save-user="${u.id}">Guardar</button>
      ${u.device_id&&!u.device_approved?`<button class="btn green" data-approve="${u.id}">Aprobar primer acceso</button>`:""}
      ${u.device_id&&u.id!==S.me.id?`<button class="btn" data-release="${u.id}">Liberar dispositivo</button>`:""}
      ${u.id!==S.me.id?`<button class="btn" data-reset="${u.id}">Restablecer PIN</button>`:""}
      ${u.id!==S.me.id?`<button class="btn danger" data-delete-user="${u.id}">Eliminar</button>`:""}`}
    </div></div>`).join("")}`;
  document.querySelectorAll("[data-access-approve]").forEach(b=>b.onclick=()=>act("access_request_decide",{request_id:b.dataset.accessApprove,approve:true}));
  document.querySelectorAll("[data-access-reject]").forEach(b=>b.onclick=()=>act("access_request_decide",{request_id:b.dataset.accessReject,approve:false}));
  $("#uInvite").onclick=()=>act("invite_user",{name:$("#uName").value.trim(),email:$("#uEmail").value.trim(),role:$("#uRole").value,can_deliver:$("#uDeliver").checked});
  document.querySelectorAll("[data-save-user]").forEach(b=>b.onclick=()=>{const id=b.dataset.saveUser;
    act("update_user",{user_id:id,name:$("#name-"+CSS.escape(id)).value,email:$("#email-"+CSS.escape(id)).value,
      role:$("#role-"+CSS.escape(id)).value,active:$("#active-"+CSS.escape(id)).value==="true",
      can_deliver:$("#deliver-"+CSS.escape(id)).checked});});
  document.querySelectorAll("[data-approve]").forEach(b=>b.onclick=()=>act("approve_device",{user_id:b.dataset.approve}));
  document.querySelectorAll("[data-release]").forEach(b=>b.onclick=()=>{if(confirm("¿Liberar su dispositivo? Podrá entrar desde otro teléfono con tu aprobación."))act("release_device",{user_id:b.dataset.release});});
  document.querySelectorAll("[data-reset]").forEach(b=>b.onclick=()=>{if(confirm("¿Restablecer su PIN? Creará uno nuevo."))act("reset_pin",{user_id:b.dataset.reset});});
  document.querySelectorAll("[data-delete-user]").forEach(b=>b.onclick=()=>{if(confirm("¿Eliminar este usuario?"))act("delete_user",{user_id:b.dataset.deleteUser});});
  $("#secUsuarios").onclick=()=>{usuariosSection="usuarios";render();};
  $("#secInforme").onclick=()=>{usuariosSection="informe";activityRows=null;render();};
}

/* ---------------- Menú por QR (solo ver, sin pedidos) ----------------
   El cliente escanea el código y solo consulta el menú. No puede
   generar pedidos: las comandas las levanta únicamente el personal
   de Servicio, Gerencia o Administración desde el punto de venta. */
async function renderPublicMenu(qrToken){
  document.body.dataset.view="publico";
  $("#topbar").classList.add("hidden"); $("#tabs").classList.add("hidden");
  $("#app").innerHTML='<div class="card auth"><img src="assets/logo.png" alt="Las Crepinenas"><p>Cargando menú…</p></div>';
  let menu;
  try{
    if(DEMO){
      const db=demoEnsure(Demo.load()||Demo.fresh());
      if(!db.settings.qr_enabled||qrToken!==db.settings.qr_token)
        throw new Error("Este código QR ya no está activo. Pide ayuda al personal.");
      menu={settings:db.settings,products:Demo.products(db)};
    }else{
      menu=await rpc("pos_public_menu",{p_qr_token:qrToken});
    }
  }catch(e){
    $("#app").innerHTML=`<div class="card auth"><img src="assets/logo.png" alt="Las Crepinenas">
      <h2>Las Crepinenas</h2><p>${esc(e.message)}</p>
      <p class="muted">WhatsApp +52 55 7834 4918</p></div>`;
    return;
  }
  const settings=menu.settings||{};
  updateFooterHours(settings);
  const products=menu.products||[];
  const cats=[...new Set(products.map(p=>p.category))];
  $("#app").innerHTML=`
    <div class="card public-head"><img src="assets/logo.png" alt="Las Crepinenas">
      <h2>${esc(settings.business_name||"Las Crepinenas")}</h2>
      <p class="muted">Menú · El dulce sabor a tu paladar</p>
      <p><strong>Este código es solo para ver el menú.</strong><br>
      <span class="muted">Para pedir, llama a nuestro personal de servicio y con gusto te atendemos.</span></p></div>
    <section class="catalog" aria-label="Menú">
    ${cats.map(cat=>`<div class="cat"><button type="button"><span>${esc(cat)}</span></button>
      ${products.filter(p=>p.category===cat).map(p=>{const agotado=p.available===false;return `<div class="prod ${agotado?"sold-out":""}">
        <span><strong>${esc(p.name)}</strong>
        ${p.description?`<br><small class="muted">${esc(p.description)}</small>`:""}
        <br>${agotado?'<span class="tag soldout">AGOTADO</span>':`<span class="price">${money(p.price)}</span>`}</span></div>`;}).join("")}
      </div>`).join("")}
    </section>
    <div class="card">
      <p><strong>¿Ya elegiste?</strong> Pide con nuestro personal de servicio.</p>
      <p class="muted">Calamus Mz-20 Lt-2 Casa 2, CP 56535, Las Palmas III Sección<br>
      ${hoursLines(settings).map(l=>esc(l)).join("<br>")}<br>
      WhatsApp +52 55 7834 4918</p>
    </div>`;
  window.scrollTo(0,0);
}
function qrMenuUrl(){
  const base=location.origin+location.pathname;
  const token=(S.settings&&S.settings.qr_token)||"";
  return `${base}?menu=${encodeURIComponent(token)}`;
}
function qrCardHtml(){
  const enabled=S.settings.qr_enabled!==false;
  return `<div class="card" id="qrCard"><h3>📱 Menú por QR</h3>
    <p class="muted">El cliente escanea el código y <strong>solo ve el menú</strong>:
    no puede generar pedidos. Las comandas las levanta únicamente el
    personal de Servicio, Gerencia o Administración.</p>
    <label class="notif-check"><input type="checkbox" id="qrEnabled" ${enabled?"checked":""}>
      <span>Menú por QR activado</span></label>
    <div class="qr-print-area" id="qrPrintArea"></div>
    <div class="row">
      <button class="btn primary" id="qrCopy">Copiar enlace</button>
      <button class="btn" id="qrPrint">Imprimir QR</button>
      <button class="btn danger" id="qrRegen">Generar enlace nuevo</button>
    </div>
    <p class="muted">Si generas un enlace nuevo, los QR impresos anteriores dejan de funcionar.</p>
  </div>`;
}
function bindQrCard(){
  const area=$("#qrPrintArea"); if(!area)return;
  const url=qrMenuUrl();
  let svg="";
  try{ svg=qrSvg(url,260); }catch(e){ svg=`<p class="muted">${esc(e.message)}</p>`; }
  area.innerHTML=`<div class="qr-box">${svg}
    <strong>Menú Las Crepinenas</strong>
    <span>Escanea para ver el menú</span>
    <small class="qr-url">${esc(url)}</small></div>`;
  $("#qrEnabled").onchange=e=>act("settings_update",{qr_enabled:e.target.checked});
  $("#qrCopy").onclick=async()=>{
    try{ await navigator.clipboard.writeText(url); toast("Enlace copiado."); }
    catch(e){ toast(url); } };
  $("#qrPrint").onclick=()=>{
    const w=window.open("","_blank");
    if(!w){toast("Permite ventanas emergentes para imprimir el QR.");return;}
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8">
      <title>Menú QR Las Crepinenas</title><style>body{font-family:system-ui;text-align:center;padding:24px}
      .qr-box{display:grid;justify-items:center;gap:8px}small{word-break:break-all}</style></head>
      <body><h1>Las Crepinenas</h1>${area.innerHTML}
      <p>Escanea para ver el menú. Para pedir, llama a nuestro personal de servicio.</p>
      <script>onload=()=>print()<\/script></body></html>`);
    w.document.close(); };
  $("#qrRegen").onclick=()=>{
    if(!confirm("¿Generar un enlace QR nuevo? Los QR impresos anteriores dejarán de funcionar."))return;
    const token=[...crypto.getRandomValues(new Uint8Array(9))]
      .map(b=>b.toString(16).padStart(2,"0")).join("");
    act("settings_update",{qr_token:token,qr_enabled:true}); };
}


/* ---------------- Terminal Mercado Pago Point (Configuración) ---------------- */
function mpWebhookUrl(){
  return DEMO?"https://TU-PROYECTO.supabase.co/functions/v1/mercado-pago-point"
    :CFG.SUPABASE_URL.replace(/\/$/,"")+"/functions/v1/mercado-pago-point";
}
function mpTerminalCardHtml(){
  const enabled=!!S.settings.mp_point_enabled;
  const terminalId=S.settings.mp_terminal_id||"";
  return `<div class="card" id="mpTerminalCard"><h3>💳 Terminal Mercado Pago Point</h3>
    <p class="muted">Terminal del negocio: <strong>Point Smart 2 amarilla con pantalla</strong>,
    compatible en <strong>modo PDV</strong>. En Cobrar, el botón
    <strong>“Cobrar con terminal”</strong> manda el saldo exacto a la terminal y la comanda
    se marca pagada solo cuando Mercado Pago confirma el pago.</p>
    <label class="notif-check"><input type="checkbox" id="mpEnabled" ${enabled?"checked":""}>
      <span>Terminal activada</span></label>
    <label>ID de la terminal (terminal_id)</label>
    <input id="mpTerminalId" value="${esc(terminalId)}" placeholder="NEWLAND_N950__SBX0000001" autocomplete="off">
    <p class="muted">Formato <code>TIPO__SERIE</code>. No es secreto. El
    <strong>Access Token</strong> y el secreto de webhooks nunca van aquí ni en GitHub:
    se guardan como secretos de Supabase (<code>MP_ACCESS_TOKEN</code> y
    <code>MP_WEBHOOK_SECRET</code>), ver README.</p>
    <div class="row">
      <button class="btn primary" id="mpSave">Guardar terminal</button>
      <button class="btn" id="mpFind" ${DEMO?"disabled":""}>Buscar terminales de mi cuenta</button>
    </div>
    <div id="mpTerminals"></div>
    <p class="muted">Webhook para Mercado Pago → Tus integraciones → Webhooks,
    evento <strong>Order (Mercado Pago)</strong>:</p>
    <p><code class="qr-url">${esc(mpWebhookUrl())}</code></p>
    <button class="btn ghost" id="mpCopyWebhook">Copiar URL del webhook</button>
    ${DEMO?'<p class="muted">Modo demo: el cobro con terminal se simula en pantalla, sin token real.</p>':""}
  </div>`;
}
function bindMpTerminalCard(){
  const save=$("#mpSave"); if(!save)return;
  save.onclick=()=>{
    const enabled=$("#mpEnabled").checked;
    const terminalId=$("#mpTerminalId").value.trim();
    if(enabled&&!/^[A-Za-z0-9_-]+__[A-Za-z0-9_-]+$/.test(terminalId)){
      toast("Escribe el ID de la terminal con formato TIPO__SERIE o búscalo en tu cuenta.");
      $("#mpTerminalId").focus(); return;
    }
    act("settings_update",{mp_point_enabled:enabled,mp_terminal_id:terminalId});
  };
  const copy=$("#mpCopyWebhook");
  if(copy)copy.onclick=async()=>{
    try{ await navigator.clipboard.writeText(mpWebhookUrl()); toast("URL del webhook copiada."); }
    catch(e){ toast(mpWebhookUrl()); } };
  const find=$("#mpFind");
  if(find)find.onclick=async()=>{
    find.disabled=true; find.textContent="Buscando terminales…";
    try{
      const r=await mpFunction("terminals",{});
      const list=r.terminals||[];
      $("#mpTerminals").innerHTML=list.length?list.map(t=>`<div class="row between">
        <span><strong>${esc(t.id)}</strong>${t.name?" · "+esc(t.name):""}<br>
        <small class="muted">Modo: ${esc(t.operating_mode||"sin dato")}${t.operating_mode&&t.operating_mode!=="PDV"?" · debe estar en PDV para recibir cobros":""}</small></span>
        <button class="btn ghost" data-mp-terminal="${esc(t.id)}">Usar esta</button></div>`).join("")
        :'<p class="muted">No se encontraron terminales en la cuenta. Revisa que la Point Smart 2 esté vinculada a la misma cuenta de Mercado Pago del Access Token.</p>';
      document.querySelectorAll("[data-mp-terminal]").forEach(b=>b.onclick=()=>{
        $("#mpTerminalId").value=b.dataset.mpTerminal; $("#mpEnabled").checked=true;
        toast("Terminal elegida. Toca Guardar terminal."); });
    }catch(e){ toast(e.message); }
    finally{ find.disabled=false; find.textContent="Buscar terminales de mi cuenta"; }
  };
}
/* ---------------- Configuración ---------------- */
function viewConfig(){
  if(!isAdmin()){$("#app").innerHTML='<div class="card">Tu rol no accede a configuración.</div>';return;}
  $("#app").innerHTML=`<h2>Configuración</h2>
  <div class="card"><img src="assets/logo.png" style="width:120px;border-radius:50%">
    <div class="grid2">
    <div><label>Negocio</label><input id="cfgName" value="${esc(S.settings.business_name)}" ${isAdmin()?"":"disabled"}></div>
    <div><label>Correo del negocio</label><input id="cfgEmail" value="${esc(S.settings.email)}" ${isAdmin()?"":"disabled"}></div>
    <div><label>WhatsApp</label><input id="cfgWhats" value="${esc(S.settings.whatsapp)}" ${isAdmin()?"":"disabled"}></div>
    <div><label>Tiempo base de preparación (min)</label><input id="cfgPrep" type="number" min="1" value="${S.settings.prep_minutes}" ${isAdmin()?"":"disabled"}></div>
    <div><label>Número de mesas</label><input id="cfgTables" type="number" min="0" max="100" value="${S.settings.table_count??8}"></div></div>
    ${isAdmin()?'<button class="btn primary block" id="cfgSave">Guardar configuración</button>':""}
    <p class="muted">Las confirmaciones de pedido y de usuario creado saldrán de ${esc(S.settings.email)} cuando se conecte el envío por correo (ver README). WhatsApp del negocio: ${esc(S.settings.whatsapp)}.</p>
    <p class="muted">${DEMO?"Modo demo local: los datos viven solo en este navegador. Pega tu Supabase en config.js para sincronizar teléfonos.":"Conectado a Supabase. Los teléfonos se sincronizan solos cada pocos segundos."}</p>
  </div>
  <div class="card" id="hoursCard"><h3>🕐 Horarios de operación</h3>
    <p class="muted">Solo administradores. Al guardar, el ticket, el pie de página y el menú por QR
    muestran estos horarios. Fuera de horario, quien no sea administrador ni súper administrador
    necesita autorización de un administrador para entrar.</p>
    ${HOUR_DAYS.map(([key,label])=>{const d=normalizeHours(S.settings.hours)[key];return `
    <div class="row between" style="flex-wrap:wrap;gap:8px">
      <label class="notif-check" style="min-width:170px"><input type="checkbox" id="hour-open-${key}" ${d.open?"checked":""}>
        <span><strong>${label}</strong> · abierto</span></label>
      <span><label>Abre <input type="time" id="hour-from-${key}" value="${d.from}"></label>
      <label>Cierra <input type="time" id="hour-to-${key}" value="${d.to}"></label></span>
    </div>`;}).join("")}
    <button class="btn primary block" id="hoursSave">Guardar horarios</button>
  </div>
  <div class="card" id="holidaysCard"><h3>🎄 Horarios feriados / festivos</h3>
    <p class="muted">Fechas especiales con horario distinto o cerrado todo el día.
    Esos días mandan sobre el horario semanal, se reflejan en ticket y pie, y cuentan
    para la autorización de acceso fuera de horario.</p>
    <div id="holidayRows">
    ${normalizeHolidays(S.settings.holidays).map((h,i)=>`
    <div class="row between holiday-row" style="flex-wrap:wrap;gap:8px" data-holiday-row="${i}">
      <span><input type="date" class="hol-date" value="${h.date}">
      <input class="hol-name" placeholder="Nombre (ej. Navidad)" value="${esc(h.name)}"></span>
      <label class="notif-check"><input type="checkbox" class="hol-open" ${h.open?"checked":""}><span>Abierto</span></label>
      <span><label>Abre <input type="time" class="hol-from" value="${h.from}"></label>
      <label>Cierra <input type="time" class="hol-to" value="${h.to}"></label></span>
      <button class="btn danger" data-holiday-del="${i}">Quitar</button>
    </div>`).join("")||'<p class="muted">Sin feriados capturados.</p>'}
    </div>
    <div class="row between" style="flex-wrap:wrap;gap:8px">
      <span><input type="date" id="holNewDate">
      <input id="holNewName" placeholder="Nombre (ej. Navidad)"></span>
      <label class="notif-check"><input type="checkbox" id="holNewOpen"><span>Abierto</span></label>
      <span><label>Abre <input type="time" id="holNewFrom" value="18:00"></label>
      <label>Cierra <input type="time" id="holNewTo" value="22:30"></label></span>
      <button class="btn" id="holidayAdd">+ Agregar feriado</button>
    </div>
    <button class="btn primary block" id="holidaysSave">Guardar feriados</button>
  </div>
  ${isSuper()?`<div class="card" id="testModeCard"><h3>🧪 Modo prueba</h3>
    <p class="muted">Solo súper administrador. Selecciona la casilla y guarda para probar el sistema:
    todo lo que se haga es de prueba y <strong>no suma a finanzas</strong>. Al quitar la selección y guardar,
    se borra lo de prueba, almacén/agotados/mesas vuelven a como estaban y el sistema registra normal otra vez.</p>
    <label class="notif-check"><input type="checkbox" id="testModeCheck" ${testModeOn()?"checked":""}>
      <span><strong>Modo prueba</strong>${testModeOn()?" · activado ahora":""}</span></label>
    <button class="btn ${testModeOn()?"danger":"primary"} block" id="testModeSave">Guardar</button>
  </div>`:""}
  ${qrCardHtml()}
  ${mpTerminalCardHtml()}
  ${btPrinterCardHtml()}
  ${notifCardHtml()}
  ${isAdmin()?`<div class="card"><h3>Menú y precios</h3>
    ${S.products.map(p=>{const agotado=!productAvailable(p);return `<div class="row between ${agotado?"sold-out":""}"><span>${esc(p.category)} · ${esc(p.name)}${agotado?'<span class="tag soldout">AGOTADO</span>':""}</span>
      <span><input type="number" step="0.01" min="0" value="${p.price}" style="width:100px;display:inline" id="price-${p.sort}">
      <button class="btn ghost" data-price="${esc(p.name)}" data-sort="${p.sort}">Guardar</button>
      <button class="btn ${agotado?"green":"danger"}" data-toggle-available="${esc(p.name)}" data-available="${agotado}">${agotado?"Disponible":"Agotado"}</button></span></div>`;}).join("")}
  </div>`:""}`;
  if(!isAdmin())return;
  const tmSave=$("#testModeSave");
  if(tmSave)tmSave.onclick=async()=>{
    const on=$("#testModeCheck").checked;
    if(!on&&testModeOn()&&!confirm("¿Desactivar el modo prueba? Se borra todo lo de prueba y el sistema vuelve a registrar normal."))return;
    tmSave.disabled=true;
    try{ await act("test_mode_set",{enabled:on}); render(); }
    catch(e){ tmSave.disabled=false; } };
  const hoursSave=$("#hoursSave");
  if(hoursSave)hoursSave.onclick=async()=>{
    const hours={};
    for(const [key] of HOUR_DAYS)hours[key]={open:$("#hour-open-"+key).checked,
      from:$("#hour-from-"+key).value,to:$("#hour-to-"+key).value};
    try{ validateHours(hours); }catch(e){ toast(e.message); return; }
    hoursSave.disabled=true;
    try{ await act("settings_update",{hours}); render(); }
    catch(e){ hoursSave.disabled=false; } };
  const readHolidays=()=>[...document.querySelectorAll("[data-holiday-row]")].map(row=>({
    date:row.querySelector(".hol-date").value,name:row.querySelector(".hol-name").value.trim(),
    open:row.querySelector(".hol-open").checked,from:row.querySelector(".hol-from").value,
    to:row.querySelector(".hol-to").value}));
  const holidaysSave=$("#holidaysSave");
  if(holidaysSave)holidaysSave.onclick=async()=>{
    let holidays; try{ holidays=validateHolidays(readHolidays()); }
    catch(e){ toast(e.message); return; }
    holidaysSave.disabled=true;
    try{ await act("settings_update",{holidays}); render(); }
    catch(e){ holidaysSave.disabled=false; } };
  const holidayAdd=$("#holidayAdd");
  if(holidayAdd)holidayAdd.onclick=async()=>{
    const date=$("#holNewDate").value;
    if(!date){toast("Elige la fecha del feriado.");return;}
    let holidays; try{ holidays=validateHolidays([...readHolidays(),
      {date,name:$("#holNewName").value.trim(),open:$("#holNewOpen").checked,
       from:$("#holNewFrom").value,to:$("#holNewTo").value}]); }
    catch(e){ toast(e.message); return; }
    holidayAdd.disabled=true;
    try{ await act("settings_update",{holidays}); render(); }
    catch(e){ holidayAdd.disabled=false; } };
  document.querySelectorAll("[data-holiday-del]").forEach(b=>b.onclick=async()=>{
    const holidays=readHolidays().filter((_,i)=>i!==Number(b.dataset.holidayDel));
    await act("settings_update",{holidays}); render(); });
  bindQrCard();
  bindMpTerminalCard();
  bindBtPrinterCard();
  bindNotifCard();
  $("#cfgSave").onclick=()=>act("settings_update",{business_name:$("#cfgName").value,email:$("#cfgEmail").value,
    whatsapp:$("#cfgWhats").value,prep_minutes:Number($("#cfgPrep").value||18),
    table_count:Math.max(0,Math.min(100,Number($("#cfgTables").value||0)))});
  document.querySelectorAll("[data-price]").forEach(b=>b.onclick=()=>
    act("product_update",{name:b.dataset.price,price:Number($("#price-"+b.dataset.sort).value||0)}));
  document.querySelectorAll("[data-toggle-available]").forEach(b=>b.onclick=()=>
    act("product_update",{name:b.dataset.toggleAvailable,available:b.dataset.available==="true"}));
}

init();
