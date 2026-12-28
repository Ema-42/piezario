// Cuenta y sincronización con Supabase (o con la base local en desarrollo).
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { CATALOGO, type Lamina } from "./catalogo";
import {
  aLamina, buscarLocal, cambiarDueno, escribir, fotosDe, leer, leerDe, ponerFoto, puente, recargarMias, sacarFoto, uuid, vaciarSinCuenta,
  type Armado, type Foto, type Lista, type Partida,
} from "./guardado";

const URL_NUBE = process.env.NEXT_PUBLIC_SUPABASE_URL, CLAVE_NUBE = process.env.NEXT_PUBLIC_SUPABASE_KEY;
export const hayNube = !!(URL_NUBE && CLAVE_NUBE);
let cliente: SupabaseClient | null = null;
function nube() {
  if (!hayNube) throw new Error("Las cuentas todavía no están conectadas.");
  return (cliente ??= createClient(URL_NUBE === "local" ? location.origin + "/base" : URL_NUBE!, CLAVE_NUBE!, { auth: { storageKey: "piezario-sesion", detectSessionInUrl: false } }));
}

/* ---------- cuenta ---------- */

export type Cuenta = { estado: "cargando" | "fuera" | "dentro"; id: string | null; correo: string; perfil: { nombre: string; pais: string } | null };
const FUERA: Cuenta = { estado: "fuera", id: null, correo: "", perfil: null }, CARGANDO: Cuenta = { ...FUERA, estado: "cargando" };
let cuenta: Cuenta = hayNube ? CARGANDO : FUERA;
let arranque: Promise<void> | null = null;
const oyentes = new Set<() => void>();
const poner = (c: Cuenta) => { cuenta = c; oyentes.forEach((f) => f()); };
export const useCuenta = () => useSyncExternalStore((f) => { oyentes.add(f); void iniciar(); return () => void oyentes.delete(f); }, () => cuenta, () => CARGANDO);

function iniciar() {
  if (!hayNube) return Promise.resolve();
  return (arranque ??= (async () => {
    nube().auth.onAuthStateChange((ev, s) => { if (ev === "SIGNED_OUT" || (ev === "SIGNED_IN" && s?.user.id !== cuenta.id)) setTimeout(() => void aplicar(s)); });
    const { data } = await nube().auth.getSession();
    await aplicar(data.session);
  })().catch(() => poner(FUERA)));
}
async function aplicar(s: Session | null) {
  if (!s) { if (cuenta.estado !== "fuera") { await cambiarDueno(null); poner(FUERA); } return; }
  if (cuenta.id === s.user.id && cuenta.perfil) return;
  const id = s.user.id, copia = "piezario:perfil:" + id;
  await cambiarDueno(id);
  const base = { estado: "dentro" as const, id, correo: s.user.email ?? "" };
  // El último perfil conocido permite entrar de inmediato, incluso sin conexión.
  const previo = JSON.parse(localStorage.getItem(copia) ?? "null") as Cuenta["perfil"];
  if (previo) poner({ ...base, perfil: previo });
  const { data, error } = await nube().from("perfiles").select("nombre,pais").eq("id", id).maybeSingle();
  if (!error && !data && (await nube().auth.getUser()).error?.status === 403) return void (await salir());
  if (data) localStorage.setItem(copia, JSON.stringify(data));
  poner({ ...base, perfil: error ? previo : data });
  if (data) void sincronizar();
}

const AVISOS: [RegExp, string][] = [
  [/ya_existe/, "Ya hay una cuenta con ese correo. Entra con tu contraseña."],
  [/en_uso|no_gmail/, "No se pudo crear la cuenta: ese Gmail ya está en uso o no es válido."],
  [/invalid login|invalid_credentials/i, "El correo o la contraseña no coinciden."],
  [/clave_debil/, "La contraseña es muy corta o muy fácil de adivinar."],
  [/demasiados|rate limit|too many/i, "Demasiados intentos seguidos. Espera un minuto."],
  [/fetch|network|send a request/i, "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo."],
  [/telefono/i, "Revisa el número de celular."],
];
const claro = (m?: string) => new Error(AVISOS.find(([r]) => r.test(m ?? ""))?.[1] ?? "Algo falló. Inténtalo de nuevo.");

export const esGmail = (c: string) => /^[a-z0-9.]+(\+[^@\s]*)?@gmail\.com$/i.test(c.trim());
export type DatosPerfil = { nombre: string; pais: string; telefono: string | null };
export async function completarPerfil(d: DatosPerfil) {
  const { error } = await nube().rpc("registrar_perfil", d);
  if (error) throw claro(error.message);
  const perfil = { nombre: d.nombre.trim(), pais: d.pais };
  localStorage.setItem("piezario:perfil:" + cuenta.id, JSON.stringify(perfil));
  poner({ ...cuenta, perfil });
  await sincronizar();
}
export async function crearCuenta(correo: string, clave: string, d: DatosPerfil) {
  await iniciar();
  const email = correo.trim().toLowerCase();
  // La función crea la cuenta ya confirmada; el registro normal de Supabase pediría abrir un correo.
  const r = await nube().functions.invoke<{ ok: boolean; motivo?: string }>("registrar", { body: { correo: email, clave } });
  if (r.error) throw claro(r.error.message);
  if (!r.data?.ok) throw claro(r.data?.motivo);
  const { data, error } = await nube().auth.signInWithPassword({ email, password: clave });
  if (error) throw claro(error.message);
  await aplicar(data.session);
  let listo = () => {};
  trayendo = new Promise((ok) => { listo = ok; });
  try {
    await completarPerfil(d);
    // Lo que ya se armó aquí pasa a la cuenta nueva; si falla, el perfil vuelve a ofrecerlo.
    if (Object.values(await contarSinCuenta()).some(Boolean)) await traerDelNavegador().catch(() => undefined);
  } finally {
    listo();
  }
}
export async function entrar(correo: string, clave: string) {
  await iniciar();
  const { data, error } = await nube().auth.signInWithPassword({ email: correo.trim().toLowerCase(), password: clave });
  if (error) throw claro(error.message);
  await aplicar(data.session);
}
export const salir = async () => { await nube().auth.signOut({ scope: "local" }); await aplicar(null); };
export async function borrarCuenta() {
  const { data } = await nube().from("imagenes").select("ruta").eq("perfil_id", cuenta.id!);
  if (data?.length) await nube().storage.from("fotos").remove(data.map((f) => f.ruta));
  const { error } = await nube().rpc("borrar_mi_cuenta");
  if (error) throw claro(error.message);
  const id = cuenta.id!;
  for (const f of await fotosDe(id)) await sacarFoto(f.id);
  await salir().catch(() => aplicar(null));
  localStorage.removeItem("piezario:v1:" + id);
  localStorage.removeItem("piezario:perfil:" + id);
}

/* ---------- imágenes ---------- */

let mapa: Promise<{ aNube: Map<string, string>; aLocal: Map<string, string> }> | null = null;
const catalogo = () => (mapa ??= (async () => {
  const { data, error } = await nube().from("imagenes").select("id,clave").in("clave", CATALOGO.map((l) => l.id));
  if (error) { mapa = null; throw claro(error.message); }
  return { aNube: new Map(data.map((i) => [i.clave as string, i.id as string])), aLocal: new Map(data.map((i) => [i.id as string, i.clave as string])) };
})());
const idNube = async (id: string) => (await catalogo()).aNube.get(id) ?? id;

const subiendo = new Map<string, Promise<void>>();
function subirFoto(f: Foto) {
  const yo = cuenta.id;
  if (!yo) return Promise.resolve();
  let p = subiendo.get(f.id);
  if (!p) {
    p = (async () => {
      const ruta = `${yo}/${f.id}.jpg`;
      const { error: e1 } = await nube().storage.from("fotos").upload(ruta, f.blob, { contentType: "image/jpeg" });
      if (e1 && !/exists|duplicate/i.test(e1.message)) throw claro(e1.message);
      const { error } = await nube().from("imagenes").insert({ id: f.id, perfil_id: yo, titulo: f.titulo, tema: "Mis fotos", ruta, ancho: f.ancho, alto: f.alto });
      if (error && error.code !== "23505") throw claro(error.message);
    })();
    subiendo.set(f.id, p);
    p.catch(() => subiendo.delete(f.id));
  }
  return p;
}
/** Manda el nombre nuevo y quita la marca de pendiente, salvo que mientras tanto se haya cambiado otra vez. */
async function enviarNombre(f: Foto) {
  await subiendo.get(f.id)?.catch(() => undefined);
  const { data, error } = await nube().from("imagenes").update({ titulo: f.titulo }).eq("id", f.id).select("id");
  if (error || !data.length) return;
  const actual = (await fotosDe(f.dueno ?? null)).find((v) => v.id === f.id);
  if (actual?.titulo === f.titulo) await ponerFoto({ ...actual, renombrada: false });
}
/** El id de la imagen en la nube; si es una foto que sigue subiendo, espera a que termine. */
async function lista(id: string) { await subiendo.get(id)?.catch(() => undefined); return idNube(id); }

const ajenas = new Map<string, Promise<Lamina | undefined>>();
type FilaImagen = { id: string; clave: string | null; titulo: string; ruta: string; ancho: number; alto: number };
/** Encuentra una imagen por su id: catálogo, mis fotos o la de un rival. */
export async function buscarLamina(id: string, fila?: FilaImagen): Promise<Lamina | undefined> {
  await iniciar();
  const local = await buscarLocal(fila?.clave ?? id);
  if (local || !cuenta.id) return local;
  let p = ajenas.get(id);
  if (!p) {
    p = (async () => {
      const f = fila ?? (await nube().from("imagenes").select("id,clave,titulo,ruta,ancho,alto").eq("id", id).maybeSingle()).data as FilaImagen | null;
      if (!f) return;
      if (f.clave) return CATALOGO.find((l) => l.id === f.clave);
      const { data } = await nube().storage.from("fotos").download(f.ruta);
      return data ? aLamina({ id: f.id, titulo: f.titulo, ancho: f.ancho, alto: f.alto, blob: data }) : undefined;
    })();
    ajenas.set(id, p);
    void p.then((l) => { if (!l) ajenas.delete(id); }, () => ajenas.delete(id));
  }
  return p;
}

/* ---------- sincronización ---------- */

type FilaArmado = { id: number; imagen_id: string | null; competencia_id: number | null; titulo: string; cols: number; filas: number; giro: boolean; duracion_ms: number; calificacion: number | null; terminado_en: string };
const COLS_ARMADO = "id,imagen_id,competencia_id,titulo,cols,filas,giro,duracion_ms,calificacion,terminado_en";
async function aArmado(f: FilaArmado): Promise<Armado> {
  const { aLocal } = await catalogo();
  return { id: String(f.id), lamina: f.imagen_id ? aLocal.get(f.imagen_id) ?? f.imagen_id : "", titulo: f.titulo, cols: f.cols, filas: f.filas, giro: f.giro, ms: f.duracion_ms, calificacion: f.calificacion, fecha: Date.parse(f.terminado_en), duelo: f.competencia_id === null ? null : String(f.competencia_id) };
}
/** Trae el historial; lo que aún no se había podido enviar se conserva. */
export async function traerArmados() {
  const { data, error } = await nube().from("armados").select(COLS_ARMADO).eq("perfil_id", cuenta.id!).order("terminado_en", { ascending: false }).limit(500);
  if (error) throw claro(error.message);
  const armados = await Promise.all((data as FilaArmado[]).map(aArmado));
  escribir({ armados: [...leer().armados.filter((a) => a.id.startsWith("l-")), ...armados] });
  return armados;
}

let enCurso: Promise<void> | null = null;
export function sincronizar() {
  return (enCurso ??= (async () => {
    const yo = cuenta.id;
    if (!yo) return;
    const { aLocal } = await catalogo(), aqui = (id: string) => aLocal.get(id) ?? id;
    // Primero sube lo pendiente de este dispositivo.
    const enNube = await nube().from("imagenes").select("id,titulo,ruta,ancho,alto,creada_en,retirada_en").eq("perfil_id", yo);
    if (enNube.error) return;
    const locales = await fotosDe(yo), remotas = new Map(enNube.data.map((f) => [f.id as string, f]));
    for (const f of locales) if (!remotas.has(f.id) && !f.retirada) await subirFoto(f).catch(() => undefined);
    for (const a of leer().armados.filter((v) => v.id.startsWith("l-"))) await enviarArmado(a).catch(() => undefined);
    // Un nombre cambiado aquí manda sobre el de la nube; si no, vale el de la nube.
    for (const f of locales) {
      const r = remotas.get(f.id);
      if (f.renombrada) await enviarNombre(f).catch(() => undefined);
      else if (r && r.titulo !== f.titulo) await ponerFoto({ ...f, titulo: r.titulo });
    }
    // Luego baja lo que falte.
    for (const f of enNube.data) if (!locales.some((l) => l.id === f.id)) {
      const { data } = await nube().storage.from("fotos").download(f.ruta);
      if (data) await ponerFoto({ id: f.id, titulo: f.titulo, ancho: f.ancho, alto: f.alto, blob: data, creada: Date.parse(f.creada_en), dueno: yo, retirada: !!f.retirada_en });
    }
    await recargarMias();
    const [p, g] = await Promise.all([nube().from("partidas").select("imagen_id,estado,ms,actualizada_en").eq("perfil_id", yo), nube().from("guardados").select("imagen_id,lista").eq("perfil_id", yo).order("guardado_en", { ascending: false }), traerArmados()]);
    if (yo !== cuenta.id || p.error || g.error) return;
    const d = leer(), partidas: Record<string, Partida> = {};
    for (const f of p.data) { const id = aqui(f.imagen_id); partidas[id] = { ...f.estado, id, ms: f.ms, fecha: Date.parse(f.actualizada_en) }; }
    for (const l of Object.values(d.partidas)) {
      const r = partidas[l.id];
      if (r ? l.fecha > r.fecha + 1500 : l.fecha > d.sincronizado) { partidas[l.id] = l; void enviarPartida(l); }
    }
    const de = (l: Lista) => g.data.filter((v) => v.lista === l).map((v) => aqui(v.imagen_id));
    escribir({ partidas, guardados: { favorito: de("favorito"), despues: de("despues") }, sincronizado: Date.now() });
  })().catch(() => undefined).finally(() => { enCurso = null; }));
}

async function enviarPartida(p: Partida) {
  const { id, fecha, ms, ...e } = p;
  await nube().from("partidas").upsert({ perfil_id: cuenta.id, imagen_id: await lista(id), cols: p.cols, filas: p.filas, giro: p.rotar, colocadas: p.fijas.length, estado: e, ms: Math.round(ms), actualizada_en: new Date(fecha).toISOString() }, { onConflict: "perfil_id,imagen_id" });
}
const numeros = new Map<string, string>(); // id provisional → id definitivo
async function enviarArmado(a: Armado) {
  const { data, error } = await nube().from("armados").insert({ perfil_id: cuenta.id, imagen_id: await lista(a.lamina), titulo: a.titulo, cols: a.cols, filas: a.filas, giro: a.giro, duracion_ms: a.ms, calificacion: a.calificacion, terminado_en: new Date(a.fecha).toISOString() }).select("id").single();
  if (error) throw claro(error.message);
  const id = String(data.id), ahora = leer().armados.find((v) => v.id === a.id);
  numeros.set(a.id, id);
  escribir({ armados: leer().armados.map((v) => (v.id === a.id ? { ...v, id } : v)) });
  if (ahora && ahora.calificacion !== a.calificacion) await nube().from("armados").update({ calificacion: ahora.calificacion }).eq("id", id);
}

/** Mientras se manda, el resultado puede tener id provisional; esto da el vigente. */
export const idVigente = (id: string) => numeros.get(id) ?? id;

const esperas = new Map<string, number>();
const sesion = (f: () => Promise<unknown>) => { if (cuenta.id && cuenta.perfil) void f().catch(() => undefined); };
puente.partida = (p) => { clearTimeout(esperas.get(p.id)); esperas.set(p.id, window.setTimeout(() => sesion(() => enviarPartida(p)), 2500)); };
puente.sinPartida = (id) => { clearTimeout(esperas.get(id)); sesion(async () => nube().from("partidas").delete().eq("perfil_id", cuenta.id!).eq("imagen_id", await idNube(id))); };
puente.armado = (a) => sesion(() => enviarArmado(a));
puente.calificacion = (id, n) => { if (!id.startsWith("l-")) sesion(async () => nube().from("armados").update({ calificacion: n }).eq("id", id)); };
puente.sinArmado = (id) => { if (!id.startsWith("l-")) sesion(async () => nube().from("armados").delete().eq("id", id)); };
puente.lista = (id, l, si) => sesion(async () => {
  const fila = { perfil_id: cuenta.id!, imagen_id: await lista(id), lista: l };
  return si ? nube().from("guardados").upsert(fila, { onConflict: "perfil_id,imagen_id,lista", ignoreDuplicates: true }) : nube().from("guardados").delete().match(fila);
});
puente.foto = (f) => (cuenta.perfil ? subirFoto(f) : Promise.resolve());
puente.nombre = (f) => (cuenta.perfil ? enviarNombre(f) : Promise.resolve());
puente.sinFoto = (id, historial) => sesion(async () => {
  if (historial) return nube().from("imagenes").update({ retirada_en: new Date().toISOString() }).eq("id", id);
  await nube().storage.from("fotos").remove([`${cuenta.id}/${id}.jpg`]);
  return nube().from("imagenes").delete().eq("id", id);
});

/* ---------- pasar a la cuenta lo hecho sin ella ---------- */

let trayendo: Promise<void> = Promise.resolve();
export const pendienteDeTraer = () => trayendo.then(contarSinCuenta);
async function contarSinCuenta() {
  const d = leerDe(null);
  return { armados: d.armados.length, partidas: Object.keys(d.partidas).length, fotos: (await fotosDe(null)).length, listas: d.guardados.favorito.length + d.guardados.despues.length };
}
export async function traerDelNavegador() {
  const d = leerDe(null), yo = cuenta.id!, nuevo = new Map<string, string>();
  for (const f of await fotosDe(null)) {
    const id = /^[0-9a-f-]{36}$/.test(f.id) ? f.id : uuid();
    nuevo.set(f.id, id);
    const mia = { ...f, id, dueno: yo };
    await ponerFoto(mia);
    if (id !== f.id) await sacarFoto(f.id);
    await subirFoto(mia);
  }
  const id = (v: string) => nuevo.get(v) ?? v, m = leer();
  const partidas = { ...m.partidas };
  for (const p of Object.values(d.partidas)) if (!(partidas[id(p.id)]?.fecha > p.fecha)) partidas[id(p.id)] = { ...p, id: id(p.id), fecha: Date.now() };
  const junta = (l: Lista) => [...new Set([...m.guardados[l], ...d.guardados[l].map(id)])];
  escribir({ partidas, armados: [...d.armados.map((a) => ({ ...a, lamina: id(a.lamina) })), ...m.armados], marcas: { ...d.marcas, ...m.marcas } });
  for (const l of ["favorito", "despues"] as const) for (const v of d.guardados[l].map(id)) if (!m.guardados[l].includes(v)) puente.lista?.(v, l, true);
  escribir({ guardados: { favorito: junta("favorito"), despues: junta("despues") } });
  vaciarSinCuenta();
  await recargarMias();
  for (const a of leer().armados.filter((v) => v.id.startsWith("l-"))) await enviarArmado(a);
  for (const p of Object.values(d.partidas)) await enviarPartida(partidas[id(p.id)]);
}

/* ---------- competir ---------- */

export type Jugador = { asiento: 1 | 2; nombre: string; pais: string | null; colocadas: number; duracion_ms: number | null; rendido: boolean };
export type Duelo = {
  id: number; codigo: string; cols: number; filas: number; giro: boolean; semilla: number; vence_en: string; inicia_en: string | null; terminada_en: string | null;
  ganador: 1 | 2 | null; ahora: string; asiento: 1 | 2; revancha: string | null; imagen: FilaImagen | null; jugadores: Jugador[];
};
export type Puesto = { lugar: number; nombre: string; pais: string; soy_yo: boolean };
export type Reto = { dia: string; clave: string; ahora: string; cambia_en: string; mio: { iniciado_en: string; duracion_ms: number | null } | null; tabla: (Puesto & { duracion_ms: number })[] };
export type Rival = { rival_id: string | null; nombre: string; pais: string | null; jugadas: number; ganadas: number; perdidas: number; ultima_en: string };
type Respuesta = { ok: boolean; motivo?: string; id: number; codigo: string; gano?: boolean; duracion_ms?: number };

const MOTIVOS: Record<string, string> = {
  codigo_no_vigente: "Ese código no existe o ya venció. Los códigos duran un día.",
  ya_esta_completa: "Esa competencia ya tiene a sus dos jugadores.",
  espera_un_poco: "Van muchos códigos equivocados. Espera 10 minutos.",
  demasiadas_abiertas: "Ya tienes 5 competencias abiertas. Termina o cancela alguna.",
  imagen_no_disponible: "Esa imagen ya no está disponible.",
  sin_perfil: "Completa tu cuenta para competir.",
  vencida: "Esta competencia ya venció.",
};
async function llamar<T>(f: string, args: object = {}) {
  await iniciar();
  const { data, error } = await nube().rpc(f, args);
  if (error) throw claro(error.message);
  return data as T;
}
async function pedir(f: string, args: object = {}) {
  const r = await llamar<Respuesta>(f, args);
  if (!r.ok) throw new Error(MOTIVOS[r.motivo ?? ""] ?? "No se pudo completar. Inténtalo de nuevo.");
  return r;
}
export const crearDuelo = async (lamina: string, cols: number, filas: number, giro: boolean) => pedir("crear_competencia", { imagen: await lista(lamina), cols, filas, giro });
export const unirse = (codigo: string) => pedir("unirse_competencia", { codigo });
export const verDuelo = (competencia: number, colocadas?: number) => llamar<Duelo | null>("ver_competencia", { competencia, colocadas: colocadas ?? null });
export const terminarDuelo = (competencia: number) => pedir("terminar_competencia", { competencia });
export const rendirse = (competencia: number) => pedir("rendirse_competencia", { competencia });
export const pedirRevancha = (competencia: number) => pedir("revancha_competencia", { competencia });
export const verReto = () => llamar<Reto>("ver_reto");
export const empezarReto = () => llamar<{ ok: boolean; dia: string; iniciado_en: string; duracion_ms: number | null; ahora: string }>("empezar_reto");
export const terminarReto = (dia: string) => pedir("terminar_reto", { dia });
export const ranking = () => llamar<(Puesto & { ganadas: number; jugadas: number })[]>("ranking_general", { limite: 50 });
export type MiDuelo = { id: number; codigo: string; vence: number; abierto: boolean; inicio: boolean; rival: { nombre: string; pais: string | null } | null; gane: boolean | null; mio: number | null; suyo: number | null; imagen: string | null; fecha: number };
export async function misDuelos(): Promise<MiDuelo[]> {
  await iniciar();
  const [k, c, p, m] = await Promise.all([
    nube().from("competencias").select("id,codigo,imagen_id,creada_en,vence_en,inicia_en,terminada_en,ganador").order("creada_en", { ascending: false }).limit(200),
    nube().from("competidores").select("competencia_id,asiento,perfil_id,duracion_ms"),
    nube().from("perfiles").select("id,nombre,pais"),
    catalogo(),
  ]);
  if (k.error || c.error || p.error) throw claro((k.error ?? c.error ?? p.error)!.message);
  const perfiles = new Map(p.data.map((v) => [v.id, v]));
  return k.data.map((d) => {
    const dos = c.data.filter((v) => v.competencia_id === d.id), yo = dos.find((v) => v.perfil_id === cuenta.id), el = dos.find((v) => v !== yo), r = el && perfiles.get(el.perfil_id);
    return {
      id: d.id, codigo: d.codigo, vence: Date.parse(d.vence_en), abierto: !d.terminada_en && Date.parse(d.vence_en) > Date.now(), inicio: !!d.inicia_en, fecha: Date.parse(d.terminada_en ?? d.creada_en),
      rival: el ? { nombre: r?.nombre ?? "Cuenta eliminada", pais: r?.pais ?? null } : null, gane: d.ganador === null ? null : d.ganador === yo?.asiento,
      mio: yo?.duracion_ms ?? null, suyo: el?.duracion_ms ?? null, imagen: d.imagen_id && (m.aLocal.get(d.imagen_id) ?? d.imagen_id),
    };
  });
}
export async function misRivales() {
  await iniciar();
  const { data, error } = await nube().from("mis_rivales").select("*").order("ultima_en", { ascending: false });
  if (error) throw claro(error.message);
  return data as Rival[];
}
