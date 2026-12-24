// Lector SOLO REGISTRA. No hace clic, no acepta, no mueve pedidos.
// Lee el texto visible del pedido abierto y lo manda a Supabase
// (RPC pos_external_order). Deduplicación por folio en el servidor
// y también localmente para no reenviar en cada cambio de pantalla.
(() => {
  const source = location.hostname.includes("ubereats") ? "uber_eats" : "rappi";
  const seen = new Set(JSON.parse(localStorage.getItem("crepi-lector-vistos") || "[]"));
  const save = () => localStorage.setItem("crepi-lector-vistos", JSON.stringify([...seen].slice(-500)));
  function parse(text) {
    // Folio: patrones comunes "Pedido #ABC123", "Orden 12345", "#12345"
    const folio = (text.match(/(?:pedido|orden|order)\s*#?\s*([A-Z0-9-]{4,})/i) || text.match(/#\s*([A-Z0-9-]{4,})/) || [])[1];
    if (!folio) return null;
    const items = [];
    for (const line of text.split("\n").map(s => s.trim()).filter(Boolean)) {
      const m = line.match(/^(\d{1,2})\s*[x×]\s+(.{3,80})$/i) || line.match(/^(.{3,80})\s*[x×]\s*(\d{1,2})$/i);
      if (m) {
        const qty = Number(m[1]) || Number(m[2]) || 1;
        const name = (Number(m[1]) ? m[2] : m[1]).replace(/\$\s*[\d.,]+/g, "").trim();
        const price = line.match(/\$\s*([\d.,]+)/);
        if (name) items.push({ name, qty, unit_price: price ? Number(price[1].replace(",", "")) : null });
      }
    }
    if (!items.length) return null;
    return { source, external_folio: folio, customer: "", note: "", items };
  }
  async function scan() {
    const payload = parse(document.body?.innerText || "");
    if (!payload) return;
    const key = payload.source + ":" + payload.external_folio;
    if (seen.has(key)) return;
    const cfg = await chrome.storage.local.get(["supabaseUrl", "anonKey", "ingestKey"]);
    if (!cfg.supabaseUrl || !cfg.anonKey || !cfg.ingestKey) return;
    try {
      const r = await fetch(cfg.supabaseUrl.replace(/\/$/, "") + "/rest/v1/rpc/pos_external_order", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: cfg.anonKey, Authorization: "Bearer " + cfg.anonKey },
        body: JSON.stringify({ p_key: cfg.ingestKey, p_payload: payload }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) { seen.add(key); save(); console.info("[Crepinenas lector] registrado", key, j.duplicate ? "(duplicado)" : ""); }
    } catch (e) { console.warn("[Crepinenas lector]", e); }
  }
  new MutationObserver(() => { clearTimeout(window.__crepiT); window.__crepiT = setTimeout(scan, 1500); })
    .observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  setInterval(scan, 15000); scan();
})();
