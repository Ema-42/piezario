// Motor del rompecabezas: todo se dibuja en un solo <canvas>.
//
// Coordenadas: cada pieza vive en el espacio de la imagen ya armada. Un grupo se
// coloca en la mesa con  mesa = Giro(rot) · p + (x, y),  así que está resuelto
// cuando rot = 0 y (x, y) = (0, 0), y dos grupos encajan entre sí cuando
// comparten rot y (x, y).
import { azarCon, Corte } from "./corte";
import type { Sonido } from "./sonido";

export type Estado = {
  cols: number;
  filas: number;
  rotar: boolean;
  ms: number;
  fijas: number[];
  grupos: { x: number; y: number; rot: number; piezas: number[] }[];
  bandeja: [pieza: number, rot: number][];
};
export type Resumen = { colocadas: number; total: number; enBandeja: number; sueltas: number };
type Rect = { x: number; y: number; w: number; h: number };
type Avisos = {
  cambio: (r: Resumen) => void;
  guardar: (e: Estado) => void;
  sonido: (s: Sonido, avance: number) => void;
  fin: (ms: number) => void;
};
type Opciones = { imagen: HTMLImageElement; ancho: number; alto: number; cols: number; filas: number; rotar: boolean; semilla: number; revoltijo?: number; previo: Estado | null; calmado: boolean };

type Grupo = { x: number; y: number; rot: number; piezas: number[]; giro: { x: number; y: number; ang: number } | null };
type Ficha = {
  pieza: number; rot: number; ang: number;
  u: number; v: number; // posición dentro del contenido de la bandeja
  vuelo: { t0: number; dur: number; x: number; y: number; k: number; rot: number } | null;
};
type Molde = { cx: number; cy: number; bx: number; by: number; bw: number; bh: number; trazo: Path2D; foto: HTMLCanvasElement; sombra: HTMLCanvasElement };
type Mano = { g: Grupo; qx: number; qy: number; px: number; py: number; k: number; alza: number; alzaMeta: number; ang: number; id: number; x0: number; y0: number; t0: number; movido: boolean; deBandeja: boolean };
type Gesto =
  | { tipo: "mesa"; id: number; x: number; y: number }
  | { tipo: "bandeja"; id: number; ficha: Ficha | null; x0: number; y0: number; x: number; y: number; t0: number; ut: number; desliza: boolean; tactil: boolean }
  | { tipo: "pellizco"; d: number; mx: number; my: number };

const CUARTO = Math.PI / 2;
const ESC_SOMBRA = 0.3;
const suaviza = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const limita = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const gira = (rot: number, x: number, y: number): [number, number] =>
  rot === 0 ? [x, y] : rot === 1 ? [-y, x] : rot === 2 ? [-x, -y] : [y, -x];

/** El color elegido, leído de la hoja de estilos. */
function tonos() {
  const css = getComputedStyle(document.documentElement), v = (n: string) => css.getPropertyValue("--" + n).trim(), tinta = v("tinta-rgb");
  return { acento: v("acento"), marco: v("mesa-honda"), tablero: v("fondo"), sombra: `rgb(${v("sombra-rgb")} / 0.62)`, papel: [v("principal"), v("acento"), `rgb(${tinta})`, v("mesa-honda"), "#ffffff", v("oro")] };
}

export class Motor {
  private ctx: CanvasRenderingContext2D;
  private tono = tonos();
  private corte: Corte;
  private total: number;
  private moldes: Molde[] = [];
  private tablero: HTMLCanvasElement;
  private grupos: Grupo[] = [];
  private grupoDe: (Grupo | null)[];
  private fija: Uint8Array;
  private colocadas = 0;
  private offX: Float32Array;
  private offY: Float32Array;
  private asentando: number[] = [];
  private destellos: { pieza: number; t0: number }[] = [];
  private bandeja: Ficha[] = [];
  private visibles: Ficha[] = [];
  private soloBordes = false;

  private W = 0;
  private H = 0;
  private dpr = 1;
  private mesa: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private caja: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private eje: "x" | "y" = "y";
  private carriles = 2;
  private celda = 100;
  private kb = 1; // escala de las piezas en la bandeja
  private rollo = 0;
  private inercia = 0;

  private cam = { s: 1, x: 0, y: 0 };
  private meta: { s: number; x: number; y: number } | null = null;
  private camLibre = false;
  private punteros = new Map<number, { x: number; y: number }>();
  private mano: Mano | null = null;
  private gesto: Gesto | null = null;
  private toque = { t: 0, x: 0, y: 0 };
  private larga = 0;

  private guia = 0;
  private guiaMeta = 0;
  private pista: { pieza: number; t0: number } | null = null;
  private ola = 0;
  private papel: { x: number; y: number; vx: number; vy: number; a: number; va: number; c: string; t: number }[] = [];

  private marco = 0;
  private antes = 0;
  private corriendo = false;
  private ms = 0;
  private desde = 0;
  private terminado = false;
  private espera = 0;
  private quita: (() => void)[] = [];

  constructor(private lienzo: HTMLCanvasElement, private op: Opciones, private avisos: Avisos) {
    this.ctx = lienzo.getContext("2d")!;
    this.corte = new Corte(op.ancho, op.alto, op.cols, op.filas, op.semilla);
    this.total = op.cols * op.filas;
    this.grupoDe = new Array(this.total).fill(null);
    this.fija = new Uint8Array(this.total);
    this.offX = new Float32Array(this.total);
    this.offY = new Float32Array(this.total);
    this.tablero = document.createElement("canvas");
    this.tablero.width = op.ancho;
    this.tablero.height = op.alto;
  }

  /* ---------- preparación ---------- */

  /** Recorta las piezas por tandas para no congelar la página. */
  async cortar(progreso: (p: number) => void, cancelado: () => boolean) {
    const canal = new MessageChannel();
    const respira = () => new Promise<void>((ok) => { canal.port1.onmessage = () => ok(); canal.port2.postMessage(0); });
    let t = performance.now();
    for (let i = 0; i < this.total; i++) {
      this.moldes.push(this.moldear(i));
      if (performance.now() - t > 14) {
        progreso((i + 1) / this.total);
        await respira();
        if (cancelado()) break;
        t = performance.now();
      }
    }
    canal.port1.close();
    progreso(1);
  }

  private moldear(i: number): Molde {
    const { cw, ch, min, cols } = this.corte;
    const c = i % cols, f = Math.floor(i / cols), aire = Math.ceil(min * 0.34);
    const bx = Math.floor(c * cw) - aire, by = Math.floor(f * ch) - aire;
    const bw = Math.ceil(cw) + aire * 2 + 1, bh = Math.ceil(ch) + aire * 2 + 1;
    const trazo = new Path2D(this.corte.contorno(i));
    const foto = document.createElement("canvas");
    foto.width = bw;
    foto.height = bh;
    const x = foto.getContext("2d")!;
    x.translate(-bx, -by);
    const sx = Math.max(0, bx), sy = Math.max(0, by), sw = Math.min(this.op.ancho, bx + bw) - sx, sh = Math.min(this.op.alto, by + bh) - sy;
    const ex = this.op.imagen.naturalWidth / this.op.ancho, ey = this.op.imagen.naturalHeight / this.op.alto;
    // La silueta va medio píxel más ancha para que no queden rendijas entre vecinas.
    x.fill(trazo);
    x.lineWidth = 1;
    x.stroke(trazo);
    x.globalCompositeOperation = "source-in";
    x.drawImage(this.op.imagen, sx * ex, sy * ey, sw * ex, sh * ey, sx, sy, sw, sh);
    x.globalCompositeOperation = "source-over";
    x.clip(trazo);
    const g = limita(min * 0.022, 0.8, 3);
    x.lineWidth = g * 1.5;
    x.translate(g * 0.6, g * 0.6);
    x.strokeStyle = "rgba(255,255,255,.42)";
    x.stroke(trazo);
    x.translate(-g * 1.2, -g * 1.2);
    x.strokeStyle = "rgba(6,20,30,.36)";
    x.stroke(trazo);

    const sombra = document.createElement("canvas");
    sombra.width = Math.ceil(bw * ESC_SOMBRA);
    sombra.height = Math.ceil(bh * ESC_SOMBRA);
    const s = sombra.getContext("2d")!;
    s.shadowColor = this.tono.sombra;
    s.shadowBlur = min * ESC_SOMBRA * 0.12;
    s.shadowOffsetX = 5000;
    s.scale(ESC_SOMBRA, ESC_SOMBRA);
    s.translate(-bx - 5000 / ESC_SOMBRA, -by);
    s.fill(trazo);
    return { cx: (c + 0.5) * cw, cy: (f + 0.5) * ch, bx, by, bw, bh, trazo, foto, sombra };
  }

  iniciar() {
    const { previo, rotar, calmado } = this.op;
    if (previo) {
      this.ms = previo.ms;
      for (const p of previo.fijas) { this.fija[p] = 1; this.colocadas++; this.hornear(p); }
      for (const g of previo.grupos) this.agrega({ ...g, piezas: [...g.piezas], giro: null });
      this.bandeja = previo.bandeja.map(([pieza, rot]) => this.ficha(pieza, rot));
    } else {
      const orden = Array.from({ length: this.total }, (_, i) => i), r = azarCon(this.op.revoltijo ?? (Math.random() * 2 ** 31) | 0);
      for (let i = orden.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [orden[i], orden[j]] = [orden[j], orden[i]]; }
      this.bandeja = orden.map((p) => this.ficha(p, rotar ? Math.floor(r() * 4) : 0));
    }
    this.filtrar(true);
    if (!previo && !calmado) {
      const t = performance.now() + 750;
      this.bandeja.forEach((f, i) => {
        const m = this.moldes[f.pieza];
        f.vuelo = { t0: t + (i / this.total) * 900, dur: 760, x: this.cam.s * m.cx + this.cam.x, y: this.cam.s * m.cy + this.cam.y, k: this.cam.s, rot: 0 };
      });
    }
    this.desde = performance.now();
    this.escuchar();
    this.avisar(false);
    this.pedir();
  }

  private ficha(pieza: number, rot: number): Ficha {
    return { pieza, rot, ang: 0, u: -1, v: -1, vuelo: null };
  }

  private agrega(g: Grupo) {
    this.grupos.push(g);
    for (const p of g.piezas) this.grupoDe[p] = g;
  }

  destruir() {
    cancelAnimationFrame(this.marco);
    clearTimeout(this.espera);
    clearTimeout(this.larga);
    if (this.quita.length && !this.terminado) this.avisos.guardar(this.serializar());
    this.quita.forEach((q) => q());
    this.quita = [];
    this.corriendo = false;
  }

  /* ---------- medidas ---------- */

  medir(w: number, h: number, mesa: Rect, caja: Rect, eje: "x" | "y") {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = w;
    this.H = h;
    this.dpr = dpr;
    this.lienzo.width = Math.round(w * dpr);
    this.lienzo.height = Math.round(h * dpr);
    // Al girar el dispositivo cambia todo el espacio: se vuelve a encuadrar.
    if (eje !== this.eje) { this.camLibre = false; this.rollo = 0; }
    this.mesa = mesa;
    this.caja = caja;
    this.eje = eje;
    if (eje === "x") {
      this.carriles = caja.h > 140 ? 2 : 1;
      this.celda = caja.h / this.carriles;
    } else {
      this.carriles = Math.max(1, Math.round(caja.w / 112));
      this.celda = caja.w / this.carriles;
    }
    this.kb = (this.celda * 0.6) / Math.max(this.corte.cw, this.corte.ch);
    for (const f of this.bandeja) f.u = -1;
    if (!this.camLibre || this.terminado) this.encuadrar(this.moldes.length > 0 && this.marco > 0);
    if (this.quita.length) this.pintar(performance.now());
    this.pedir();
  }

  encuadrar(animado = true) {
    const m = this.mesa, aire = Math.max(14, Math.min(m.w, m.h) * 0.06);
    const s = Math.min((m.w - aire * 2) / this.op.ancho, (m.h - aire * 2) / this.op.alto);
    const meta = { s, x: m.x + (m.w - this.op.ancho * s) / 2, y: m.y + (m.h - this.op.alto * s) / 2 };
    this.camLibre = false;
    this.acercarSueltas(meta);
    if (animado && !this.op.calmado) this.meta = meta;
    else { this.cam = meta; this.meta = null; }
    this.pedir();
  }

  /** Lo que quedó fuera de la vista (al girar la pantalla o seguir en otro dispositivo) vuelve a la mesa. */
  private acercarSueltas(c: { s: number; x: number; y: number }) {
    if (!this.moldes.length || this.mesa.w < 50) return;
    const m = this.mesa, aire = Math.min(this.corte.min * c.s * 0.5, m.w / 4, m.h / 4);
    for (const g of this.grupos) {
      if (g === this.mano?.g) continue;
      let sx = 0, sy = 0;
      for (const p of g.piezas) { const [x, y] = this.centro(g, p); sx += x; sy += y; }
      const x = (sx / g.piezas.length) * c.s + c.x, y = (sy / g.piezas.length) * c.s + c.y;
      const dx = (limita(x, m.x + aire, m.x + m.w - aire) - x) / c.s, dy = (limita(y, m.y + aire, m.y + m.h - aire) - y) / c.s;
      if (!dx && !dy) continue;
      g.x += dx;
      g.y += dy;
      if (this.op.calmado) continue;
      const [ox, oy] = gira((4 - g.rot) % 4, -dx, -dy);
      for (const p of g.piezas) { this.offX[p] += ox; this.offY[p] += oy; }
    }
  }

  zoom(factor: number, x = this.mesa.x + this.mesa.w / 2, y = this.mesa.y + this.mesa.h / 2, animado = false) {
    const c = animado && this.meta ? this.meta : this.cam;
    const base = Math.min(this.mesa.w / this.op.ancho, this.mesa.h / this.op.alto);
    const s = limita(c.s * factor, base * 0.45, Math.max(base * 5, 1.6)), q = s / c.s;
    const nueva = this.acota({ s, x: x - (x - c.x) * q, y: y - (y - c.y) * q });
    this.camLibre = true;
    if (animado && !this.op.calmado) this.meta = nueva;
    else { this.cam = nueva; this.meta = null; }
    this.pedir();
  }

  private acota(c: { s: number; x: number; y: number }) {
    const m = this.mesa, w = this.op.ancho * c.s, h = this.op.alto * c.s, min = 90;
    return { s: c.s, x: limita(c.x, m.x - w + min, m.x + m.w - min), y: limita(c.y, m.y - h + min, m.y + m.h - min) };
  }

  /* ---------- órdenes desde la interfaz ---------- */

  verGuia(si: boolean) { this.guiaMeta = si ? 1 : 0; this.pedir(); }

  verSoloBordes(si: boolean) { this.soloBordes = si; this.rollo = 0; this.filtrar(); this.pedir(); }

  mezclar() {
    for (let i = this.bandeja.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.bandeja[i], this.bandeja[j]] = [this.bandeja[j], this.bandeja[i]]; }
    this.filtrar();
    this.avisar();
    this.pedir();
  }

  /** Devuelve a la bandeja las piezas sueltas que no están unidas a otra. */
  recoger() {
    const t = performance.now();
    const solas = this.grupos.filter((g) => g.piezas.length === 1);
    solas.forEach((g, i) => {
      const p = g.piezas[0], [x, y] = this.centro(g, p), f = this.ficha(p, g.rot);
      f.vuelo = { t0: t + i * 25, dur: 480, x: x * this.cam.s + this.cam.x, y: y * this.cam.s + this.cam.y, k: this.cam.s, rot: g.rot };
      this.grupoDe[p] = null;
      this.bandeja.unshift(f);
    });
    if (!solas.length) return;
    this.grupos = this.grupos.filter((g) => g.piezas.length > 1);
    this.rollo = 0;
    this.filtrar();
    this.avisos.sonido("suelta", 0);
    this.avisar();
    this.pedir();
  }

  darPista() {
    const f = this.visibles[0] ?? this.bandeja[0];
    let pieza: number | undefined = f?.pieza;
    if (f && this.visibles.includes(f)) {
      // Mejor una pieza que toque algo ya colocado.
      const buena = this.visibles.find((v) => this.vecinas(v.pieza).some((n) => this.fija[n]));
      const elegida = buena ?? this.visibles.find((v) => this.esBorde(v.pieza)) ?? f;
      pieza = elegida.pieza;
      const i = this.visibles.indexOf(elegida), largo = this.eje === "x" ? this.caja.w : this.caja.h;
      this.rollo = this.topeRollo(Math.floor(i / this.carriles) * this.celda - largo / 2 + this.celda / 2);
    } else if (pieza === undefined) {
      pieza = this.grupos.find((g) => g !== this.mano?.g)?.piezas[0];
    }
    if (pieza === undefined) return;
    this.pista = { pieza, t0: performance.now() };
    this.pedir();
  }

  girar() {
    if (!this.op.rotar || !this.mano) return;
    this.mano.g.rot = (this.mano.g.rot + 1) % 4;
    this.mano.ang -= CUARTO;
    this.avisos.sonido("gira", 0);
    this.colocarMano();
    this.pedir();
  }

  tiempo() { return this.terminado || !this.quita.length || document.hidden ? this.ms : this.ms + performance.now() - this.desde; }

  serializar(): Estado {
    const r = (n: number) => Math.round(n * 10) / 10;
    const fijas: number[] = [];
    this.fija.forEach((v, i) => v && fijas.push(i));
    return {
      cols: this.op.cols, filas: this.op.filas, rotar: this.op.rotar, ms: Math.round(this.tiempo()), fijas,
      grupos: this.grupos.map((g) => ({ x: r(g.x), y: r(g.y), rot: g.rot, piezas: g.piezas })),
      bandeja: this.bandeja.map((f) => [f.pieza, f.rot]),
    };
  }

  /* ---------- reglas ---------- */

  private esBorde(p: number) {
    const c = p % this.op.cols, f = Math.floor(p / this.op.cols);
    return c === 0 || f === 0 || c === this.op.cols - 1 || f === this.op.filas - 1;
  }

  private vecinas(p: number) {
    const c = p % this.op.cols, f = Math.floor(p / this.op.cols), v: number[] = [];
    if (c > 0) v.push(p - 1);
    if (c < this.op.cols - 1) v.push(p + 1);
    if (f > 0) v.push(p - this.op.cols);
    if (f < this.op.filas - 1) v.push(p + this.op.cols);
    return v;
  }

  private centro(g: Grupo, p: number): [number, number] {
    const m = this.moldes[p], [x, y] = gira(g.rot, m.cx, m.cy);
    return [x + g.x, y + g.y];
  }

  private avisar(guardar = true) {
    this.avisos.cambio({ colocadas: this.colocadas, total: this.total, enBandeja: this.bandeja.length, sueltas: this.grupos.filter((g) => g.piezas.length === 1 && g !== this.mano?.g).length });
    if (!guardar || this.terminado) return;
    clearTimeout(this.espera);
    this.espera = window.setTimeout(() => { if (!this.mano) this.avisos.guardar(this.serializar()); }, 400);
  }

  private encajar(g: Grupo) {
    const min = this.corte.min, tol = Math.max(min * 0.24, Math.min(14 / this.cam.s, min * 0.42));
    let unio = false;
    for (let sigue = true; sigue; ) {
      sigue = false;
      if (g.rot === 0 && Math.hypot(g.x, g.y) < tol * 1.2) return this.fijar(g);
      busca: for (const p of g.piezas) for (const n of this.vecinas(p)) {
        const h = this.grupoDe[n];
        if (!h || h === g || h.rot !== g.rot || Math.hypot(h.x - g.x, h.y - g.y) > tol) continue;
        const [grande, chico] = h.piezas.length >= g.piezas.length ? [h, g] : [g, h];
        const [dx, dy] = gira((4 - g.rot) % 4, chico.x - grande.x, chico.y - grande.y);
        for (const q of chico.piezas) { this.offX[q] += dx; this.offY[q] += dy; this.grupoDe[q] = grande; }
        const t0 = performance.now();
        this.destellos.push({ pieza: p, t0 }, { pieza: n, t0 });
        grande.piezas.push(...chico.piezas);
        this.grupos = this.grupos.filter((v) => v !== chico);
        g = grande;
        unio = sigue = true;
        break busca;
      }
    }
    if (g.piezas.length === this.total) {
      // Armado completo pero fuera del marco: lo llevamos a su sitio.
      if (g.rot === 0) return this.fijar(g);
    }
    this.avisos.sonido(unio ? "une" : "suelta", 0);
    this.avisar();
  }

  private fijar(g: Grupo) {
    const t0 = performance.now();
    this.grupos = this.grupos.filter((v) => v !== g);
    g.piezas.forEach((p, i) => {
      this.offX[p] += g.x;
      this.offY[p] += g.y;
      this.grupoDe[p] = null;
      this.fija[p] = 1;
      this.asentando.push(p);
      this.destellos.push({ pieza: p, t0: t0 + Math.min(i * 12, 300) });
    });
    this.colocadas += g.piezas.length;
    this.avisos.sonido("encaja", this.colocadas / this.total);
    if (this.colocadas === this.total) this.terminar();
    else this.avisar();
  }

  private terminar() {
    this.ms = this.tiempo();
    this.terminado = true;
    clearTimeout(this.espera);
    this.avisar(false);
    this.guiaMeta = 0;
    this.pista = null;
    window.setTimeout(() => {
      this.avisos.sonido("fin", 1);
      this.avisos.fin(this.ms);
      this.ola = performance.now() + 250;
      if (!this.op.calmado) {
        for (let i = 0; i < 170; i++) {
          const lado = i % 2;
          this.papel.push({ x: lado ? this.W + 10 : -10, y: this.H * (0.45 + Math.random() * 0.3), vx: (lado ? -1 : 1) * (240 + Math.random() * 620), vy: -380 - Math.random() * 620, a: Math.random() * 6, va: (Math.random() - 0.5) * 14, c: this.tono.papel[i % this.tono.papel.length], t: 7 + Math.random() * 9 });
        }
      }
      this.pedir();
    }, 420);
  }

  private hornear(p: number) {
    const m = this.moldes[p];
    this.tablero.getContext("2d")!.drawImage(m.foto, m.bx, m.by);
  }

  /* ---------- bandeja ---------- */

  private filtrar(alInstante = false) {
    this.visibles = this.soloBordes ? this.bandeja.filter((f) => this.esBorde(f.pieza)) : this.bandeja;
    if (alInstante) for (const f of this.bandeja) f.u = -1;
    this.rollo = this.topeRollo(this.rollo);
  }

  private topeRollo(v: number) {
    const largo = Math.ceil(this.visibles.length / this.carriles) * this.celda + 12;
    return limita(v, 0, Math.max(0, largo - (this.eje === "x" ? this.caja.w : this.caja.h)));
  }

  private lugar(i: number): [number, number] {
    const carril = (i % this.carriles) * this.celda + this.celda / 2, largo = Math.floor(i / this.carriles) * this.celda + this.celda / 2 + 6;
    return this.eje === "x" ? [largo, carril] : [carril, largo];
  }

  private enPantalla(f: Ficha): [number, number] {
    return [this.caja.x + f.u - (this.eje === "x" ? this.rollo : 0), this.caja.y + f.v - (this.eje === "y" ? this.rollo : 0)];
  }

  private sobreBandeja(x: number, y: number) {
    const c = this.caja;
    return !this.terminado && x >= c.x - 4 && x <= c.x + c.w + 4 && y >= c.y - 34 && y <= c.y + c.h + 40;
  }

  private indiceEn(x: number, y: number) {
    const u = x - this.caja.x + (this.eje === "x" ? this.rollo : 0), v = y - this.caja.y + (this.eje === "y" ? this.rollo : 0);
    const largo = Math.floor(((this.eje === "x" ? u : v) - 6) / this.celda), carril = limita(Math.floor((this.eje === "x" ? v : u) / this.celda), 0, this.carriles - 1);
    return largo * this.carriles + carril;
  }

  /** (x0, y0) es donde empezó el gesto: así un arrastre rápido no descentra la pieza. */
  private sacar(f: Ficha, x0: number, y0: number, x: number, y: number, id: number, tactil: boolean) {
    const m = this.moldes[f.pieza], [sx, sy] = this.enPantalla(f);
    const [dx, dy] = gira((4 - f.rot) % 4, (x0 - sx) / this.kb, (y0 - sy) / this.kb);
    const lim = this.corte.min * 0.45;
    const g: Grupo = { x: 0, y: 0, rot: f.rot, piezas: [f.pieza], giro: null };
    this.bandeja = this.bandeja.filter((v) => v !== f);
    this.filtrar();
    this.agrega(g);
    this.tomar(g, m.cx + limita(dx, -lim, lim), m.cy + limita(dy, -lim, lim), x, y, id, tactil, this.kb, true);
  }

  private tomar(g: Grupo, qx: number, qy: number, x: number, y: number, id: number, tactil: boolean, k: number, deBandeja: boolean) {
    // Al frente de la pila.
    this.grupos = this.grupos.filter((v) => v !== g);
    this.grupos.push(g);
    const alzaMeta = tactil ? limita(this.corte.min * this.cam.s * 0.7, 26, 58) : 0;
    this.mano = { g, qx, qy, px: x, py: y, k, alza: 0, alzaMeta, ang: 0, id, x0: x, y0: y, t0: performance.now(), movido: deBandeja, deBandeja };
    this.gesto = null;
    this.pista = null;
    this.avisos.sonido("toma", 0);
    this.colocarMano();
    this.pedir();
  }

  private colocarMano() {
    const h = this.mano!;
    const [rx, ry] = gira(h.g.rot, h.qx, h.qy);
    h.g.x = (h.px - this.cam.x) / this.cam.s - rx;
    h.g.y = (h.py - h.alza - this.cam.y) / this.cam.s - ry;
  }

  private soltar() {
    const h = this.mano;
    if (!h) return;
    this.mano = null;
    const g = h.g;
    if (!h.movido) {
      // Fue un toque: en modo giro, la pieza da un cuarto de vuelta en su lugar.
      if (this.op.rotar && performance.now() - h.t0 < 320) {
        const p = this.piezaEn(g, h.qx, h.qy) ?? g.piezas[0], [cx, cy] = this.centro(g, p);
        const [nx, ny] = gira(1, g.x - cx, g.y - cy);
        g.x = cx + nx;
        g.y = cy + ny;
        g.rot = (g.rot + 1) % 4;
        g.giro = { x: cx, y: cy, ang: (g.giro?.ang ?? 0) - CUARTO };
        this.avisos.sonido("gira", 0);
      }
      this.encajar(g);
    } else if (g.piezas.length === 1 && this.sobreBandeja(h.px, h.py)) {
      const p = g.piezas[0], f = this.ficha(p, g.rot), ref = this.visibles[limita(this.indiceEn(h.px, h.py), 0, this.visibles.length)];
      this.grupos = this.grupos.filter((v) => v !== g);
      this.grupoDe[p] = null;
      f.vuelo = { t0: performance.now(), dur: 220, x: h.px, y: h.py - h.alza, k: h.k, rot: g.rot };
      const i = ref ? this.bandeja.indexOf(ref) : this.bandeja.length;
      this.bandeja = [...this.bandeja.slice(0, i), f, ...this.bandeja.slice(i)];
      this.filtrar();
      this.avisos.sonido("suelta", 0);
      this.avisar();
    } else this.encajar(g);
    this.pedir();
  }

  /* ---------- entrada ---------- */

  private piezaEn(g: Grupo, qx: number, qy: number) {
    for (const p of g.piezas) {
      const m = this.moldes[p];
      if (qx < m.bx || qy < m.by || qx > m.bx + m.bw || qy > m.by + m.bh) continue;
      this.ctx.save();
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      const si = this.ctx.isPointInPath(m.trazo, qx, qy);
      this.ctx.restore();
      if (si) return p;
    }
    return null;
  }

  private buscar(x: number, y: number, tactil: boolean) {
    const mx = (x - this.cam.x) / this.cam.s, my = (y - this.cam.y) / this.cam.s;
    for (let i = this.grupos.length - 1; i >= 0; i--) {
      const g = this.grupos[i], [qx, qy] = gira((4 - g.rot) % 4, mx - g.x, my - g.y);
      if (this.piezaEn(g, qx, qy) !== null) return { g, qx, qy };
    }
    if (!tactil) return null;
    // Con el dedo damos margen: la pieza suelta más cercana en 26 px.
    let mejor: { g: Grupo; qx: number; qy: number } | null = null, d = 26 / this.cam.s + this.corte.min * 0.4;
    for (const g of this.grupos) for (const p of g.piezas) {
      const [cx, cy] = this.centro(g, p), e = Math.hypot(cx - mx, cy - my);
      if (e < d) { const [qx, qy] = gira((4 - g.rot) % 4, mx - g.x, my - g.y); mejor = { g, qx, qy }; d = e; }
    }
    return mejor;
  }

  private escuchar() {
    const c = this.lienzo;
    const en = <T extends Event>(o: EventTarget, n: string, f: (e: T) => void, op?: AddEventListenerOptions) => {
      o.addEventListener(n, f as EventListener, op);
      this.quita.push(() => o.removeEventListener(n, f as EventListener, op));
    };
    const pos = (e: PointerEvent | WheelEvent) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

    en<PointerEvent>(c, "pointerdown", (e) => {
      if (this.terminado) return;
      const p = pos(e), tactil = e.pointerType !== "mouse";
      if (this.mano && (e.button === 2 || this.punteros.size)) { if (e.button === 2) this.girar(); return; }
      try { c.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
      this.punteros.set(e.pointerId, p);
      this.meta = null;
      this.inercia = 0;
      if (this.punteros.size === 2) {
        const [a, b] = [...this.punteros.values()];
        this.gesto = { tipo: "pellizco", d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        return;
      }
      if (this.sobreBandeja(p.x, p.y)) {
        const f = p.y < this.caja.y || p.y > this.caja.y + this.caja.h ? undefined : this.visibles[this.indiceEn(p.x, p.y)];
        const t = performance.now();
        this.gesto = { tipo: "bandeja", id: e.pointerId, ficha: f && !f.vuelo ? f : null, x0: p.x, y0: p.y, x: p.x, y: p.y, t0: t, ut: t, desliza: false, tactil };
        // Dejar el dedo quieto sobre una pieza también la toma.
        clearTimeout(this.larga);
        if (tactil) this.larga = window.setTimeout(() => {
          const g = this.gesto;
          if (g?.tipo === "bandeja" && g.ficha && !g.desliza && this.punteros.size === 1) { this.sacar(g.ficha, g.x0, g.y0, g.x, g.y, g.id, true); navigator.vibrate?.(12); }
        }, 380);
        return;
      }
      const h = e.button === 0 ? this.buscar(p.x, p.y, tactil) : null;
      if (h) this.tomar(h.g, h.qx, h.qy, p.x, p.y, e.pointerId, tactil, this.cam.s, false);
      else {
        this.gesto = { tipo: "mesa", id: e.pointerId, ...p };
        // Doble toque en la mesa: acerca, o vuelve a ver todo.
        const t = performance.now(), u = this.toque;
        if (tactil && t - u.t < 320 && Math.hypot(p.x - u.x, p.y - u.y) < 34) {
          if (this.camLibre) this.encuadrar(); else this.zoom(2.2, p.x, p.y, true);
          this.toque.t = 0;
        } else this.toque = { t, ...p };
      }
    });

    en<PointerEvent>(c, "pointermove", (e) => {
      const p = pos(e);
      if (!this.punteros.has(e.pointerId)) {
        if (e.pointerType === "mouse") {
          const agarra = this.sobreBandeja(p.x, p.y) ? !!this.visibles[this.indiceEn(p.x, p.y)] : !!this.buscar(p.x, p.y, false);
          c.style.cursor = agarra && !this.terminado ? "grab" : "default";
        }
        return;
      }
      this.punteros.set(e.pointerId, p);
      c.style.cursor = "grabbing";
      const h = this.mano, g = this.gesto;
      if (h && h.id === e.pointerId) {
        if (!h.movido && Math.hypot(p.x - h.x0, p.y - h.y0) > 5) h.movido = true;
        if (h.movido) { h.px = p.x; h.py = p.y; this.colocarMano(); }
      } else if (g?.tipo === "pellizco" && this.punteros.size >= 2) {
        const [a, b] = [...this.punteros.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        this.cam.x += mx - g.mx;
        this.cam.y += my - g.my;
        this.zoom(d / Math.max(1, g.d), mx, my);
        Object.assign(g, { d, mx, my });
      } else if (g?.tipo === "mesa") {
        this.cam = this.acota({ s: this.cam.s, x: this.cam.x + p.x - g.x, y: this.cam.y + p.y - g.y });
        this.camLibre = true;
        g.x = p.x;
        g.y = p.y;
      } else if (g?.tipo === "bandeja") {
        const dx = p.x - g.x0, dy = p.y - g.y0, d = Math.hypot(dx, dy);
        if (!g.desliza && d > (g.tactil ? 9 : 4)) {
          const fuera = this.eje === "x" ? -dy : -dx, largo = Math.abs(this.eje === "x" ? dx : dy);
          if (g.ficha && (!g.tactil || fuera > largo * 0.6)) { this.sacar(g.ficha, g.x0, g.y0, p.x, p.y, e.pointerId, g.tactil); return; }
          g.desliza = true;
        }
        if (g.desliza) {
          // Si el dedo ya salió de la bandeja, se lleva la pieza consigo.
          if (g.ficha && g.tactil && (this.eje === "x" ? p.y < this.caja.y - 30 : p.x < this.caja.x - 20)) { this.sacar(g.ficha, g.x0, g.y0, p.x, p.y, e.pointerId, true); return; }
          const paso = this.eje === "x" ? g.x - p.x : g.y - p.y, t = performance.now();
          this.rollo = this.topeRollo(this.rollo + paso);
          this.inercia = paso / Math.max(1, t - g.ut);
          g.ut = t;
        }
        g.x = p.x;
        g.y = p.y;
      }
      this.pedir();
    });

    const alza = (e: PointerEvent) => {
      if (!this.punteros.delete(e.pointerId)) return;
      clearTimeout(this.larga);
      c.style.cursor = "default";
      const g = this.gesto;
      if (this.mano?.id === e.pointerId) this.soltar();
      else if (g?.tipo === "bandeja") {
        if (!g.desliza && g.ficha && this.op.rotar && performance.now() - g.t0 < 320) {
          g.ficha.rot = (g.ficha.rot + 1) % 4;
          g.ficha.ang -= CUARTO;
          this.avisos.sonido("gira", 0);
          this.avisar();
        }
        if (performance.now() - g.ut > 80) this.inercia = 0;
      }
      this.gesto = null;
      if (this.punteros.size === 1) { const [id, p] = [...this.punteros.entries()][0]; this.gesto = { tipo: "mesa", id, ...p }; }
      this.pedir();
    };
    en<PointerEvent>(c, "pointerup", alza);
    en<PointerEvent>(c, "pointercancel", alza);
    en<Event>(c, "contextmenu", (e) => e.preventDefault());
    en<WheelEvent>(c, "wheel", (e) => {
      e.preventDefault();
      const p = pos(e), paso = e.deltaMode === 1 ? 30 : 1;
      if (this.sobreBandeja(p.x, p.y)) this.rollo = this.topeRollo(this.rollo + (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * paso);
      else if (!this.terminado) { this.zoom(Math.exp(-e.deltaY * paso * (e.ctrlKey ? 0.01 : 0.0014)), p.x, p.y); if (this.mano) this.colocarMano(); }
      this.pedir();
    }, { passive: false });
    en<Event>(document, "visibilitychange", () => {
      if (this.terminado) return;
      if (document.hidden) { this.ms += performance.now() - this.desde; this.avisos.guardar(this.serializar()); } else this.desde = performance.now();
      this.pedir();
    });
  }

  /* ---------- dibujo ---------- */

  private pedir() {
    if (this.corriendo || !this.quita.length) return;
    this.corriendo = true;
    this.antes = performance.now();
    this.marco = requestAnimationFrame(this.cuadro);
  }

  private cuadro = (t: number) => {
    const dt = limita(t - this.antes, 0, 50);
    this.antes = t;
    const sigue = this.avanzar(t, dt);
    this.pintar(t);
    if (sigue) this.marco = requestAnimationFrame(this.cuadro);
    else this.corriendo = false;
  };

  /** Avanza las animaciones. Devuelve si todavía hay algo en movimiento. */
  private avanzar(t: number, dt: number) {
    const q = this.op.calmado ? 1 : 1 - Math.exp(-dt / 65), lento = this.op.calmado ? 1 : 1 - Math.exp(-dt / 110);
    let vivo = false;
    if (this.meta) {
      const c = this.cam, m = this.meta;
      c.s += (m.s - c.s) * lento;
      c.x += (m.x - c.x) * lento;
      c.y += (m.y - c.y) * lento;
      if (Math.abs(m.x - c.x) + Math.abs(m.y - c.y) < 0.4 && Math.abs(m.s / c.s - 1) < 0.001) { this.cam = m; this.meta = null; }
      vivo = true;
    }
    if (this.guia !== this.guiaMeta) {
      this.guia += (this.guiaMeta - this.guia) * lento;
      if (Math.abs(this.guia - this.guiaMeta) < 0.01) this.guia = this.guiaMeta;
      vivo = true;
    }
    const h = this.mano;
    if (h) {
      const k = h.g.piezas.length === 1 && h.movido && this.sobreBandeja(h.px, h.py) ? this.kb : this.cam.s;
      const alza = h.movido ? h.alzaMeta : 0;
      h.k += (k - h.k) * q;
      h.alza += (alza - h.alza) * q;
      h.ang += -h.ang * q;
      if (h.movido && this.camLibre && !this.sobreBandeja(h.px, h.py)) {
        // Con la mesa acercada, llevar la pieza a la orilla desplaza la vista.
        const m = this.mesa, zona = 34, jala = (v: number, a: number, b: number) => (v < a + zona ? a + zona - v : v > b - zona ? b - zona - v : 0);
        const px = limita(jala(h.px, m.x, m.x + m.w), -zona, zona), py = limita(jala(h.py, m.y, m.y + m.h), -zona, zona);
        if (px || py) {
          const antes = this.cam;
          this.cam = this.acota({ s: antes.s, x: antes.x + px * dt * 0.014, y: antes.y + py * dt * 0.014 });
          if (this.cam.x !== antes.x || this.cam.y !== antes.y) vivo = true;
        }
      }
      if (Math.abs(k / h.k - 1) > 0.002 || Math.abs(alza - h.alza) > 0.2 || Math.abs(h.ang) > 0.002) vivo = true;
      this.colocarMano();
    }
    for (let i = 0; i < this.total; i++) if (this.offX[i] || this.offY[i]) {
      this.offX[i] -= this.offX[i] * q;
      this.offY[i] -= this.offY[i] * q;
      if (Math.abs(this.offX[i]) + Math.abs(this.offY[i]) < 0.3) this.offX[i] = this.offY[i] = 0;
      else vivo = true;
    }
    if (this.asentando.length) {
      this.asentando = this.asentando.filter((p) => { if (this.offX[p] || this.offY[p]) return true; this.hornear(p); return false; });
      vivo = true;
    }
    for (const g of this.grupos) if (g.giro) { g.giro.ang -= g.giro.ang * q; if (Math.abs(g.giro.ang) < 0.003) g.giro = null; vivo = true; }
    this.destellos = this.destellos.filter((d) => t - d.t0 < 520);
    if (this.destellos.length) vivo = true;
    if (Math.abs(this.inercia) > 0.02 && this.gesto?.tipo !== "bandeja") {
      const r = this.topeRollo(this.rollo + this.inercia * dt);
      this.inercia = r === this.rollo ? 0 : this.inercia * Math.exp(-dt / 260);
      this.rollo = r;
      vivo = true;
    }
    this.visibles.forEach((f, i) => {
      const [u, v] = this.lugar(i);
      if (f.u < 0 || f.vuelo) { f.u = u; f.v = v; }
      if (f.u !== u || f.v !== v) {
        f.u += (u - f.u) * lento;
        f.v += (v - f.v) * lento;
        if (Math.abs(f.u - u) + Math.abs(f.v - v) < 0.4) { f.u = u; f.v = v; }
        vivo = true;
      }
      if (f.ang) { f.ang -= f.ang * q; if (Math.abs(f.ang) < 0.003) f.ang = 0; vivo = true; }
    });
    for (const f of this.bandeja) if (f.vuelo) { if (t > f.vuelo.t0 + f.vuelo.dur) f.vuelo = null; vivo = true; }
    if (this.pista) { if (t - this.pista.t0 > 3200) this.pista = null; vivo = true; }
    if (this.ola) { if (t - this.ola > (this.op.cols + this.op.filas) * 34 + 700) this.ola = 0; vivo = true; }
    if (this.papel.length) {
      const s = dt / 1000;
      for (const p of this.papel) { p.vy += 900 * s; p.vx *= 1 - 0.9 * s; p.vy *= 1 - 0.5 * s; p.x += p.vx * s; p.y += p.vy * s; p.a += p.va * s; }
      this.papel = this.papel.filter((p) => p.y < this.H + 30);
      vivo = true;
    }
    return vivo;
  }

  private pintar(t: number) {
    const x = this.ctx, d = this.dpr, c = this.cam;
    const base = () => x.setTransform(d, 0, 0, d, 0, 0);
    const mundo = () => { base(); x.translate(c.x, c.y); x.scale(c.s, c.s); };
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, this.lienzo.width, this.lienzo.height);
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = "high";

    // Marco donde se arma
    mundo();
    const b = 10 / c.s;
    x.fillStyle = this.tono.marco;
    x.beginPath();
    x.roundRect(-b, -b, this.op.ancho + b * 2, this.op.alto + b * 2, b * 1.2);
    x.fill();
    x.fillStyle = this.tono.tablero;
    x.fillRect(0, 0, this.op.ancho, this.op.alto);
    if (this.guia > 0) { x.globalAlpha = this.guia * 0.26; x.drawImage(this.op.imagen, 0, 0, this.op.ancho, this.op.alto); x.globalAlpha = 1; }
    x.drawImage(this.tablero, 0, 0);

    for (const p of this.asentando) { const m = this.moldes[p]; x.drawImage(m.foto, m.bx + this.offX[p], m.by + this.offY[p]); }
    for (const g of this.grupos) {
      if (g === this.mano?.g) continue;
      mundo();
      if (g.giro) { x.translate(g.giro.x, g.giro.y); x.rotate(g.giro.ang); x.translate(-g.giro.x, -g.giro.y); }
      this.pintarGrupo(g, 3 / c.s);
    }

    // Brillos al encajar
    x.globalCompositeOperation = "lighter";
    for (const e of this.destellos) {
      const v = (t - e.t0) / 520;
      if (v < 0 || v > 1) continue;
      const g = this.grupoDe[e.pieza], m = this.moldes[e.pieza];
      if (g && g === this.mano?.g) continue;
      mundo();
      if (g) { x.translate(g.x, g.y); x.rotate(g.rot * CUARTO); }
      x.globalAlpha = 0.6 * (1 - v) * (1 - v);
      x.drawImage(m.foto, m.bx + this.offX[e.pieza], m.by + this.offY[e.pieza]);
    }
    if (this.ola) {
      mundo();
      this.moldes.forEach((m, i) => {
        const v = (t - this.ola - ((i % this.op.cols) + Math.floor(i / this.op.cols)) * 34) / 620;
        if (v <= 0 || v >= 1) return;
        x.globalAlpha = Math.sin(v * Math.PI) * 0.55;
        x.drawImage(m.foto, m.bx, m.by);
      });
    }
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = 1;

    const late = this.pista ? 0.5 + 0.5 * Math.sin((t - this.pista.t0) / 190) : 0;
    if (this.pista) {
      mundo();
      const m = this.moldes[this.pista.pieza];
      x.lineWidth = (3 + late * 3) / c.s;
      x.strokeStyle = x.fillStyle = this.tono.acento;
      x.globalAlpha = 0.1 + late * 0.22;
      x.fill(m.trazo);
      x.globalAlpha = 1;
      x.stroke(m.trazo);
      const g = this.grupoDe[this.pista.pieza];
      if (g) { x.translate(g.x, g.y); x.rotate(g.rot * CUARTO); x.stroke(m.trazo); }
    }

    // Bandeja
    if (!this.terminado) {
      const r = this.caja, margen = this.celda;
      base();
      x.save();
      x.beginPath();
      x.rect(r.x, r.y, r.w, r.h);
      x.clip();
      for (const f of this.visibles) {
        if (f.vuelo) continue;
        const [sx, sy] = this.enPantalla(f);
        if (sx < r.x - margen || sx > r.x + r.w + margen || sy < r.y - margen || sy > r.y + r.h + margen) continue;
        const es = this.pista?.pieza === f.pieza;
        this.pintarFicha(f.pieza, sx, sy, this.kb * (es ? 1.04 + late * 0.12 : 1), f.rot * CUARTO + f.ang, 2.5, es);
      }
      x.restore();
      this.pintarVuelos(t);
    }

    const h = this.mano;
    if (h) {
      base();
      x.translate(h.px, h.py - h.alza);
      x.scale(h.k, h.k);
      x.rotate(h.ang);
      const [rx, ry] = gira(h.g.rot, h.qx, h.qy);
      x.translate(-rx - h.g.x, -ry - h.g.y);
      this.pintarGrupo(h.g, (h.movido ? 11 : 4) / h.k);
    }
    if (this.papel.length) {
      for (const p of this.papel) {
        base();
        x.translate(p.x, p.y);
        x.rotate(p.a);
        x.scale(1, Math.abs(Math.cos(p.a * 1.7)) * 0.8 + 0.2);
        x.fillStyle = p.c;
        x.fillRect(-p.t / 2, -p.t / 2, p.t, p.t);
        x.beginPath();
        x.arc(0, -p.t / 2, p.t * 0.26, 0, 7);
        x.fill();
      }
    }
  }

  private pintarVuelos(t: number) {
    const r = this.caja;
    for (let i = this.bandeja.length - 1; i >= 0; i--) {
      const f = this.bandeja[i], v = f.vuelo;
      if (!v) continue;
      const e = suaviza(limita((t - v.t0) / v.dur, 0, 1));
      const oculta = this.soloBordes && !this.esBorde(f.pieza);
      const [px, py] = oculta || f.u < 0 ? [r.x + r.w / 2, r.y + r.h / 2] : this.enPantalla(f);
      const dx = limita(px, r.x, r.x + r.w), dy = limita(py, r.y, r.y + r.h), lejos = oculta || dx !== px || dy !== py;
      this.ctx.globalAlpha = lejos ? 1 - Math.pow(e, 6) : 1;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.pintarFicha(f.pieza, v.x + (dx - v.x) * e, v.y + (dy - v.y) * e - Math.sin(e * Math.PI) * Math.min(60, this.H * 0.07), v.k + (this.kb - v.k) * e + Math.sin(e * Math.PI) * v.k * 0.12, (v.rot + (f.rot - v.rot) * e) * CUARTO, e > 0 ? 2.5 + Math.sin(e * Math.PI) * 9 : 0, false);
      this.ctx.globalAlpha = 1;
    }
  }

  private pintarFicha(p: number, sx: number, sy: number, k: number, ang: number, sombra: number, resalta: boolean) {
    const x = this.ctx, m = this.moldes[p];
    x.save();
    x.translate(sx, sy);
    if (sombra) {
      x.save();
      x.translate(sombra * 0.5, sombra);
      x.scale(k, k);
      x.rotate(ang);
      x.drawImage(m.sombra, m.bx - m.cx, m.by - m.cy, m.bw, m.bh);
      x.restore();
    }
    x.scale(k, k);
    x.rotate(ang);
    x.translate(-m.cx, -m.cy);
    x.drawImage(m.foto, m.bx, m.by);
    if (resalta) { x.lineWidth = 3 / k; x.strokeStyle = this.tono.acento; x.stroke(m.trazo); }
    x.restore();
  }

  private pintarGrupo(g: Grupo, sombra: number) {
    const x = this.ctx;
    x.save();
    x.translate(g.x + sombra * 0.5, g.y + sombra);
    x.rotate(g.rot * CUARTO);
    for (const p of g.piezas) { const m = this.moldes[p]; x.drawImage(m.sombra, m.bx + this.offX[p], m.by + this.offY[p], m.bw, m.bh); }
    x.restore();
    x.save();
    x.translate(g.x, g.y);
    x.rotate(g.rot * CUARTO);
    for (const p of g.piezas) { const m = this.moldes[p]; x.drawImage(m.foto, m.bx + this.offX[p], m.by + this.offY[p]); }
    x.restore();
  }

  /** Solo para pruebas: dónde está una pieza y dónde debe ir, en píxeles del lienzo. */
  localizar(p: number) {
    const m = this.moldes[p], meta = { x: m.cx * this.cam.s + this.cam.x, y: m.cy * this.cam.s + this.cam.y };
    const i = this.visibles.findIndex((f) => f.pieza === p);
    if (i >= 0) { const f = this.visibles[i], [x, y] = this.enPantalla(f); return { en: "bandeja", x, y, rot: f.rot, meta }; }
    const g = this.grupoDe[p];
    if (g) { const [x, y] = this.centro(g, p); return { en: "mesa", x: x * this.cam.s + this.cam.x, y: y * this.cam.s + this.cam.y, rot: g.rot, meta }; }
    return { en: this.fija[p] ? "fija" : "oculta", x: meta.x, y: meta.y, rot: 0, meta };
  }
}
