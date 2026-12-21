// Copia este archivo como config.js y pega tus datos de Supabase.
// Supabase > tu proyecto > Settings > API:
//   - Project URL  -> SUPABASE_URL
//   - anon public  -> SUPABASE_ANON_KEY  (es pública, va en el navegador;
//     la seguridad real está en el SQL: RLS cerrado + funciones RPC)
// NUNCA pegues aquí la service_role key.
window.CREPI_CONFIG = {
  SUPABASE_URL: "https://TU-PROYECTO.supabase.co",
  SUPABASE_ANON_KEY: "PEGA_AQUI_TU_ANON_PUBLIC_KEY"
};
