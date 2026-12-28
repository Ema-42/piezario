// Colores principales que se pueden elegir. Los tonos de cada uno están al inicio de globals.css.
export const COLORES = [["verde", "Verde", "#9bd45c"], ["azul", "Azul", "#7cc4f5"], ["amarillo", "Amarillo", "#ffd23f"], ["rosa", "Rosa", "#ffa3b8"], ["lila", "Lila", "#c3a6f5"]] as const;
export type Color = (typeof COLORES)[number][0];

/* ---------- color libre: toda la gama sale de un solo color ---------- */

type Lch = [l: number, c: number, h: number];
const lineal = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), curva = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const canales = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const aHex = (rgb: number[]) => "#" + rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");

function aLch(hex: string): Lch {
  const [r, g, b] = canales(hex).map((v) => lineal(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(x, y), Math.atan2(y, x)];
}
/** De vuelta a hexadecimal; si el tono no cabe en pantalla, baja la saturación hasta que quepa. */
function deLch([L, C, h]: Lch): string {
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  if (C > 0.002 && rgb.some((v) => v < -0.002 || v > 1.002)) return deLch([L, C * 0.94, h]);
  return aHex(rgb.map((v) => curva(Math.max(0, v))));
}
const luz = (hex: string) => { const [r, g, b] = canales(hex).map((v) => lineal(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contraste = (a: string, b: string) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** `noche` es la misma gama para el modo oscuro; falta en lo guardado antes de que existiera. */
export type Libre = { hex: string; tonos: Record<string, string>; noche?: Record<string, string> };

/** Mismo tono con la luz invertida: fondos hondos y textos claros. */
export function nocheDe(hex: string): Record<string, string> {
  const [, C, h0] = aLch(hex), g = ((h0 * 180) / Math.PI + 360) % 360;
  // Un amarillo oscuro se ve oliva sucio: se lleva hacia bronce.
  const h = g > 72 && g < 112 ? (70 * Math.PI) / 180 : h0, con = (l: number, tope: number) => deLch([l, Math.min(C, tope), h]);
  const calido = C > 0.05 && (g > 335 || g < 75);
  return {
    principal: con(0.39, 0.085), "principal-claro": con(0.48, 0.09), "tinta-rgb": canales(con(0.95, 0.015)).join(" "), "tinta-media": con(0.8, 0.035),
    mesa: con(0.29, 0.035), "mesa-honda": con(0.47, 0.065), fondo: con(0.255, 0.02), "fondo-hondo": con(0.34, 0.032), apagado: con(0.62, 0.035),
    blanco: con(0.2, 0.016), hueco: con(0.15, 0.02), acento: calido ? "#c4a5ff" : "#ff8560",
  };
}

export function gamaDe(hex: string): Libre {
  const [L, C, h] = aLch(hex), con = (l: number, tope: number) => deLch([l, Math.min(C, tope), h]);
  const tinta = con(0.225, 0.065);
  // Un color muy oscuro se aclara lo justo para que el texto encima se lea.
  let l = L, principal = hex;
  while (contraste(principal, tinta) < 4.6 && l < 1) { l += 0.01; principal = deLch([l, C, h]); }
  const grados = ((h * 180) / Math.PI + 360) % 360, calido = C > 0.05 && (grados > 335 || grados < 75);
  return {
    hex,
    noche: nocheDe(hex),
    tonos: {
      principal, "principal-claro": deLch([l + (1 - l) * 0.42, C * 0.65, h]), "tinta-rgb": canales(tinta).join(" "), "tinta-media": con(0.45, 0.075),
      mesa: con(0.91, 0.04), "mesa-honda": con(0.77, 0.08), fondo: con(0.965, 0.014), "fondo-hondo": con(0.895, 0.035), apagado: con(0.65, 0.05),
      // El acento contrasta con el principal: coral, o morado cuando el principal ya es cálido.
      acento: calido ? "#6d28c9" : "#d4431c",
    },
  };
}
