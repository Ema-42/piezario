// Geometría del corte: rejillas posibles y contorno de cada pieza.

export type Rejilla = { cols: number; filas: number; total: number };
type Punto = [number, number];
/** Diez puntos: inicio y tres curvas de Bézier. `null` = lado recto (orilla). */
type Lado = Punto[] | null;

export const MIN_PIEZAS = 6;
export const MAX_PIEZAS = 1000;
/** Por lado. La base de datos tiene el mismo tope, así que las imágenes muy alargadas no llegan a 1000. */
const MAX_LADO = 40;

export function azarCon(semilla: number) {
  let s = semilla | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function semillaDe(texto: string) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return h | 0;
}

/** Todas las cantidades que dan piezas casi cuadradas para esa proporción. */
export function rejillasPara(aspecto: number): Rejilla[] {
  const mejor = new Map<number, { r: Rejilla; e: number }>();
  for (let filas = 2; filas <= MAX_LADO; filas++) {
    for (let cols = 2; cols <= MAX_LADO; cols++) {
      const total = cols * filas;
      if (total < MIN_PIEZAS || total > MAX_PIEZAS) continue;
      const e = Math.abs(Math.log((aspecto * filas) / cols));
      if (e > 0.2) continue;
      const previo = mejor.get(total);
      if (!previo || e < previo.e) mejor.set(total, { r: { cols, filas, total }, e });
    }
  }
  return [...mejor.values()].map((m) => m.r).sort((a, b) => a.total - b.total);
}

export function masCercana(opciones: Rejilla[], total: number) {
  let i = 0;
  opciones.forEach((o, j) => {
    if (Math.abs(o.total - total) < Math.abs(opciones[i].total - total)) i = j;
  });
  return i;
}

export class Corte {
  readonly cw: number;
  readonly ch: number;
  readonly min: number;
  private h: Lado[][] = [];
  private v: Lado[][] = [];

  constructor(readonly ancho: number, readonly alto: number, readonly cols: number, readonly filas: number, semilla: number) {
    this.cw = ancho / cols;
    this.ch = alto / filas;
    this.min = Math.min(this.cw, this.ch);
    const r = azarCon(semilla);
    for (let f = 0; f <= filas; f++) {
      this.h.push(Array.from({ length: cols }, (_, c) =>
        f === 0 || f === filas ? null : this.lado([c * this.cw, f * this.ch], [(c + 1) * this.cw, f * this.ch], r)));
    }
    for (let c = 0; c <= cols; c++) {
      this.v.push(Array.from({ length: filas }, (_, f) =>
        c === 0 || c === cols ? null : this.lado([c * this.cw, f * this.ch], [c * this.cw, (f + 1) * this.ch], r)));
    }
  }

  private lado(a: Punto, b: Punto, r: () => number): Punto[] {
    const j = () => (r() - 0.5) * 0.07;
    const signo = r() < 0.5 ? 1 : -1;
    const t = 0.095 + r() * 0.012;
    const [A, B, C, D, E] = [j(), j(), j(), j(), j()];
    const guia: Punto[] = [
      [0, 0], [0.2, A], [0.5 + B + D, -t + C], [0.5 - t + B, t + C],
      [0.5 - 2 * t + B - D, 3 * t + C], [0.5 + 2 * t + B - D, 3 * t + C], [0.5 + t + B, t + C],
      [0.5 + B + D, -t + C], [0.8, E], [1, 0],
    ];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    const nx = (-dy / l) * signo * this.min, ny = (dx / l) * signo * this.min;
    return guia.map(([u, w]) => [a[0] + dx * u + nx * w, a[1] + dy * u + ny * w]);
  }

  private tramo(l: Lado, fin: Punto, alReves: boolean) {
    const n = (v: number) => Math.round(v * 100) / 100;
    if (!l) return `L${n(fin[0])} ${n(fin[1])}`;
    const p = alReves ? [...l].reverse() : l;
    let d = "";
    for (let i = 1; i < 10; i += 3) d += `C${n(p[i][0])} ${n(p[i][1])} ${n(p[i + 1][0])} ${n(p[i + 1][1])} ${n(p[i + 2][0])} ${n(p[i + 2][1])}`;
    return d;
  }

  /** Contorno de una pieza, en coordenadas de la imagen armada. */
  contorno(i: number) {
    const c = i % this.cols, f = Math.floor(i / this.cols);
    const x0 = c * this.cw, x1 = x0 + this.cw, y0 = f * this.ch, y1 = y0 + this.ch;
    return `M${x0} ${y0}` + this.tramo(this.h[f][c], [x1, y0], false) + this.tramo(this.v[c + 1][f], [x1, y1], false) +
      this.tramo(this.h[f + 1][c], [x0, y1], true) + this.tramo(this.v[c][f], [x0, y0], true) + "Z";
  }

  /** Todas las líneas interiores en un solo trazo, para la vista previa. */
  lineas() {
    let d = "";
    for (const grupo of [this.h, this.v]) for (const fila of grupo) for (const l of fila) if (l) d += `M${l[0][0].toFixed(1)} ${l[0][1].toFixed(1)}` + this.tramo(l, l[9], false);
    return d;
  }
}
