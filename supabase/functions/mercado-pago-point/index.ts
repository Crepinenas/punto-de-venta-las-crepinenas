// Mercado Pago Point (Point Smart 2 amarilla con pantalla, modo PDV)
// para Las Crepinenas.
//
// La página de GitHub Pages NUNCA lleva el Access Token de Mercado
// Pago: ese secreto vive solo aquí, como secreto de Supabase
// (MP_ACCESS_TOKEN y MP_WEBHOOK_SECRET). Esta función:
//   1. action=create   -> valida la sesión del punto de venta, crea el
//      intento en la base (pos_mp_prepare, saldo exacto) y manda la
//      order a la terminal por la Orders API de Mercado Pago.
//   2. action=status   -> consulta la order en Mercado Pago y aplica
//      el estado real (respaldo si el webhook tarda).
//   3. action=cancel   -> cancela la order en la terminal.
//   4. action=terminals-> lista terminales de la cuenta (solo admin),
//      para copiar el terminal_id a Configuración.
//   5. Webhook de Mercado Pago (evento Order (Mercado Pago)): valida
//      la firma x-signature, consulta la order y solo con
//      status=processed marca la comanda como pagada (pos_mp_apply).
//
// Despliegue: ver README.md, sección "Terminal Mercado Pago Point".
// Esta función se publica con verify_jwt=false porque Mercado Pago no
// manda JWT de Supabase; la autenticidad se comprueba con la firma del
// webhook y, para el punto de venta, con su token de sesión (PIN).

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const MP_TOKEN = Deno.env.get("MP_ACCESS_TOKEN") || "";
const MP_WEBHOOK_SECRET = Deno.env.get("MP_WEBHOOK_SECRET") || "";
const MP_API = "https://api.mercadopago.com";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-pos-token, x-signature, x-request-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

async function rpc(name: string, args: Record<string, unknown>, service = false) {
  const key = service ? SERVICE_KEY : ANON_KEY;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    throw new Error(
      (data && (data.message || data.hint)) || `Error en ${name}`,
    );
  }
  return data;
}

async function mp(path: string, init: RequestInit = {}) {
  if (!MP_TOKEN) {
    throw new Error(
      "Falta configurar MP_ACCESS_TOKEN en los secretos de Supabase Edge Functions. La terminal aún no está conectada.",
    );
  }
  const r = await fetch(`${MP_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${MP_TOKEN}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const msg = data?.message || data?.error ||
      `Mercado Pago respondió ${r.status}`;
    const err = new Error(String(msg)) as Error & { status?: number };
    err.status = r.status;
    throw err;
  }
  return data;
}

function orderAmount(order: any): number | null {
  const raw = order?.transactions?.payments?.[0]?.amount ??
    order?.total_amount ?? order?.amount;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

async function applyMpOrder(order: any) {
  const payment = order?.transactions?.payments?.[0] || {};
  return await rpc("pos_mp_apply", {
    p_mp_order_id: String(order?.id || ""),
    p_external_reference: order?.external_reference || null,
    p_mp_status: String(order?.status || ""),
    p_mp_status_detail: String(order?.status_detail || payment?.status_detail || ""),
    p_amount: orderAmount(order),
    p_payment_id: payment?.id ? String(payment.id) : "",
  }, true);
}

async function fetchAndApply(mpOrderId: string) {
  const order = await mp(`/v1/orders/${encodeURIComponent(mpOrderId)}`);
  const applied = await applyMpOrder(order);
  return { order, applied };
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validWebhookSignature(req: Request, dataId: string) {
  if (!MP_WEBHOOK_SECRET) return false;
  const signature = req.headers.get("x-signature") || "";
  const requestId = req.headers.get("x-request-id") || "";
  const parts = Object.fromEntries(
    signature.split(",").map((part) => {
      const i = part.indexOf("=");
      return [part.slice(0, i).trim(), part.slice(i + 1).trim()];
    }),
  );
  if (!parts.ts || !parts.v1 || !dataId) return false;
  // Mercado Pago firma con el data.id alfanumérico en minúsculas
  // (las orders son ORD... en mayúsculas) y omite el segmento
  // request-id completo si el header no viene.
  const signedId = /^[A-Za-z0-9]+$/.test(dataId) ? dataId.toLowerCase() : dataId;
  const manifest = `id:${signedId};` +
    (requestId ? `request-id:${requestId};` : "") + `ts:${parts.ts};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(MP_WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(manifest),
  );
  const hex = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  return timingSafeEqual(hex, parts.v1.toLowerCase());
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const url = new URL(req.url);
  const body = await req.json().catch(() => ({} as any));

  // --- Webhook de Mercado Pago (sin token del punto de venta) ---
  const isWebhook = req.headers.has("x-signature") ||
    body?.type === "order" || String(body?.action || "").startsWith("order.");
  if (isWebhook && !body?.action_pos) {
    const dataId = url.searchParams.get("data.id") ||
      String(body?.data?.id || body?.id || "");
    if (!MP_WEBHOOK_SECRET) {
      return json({ error: "Webhook sin secreto configurado" }, 503);
    }
    if (!(await validWebhookSignature(req, dataId))) {
      return json({ error: "Firma no válida" }, 401);
    }
    try {
      // El aviso es solo la señal: el estado real se consulta en la API.
      const { applied } = await fetchAndApply(dataId);
      return json({ ok: true, applied });
    } catch (e) {
      // 500 para que Mercado Pago reintente la notificación.
      return json({ error: String((e as Error)?.message || e) }, 500);
    }
  }

  // --- Acciones del punto de venta (sesión con PIN) ---
  const posToken = req.headers.get("x-pos-token") || body?.pos_token || "";
  const action = body?.action_pos || body?.action || "";
  try {
    if (!posToken) throw new Error("Inicia sesión en el punto de venta.");

    if (action === "create") {
      const prepared = await rpc("pos_mp_prepare", {
        p_token: posToken,
        p_order_id: body.order_id,
      });
      if (prepared.already_waiting && prepared.mp_order_id) {
        const { applied } = await fetchAndApply(prepared.mp_order_id);
        return json({ ok: true, ...prepared, ...applied, waiting: true });
      }
      if (prepared.already_waiting) {
        return json({ ok: true, ...prepared, waiting: true });
      }
      let order: any;
      try {
        order = await mp("/v1/orders", {
          method: "POST",
          headers: { "X-Idempotency-Key": String(prepared.attempt_id) },
          body: JSON.stringify({
            type: "point",
            external_reference: prepared.external_reference,
            expiration_time: "PT5M",
            description: `Las Crepinenas folio ${prepared.folio}`,
            transactions: {
              payments: [{ amount: Number(prepared.amount).toFixed(2) }],
            },
            config: { point: { terminal_id: prepared.terminal_id } },
          }),
        });
      } catch (e) {
        await rpc("pos_mp_attach", {
          p_attempt_id: prepared.attempt_id,
          p_mp_order_id: "",
          p_mp_status: "failed",
          p_mp_status_detail: "",
          p_error: String((e as Error)?.message || e),
        }, true).catch(() => {});
        throw e;
      }
      await rpc("pos_mp_attach", {
        p_attempt_id: prepared.attempt_id,
        p_mp_order_id: String(order.id || ""),
        p_mp_status: String(order.status || "created"),
        p_mp_status_detail: String(order.status_detail || ""),
        p_error: "",
      }, true);
      // Si ya se procesó (pago muy rápido), se aplica de una vez.
      if (order.status === "processed") {
        const applied = await applyMpOrder(order);
        return json({ ok: true, ...prepared, ...applied, waiting: false });
      }
      return json({
        ok: true,
        ...prepared,
        mp_order_id: order.id,
        status: order.status === "at_terminal" ? "en_terminal" : "creada",
        waiting: true,
        message: "Monto enviado a la terminal. Pide al cliente que pague en la Point Smart 2.",
      });
    }

    if (action === "status" || action === "cancel") {
      const attempt = await rpc("pos_mp_attempt", {
        p_token: posToken,
        p_attempt_id: body.attempt_id,
      });
      if (!attempt.mp_order_id) {
        return json({ ok: true, ...attempt, waiting: attempt.status === "preparando" });
      }
      if (action === "cancel") {
        const current = await mp(`/v1/orders/${encodeURIComponent(attempt.mp_order_id)}`);
        if (current.status !== "processed") {
          await mp(`/v1/orders/${encodeURIComponent(attempt.mp_order_id)}/cancel`, {
            method: "POST",
            headers: { "X-Idempotency-Key": crypto.randomUUID() },
            body: JSON.stringify({}),
          }).catch(async (e) => {
            // Si ya no se puede cancelar, manda el estado real.
            const again = await mp(`/v1/orders/${encodeURIComponent(attempt.mp_order_id)}`);
            if (again.status === "processed") return;
            throw e;
          });
        }
      }
      const { applied } = await fetchAndApply(attempt.mp_order_id);
      return json({
        ok: true,
        attempt_id: attempt.id,
        order_id: attempt.order_id,
        folio: attempt.folio,
        amount: attempt.amount,
        ...applied,
        waiting: ["creada", "en_terminal", "preparando"].includes(applied.status),
      });
    }

    if (action === "terminals") {
      const isAdmin = await rpc("pos_mp_is_admin", { p_token: posToken });
      if (!isAdmin) throw new Error("Solo el administrador ve las terminales.");
      const data = await mp("/terminals/v1/list?limit=50&offset=0");
      const list = (data?.data || data?.terminals || data?.results || [])
        .map((t: any) => ({
          id: t.id || t.terminal_id || "",
          operating_mode: t.operating_mode || "",
          name: t.name || t.model || "",
          store_id: t.store_id || "",
          pos_id: t.pos_id || "",
        }))
        .filter((t: any) => t.id);
      return json({ ok: true, terminals: list });
    }

    return json({ error: "Acción no reconocida" }, 400);
  } catch (e) {
    const status = (e as any)?.status;
    return json(
      { error: String((e as Error)?.message || e) },
      status && status >= 400 && status < 600 ? status : 400,
    );
  }
});
