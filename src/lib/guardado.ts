// Lo que recuerda la app en este dispositivo: datos en localStorage y fotos en IndexedDB.
// Funciona sin cuenta. Con cuenta es la copia rápida de lo que hay en la nube (ver nube.ts).
import { useSyncExternalStore } from "react";
import { CATALOGO, type Lamina } from "./catalogo";
import { gamaDe, type Color, type Libre } from "./colores";
import { CLAVE, REDUCIDO } from "./guion";
import type { Estado } from "./motor";

export type Partida = Estado & { id: string; fecha: number };
export type Armado = { id: string; lamina: string; titulo: string; cols: number; filas: number; giro: boolean; ms: number; calificacion: number | null; fecha: number; duelo: string | null };
export type Lista = "favorito" | "despues";
export type Datos = {
  partidas: Record<string, Partida>;
  armados: Armado[];
  guardados: Record<Lista, string[]>;
  marcas: Record<string, number>;
  sincronizado: number;
  ajustes: { sonido: boolean; movimiento?: boolean; color?: Color | "libre"; libre?: Libre; oscuro?: boolean };
};

const VACIO: Datos = { partidas: {}, armados: [], guardados: { favorito: [], despues: [] }, marcas: {}, sincronizado: 0, ajustes: { sonido: true } };
let dueno: string | null = null;
let datos: Datos | null = null;
const oyentes = new Set<() => void>();

const abrirCaja = (clave: string): Partial<Datos> => { try { return JSON.parse(localStorage.getItem(clave) ?? "{}"); } catch { return {}; } };
const cajaDe = (d: string | null) => (d ? `${CLAVE}:${d}` : CLAVE);
export const leerDe = (d: string | null): Datos => ({ ...VACIO, ...abrirCaja(cajaDe(d)), ajustes: { ...VACIO.ajustes, ...abrirCaja(CLAVE).ajustes } });
export const leer = (): Datos => (datos ??= leerDe(dueno));

export function escribir(cambio: Partial<Datos>) {
  datos = { ...leer(), ...cambio };
  try {
    localStorage.setItem(cajaDe(dueno), JSON.stringify(datos));
    // Los ajustes son del dispositivo, no de la cuenta.
    if (dueno && cambio.ajustes) localStorage.setItem(CLAVE, JSON.stringify({ ...abrirCaja(CLAVE), ajustes: cambio.ajustes }));
  } catch {
    // Sin espacio o en modo privado: sigue en memoria.
  }
  oyentes.forEach((f) => f());
}

/** Cambia de cuenta (o a "sin cuenta") y muestra solo lo de esa persona. */
export async function cambiarDueno(d: string | null) {
  if (d === dueno) return;
  dueno = d;
  datos = null;
  carga = null;
  ponerMias([]);
  oyentes.forEach((f) => f());
  await cargarMias();
}
export const vaciarSinCuenta = () => { try { localStorage.setItem(CLAVE, JSON.stringify({ ajustes: leer().ajustes })); } catch { /* nada que vaciar */ } };

const suscribir = (f: () => void) => { oyentes.add(f); return () => void oyentes.delete(f); };
export const useDatos = () => useSyncExternalStore(suscribir, leer, () => VACIO);

/** nube.ts se engancha aquí para enterarse de los cambios. */
export const puente: Partial<{
  partida: (p: Partida) => void;
  sinPartida: (id: string) => void;
  armado: (a: Armado, l: Lamina) => void;
  calificacion: (id: string, n: number) => void;
  sinArmado: (id: string) => void;
  lista: (id: string, l: Lista, si: boolean) => void;
  foto: (f: Foto) => Promise<void>;
  nombre: (f: Foto) => Promise<void>;
  sinFoto: (id: string, conHistorial: boolean) => void;
}> = {};

/* ---------- partidas, historial y listas ---------- */

export const partidaDe = (id: string): Partida | undefined => leer().partidas[id];
export function guardarPartida(id: string, e: Estado) {
  const p = { ...e, id, fecha: Date.now() };
  escribir({ partidas: { ...leer().partidas, [id]: p } });
  puente.partida?.(p);
}
export function borrarPartida(id: string) {
  if (!leer().partidas[id]) return;
  const partidas = { ...leer().partidas };
  delete partidas[id];
  escribir({ partidas });
  puente.sinPartida?.(id);
}

const claveMarca = (id: string, total: number, giro: boolean) => `${id}:${total}${giro ? ":giro" : ""}`;
export function mejorMarca(d: Datos, id: string, total: number, giro: boolean): number | undefined {
  const t = d.armados.filter((a) => a.lamina === id && a.cols * a.filas === total && a.giro === giro).map((a) => a.ms), vieja = d.marcas[claveMarca(id, total, giro)];
  if (vieja !== undefined) t.push(vieja);
  return t.length ? Math.min(...t) : undefined;
}
export function registrarArmado(l: Lamina, cols: number, filas: number, giro: boolean, ms: number) {
  const a: Armado = { id: "l-" + uuid(), lamina: l.id, titulo: l.titulo, cols, filas, giro, ms: Math.max(1, Math.round(ms)), calificacion: null, fecha: Date.now(), duelo: null };
  escribir({ armados: [a, ...leer().armados] });
  puente.armado?.(a, l);
  return a.id;
}
export function calificar(id: string, n: number) {
  escribir({ armados: leer().armados.map((a) => (a.id === id ? { ...a, calificacion: n } : a)) });
  puente.calificacion?.(id, n);
}
export function borrarArmado(id: string) {
  escribir({ armados: leer().armados.filter((a) => a.id !== id) });
  puente.sinArmado?.(id);
}
export function alternarGuardado(id: string, l: Lista) {
  const g = leer().guardados, si = !g[l].includes(id);
  escribir({ guardados: { ...g, [l]: si ? [id, ...g[l]] : g[l].filter((v) => v !== id) } });
  puente.lista?.(id, l, si);
}

/* ---------- ajustes del dispositivo ---------- */

export const ponerSonido = (sonido: boolean) => escribir({ ajustes: { ...leer().ajustes, sonido } });
function pintarLibre(l?: Libre) {
  const h = document.documentElement, t = l && (h.dataset.tema === "oscuro" ? l.noche : l.tonos);
  h.removeAttribute("style");
  for (const k in t) h.style.setProperty("--" + k, t[k]);
}
let pausa = 0;
export function ponerColor(color: Color) {
  clearTimeout(pausa);
  pintarLibre();
  document.documentElement.dataset.color = color;
  escribir({ ajustes: { ...leer().ajustes, color } });
}
/** Pinta al momento y guarda al soltar: el selector avisa muchas veces por segundo. */
export function ponerColorLibre(hex: string) {
  const libre = gamaDe(hex);
  pintarLibre(libre);
  document.documentElement.dataset.color = "libre";
  clearTimeout(pausa);
  pausa = window.setTimeout(() => escribir({ ajustes: { ...leer().ajustes, color: "libre", libre } }), 180);
}

let cambios = 0;
/**
 * Cambia entre claro y oscuro. La página se repinta una sola vez y el navegador revela la foto nueva
 * en un círculo que nace en (x, y): lo mueve la tarjeta gráfica, no cada elemento.
 */
export function ponerOscuro(oscuro: boolean, x: number, y: number) {
  const h = document.documentElement, { ajustes } = leer(), turno = ++cambios;
  const pintar = () => { if (oscuro) h.dataset.tema = "oscuro"; else delete h.dataset.tema; if (h.dataset.color === "libre") pintarLibre(gamaDe(ajustes.libre!.hex)); };
  const guardar = () => escribir({ ajustes: { ...leer().ajustes, oscuro } });
  if (!document.startViewTransition) { pintar(); return guardar(); }
  h.dataset.cambio = "";
  const t = document.startViewTransition(pintar), radio = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  void t.ready.then(() => {
    // Con las animaciones quitadas, solo un fundido breve.
    const cuadros = esCalmado() ? { opacity: [0, 1] } : { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radio}px at ${x}px ${y}px)`] };
    h.animate(cuadros, { duration: esCalmado() ? 260 : 460, easing: esCalmado() ? "ease-out" : "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both", pseudoElement: "::view-transition-new(root)" });
  }).catch(() => undefined);
  void t.finished.finally(() => { if (turno === cambios) { delete h.dataset.cambio; guardar(); } });
}
/** Mandan las animaciones del sistema, salvo que aquí se elija otra cosa. */
export const esCalmado = () => !(leer().ajustes.movimiento ?? !matchMedia(REDUCIDO).matches);
export function ponerMovimiento(movimiento: boolean) {
  escribir({ ajustes: { ...leer().ajustes, movimiento } });
  document.documentElement.toggleAttribute("data-calmado", !movimiento);
}
export const useCalmado = () => useSyncExternalStore(suscribir, esCalmado, () => false);

/* ---------- fotos propias ---------- */

export type Foto = { id: string; titulo: string; ancho: number; alto: number; blob: Blob; creada: number; dueno?: string | null; retirada?: boolean;
  /** El nombre cambió aquí y la nube todavía no lo sabe. */
  renombrada?: boolean };
const NINGUNA: Lamina[] = [];
let mias: Lamina[] = NINGUNA;
let carga: Promise<void> | null = null;
const oyentesFotos = new Set<() => void>();
function ponerMias(l: Lamina[]) { mias = l; oyentesFotos.forEach((f) => f()); }

function abrir() {
  return new Promise<IDBDatabase>((ok, mal) => {
    const p = indexedDB.open("piezario", 1);
    p.onupgradeneeded = () => p.result.createObjectStore("fotos", { keyPath: "id" });
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
}
async function pedir<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) {
  const bd = await abrir();
  try {
    return await new Promise<T>((ok, mal) => { const r = f(bd.transaction("fotos", modo).objectStore("fotos")); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  } finally {
    bd.close();
  }
}
export const fotosDe = (d: string | null) => pedir<Foto[]>("readonly", (s) => s.getAll()).then((l) => l.filter((f) => (f.dueno ?? null) === d)).catch(() => [] as Foto[]);
export const ponerFoto = (f: Foto) => pedir("readwrite", (s) => s.put(f)).then(() => undefined, () => undefined);
export const sacarFoto = (id: string) => pedir("readwrite", (s) => s.delete(id)).then(() => undefined, () => undefined);
export const aLamina = (f: Pick<Foto, "id" | "titulo" | "ancho" | "alto" | "blob" | "retirada">): Lamina => ({ id: f.id, titulo: f.titulo, tema: "Mis fotos", ancho: f.ancho, alto: f.alto, src: URL.createObjectURL(f.blob), retirada: f.retirada });

export function cargarMias() {
  const de = dueno;
  return (carga ??= fotosDe(de).then((l) => {
    if (de !== dueno) return;
    const previas = new Map(mias.map((m) => [m.id, m]));
    ponerMias([...mias.filter((m) => !l.some((f) => f.id === m.id)), ...l.sort((a, b) => b.creada - a.creada).map((f) => { const p = previas.get(f.id); return p ? (p.titulo === f.titulo ? p : { ...p, titulo: f.titulo }) : aLamina(f); })]);
  }));
}
export const recargarMias = () => { carga = null; return cargarMias(); };
/** Todas mis fotos; las retiradas solo se usan en el historial. */
export const useMias = () => useSyncExternalStore((f) => { oyentesFotos.add(f); void cargarMias(); return () => void oyentesFotos.delete(f); }, () => mias, () => NINGUNA);

/** Resuelve una imagen de este dispositivo. nube.ts agrega las que solo están en la nube. */
export async function buscarLocal(id: string) {
  const c = CATALOGO.find((l) => l.id === id);
  if (c) return c;
  await cargarMias();
  return mias.find((l) => l.id === id);
}

/** Igual que crypto.randomUUID, que no existe al abrir la app por IP en la red local. */
export function uuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = [...b].map((v) => v.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const LADO = 1700;
/** Ajusta el tamaño, recorta proporciones extremas y guarda la foto. */
export async function agregarFoto(archivo: File): Promise<Lamina> {
  if (archivo.type && !archivo.type.startsWith("image/")) throw new Error("Ese archivo no es una imagen. Prueba con JPG, PNG o WebP.");
  let mapa: ImageBitmap;
  try {
    mapa = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Este navegador no pudo abrir la imagen. Prueba con JPG, PNG o WebP.");
  }
  if (Math.min(mapa.width, mapa.height) < 200) throw new Error("La imagen es muy pequeña: necesita al menos 200 píxeles por lado.");
  const w = Math.min(mapa.width, mapa.height * 2.2), h = Math.min(mapa.height, mapa.width * 2.2), e = LADO / Math.max(w, h);
  const c = document.createElement("canvas");
  c.width = Math.round(w * Math.min(e, 2));
  c.height = Math.round(h * Math.min(e, 2));
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = "high";
  x.drawImage(mapa, (mapa.width - w) / 2, (mapa.height - h) / 2, w, h, 0, 0, c.width, c.height);
  mapa.close();
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.88));
  if (!blob) throw new Error("No se pudo preparar la imagen. Inténtalo de nuevo.");
  const nombre = archivo.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, LARGO_NOMBRE).trim() || "Mi foto";
  const foto: Foto = { id: uuid(), titulo: nombre[0].toLocaleUpperCase("es") + nombre.slice(1), ancho: c.width, alto: c.height, blob, creada: Date.now(), dueno };
  await cargarMias();
  await ponerFoto(foto);
  const l = aLamina(foto);
  ponerMias([l, ...mias]);
  // Con cuenta, también va a la nube; si falla, se reintenta al sincronizar.
  void puente.foto?.(foto).catch(() => undefined);
  return l;
}
export const LARGO_NOMBRE = 40;
/** Se ve al instante; la promesa termina cuando también lo sabe la nube. */
export async function renombrarFoto(id: string, titulo: string) {
  ponerMias(mias.map((l) => (l.id === id ? { ...l, titulo } : l)));
  const f = (await fotosDe(dueno)).find((v) => v.id === id);
  if (!f) return;
  const nueva = { ...f, titulo, renombrada: !!dueno };
  await ponerFoto(nueva);
  // Si falla, se reintenta al sincronizar.
  await puente.nombre?.(nueva).catch(() => undefined);
}
export async function quitarFoto(id: string) {
  const conHistorial = leer().armados.some((a) => a.lamina === id), g = leer().guardados;
  if (conHistorial) {
    const f = (await fotosDe(dueno)).find((v) => v.id === id);
    if (f) await ponerFoto({ ...f, retirada: true });
  } else await sacarFoto(id);
  borrarPartida(id);
  escribir({ guardados: { favorito: g.favorito.filter((v) => v !== id), despues: g.despues.filter((v) => v !== id) } });
  ponerMias(conHistorial ? mias.map((l) => (l.id === id ? { ...l, retirada: true } : l)) : mias.filter((l) => l.id !== id));
  puente.sinFoto?.(id, conHistorial);
}

export function reloj(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), dos = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${dos(m)}:${dos(s % 60)}` : `${m}:${dos(s % 60)}`;
}
