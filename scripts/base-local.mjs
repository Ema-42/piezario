// Supabase de bolsillo para desarrollo: Postgres embebido + la parte de su API que usa Piezario.
// Aplica las mismas migraciones que irán a Supabase. Uso: npm run base    (--limpia empieza de cero)
// Solo escucha en este equipo; no es para producción.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { createServer } from "node:http";
import { randomUUID, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];
const PUERTO = Number(arg("puerto") ?? 54321), DATOS = path.resolve(arg("datos") ?? path.join(RAIZ, ".base-local"));
if (process.argv.includes("--limpia")) rmSync(DATOS, { recursive: true, force: true });
mkdirSync(path.join(DATOS, "fotos"), { recursive: true });
const db = new PGlite(path.join(DATOS, "pg"), { extensions: { btree_gist } });
if (!(await db.query("select 1 from pg_namespace where nspname='auth'")).rows.length) {
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, clave text, creado_en timestamptz default now());
    create table auth.sesiones (refresco text primary key, acceso text unique, usuario_id uuid references auth.users(id) on delete cascade);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, unique (bucket_id, name));
    create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n, '/'))[1 : array_length(string_to_array(n, '/'), 1) - 1] $$;
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage to anon, authenticated; grant select, insert, delete on storage.objects to authenticated;`);
  const dir = path.join(RAIZ, "supabase", "migrations");
  for (const m of readdirSync(dir).sort()) { await db.exec("begin;" + readFileSync(path.join(dir, m), "utf8") + ";commit;"); console.log("migración", m); }
}

// Todo pasa por una sola conexión: cada petición va en su transacción, en fila.
let fila = Promise.resolve();
const enFila = (f) => { const r = fila.then(f); fila = r.catch(() => 0); return r; };
const como = (uid, f) => enFila(() => db.transaction(async (t) => {
  await t.query("select set_config('app.uid', $1, true)", [uid ?? ""]);
  await t.exec(`set local role ${uid ? "authenticated" : "anon"}`);
  return f(t);
}));
const nombre = (s) => { if (!/^[a-z_]+$/.test(s)) throw Object.assign(new Error("nombre no válido"), { estado: 400 }); return `"${s}"`; };
const valor = (v) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v);
const filtros = (q, args) => [...q].filter(([k]) => !["select", "order", "limit", "on_conflict", "columns"].includes(k)).map(([k, v]) => {
  const [op, ...resto] = v.split("."), x = resto.join(".");
  if (op === "eq") { args.push(x); return `${nombre(k)}::text = $${args.length}`; }
  if (op === "is" && x === "null") return `${nombre(k)} is null`;
  if (op === "in") { args.push(x.slice(1, -1).split(",").map((s) => s.replaceAll('"', ""))); return `${nombre(k)}::text = any($${args.length})`; }
  throw Object.assign(new Error("filtro sin soporte: " + op), { estado: 400 });
}).join(" and ") || "true";
const cols = (s) => (!s || s === "*" ? "*" : s.split(",").map((c) => nombre(c.trim())).join(","));

const cifra = (c, sal = randomBytes(16).toString("hex")) => sal + ":" + scryptSync(c, sal, 32).toString("hex");
const coincide = (c, g) => timingSafeEqual(Buffer.from(cifra(c, g.split(":")[0])), Buffer.from(g));
const usuario = (u) => ({ id: u.id, email: u.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: u.creado_en });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
async function sesion(u) {
  const exp = Math.floor(Date.now() / 1000) + 3600, acceso = `${b64({ alg: "none" })}.${b64({ sub: u.id, exp, role: "authenticated", j: randomUUID() })}.local`, refresco = randomUUID();
  await enFila(() => db.query("insert into auth.sesiones values ($1,$2,$3)", [refresco, acceso, u.id]));
  return { access_token: acceso, refresh_token: refresco, token_type: "bearer", expires_in: 3600, expires_at: exp, user: usuario(u) };
}
const error = (estado, code, msg) => Object.assign(new Error(msg), { estado, code });

async function atender(req, url, cuerpo) {
  const token = req.headers.authorization?.replace(/^Bearer /, ""), json = () => JSON.parse(cuerpo.toString() || "{}");
  const quien = token ? (await enFila(() => db.query("select u.* from auth.sesiones s join auth.users u on u.id=s.usuario_id where acceso=$1", [token]))).rows[0] : null, uid = quien?.id;
  const ruta = url.pathname, q = url.searchParams;
  if (ruta === "/auth/v1/signup") {
    const { email, password } = json();
    if (!password || password.length < 6) throw error(422, "weak_password", "Password should be at least 6 characters.");
    if ((await enFila(() => db.query("select 1 from auth.users where email=lower($1)", [email]))).rows.length) throw error(422, "user_already_exists", "User already registered");
    const u = (await enFila(() => db.query("insert into auth.users(email,clave) values (lower($1),$2) returning *", [email, cifra(password)])).catch(() => { throw error(500, "unexpected_failure", "Database error saving new user"); })).rows[0];
    return sesion(u);
  }
  if (ruta === "/auth/v1/token") {
    const c = json();
    if (q.get("grant_type") === "refresh_token") {
      const u = (await enFila(() => db.query("delete from auth.sesiones s using auth.users u where u.id=s.usuario_id and refresco=$1 returning u.*", [c.refresh_token]))).rows[0];
      if (!u) throw error(400, "refresh_token_not_found", "Invalid Refresh Token");
      return sesion(u);
    }
    const u = (await enFila(() => db.query("select * from auth.users where email=lower($1)", [c.email]))).rows[0];
    if (!u || !coincide(c.password, u.clave)) throw error(400, "invalid_credentials", "Invalid login credentials");
    return sesion(u);
  }
  if (ruta === "/auth/v1/logout") { await enFila(() => db.query("delete from auth.sesiones where acceso=$1", [token])); return null; }
  if (ruta === "/auth/v1/user") { if (!quien) throw error(401, "bad_jwt", "invalid JWT"); return usuario(quien); }

  if (ruta.startsWith("/rest/v1/rpc/")) {
    const p = Object.entries(json());
    return como(uid, async (t) => {
      const f = nombre(ruta.slice(13)), r = await t.query(`select * from public.${f}(${p.map(([k], i) => `${nombre(k)} => $${i + 1}`).join(",")})`, p.map(([, v]) => valor(v)));
      return r.fields.length === 1 && r.fields[0].name === ruta.slice(13) ? r.rows[0]?.[ruta.slice(13)] ?? null : r.rows;
    });
  }
  if (ruta.startsWith("/rest/v1/")) {
    const tabla = "public." + nombre(ruta.slice(9)), args = [], prefiere = req.headers.prefer ?? "", vuelve = prefiere.includes("return=representation") ? ` returning ${cols(q.get("select"))}` : "";
    const filas = await como(uid, async (t) => {
      if (req.method === "GET") {
        const orden = q.get("order")?.split(",").map((o) => { const [c, d] = o.split("."); return `${nombre(c)} ${d === "desc" ? "desc" : "asc"}`; }).join(",");
        return (await t.query(`select ${cols(q.get("select"))} from ${tabla} where ${filtros(q, args)}${orden ? " order by " + orden : ""} limit ${Number(q.get("limit")) || 1000}`, args)).rows;
      }
      if (req.method === "POST") {
        const l = [json()].flat(), c = Object.keys(l[0]), vals = l.map((f) => `(${c.map((k) => { args.push(valor(f[k])); return "$" + args.length; }).join(",")})`).join(",");
        const conf = q.get("on_conflict"), mezcla = prefiere.includes("merge-duplicates"), ignora = prefiere.includes("ignore-duplicates");
        const en = conf && (mezcla || ignora) ? ` on conflict (${cols(conf)}) do ` + (ignora ? "nothing" : "update set " + c.map((k) => `${nombre(k)}=excluded.${nombre(k)}`).join(",")) : "";
        return (await t.query(`insert into ${tabla}(${c.map(nombre).join(",")}) values ${vals}${en}${vuelve}`, args)).rows;
      }
      if (req.method === "PATCH") { const s = Object.entries(json()).map(([k, v]) => { args.push(valor(v)); return `${nombre(k)}=$${args.length}`; }).join(","); return (await t.query(`update ${tabla} set ${s} where ${filtros(q, args)}${vuelve}`, args)).rows; }
      if (req.method === "DELETE") return (await t.query(`delete from ${tabla} where ${filtros(q, args)}${vuelve}`, args)).rows;
    });
    if (req.headers.accept?.includes("vnd.pgrst.object")) { if (filas.length !== 1) throw error(406, "PGRST116", "Cannot coerce the result to a single JSON object"); return filas[0]; }
    return req.method === "GET" || vuelve ? filas : null;
  }
  const m = ruta.match(/^\/storage\/v1\/object\/(?:authenticated\/)?fotos(?:\/([\w-]+\/[\w-]+\.jpg))?$/);
  if (m) {
    const n = m[1], disco = n && path.join(DATOS, "fotos", n.replace("/", "_"));
    if (req.method === "POST") {
      await como(uid, (t) => t.query("insert into storage.objects(bucket_id,name) values ('fotos',$1)", [n]));
      let b = cuerpo; const tipo = req.headers["content-type"] ?? "";
      if (tipo.startsWith("multipart/")) { const fd = await new Response(cuerpo, { headers: { "content-type": tipo } }).formData(); for (const v of fd.values()) if (typeof v !== "string") b = Buffer.from(await v.arrayBuffer()); }
      writeFileSync(disco, b); return { Key: "fotos/" + n, Id: randomUUID() };
    }
    if (req.method === "GET") { const v = await como(uid, (t) => t.query("select 1 from storage.objects where name=$1", [n])); if (!v.rows.length || !existsSync(disco)) throw error(404, "404", "Object not found"); return readFileSync(disco); }
    if (req.method === "DELETE") { await como(uid, (t) => t.query("delete from storage.objects where name = any($1)", [json().prefixes ?? [n]])); return []; }
  }
  throw error(404, "404", "ruta sin soporte: " + ruta);
}

createServer((req, res) => {
  const trozos = [];
  req.on("data", (d) => trozos.push(d)).on("end", async () => {
    const h = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": req.headers["access-control-request-headers"] ?? "*", "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS" };
    if (req.method === "OPTIONS") return res.writeHead(204, h).end();
    try {
      const r = await atender(req, new URL(req.url, "http://x"), Buffer.concat(trozos));
      if (Buffer.isBuffer(r)) return res.writeHead(200, { ...h, "Content-Type": "image/jpeg" }).end(r);
      if (r === null && !req.url.includes("/rpc/")) return res.writeHead(204, h).end();
      res.writeHead(200, { ...h, "Content-Type": "application/json" }).end(JSON.stringify(r));
    } catch (e) {
      const estado = e.estado ?? (e.code === "42501" ? 403 : 400);
      res.writeHead(estado, { ...h, "Content-Type": "application/json" }).end(JSON.stringify({ code: e.code, error_code: e.code, message: e.message, msg: e.message }));
    }
  });
}).listen(PUERTO, "127.0.0.1", () => console.log("Base local lista en http://127.0.0.1:" + PUERTO));
