chrome.storage.local.get(["supabaseUrl","anonKey","ingestKey"],c=>{u.value=c.supabaseUrl||"";a.value=c.anonKey||"";k.value=c.ingestKey||"";});
s.onclick=()=>chrome.storage.local.set({supabaseUrl:u.value.trim(),anonKey:a.value.trim(),ingestKey:k.value.trim()},()=>m.textContent="Guardado.");
