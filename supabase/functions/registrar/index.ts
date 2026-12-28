// Crea una cuenta lista para entrar, sin confirmar el correo.
// El registro normal de Supabase manda siempre un correo si "Confirm email" está encendido; este no manda ninguno.
// El correo repetido y los que no son de Gmail los rechaza la base (privado.cuidar_correo).

const URL_AUTH = Deno.env.get("SUPABASE_URL") + "/auth/v1/admin/users";
const PUBLICAS: string[] = Object.values(JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")!));
const SECRETA: string = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")!).default;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };

/** Freno general contra registros automáticos. */
const TOPE = 60, VENTANA = 10 * 60 * 1000;

const responder = (cuerpo: unknown, status = 200) => Response.json(cuerpo, { status, headers: CORS });
const no = (motivo: string) => responder({ ok: false, motivo });
const admin = (ruta: string, op: RequestInit = {}) => fetch(URL_AUTH + ruta, { ...op, headers: { apikey: SECRETA, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder({ ok: false }, 405);
  if (!PUBLICAS.includes(req.headers.get("apikey") ?? "")) return responder({ ok: false }, 401);

  const { correo, clave } = await req.json().catch(() => ({}));
  if (typeof correo !== "string" || correo.length > 254 || !/^[a-z0-9.]+(\+[^@\s]*)?@gmail\.com$/i.test(correo.trim())) return no("no_gmail");
  if (typeof clave !== "string" || clave.length < 8) return no("clave_debil");

  const recientes = await admin(`?page=1&per_page=${TOPE}`);
  if (!recientes.ok) { console.error("lista", recientes.status); return responder({ ok: false }, 500); }
  const { users } = await recientes.json() as { users: { created_at: string }[] };
  if (users.filter((u) => Date.now() - Date.parse(u.created_at) < VENTANA).length >= TOPE) return no("demasiados");

  const r = await admin("", { method: "POST", body: JSON.stringify({ email: correo.trim().toLowerCase(), password: clave, email_confirm: true }) });
  if (r.ok) return responder({ ok: true });
  const { error_code: codigo, code } = await r.json().catch(() => ({}));
  if (codigo === "email_exists" || codigo === "user_already_exists") return no("ya_existe");
  if (codigo === "weak_password") return no("clave_debil");
  // Duplicado en la base: el mismo buzón escrito de otra forma (puntos o "+").
  if (code === "23505") return no("en_uso");
  console.error("crear", r.status, codigo ?? code);
  return responder({ ok: false }, 500);
});
