// Mesas de competencias y del reto: permiten recargar la página sin perder lo colocado.
import type { Estado } from "./motor";

const PREFIJO = "piezario:mesa:", DURA = 26 * 3600e3;

export function leerMesa(clave: string): Estado | null {
  try { return (JSON.parse(localStorage.getItem(PREFIJO + clave) ?? "null") as { e: Estado } | null)?.e ?? null; } catch { return null; }
}
export function ponerMesa(clave: string, e: Estado) {
  try {
    // De paso, limpia las que ya vencieron.
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIJO) && Date.now() - (JSON.parse(localStorage.getItem(k)!)?.t ?? 0) > DURA) localStorage.removeItem(k);
    localStorage.setItem(PREFIJO + clave, JSON.stringify({ t: Date.now(), e }));
  } catch { /* sin espacio: se sigue jugando igual */ }
}
export const quitarMesa = (clave: string) => localStorage.removeItem(PREFIJO + clave);
