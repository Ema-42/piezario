// Dibuja las láminas del catálogo como SVG y las guarda como JPG en src/arte.
// Uso: npm run ilustrar            (todas)
//      npm run ilustrar -- fiordo  (solo una)
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const SALIDA = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "arte");

/* ---------- utilidades ---------- */
const azar = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const f = (n) => Math.round(n * 10) / 10;
const TAU = Math.PI * 2;
const kit = (semilla) => {
  const r = azar(semilla);
  const e = (a, b) => a + (b - a) * r();
  return { r, e, i: (a, b) => Math.floor(e(a, b + 1)), de: (l) => l[Math.floor(r() * l.length)] };
};
const mezcla = (a, b, t) => {
  const p = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
  const [x, y] = [p(a), p(b)];
  return "#" + x.map((v, k) => Math.round(v + (y[k] - v) * t).toString(16).padStart(2, "0")).join("");
};
const oscuro = (c, t = 0.25) => mezcla(c, "#10142a", t);
const claro = (c, t = 0.25) => mezcla(c, "#ffffff", t);
let ids = 0;
const lineal = (paradas, x1 = 0, y1 = 0, x2 = 0, y2 = 1) => {
  const id = "g" + ids++;
  const s = paradas.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("");
  return [`url(#${id})`, `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${s}</linearGradient>`];
};
const radial = (paradas, cx = 0.5, cy = 0.5, rr = 0.5) => {
  const id = "g" + ids++;
  const s = paradas.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("");
  return [`url(#${id})`, `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${rr}">${s}</radialGradient>`];
};
const rect = (x, y, w, h, c, extra = "") => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${c}" ${extra}/>`;
const circ = (x, y, r, c, extra = "") => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${c}" ${extra}/>`;
const elip = (x, y, a, b, c, extra = "") => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(a)}" ry="${f(b)}" fill="${c}" ${extra}/>`;
const tra = (d, c, extra = "") => `<path d="${d}" fill="${c}" ${extra}/>`;
const lin = (d, c, w, extra = "") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const g = (t, dentro, extra = "") => `<g transform="${t}" ${extra}>${dentro}</g>`;
const poli = (pts) => "M" + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join("L") + "Z";
// curva cerrada suave por los puntos dados
const suave = (p) => {
  const n = p.length;
  let d = `M${f((p[0][0] + p[n - 1][0]) / 2)} ${f((p[0][1] + p[n - 1][1]) / 2)}`;
  for (let k = 0; k < n; k++) {
    const q = p[(k + 1) % n];
    d += `Q${f(p[k][0])} ${f(p[k][1])} ${f((p[k][0] + q[0]) / 2)} ${f((p[k][1] + q[1]) / 2)}`;
  }
  return d + "Z";
};
const mancha = (k, x, y, rx, ry = rx, n = 9, v = 0.18) =>
  suave(Array.from({ length: n }, (_, j) => {
    const a = (j / n) * TAU, m = 1 + k.e(-v, v);
    return [x + Math.cos(a) * rx * m, y + Math.sin(a) * ry * m];
  }));
const hoja = (l, w) => `M0 0C${f(l * 0.25)} ${f(-w)} ${f(l * 0.75)} ${f(-w)} ${f(l)} 0C${f(l * 0.75)} ${f(w)} ${f(l * 0.25)} ${f(w)} 0 0Z`;
const mediaHoja = (l, w) => `M0 0C${f(l * 0.25)} ${f(w)} ${f(l * 0.75)} ${f(w)} ${f(l)} 0Z`;
const nube = (k, x, y, s, c, sombra) => {
  let d = "", u = "";
  const n = k.i(4, 6);
  for (let j = 0; j < n; j++) {
    const t = j / (n - 1), rr = s * (0.28 + 0.3 * Math.sin(Math.PI * (0.15 + t * 0.7))) * k.e(0.85, 1.1);
    const cx = x + (t - 0.5) * s * 2.2;
    u += circ(cx + 4, y - rr * 0.35 + s * 0.1, rr, sombra);
    d += circ(cx, y - rr * 0.5, rr * 0.93, c);
  }
  return u + rect(x - s * 1.35, y - s * 0.02, s * 2.7, s * 0.2, sombra, `rx="${f(s * 0.1)}"`) + d;
};
const svg = (w, h, defs, cuerpo) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${cuerpo}</svg>`;
const sierra = (k, W, y, amp, n, rug) => {
  let p = [[0, y + k.e(-amp, amp) * 0.5]];
  for (let j = 1; j <= n; j++) p.push([(j / n) * W, y + (j % 2 ? -1 : 0.55) * amp * k.e(0.55, 1.1)]);
  for (let v = 0; v < 4; v++) {
    const q = [];
    for (let j = 0; j < p.length - 1; j++) {
      q.push(p[j], [(p[j][0] + p[j + 1][0]) / 2, (p[j][1] + p[j + 1][1]) / 2 + k.e(-rug, rug) / (v + 1)]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
};
const pino = (x, y, h, c, luz) => {
  let o = rect(x - h * 0.03, y - h * 0.12, h * 0.06, h * 0.14, "#3b2430");
  for (let j = 0; j < 4; j++) {
    const yy = y - h * (0.08 + j * 0.21), w = h * (0.27 - j * 0.052), hh = h * 0.37;
    o += tra(`M${f(x)} ${f(yy - hh)}L${f(x + w)} ${f(yy)}Q${f(x)} ${f(yy + h * 0.05)} ${f(x - w)} ${f(yy)}Z`, c);
    o += tra(`M${f(x)} ${f(yy - hh)}L${f(x - w)} ${f(yy)}Q${f(x - w * 0.5)} ${f(yy + h * 0.02)} ${f(x - w * 0.2)} ${f(yy + h * 0.02)}Z`, luz);
  }
  return o;
};

/* ---------- láminas ---------- */
const laminas = {
  fiordo() {
    const k = kit(11), W = 1600, H = 1200, hz = 690;
    const [cielo, d1] = lineal([[0, "#3f5fa8"], [0.35, "#8a86c4"], [0.68, "#f3a08f"], [1, "#ffd9a0"]]);
    const [lago, d2] = lineal([[0, "#f7b79a"], [0.3, "#9a86b8"], [1, "#22406f"]]);
    const [halo, d3] = radial([[0, "#fff4cf", 0.95], [0.25, "#ffe0a3", 0.6], [1, "#ffd9a0", 0]]);
    let o = rect(0, 0, W, hz + 5, cielo) + circ(1040, 500, 420, halo) + circ(1040, 500, 74, "#fff3cf");
    for (let j = 0; j < 9; j++) o += nube(k, k.e(0, W), k.e(80, 380), k.e(45, 120), ["#ffc9b8", "#f6b3b4", "#d9b1d2"][j % 3], ["#d98fa0", "#b98bb9", "#a08cc0"][j % 3]);
    const capa = (y, amp, n, base, luz, nieve) => {
      const p = sierra(k, W, y, amp, n, amp * 0.16);
      let s = tra(poli([...p, [W, hz], [0, hz]]), base);
      for (let j = 2; j < p.length - 2; j++) {
        const alto = p[j][1] < p[j - 1][1] && p[j][1] < p[j + 1][1] && p[j][1] < p[j - 2][1] && p[j][1] < p[j + 2][1];
        if (!alto) continue;
        const [x, yy] = p[j], b = hz - yy;
        s += tra(poli([[x, yy], [x + b * 0.3, yy + b * 0.35], [x + b * 0.18, yy + b * 0.5], [x + b * 0.42, yy + b * 0.85], [x + b * 0.2, hz], [x - b * 0.02, hz], [x + b * 0.06, yy + b * 0.6], [x - b * 0.04, yy + b * 0.32]]), luz, 'opacity=".55"');
        if (nieve && b > amp * 0.9) s += tra(poli([[x, yy], [x + b * 0.16, yy + b * 0.19], [x + b * 0.09, yy + b * 0.17], [x + b * 0.05, yy + b * 0.27], [x, yy + b * 0.18], [x - b * 0.05, yy + b * 0.25], [x - b * 0.07, yy + b * 0.14], [x - b * 0.12, yy + b * 0.16]]), nieve);
      }
      return s;
    };
    const montes = capa(430, 150, 7, "#8f7fb6", "#e9a5a6", "#ffe9e0") + capa(530, 130, 9, "#66609f", "#c98099", "#ffe0d8") + capa(610, 85, 12, "#43487f", "#8f6690", null);
    o += montes + rect(0, hz, W, H - hz, lago);
    o += `<g transform="translate(0 ${hz * 2}) scale(1 -1)" opacity=".38">${montes}</g>`;
    for (let j = 0; j < 130; j++) {
      const y = hz + Math.pow(k.r(), 1.5) * (H - hz), w = 30 + (y - hz) * k.e(0.2, 0.8);
      o += rect(k.e(-50, W), y, w, 2 + (y - hz) * 0.012, k.de(["#ffd9b0", "#c9a2c4", "#5f79b0", "#ffc0a0"]), 'rx="3" opacity=".5"');
    }
    for (let j = 0; j < 26; j++) o += rect(1040 - k.e(20, 110), hz + 6 + j * 15, k.e(60, 190), 5, "#fff0c4", 'rx="3" opacity=".75"');
    for (let j = 0; j < 46; j++) { const x = k.e(0, 640) , h = k.e(50, 105); o += pino(x, hz + 14 + k.e(0, 12), h, "#26375f", "#4a4a7c"); }
    o += tra("M0 700Q300 690 520 715Q700 735 660 760Q400 790 0 800Z", "#5a6b52") + tra("M0 700Q300 690 520 715Q640 730 655 745Q380 730 0 740Z", "#93925c");
    const cabana = (x, y, s, c) => g(`translate(${x} ${y}) scale(${s})`,
      rect(-50, -60, 100, 60, c) + rect(14, -60, 36, 60, oscuro(c, 0.3)) + [-40, -30, -20, -10].map((v) => rect(-50, v - 10, 100, 2, oscuro(c, 0.25))).join("") +
      tra("M-62 -56L0 -104L62 -56L52 -50L0 -90L-52 -50Z", "#3a3145") + rect(-36, -44, 20, 20, "#ffe39a", 'stroke="#fff" stroke-width="4"') + rect(0, -42, 20, 42, "#fff1df") + rect(22, -112, 12, 34, "#4b3a4a") +
      lin("M28 -116q-10 -16 4 -28t0 -30", "#f3d9d8", 7, 'opacity=".7"'));
    o += cabana(170, 742, 1, "#c8392f") + cabana(330, 738, 0.85, "#e0a02f") + cabana(470, 742, 0.75, "#c8392f");
    o += lin("M560 748L700 762M590 750v26M630 754v26M672 760v24", "#4b3a4a", 7);
    o += g("translate(900 850)", tra("M-120 0Q0 34 130 -4L104 34Q0 50 -92 34Z", "#f4efe2") + tra("M-108 18Q0 46 118 14L104 34Q0 50 -92 34Z", "#c8392f") + lin("M-6 12V-190", "#5a3c38", 7) + tra("M2 -186Q96 -96 84 -6L2 -2Z", "#fff4df") + tra("M2 -186Q50 -96 44 -4L2 -2Z", "#f2c9a8") + tra("M-12 -168Q-78 -80 -74 -8L-12 -4Z", "#e86a4a") + tra("M-90 50Q0 70 100 48L70 120Q0 130 -60 116Z", "#f4d9c0", 'opacity=".35"'));
    o += tra("M0 1200V1010Q240 950 520 1040Q800 1130 1100 1080Q1380 1030 1600 960V1200Z", "#2f4a45");
    o += tra("M0 1200V1050Q260 990 560 1080Q860 1160 1160 1110Q1400 1070 1600 1010V1200Z", "#3f6350");
    for (const [x, y, h] of [[60, 1100, 330], [170, 1120, 250], [1470, 1060, 400], [1570, 1080, 300], [1360, 1110, 230]]) o += pino(x, y, h, "#1d3340", "#3d5a55");
    for (let j = 0; j < 260; j++) {
      const x = k.e(0, W), y = k.e(1075, 1195), s = 4 + (y - 1060) * 0.055, c = k.de(["#ffd45e", "#ff8f7a", "#f3e6ff", "#c58be0"]);
      o += lin(`M${f(x)} ${f(y)}q${f(k.e(-4, 4))} 12 0 24`, "#82a05f", 2.5) + circ(x, y, s, c) + circ(x, y, s * 0.4, oscuro(c, 0.35));
    }
    return [svg(W, H, d1 + d2 + d3, o), W, H];
  },

  ladera() {
    const k = kit(29), W = 1200, H = 1600;
    const [cielo, d1] = lineal([[0, "#4fb3d9"], [1, "#d8f0ea"]]);
    const [mar, d2] = lineal([[0, "#1f9fae"], [1, "#0b5470"]]);
    let o = rect(0, 0, W, H, cielo) + nube(k, 260, 170, 90, "#ffffff", "#c4e4ea") + nube(k, 900, 110, 70, "#ffffff", "#c4e4ea");
    o += tra("M0 330Q220 170 470 210Q800 250 1200 90V700H0Z", "#5f9a5c") + tra("M0 380Q260 240 560 290Q880 330 1200 190V700H0Z", "#3f7d53");
    for (let j = 0; j < 70; j++) { const x = k.e(0, W), y = 330 - x * 0.09 + k.e(-20, 130); o += circ(x + 5, y + 6, 26, "#27604a") + circ(x, y, 24, k.de(["#5aa35c", "#77b765", "#4a9460"])); }
    const col = ["#f2644b", "#ffb43c", "#f7dc7a", "#f39aa6", "#5fb7b0", "#f6efe0", "#d9574f", "#8fc7d8", "#ef8a4a", "#c98bc0"];
    let ultimo = null;
    const casa = (x, base, w, h) => {
      let c = k.de(col); while (c === ultimo) c = k.de(col); ultimo = c;
      const osc = oscuro(c, 0.22), y = base - h;
      let s = rect(x, y, w, h + 120, c) + rect(x + w * 0.82, y, w * 0.18, h + 120, osc);
      const tipo = k.i(0, 2), tj = k.de(["#c4532f", "#d96a3c", "#a8432f"]);
      if (tipo === 0) {
        s += tra(poli([[x - 9, y + 4], [x + w / 2, y - w * 0.32], [x + w + 9, y + 4]]), tj) + tra(poli([[x + w / 2, y - w * 0.32], [x + w + 9, y + 4], [x + w * 0.62, y + 4]]), oscuro(tj, 0.3)) + circ(x + w / 2, y - w * 0.1, w * 0.07, "#4b2a30");
      } else if (tipo === 1) {
        s += rect(x - 9, y - 24, w + 18, 28, tj, 'rx="4"');
        for (let t = x - 4; t < x + w; t += 13) s += rect(t, y - 24, 6, 28, claro(tj, 0.18), 'rx="3"');
      } else {
        s += rect(x - 6, y - 10, w + 12, 14, "#fff6e4") + rect(x + w * 0.15, y - 44, 7, 36, "#8a5a44") + rect(x + w * 0.78, y - 44, 7, 36, "#8a5a44") + rect(x + w * 0.08, y - 50, w * 0.84, 9, "#8a5a44");
        for (let t = 0; t < 7; t++) s += circ(x + w * (0.12 + t * 0.125), y - 48 + k.e(-6, 8), 12, k.de(["#3f8d52", "#5fae5a", "#e2569b", "#3f8d52"]));
      }
      const nx = Math.max(1, Math.floor(w / 52)), ny = Math.max(1, Math.floor(h / 74)), post = k.de(["#2f7d6b", "#33638f", "#8f3a3a", "#ffffff", "#3f8d52"]);
      for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) {
        const cx = x + (w * (a + 0.5)) / nx, cy = y + 24 + b * 72, arco = k.r() < 0.25;
        if (k.r() < 0.08) continue;
        s += arco ? tra(`M${f(cx - 11)} ${f(cy + 40)}V${f(cy + 11)}a11 11 0 0 1 22 0V${f(cy + 40)}Z`, "#27435c", 'stroke="#fff6e4" stroke-width="4"') : rect(cx - 10, cy, 20, 34, k.r() < 0.15 ? "#ffe89a" : "#27435c", 'stroke="#fff6e4" stroke-width="4"');
        if (!arco) s += rect(cx - 23, cy - 2, 11, 38, post) + rect(cx + 12, cy - 2, 11, 38, oscuro(post, 0.2));
        if (k.r() < 0.4) { s += rect(cx - 17, cy + 38, 34, 8, "#8a4a35", 'rx="2"'); for (let t = 0; t < 5; t++) s += circ(cx - 14 + t * 7, cy + 35 + k.e(-4, 2), 6, k.de(["#e8344e", "#ff7fa8", "#4a9a52", "#ffd23f"])); }
        if (k.r() < 0.12) s += tra(`M${f(cx - 24)} ${f(cy + 2)}h48l7 18h-62z`, k.de(["#ffffff", "#f2c23f", "#e2574c"]));
      }
      return s;
    };
    for (let fila = 0; fila < 8; fila++) {
      const base = 520 + fila * 112;
      let x = -k.e(10, 70);
      while (x < W) {
        const w = k.e(92, 176), h = k.e(110, 215);
        o += casa(x, base + k.e(-16, 16) - (x / W) * (150 - fila * 20), w, h);
        if (k.r() < 0.25) { const cx = x + w, cy = base + 14 - (x / W) * (150 - fila * 20); o += circ(cx + 3, cy + 4, 34, "#23573f") + circ(cx, cy, 31, "#4a9a52") + circ(cx - 10, cy - 10, 14, "#7cc063"); }
        x += w - 3;
      }
      if (fila % 2) {
        const x0 = k.e(80, 560), y0 = base - 40;
        o += lin(`M${f(x0)} ${f(y0)}q170 44 340 0`, "#fff", 3);
        for (let t = 0; t < 8; t++) { const u = 0.1 + t * 0.11, px = x0 + 340 * u, py = y0 + 88 * u * (1 - u); o += rect(px, py, 26, k.e(28, 46), k.de(["#fff", "#f2644b", "#ffd23f", "#8fc7d8", "#f6efe0"]), 'rx="2"'); }
      }
    }
    o += tra("M0 1330H1200V1420H0Z", "#c9b79a");
    for (let y = 0; y < 3; y++) for (let x = -20; x < W; x += 58) o += rect(x + (y % 2) * 28, 1332 + y * 30, 54, 26, k.de(["#d9c8aa", "#c2ae8e", "#e4d6bb", "#b39f82"]), 'rx="6"');
    o += rect(0, 1420, W, 180, mar);
    for (let j = 0; j < 90; j++) o += lin(`M${f(k.e(-20, W))} ${f(k.e(1430, 1595))}q14 -9 28 0t28 0`, k.de(["#7fdcd6", "#e2fbf4", "#2fb3b8", "#f7a48a"]), k.e(2, 5), 'opacity=".7"');
    const bote = (x, y, c, s = 1) => g(`translate(${x} ${y}) scale(${s})`, elip(0, 36, 110, 14, "#073f57", 'opacity=".5"') + tra("M-112 -14Q0 14 116 -18Q96 40 60 42H-62Q-98 38 -112 -14Z", c) + tra("M-112 -14Q0 14 116 -18L112 -4Q0 28 -108 0Z", "#fffaf0") + tra("M-84 -10Q0 8 88 -13Q0 22 -84 -10Z", "#7b4a35") + rect(-30, -8, 16, 16, "#d9a35c") + rect(26, -8, 16, 16, "#d9a35c"));
    o += bote(200, 1480, "#e2574c") + bote(560, 1530, "#f2b23f", 1.15) + bote(960, 1475, "#2f7dbf");
    return [svg(W, H, d1 + d2, o), W, H];
  },

  arrecife() {
    const k = kit(47), W = 1600, H = 1200;
    const [agua, d1] = lineal([[0, "#7ff0e0"], [0.25, "#26b7c9"], [0.65, "#0f6fa8"], [1, "#0a2f66"]]);
    const [rayo, d2] = lineal([[0, "#eafff2", 0.55], [1, "#eafff2", 0]]);
    let o = rect(0, 0, W, H, agua);
    for (let j = 0; j < 8; j++) { const x = 80 + j * 210 + k.e(-60, 60), w = k.e(30, 100); o += tra(poli([[x, 0], [x + w, 0], [x + w * 2.4 - 260, 950], [x - 330, 950]]), rayo, `opacity="${f(k.e(0.3, 0.9))}"`); }
    o += tra("M0 1200V820Q160 700 330 790Q520 880 720 800Q900 720 1100 810Q1350 900 1600 720V1200Z", "#125f97");
    const ramas = (x, y, a, l, w, c, n) => {
      if (n === 0 || l < 10) return circ(x, y, w * 0.75, claro(c, 0.45));
      const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l;
      return lin(`M${f(x)} ${f(y)}L${f(x2)} ${f(y2)}`, c, f(w)) + ramas(x2, y2, a - k.e(0.25, 0.6), l * 0.78, w * 0.78, c, n - 1) + ramas(x2, y2, a + k.e(0.25, 0.6), l * 0.78, w * 0.78, c, n - 1);
    };
    for (let j = 0; j < 16; j++) o += ramas(j * 108 + k.e(-20, 20), 880 + k.e(-60, 40), -Math.PI / 2, k.e(38, 60), 13, "#1f7db0", 4);
    o += tra("M0 1200V960Q200 850 420 930Q640 1010 860 930Q1100 840 1330 940Q1480 1000 1600 900V1200Z", "#0d4a80");
    const abanico = (x, y, s, c) => { let q = ""; for (let j = -9; j <= 9; j++) { const a = -Math.PI / 2 + j * 0.13; q += lin(`M0 0Q${f(Math.cos(a) * s * 0.5 + j * 3)} ${f(Math.sin(a) * s * 0.6)} ${f(Math.cos(a) * s)} ${f(Math.sin(a) * s)}`, c, 7); } for (let u = 0.3; u < 1; u += 0.12) q += lin(`M${f(Math.cos(-Math.PI / 2 - 1.15) * s * u)} ${f(Math.sin(-Math.PI / 2 - 1.15) * s * u)}A${f(s * u)} ${f(s * u)} 0 0 1 ${f(Math.cos(-Math.PI / 2 + 1.15) * s * u)} ${f(Math.sin(-Math.PI / 2 + 1.15) * s * u)}`, claro(c, 0.3), 4); return g(`translate(${f(x)} ${f(y)})`, tra(`M0 0L${f(Math.cos(-Math.PI / 2 - 1.17) * s)} ${f(Math.sin(-Math.PI / 2 - 1.17) * s)}A${s} ${s} 0 0 1 ${f(Math.cos(-Math.PI / 2 + 1.17) * s)} ${f(Math.sin(-Math.PI / 2 + 1.17) * s)}Z`, oscuro(c, 0.35)) + q); };
    const tubos = (x, y, s, c) => { let q = ""; for (let j = 0; j < 6; j++) { const dx = (j - 2.5) * s * 0.3, h = s * k.e(0.8, 1.7), w = s * 0.17; q += tra(`M${f(x + dx * 0.5 - w)} ${f(y)}L${f(x + dx - w)} ${f(y - h)}h${f(w * 2)}L${f(x + dx * 0.5 + w)} ${f(y)}Z`, c) + tra(`M${f(x + dx * 0.5 + w * 0.2)} ${f(y)}L${f(x + dx + w * 0.3)} ${f(y - h)}h${f(w * 0.7)}L${f(x + dx * 0.5 + w)} ${f(y)}Z`, oscuro(c, 0.3)) + elip(x + dx, y - h, w, w * 0.45, claro(c, 0.4)) + elip(x + dx, y - h, w * 0.65, w * 0.26, oscuro(c, 0.6)); } return q; };
    const cerebro = (x, y, s, c) => { let q = tra(`M${f(x - s)} ${f(y)}A${s} ${f(s * 0.85)} 0 0 1 ${f(x + s)} ${f(y)}Z`, c); for (let j = 0; j < 7; j++) { const a = s * (0.9 - j * 0.13); q += lin(`M${f(x - a)} ${f(y - 4)}` + Array.from({ length: 12 }, (_, m) => { const t = Math.PI - ((m + 1) / 12) * Math.PI, rr = a * (m % 2 ? 0.93 : 1.06); return `L${f(x + Math.cos(t) * rr)} ${f(y - 4 - Math.sin(t) * rr * 0.85)}`; }).join(""), j % 2 ? claro(c, 0.35) : oscuro(c, 0.3), 6); } return q; };
    const cc = ["#ff5f6d", "#ffa53c", "#ff7fc0", "#b06be8", "#ffd84f", "#5fe0b0"];
    for (let j = 0; j < 44; j++) {
      const x = (j * 379) % 1660 - 30, y = 985 + j * 5 + k.e(-20, 20), c = cc[(j * 5 + (j >> 2)) % 6], s = 62 + j * 1.5, t = j % 5;
      o += t === 0 ? ramas(x, y, -Math.PI / 2, s * 0.68, s * 0.24, c, 5) : t === 1 ? abanico(x, y, f(s * 1.8), c) : t === 2 ? tubos(x, y, s, c) : t === 3 ? cerebro(x, y, f(s), c) : ramas(x, y, -Math.PI / 2 + 0.2, s * 0.55, s * 0.3, c, 4);
    }
    const pez = (x, y, s, c, c2, dir, tipo) => g(`translate(${f(x)} ${f(y)}) scale(${f(s * dir * 10) / 10} ${f(s * 10) / 10}) rotate(${f(k.e(-10, 10))})`,
      tra("M-44 0L-82 -34Q-70 0 -82 34Z", c2) + tra("M-18 -26Q10 -62 34 -22Z", c2) + tra("M-10 26Q8 50 22 22Z", c2) + tra("M-52 0Q-10 -46 48 -14Q62 -4 62 2Q56 14 44 18Q-10 44 -52 0Z", c) +
      (tipo ? tra("M-24 -21Q-14 0 -24 19L-12 25Q-2 0 -10 -26Z", "#fff") + tra("M14 -28Q24 0 14 27L28 24Q38 0 28 -23Z", "#fff") : tra("M-48 0Q0 26 56 8Q40 26 -4 28Q-34 20 -48 0Z", claro(c, 0.45)) + lin("M-36 -4Q0 -18 30 -8", claro(c, 0.6), 4)) +
      circ(44, -4, 8, "#fff") + circ(46, -4, 4.5, "#10142a") + tra("M4 0Q-14 -4 -20 10Q-6 14 4 8Z", c2));
    const pc = [["#ff8a2b", "#d9541e", 1], ["#ffe04a", "#f2a81d", 0], ["#ff5f8a", "#b8306a", 0], ["#59e0ff", "#1d5fd0", 0], ["#ffffff", "#ffb03c", 0]];
    for (let j = 0; j < 30; j++) { const p = pc[j % 5]; o += pez(60 + ((j * 263) % 1500), 90 + ((j * 157) % 730), k.e(0.55, 1.35), p[0], p[1], j % 3 ? 1 : -1, p[2]); }
    let cap = ""; for (const [a, b] of [[0, 0], [-46, -22], [46, -22], [-44, 28], [44, 28], [0, -44], [0, 44]]) cap += tra(poli(Array.from({ length: 6 }, (_, m) => [a + Math.cos((m * TAU) / 6) * 25, b + Math.sin((m * TAU) / 6) * 20])), "#a8c65a");
    o += g("translate(1130 330) rotate(-18) scale(1.7)", tra("M50 -30Q100 -110 150 -104Q120 -50 78 -14Z", "#5f9a5c") + tra("M-60 -34Q-96 -80 -118 -64Q-104 -30 -72 -14Z", "#5f9a5c") + tra("M40 36Q70 104 112 108Q104 56 76 20Z", "#3f7a50") + tra("M-60 34Q-84 72 -108 62Q-100 30 -76 14Z", "#3f7a50") + elip(116, 0, 32, 23, "#7cb868") + circ(128, -8, 5, "#10142a") + elip(0, 0, 92, 66, "#3a5a34") + elip(0, -4, 84, 58, "#5c7f3c") + cap);
    for (let j = 0; j < 90; j++) { const r = k.e(3, 15), x = k.e(0, W), y = k.e(0, 960); o += circ(x, y, r, "#d8fff6", 'opacity=".28"') + circ(x - r * 0.3, y - r * 0.3, r * 0.3, "#fff", 'opacity=".9"'); }
    return [svg(W, H, d1 + d2, o), W, H];
  },

  globos() {
    const k = kit(63), W = 1600, H = 1200;
    const [cielo, d1] = lineal([[0, "#2f8fd0"], [0.5, "#8fd3ea"], [1, "#fff0c9"]]);
    let defs = d1, o = rect(0, 0, W, H, cielo);
    for (let j = 0; j < 13; j++) o += nube(k, k.e(0, W), k.e(80, 700), k.e(50, 130), "#ffffff", "#bfe2ee");
    const colina = (y, a, c, c2, n) => {
      const id = "c" + ids++, fn = (x) => y + Math.sin(x / 230 + n * 2) * a + Math.sin(x / 97 + n) * a * 0.3;
      const p = []; for (let x = 0; x <= W; x += 20) p.push([x, fn(x)]);
      const d = poli([...p, [W, H], [0, H]]);
      defs += `<clipPath id="${id}"><path d="${d}"/></clipPath>`;
      let s = "";
      for (let j = -4; j < 18; j++) {
        const x = j * 120 + k.e(-20, 20), col = k.de(c2);
        s += tra(poli([[x, y - 90], [x + 130, y - 90], [x + 270, y + 330], [x + 80, y + 330]]), col);
        const m = k.i(5, 9); for (let q = 1; q < m; q++) s += lin(`M${f(x + (130 * q) / m)} ${y - 90}L${f(x + 80 + (190 * q) / m)} ${y + 330}`, oscuro(col, 0.18), 4);
      }
      let t = ""; for (let j = 0; j < 26; j++) { const x = k.e(0, W), yy = fn(x) + k.e(0, 80), r = k.e(12, 24); t += elip(x + 9, yy + r * 0.7, r * 1.2, r * 0.4, "#23502f", 'opacity=".5"') + circ(x, yy, r, "#2f7a45") + circ(x - r * 0.25, yy - r * 0.25, r * 0.62, "#58a552"); }
      return tra(d, c) + `<g clip-path="url(#${id})">${s}</g>` + t;
    };
    o += tra("M0 860Q200 720 420 800Q700 890 930 770Q1200 640 1600 800V1200H0Z", "#86b8c9");
    o += colina(870, 34, "#8fbf6a", ["#a9cf70", "#d9d36a", "#8fbf6a", "#c9b458"], 1) + colina(960, 40, "#6aa857", ["#74b25a", "#e2c455", "#5a9a52", "#b9cf62", "#c98f4a"], 2.2) + colina(1075, 36, "#3f8a4a", ["#4a944c", "#e8b53f", "#68ad50", "#e2703f", "#8f6bb8"], 3.7);
    const casita = (x, y, s) => g(`translate(${x} ${y}) scale(${s})`, rect(-30, -34, 60, 34, "#fff4e0") + rect(10, -34, 20, 34, "#dcc6b0") + tra("M-38 -32L0 -64L38 -32Z", "#d2523c") + rect(-20, -22, 12, 12, "#35597a") + rect(-2, -20, 11, 20, "#8a4a35"));
    o += casita(300, 1010, 1.1) + casita(370, 1022, 0.9) + casita(1210, 1000, 1) + casita(860, 1120, 1.4) + casita(960, 1130, 1.2);
    const pal = [["#e8344e", "#ffd23f", "#fff6e4"], ["#1f5fbf", "#ffffff", "#ff8a2b"], ["#ff8a2b", "#7a2f8f", "#ffd9e4"], ["#12908a", "#ffe28a", "#e2574c"], ["#f25a9b", "#fff6e4", "#3f3f9a"], ["#7a2f8f", "#ffb43c", "#5fd0c8"]];
    const globo = (x, y, r, c, m) => {
      const id = "b" + ids++, forma = `M0 ${f(r * 1.32)}C${f(-r * 0.3)} ${f(r * 1.2)} ${-r} ${f(r * 0.62)} ${-r} 0A${r} ${r} 0 0 1 ${r} 0C${r} ${f(r * 0.62)} ${f(r * 0.3)} ${f(r * 1.2)} 0 ${f(r * 1.32)}Z`;
      defs += `<clipPath id="${id}"><path d="${forma}"/></clipPath>`;
      let s = rect(-r, -r, 2 * r, r * 2.4, c[0]);
      const gajo = (a, b, col) => tra(`M0 ${-r}C${f(a * r * 1.3)} ${-r} ${f(a * r * 1.3)} ${f(r * 0.7)} ${f(a * r * 0.2)} ${f(r * 1.32)}L${f(b * r * 0.2)} ${f(r * 1.32)}C${f(b * r * 1.3)} ${f(r * 0.7)} ${f(b * r * 1.3)} ${-r} 0 ${-r}Z`, col);
      const cortes = [-1, -0.78, -0.42, 0, 0.42, 0.78, 1];
      if (m !== 1) for (let j = 0; j < 6; j++) s += gajo(cortes[j], cortes[j + 1], c[j % 2 ? 1 : 0]);
      if (m === 1) for (let j = 0; j < 8; j++) s += rect(-r, -r + j * r * 0.31, 2 * r, r * 0.16, c[j % 2 ? 1 : 2]);
      if (m === 2) { let z = `M${-r} ${f(-r * 0.05)}`; for (let j = 0; j <= 8; j++) z += `L${f(-r + (j * r) / 4)} ${f(j % 2 ? r * 0.28 : -r * 0.05)}`; s += lin(z, c[2], f(r * 0.13)); }
      if (m === 3) { s += rect(-r, -r * 0.18, 2 * r, r * 0.42, c[2]); for (let j = 0; j < 7; j++) s += circ(-r * 0.9 + j * r * 0.3, r * 0.03, r * 0.1, c[0]); }
      s += tra(`M${f(r * 0.25)} ${-r}C${f(r * 1.1)} ${f(-r * 0.6)} ${f(r * 0.9)} ${f(r * 0.6)} ${f(r * 0.1)} ${f(r * 1.4)}H${r}V${-r}Z`, "#1a1c4a", 'opacity=".22"') + elip(-r * 0.45, -r * 0.45, r * 0.2, r * 0.36, "#fff", 'opacity=".3" transform="rotate(28)"');
      return g(`translate(${x} ${y})`, lin(`M${f(-r * 0.2)} ${f(r * 1.25)}L${f(-r * 0.14)} ${f(r * 1.66)}M${f(r * 0.2)} ${f(r * 1.25)}L${f(r * 0.14)} ${f(r * 1.66)}`, "#5a3a30", Math.max(2, r * 0.02)) + `<g clip-path="url(#${id})">${s}</g>` + tra(`M${f(-r * 0.18)} ${f(r * 1.64)}h${f(r * 0.36)}l${f(-r * 0.04)} ${f(r * 0.26)}h${f(-r * 0.28)}z`, "#a8683a") + rect(-r * 0.2, r * 1.61, r * 0.4, r * 0.06, "#6b3f28", 'rx="3"'));
    };
    [[230, 640, 46, 4, 0], [820, 610, 54, 2, 3], [1400, 660, 50, 0, 1], [1010, 190, 72, 3, 2], [560, 480, 84, 5, 1], [130, 260, 104, 1, 2], [1440, 330, 136, 4, 3], [480, 190, 130, 0, 2], [1130, 520, 118, 1, 0], [790, 350, 172, 2, 1]].forEach(([x, y, r, p, m]) => (o += globo(x, y, r, pal[p], m)));
    for (let j = 0; j < 12; j++) { const x = k.e(100, 1500), y = k.e(60, 560); o += lin(`M${f(x - 13)} ${f(y - 5)}q8 -4 13 5q5 -9 13 -5`, "#274a6b", 4); }
    return [svg(W, H, defs, o), W, H];
  },

  medianoche() {
    const k = kit(82), W = 1200, H = 1600;
    let o = rect(0, 0, W, H, "#141a3c");
    for (let j = 0; j < 420; j++) o += circ(k.e(0, W), k.e(0, H), k.e(1, 3.5), k.de(["#ffe9b0", "#8fa0e0", "#ffffff"]), 'opacity=".7"');
    o += circ(880, 330, 190, "#ffe7ae") + circ(880, 330, 230, "#ffe7ae", 'opacity=".12"') + circ(830, 280, 34, "#f0cf8a") + circ(940, 380, 48, "#f0cf8a") + circ(920, 260, 20, "#f0cf8a") + circ(820, 390, 22, "#f0cf8a");
    const rama = (x, y, a, l, c) => { let s = lin(`M0 0Q${f(l * 0.5)} ${f(-l * 0.16)} ${l} 0`, oscuro(c, 0.2), 6); for (let t = 0.12; t < 1; t += 0.12) { const px = l * t, py = -l * 0.32 * t * (1 - t), m = l * 0.27 * (1.15 - t * 0.6); for (const q of [-1, 1]) s += g(`translate(${f(px)} ${f(py)}) rotate(${q * 52})`, tra(hoja(m, m * 0.3), c) + tra(mediaHoja(m, m * 0.3 * q), claro(c, 0.2))); } return g(`translate(${f(x)} ${f(y)}) rotate(${f(a)})`, s); };
    const vc = ["#1f6f6a", "#2f8a6b", "#3a5fa0", "#5a4f9a", "#1d5a72"];
    for (let j = 0; j < 66; j++) { const b = j < 40; o += rama(k.e(-40, W + 40), b ? k.e(600, H + 60) : k.e(-60, H), k.e(-160, -20), f(k.e(170, 330)), vc[j % 5]); }
    const flor = (x, y, r, c, n, tipo) => {
      let s = circ(6, 10, r * 0.85, "#0a0e26", 'opacity=".45"');
      for (let v = 0; v < 3; v++) { const m = r * (1 - v * 0.27), cc = v === 0 ? oscuro(c, 0.22) : v === 1 ? c : claro(c, 0.3); for (let j = 0; j < n; j++) s += g(`rotate(${f((360 / n) * (j + v * 0.5))})`, tipo ? tra(hoja(m, m * 0.34), cc) : tra(`M0 0C${f(m * 0.3)} ${f(-m * 0.55)} ${f(m * 1.05)} ${f(-m * 0.5)} ${f(m * 0.95)} 0C${f(m * 1.05)} ${f(m * 0.5)} ${f(m * 0.3)} ${f(m * 0.55)} 0 0Z`, cc, `stroke="${oscuro(c, 0.4)}" stroke-width="1.5"`)); }
      s += circ(0, 0, r * 0.2, "#ffd45e"); for (let j = 0; j < 10; j++) s += circ(Math.cos((j * TAU) / 10) * r * 0.2, Math.sin((j * TAU) / 10) * r * 0.2, r * 0.045, "#b8561f");
      return g(`translate(${f(x)} ${f(y)}) rotate(${f(k.e(0, 70))})`, s);
    };
    const fc = ["#e8446a", "#ff8a5c", "#f7b6c8", "#fff0dc", "#9a6be0", "#ffc64a", "#5fb0e8"], puestos = [];
    for (let j = 0; j < 1500 && puestos.length < 62; j++) {
      const r = puestos.length < 14 ? k.e(95, 135) : k.e(38, 72), x = k.e(0, W), y = k.e(puestos.length < 14 ? 560 : 60, H);
      if (Math.hypot(x - 880, y - 330) < 240 + r * 0.6 || puestos.some(([a, b, c]) => Math.hypot(a - x, b - y) < (c + r) * 0.84)) continue;
      puestos.push([x, y, r]); o += flor(x, y, r, fc[puestos.length % 7], k.i(5, 9), puestos.length % 3 === 0);
    }
    const polilla = (x, y, s, a, c) => { let q = ""; for (const m of [1, -1]) q += g(`scale(${m} 1)`, tra("M6 -8C40 -90 130 -100 146 -62C150 -20 90 10 8 10Z", c) + tra("M6 4C60 10 100 40 84 84C60 108 16 70 6 20Z", oscuro(c, 0.18)) + circ(92, -52, 18, "#141a3c") + circ(92, -52, 10, "#ffd45e") + circ(58, 52, 11, "#ffd45e") + lin("M22 -20Q70 -70 132 -74M20 -8Q70 -20 130 -36", claro(c, 0.5), 4) + lin("M4 -30Q20 -60 34 -62", "#ffe9b0", 4)); return g(`translate(${x} ${y}) rotate(${a}) scale(${s})`, q + elip(0, 6, 11, 40, "#ffe9b0") + [-10, 4, 18, 32].map((v) => rect(-10, v, 20, 5, "#a8683a")).join("")); };
    o += polilla(330, 300, 1.35, -14, "#6fd0c0") + polilla(650, 560, 0.9, 22, "#ffb08a") + polilla(880, 330, 0.8, 10, "#7a5fd0") + polilla(140, 760, 0.7, 30, "#f7b6c8") + polilla(1050, 720, 0.75, -24, "#6fb0f0");
    return [svg(W, H, "", o), W, H];
  },

  frutas() {
    const k = kit(94), W = 1400, H = 1400;
    let o = rect(0, 0, W, H, "#ff8f7a");
    for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) if ((x + y) % 2) o += rect(x * 100, y * 100, 100, 100, "#ffa48f");
    const gajos = (r, n, piel, blanco, pulpa) => { let s = circ(0, 0, r, piel) + circ(0, 0, r * 0.91, blanco); for (let j = 0; j < n; j++) s += g(`rotate(${f((360 / n) * j)})`, tra(`M${f(r * 0.1)} 0L${f(r * 0.76)} ${f(-r * 0.76 * Math.tan(Math.PI / n) * 0.82)}Q${f(r * 0.9)} 0 ${f(r * 0.76)} ${f(r * 0.76 * Math.tan(Math.PI / n) * 0.82)}Z`, pulpa, `stroke="${pulpa}" stroke-width="${f(r * 0.05)}" stroke-linejoin="round"`) + lin(`M${f(r * 0.35)} 0L${f(r * 0.68)} ${f(-r * 0.06)}`, claro(pulpa, 0.45), f(r * 0.035))); return s; };
    const F = [
      (r) => gajos(r, 10, "#f07f13", "#ffe6b8", "#ff9f2b"), (r) => gajos(r, 9, "#f2c81d", "#fffbe0", "#ffe25a"), (r) => gajos(r, 8, "#4f9a2f", "#eefad0", "#a8d84f"), (r) => gajos(r, 11, "#f08a4a", "#ffe9d8", "#f2566a"),
      (r) => { let s = circ(0, 0, r, "#7a5a34") + circ(0, 0, r * 0.93, "#7fbf3a") + circ(0, 0, r * 0.6, "#a5d85a"); for (let j = 0; j < 26; j++) s += g(`rotate(${f(j * 13.85)})`, elip(r * (j % 2 ? 0.43 : 0.52), 0, r * 0.065, r * 0.03, "#1f2418") + lin(`M${f(r * 0.6)} 0H${f(r * 0.85)}`, "#a5d85a", f(r * 0.02))); return s + elip(0, 0, r * 0.28, r * 0.24, "#f4fadc"); },
      (r) => { let s = circ(0, 0, r, "#2f7a3a") + circ(0, 0, r * 0.93, "#a8d870") + circ(0, 0, r * 0.86, "#fff4dc") + circ(0, 0, r * 0.8, "#f0384e") + circ(-r * 0.15, -r * 0.15, r * 0.5, "#ff5a68", 'opacity=".7"'); for (let j = 0; j < 20; j++) s += g(`rotate(${j * 18 + (j % 2) * 7})`, elip(r * (j % 2 ? 0.36 : 0.6), 0, r * 0.055, r * 0.03, "#2a1420")); return s; },
      (r) => { let s = circ(0, 0, r, "#e23a8a") + circ(0, 0, r * 0.88, "#fffafa"); for (let j = 0; j < 80; j++) { const a = j * 2.4, d = r * 0.8 * Math.sqrt(j / 80); s += circ(Math.cos(a) * d, Math.sin(a) * d, r * 0.022, "#25202e"); } for (let j = 0; j < 9; j++) s = g(`rotate(${j * 40})`, tra(hoja(r * 1.17, r * 0.2), j % 2 ? "#6fb84a" : "#e23a8a")) + s; return s; },
      (r) => circ(0, 0, r, "#5a2a5f") + circ(0, 0, r * 0.93, "#f4dcc8") + circ(0, 0, r * 0.76, "#d9436a") + Array.from({ length: 60 }, (_, j) => { const a = j * 2.4, d = r * 0.7 * Math.sqrt((j + 4) / 64); return elip(Math.cos(a) * d, Math.sin(a) * d, r * 0.045, r * 0.03, j % 3 ? "#ffd9a0" : "#a82a50"); }).join(""),
      (r) => circ(0, 0, r, "#33522f") + circ(0, 0, r * 0.93, "#8fb84a") + circ(0, 0, r * 0.82, "#e9ec9a") + circ(r * 0.05, r * 0.08, r * 0.42, "#8a5a30") + circ(-r * 0.03, 0, r * 0.38, "#a8703c") + circ(-r * 0.14, -r * 0.13, r * 0.1, "#dba66a"),
      (r) => { let s = circ(0, 0, r, "#3f47a8") + circ(-r * 0.2, -r * 0.2, r * 0.7, "#5a66c8"); for (let j = 0; j < 6; j++) s += g(`rotate(${j * 60})`, tra(hoja(r * 0.42, r * 0.12), "#2a2f7a")); return s + elip(-r * 0.45, -r * 0.45, r * 0.2, r * 0.12, "#c5ccff", 'transform="rotate(-45)" opacity=".7"'); },
    ];
    const p = []; let ult = -1;
    const pon = (x, y, r) => { let t = k.i(0, 8); if (r < 42) t = 9; else while (t === ult) t = k.i(0, 8); ult = t; p.push([x, y, r]); o += circ(x + 9, y + 14, r * 1.01, "#a83a3a", 'opacity=".42"') + g(`translate(${f(x)} ${f(y)}) rotate(${f(k.e(0, 360))})`, F[t](r)); };
    const hojas = []; for (let j = 0; j < 80; j++) { const l = k.e(80, 150), c = k.de(["#2f8a4a", "#4aa552", "#1f6f4a"]); hojas.push(g(`translate(${f(k.e(0, W))} ${f(k.e(0, H))}) rotate(${f(k.e(0, 360))})`, tra(hoja(l, l * 0.27), c) + tra(mediaHoja(l, l * 0.27), claro(c, 0.18)) + lin(`M0 0H${f(l * 0.92)}`, claro(c, 0.45), 3))); }
    o += hojas.join("");
    for (const [min, max, vueltas] of [[135, 175, 900], [90, 125, 2500], [55, 82, 5000], [24, 40, 7000]]) for (let j = 0; j < vueltas; j++) { const r = k.e(min, max), x = k.e(-20, W + 20), y = k.e(-20, H + 20); if (!p.some(([a, b, c]) => Math.hypot(a - x, b - y) < c + r + 7)) pon(x, y, f(r)); }
    return [svg(W, H, "", o), W, H];
  },

  ciudad() {
    const k = kit(118), W = 1600, H = 1200, hz = 850;
    const [cielo, d1] = lineal([[0, "#150f3a"], [0.55, "#51308a"], [0.85, "#e2558a"], [1, "#ffab6b"]]);
    const [agua, d2] = lineal([[0, "#8a3f86"], [0.4, "#35256e"], [1, "#120d33"]]);
    let o = rect(0, 0, W, hz, cielo);
    for (let j = 0; j < 180; j++) o += circ(k.e(0, W), k.e(0, 470), k.e(0.8, 3), "#fff3d0", `opacity="${f(k.e(0.3, 1))}"`);
    o += circ(1250, 210, 170, "#ffe0b0", 'opacity=".12"') + circ(1250, 210, 98, "#ffe9c4") + circ(1215, 180, 20, "#f0cd9c") + circ(1280, 240, 28, "#f0cd9c") + circ(1282, 170, 13, "#f0cd9c");
    for (let j = 0; j < 6; j++) o += rect(k.e(-100, 1300), 330 + j * 55, k.e(250, 620), 18, k.de(["#7a3f98", "#a8468f", "#d9608f"]), 'rx="9" opacity=".6"');
    const luz = ["#ffd45e", "#ffb347", "#fff0b8", "#6fe0e8", "#ff7fb0"];
    const capa = (min, max, w1, w2, c, prob, det) => { let s = "", x = -20; while (x < W) { const w = k.e(w1, w2), h = k.e(min, max), y = hz - h, col = k.de(c); s += rect(x, y, w, h, col) + rect(x + w * 0.76, y, w * 0.24, h, oscuro(col, 0.35)); const t = k.i(0, 4); if (t === 0) s += rect(x + w * 0.2, y - 26, w * 0.6, 28, col) + lin(`M${f(x + w / 2)} ${f(y - 26)}v-70`, col, 6) + circ(x + w / 2, y - 98, 6, "#ff4f6a"); if (t === 1) s += tra(poli([[x, y + 1], [x + w, y + 1], [x + w, y - w * 0.4]]), col); if (t === 2) s += tra(`M${f(x)} ${f(y + 1)}A${f(w / 2)} ${f(w / 2.6)} 0 0 1 ${f(x + w)} ${f(y + 1)}Z`, col); if (t === 3 && det) { s += rect(x + w * 0.25, y - 44, w * 0.32, 32, "#8a4a4a") + tra(poli([[x + w * 0.2, y - 43], [x + w * 0.41, y - 66], [x + w * 0.62, y - 43]]), "#5a2f3f") + lin(`M${f(x + w * 0.3)} ${f(y - 12)}v12M${f(x + w * 0.52)} ${f(y - 12)}v12`, "#5a2f3f", 5); }
      const paso = det ? 27 : 20, vw = det ? 13 : 8, vh = det ? 17 : 10, franja = k.r() < 0.25; for (let yy = y + 18; yy < hz - 26; yy += paso) { if (franja) { if (k.r() < 0.75) s += rect(x + 10, yy, w - 20, vh * 0.6, k.de(luz), 'opacity=".8"'); continue; } for (let xx = x + 11; xx < x + w - vw - 6; xx += vw + 9) s += rect(xx, yy, vw, vh, k.r() < prob ? k.de(luz) : claro(col, 0.1)); }
      if (det && k.r() < 0.5) { const nc = k.de(["#ff4f8a", "#4fe8e0", "#ffd45e"]), nx = x + w * 0.1, ny = y + h * 0.35; s += rect(nx, ny, 34, 130, "#150f3a", `stroke="${nc}" stroke-width="5" rx="6"`); for (let q = 0; q < 4; q++) s += q % 2 ? circ(nx + 17, ny + 20 + q * 30, 9, nc) : rect(nx + 8, ny + 12 + q * 30, 18, 16, nc, 'rx="3"'); }
      x += w + (det ? k.e(-2, 6) : -2); } return s; };
    const atras = capa(260, 520, 70, 130, ["#5f3a92", "#6f3f98", "#533389"], 0.3, false), medio = capa(200, 470, 90, 150, ["#37286f", "#412c7a", "#2d2262"], 0.45, false), frente = capa(90, 330, 120, 200, ["#1e1a4d", "#2a1f58", "#1a2354", "#3a1f52"], 0.6, true);
    const torre = tra(poli([[770, hz], [800, 330], [830, 180], [860, 330], [890, hz]]), "#1d1850") + tra(poli([[830, 180], [860, 330], [890, hz], [845, hz]]), "#120e38") + elip(830, 360, 74, 26, "#ff5f8a") + elip(830, 350, 74, 24, "#2a2262") + rect(764, 344, 132, 12, "#ffd45e", 'rx="6"') + lin("M830 180V90", "#ff5f8a", 6) + circ(830, 86, 9, "#fff") + Array.from({ length: 13 }, (_, j) => rect(822, 410 + j * 33, 16, 15, luz[j % 5])).join("");
    const todo = atras + torre + medio + frente;
    o += todo + rect(0, hz, W, H - hz, agua) + `<g transform="translate(0 ${hz * 1.75}) scale(1 -.75)" opacity=".42">${todo}</g>`;
    for (let j = 0; j < 280; j++) { const y = hz + k.r() * (H - hz); o += rect(k.e(-40, W), y, k.e(20, 130), 3 + (y - hz) * 0.012, k.de(["#ffd45e", "#ff7fb0", "#6fe0e8", "#1a123f", "#5f3a92", "#1a123f"]), 'rx="3" opacity=".55"'); }
    o += rect(0, hz - 12, W, 22, "#120e38"); for (let x = 20; x < W; x += 64) o += rect(x, hz - 38, 5, 30, "#120e38") + circ(x + 2.5, hz - 42, 8, "#fff0b8") + circ(x + 2.5, hz - 42, 18, "#ffd45e", 'opacity=".25"');
    const barco = (x, y, s, d) => g(`translate(${x} ${y}) scale(${s * d} ${s})`, tra("M-170 0H190L150 56H-140Z", "#f4efe8") + tra("M-160 22H176L150 56H-140Z", "#e2405a") + rect(-120, -46, 210, 48, "#fff") + rect(-90, -84, 120, 40, "#e8e0f0") + Array.from({ length: 7 }, (_, j) => rect(-108 + j * 28, -34, 18, 20, "#ffd45e")).join("") + [0, 1, 2].map((j) => rect(-78 + j * 34, -74, 22, 16, "#6fe0e8")).join("") + lin("M40 -46V-130M40 -126L150 -4M40 -126L-140 -4", "#d8cdf0", 3) + Array.from({ length: 8 }, (_, j) => circ(40 + j * 14, -118 + j * 14, 5, luz[j % 5])).join(""));
    o += barco(410, 1000, 1.05, 1) + barco(1190, 1080, 1.35, -1);
    return [svg(W, H, d1 + d2, o), W, H];
  },

  azulejos() {
    const k = kit(133), W = 1500, H = 1200, T = 150;
    const pal = [["#fdf3dc", "#1f4fa8", "#f2a81d", "#d2452f"], ["#1f4fa8", "#fdf3dc", "#ffc93c", "#5fb7e0"], ["#f7c93f", "#1b3f86", "#fdf3dc", "#d2452f"], ["#138a86", "#fdf3dc", "#ffd45e", "#0c4a5f"], ["#d9503a", "#fdf3dc", "#1b3f86", "#ffc93c"], ["#fdf3dc", "#138a86", "#d9503a", "#1f4fa8"], ["#f3b0a8", "#7a1f3f", "#fdf3dc", "#138a86"]];
    const rot4 = (s) => [0, 90, 180, 270].map((a) => g(`rotate(${a})`, s)).join(""), rot8 = (s) => rot4(s) + g("rotate(45)", rot4(s));
    const esquina = (c, r = 34) => rot4(circ(75, 75, r, c));
    const M = [
      (c) => esquina(c[1], 46) + esquina(c[0], 34) + esquina(c[2], 20) + rot8(tra(hoja(58, 15), c[1])) + rot4(tra(hoja(40, 9), c[3])) + circ(0, 0, 12, c[2]),
      (c) => rot4(tra("M0 0L75 0L75 75Z", c[1])) + circ(0, 0, 40, c[0]) + rot8(tra(hoja(36, 9), c[3])) + circ(0, 0, 9, c[2]),
      (c) => rect(-52, -52, 104, 104, c[1], 'transform="rotate(45)"') + rect(-38, -38, 76, 76, c[0], 'transform="rotate(45)"') + rot4(tra(hoja(48, 17), c[2])) + g("rotate(45)", rot4(tra(hoja(38, 11), c[3]))) + rot4(tra("M75 75V48L48 75Z", c[3])),
      (c) => [70, 56, 42, 28, 14].map((r, j) => circ(0, 0, r, c[[1, 0, 2, 0, 3][j]])).join("") + rot4(circ(63, 0, 6, c[2])) + esquina(c[3], 22) + rot8(circ(49, 0, 4, c[1])),
      (c) => rot4(circ(75, 0, 40, c[1]) + circ(75, 0, 28, c[2]) + circ(75, 0, 14, c[0])) + rot8(tra(hoja(38, 8), c[3])) + circ(0, 0, 8, c[0]),
      (c) => rot8(tra("M0 0L13 -30L66 0L13 30Z", c[1])) + rot8(tra("M0 0L13 30L66 0Z", c[3])) + circ(0, 0, 16, c[2]) + circ(0, 0, 7, c[0]) + esquina(c[2], 24),
      (c) => lin("M0 75V-20", c[3], 6) + g("translate(0 20) rotate(-30)", tra(hoja(48, 13), c[3])) + g("translate(0 20) rotate(210)", tra(hoja(48, 13), c[3])) + g("translate(0 -22)", [0, 60, 120, 180, 240, 300].map((a) => g(`rotate(${a})`, elip(24, 0, 20, 14, c[1]))).join("") + circ(0, 0, 13, c[2])) + rot4(lin("M-60 -66H60", c[2], 5)),
      (c) => tra("M-58 8Q-20 -46 36 -8Q52 -34 66 -32Q58 0 66 30Q50 30 36 10Q-14 48 -58 8Z", c[1]) + circ(-34, 0, 7, c[0]) + circ(-34, 0, 3, c[1]) + [-10, 8, 24].map((x) => lin(`M${x} -14q10 14 0 28`, c[2], 5)).join("") + rot4(lin("M-62 -62Q-31 -46 0 -62Q31 -46 62 -62", c[3], 5)),
      (c) => g("translate(4 0)", tra("M-54 -8Q-30 -44 2 -14Q30 -20 58 -52Q56 8 10 26Q-26 34 -40 6Z", c[1]) + tra("M-8 -8Q24 -16 34 -34Q30 6 2 12Z", c[2]) + circ(-32, -12, 5, c[0]) + tra("M-54 -8L-70 0L-46 2Z", c[3]) + lin("M-10 28V46M6 26V44", c[3], 4)) + esquina(c[3], 18),
    ];
    let o = rect(0, 0, W, H, "#cbbfa8"), ant = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 10; x++) {
      let m, c; do { m = k.i(0, 8); } while (m === ant[y * 10 + x - 1] || m === ant[y * 10 + x - 10]); ant.push(m); c = pal[(x * 3 + y * 5 + k.i(0, 2)) % 7];
      const id = "z" + ids++;
      o += `<clipPath id="${id}"><rect x="-72" y="-72" width="144" height="144" rx="5"/></clipPath>` + g(`translate(${x * T + 75} ${y * T + 75})`, `<g clip-path="url(#${id})">` + rect(-72, -72, 144, 144, c[0]) + g(`rotate(${m > 5 ? 0 : k.i(0, 3) * 90}) scale(.96)`, M[m](c)) + tra("M-72 -72H72L-72 72Z", "#fff", `opacity="${f(k.e(0.03, 0.14) * 10) / 10}"`) + "</g>" + lin("M-69 66V-69H66", "#fff", 3, 'opacity=".6"') + lin("M69 -66V69H-66", "#4a3a2a", 3, 'opacity=".28"'));
    }
    return [svg(W, H, "", o), W, H];
  },

  librero() {
    const k = kit(151), W = 1600, H = 1200, n = 5, alto = 232;
    const madera = "#a8623a";
    let o = rect(0, 0, W, H, "#5a2f2a");
    const lom = ["#d9503a", "#f2a83c", "#f6e3bd", "#1f6f78", "#2b3f73", "#e88fa0", "#7fae6a", "#8a3f6a", "#f7cf5a", "#3f8fb0", "#e8734a", "#c9b7e0"];
    const libro = (x, b, w, h, c, a = 0) => { const d = c === "#f6e3bd" || c === "#f7cf5a" ? "#8a3f2a" : "#ffe9b8"; let s = rect(0, -h, w, h, c, 'rx="3"') + rect(w * 0.74, -h, w * 0.26, h, oscuro(c, 0.28), 'rx="3"') + rect(w * 0.1, -h + 3, w * 0.12, h - 6, claro(c, 0.3)); const t = k.i(0, 4); if (t === 0) s += rect(0, -h + 18, w, 6, d) + rect(0, -h + 30, w, 3, d) + rect(0, -28, w, 6, d); if (t === 1) s += rect(w * 0.2, -h * 0.8, w * 0.6, h * 0.34, d, 'rx="3"') + [0, 1, 2].map((j) => rect(w * 0.32, -h * 0.75 + j * 14, w * 0.36, 4, c)).join(""); if (t === 2) s += [0, 1, 2, 3].map((j) => circ(w / 2, -h * 0.75 + j * 26, w * 0.17, d)).join(""); if (t === 3) s += rect(0, -h * 0.66, w, h * 0.22, oscuro(c, 0.4)) + rect(w * 0.42, -h * 0.63, w * 0.16, h * 0.16, d); if (t === 4) s += tra(`M${f(w / 2)} ${f(-h * 0.8)}l${f(w * 0.28)} 18l${f(-w * 0.28)} 18l${f(-w * 0.28)} -18z`, d) + rect(w * 0.42, -h * 0.55, w * 0.16, h * 0.32, d); return g(`translate(${f(x)} ${f(b)}) rotate(${f(a)})`, s); };
    const planta = (b) => { let s = ""; for (let j = 0; j < 17; j++) { const a = -165 + j * 9.4, l = k.e(75, 122), c = k.de(["#3f9a5a", "#2f7a4f", "#62b56a"]); s += g(`translate(75 ${b - 62}) rotate(${f(a)})`, tra(hoja(l, 15), c) + lin(`M0 0H${f(l * 0.9)}`, claro(c, 0.35), 2.5)); } return s + tra(`M34 ${b - 72}H116L104 ${b}H46Z`, "#e8734a") + tra(`M88 ${b - 72}H116L104 ${b}H84Z`, "#b84a30") + rect(29, b - 82, 92, 17, "#f28a5a", 'rx="4"'); };
    const gato = (b) => tra(`M196 ${b - 6}q58 6 52 -58q-3 -26 -24 -14q-7 7 3 13q12 40 -40 36z`, "#d97a2b") + tra(`M34 ${b}Q22 ${b - 92} 88 ${b - 106}Q196 ${b - 112} 208 ${b}Z`, "#f2953c") + tra(`M150 ${b - 98}Q206 ${b - 86} 208 ${b}H168Z`, "#d97a2b") + [100, 126, 152].map((x) => lin(`M${x} ${b - 104}q9 18 3 34`, "#b85a1d", 9)).join("") + tra(`M22 ${b - 172}l9 58h70l12 -58l-32 24h-30z`, "#f2953c") + elip(67, b - 112, 50, 43, "#f2953c") + elip(67, b - 96, 25, 18, "#fff0dc") + elip(48, b - 120, 8, 10, "#dff07a") + elip(86, b - 120, 8, 10, "#dff07a") + elip(48, b - 120, 3, 9, "#222") + elip(86, b - 120, 3, 9, "#222") + tra(`M61 ${b - 106}h12l-6 8z`, "#e2566a") + lin(`M42 ${b - 94}l-34 -6M42 ${b - 88}l-32 5M92 ${b - 94}l34 -6M92 ${b - 88}l32 5`, "#fff", 2.5) + elip(62, b - 9, 23, 10, "#fff0dc") + elip(112, b - 8, 23, 10, "#fff0dc");
    const globoT = (b) => rect(52, b - 14, 76, 14, "#6b3a24", 'rx="5"') + rect(84, b - 38, 12, 28, "#d9a03c") + lin(`M34 ${b - 156}A74 74 0 1 0 146 ${b - 58}`, "#d9a03c", 8) + circ(90, b - 106, 64, "#3f9ac0") + tra(`M50 ${b - 142}q30 -26 48 -8q-6 26 12 34q-20 28 -40 10q-26 -8 -20 -36zM112 ${b - 96}q28 -14 38 2q-8 30 -30 40q-16 -18 -8 -42z`, "#8fc76a") + tra(`M112 ${b - 166}A64 64 0 0 1 90 ${b - 42}Q136 ${b - 100} 112 ${b - 166}Z`, "#12304f", 'opacity=".3"');
    const reloj = (b) => rect(18, b - 16, 24, 16, "#6b3a24") + rect(108, b - 16, 24, 16, "#6b3a24") + circ(75, b - 80, 70, "#e2456a") + circ(75, b - 80, 56, "#fff6e4") + Array.from({ length: 12 }, (_, j) => circ(75 + Math.cos((j * TAU) / 12) * 46, b - 80 + Math.sin((j * TAU) / 12) * 46, j % 3 ? 3 : 5, "#3a2a3f")).join("") + lin(`M75 ${b - 80}V${b - 116}M75 ${b - 80}l24 14`, "#3a2a3f", 6) + circ(75, b - 80, 6, "#e2456a");
    const radio = (b) => lin(`M170 ${b - 120}L214 ${b - 196}`, "#c9c0b0", 5) + rect(8, b - 122, 208, 122, "#2f9a8f", 'rx="18"') + rect(8, b - 30, 208, 30, "#1f6f6a", 'rx="14"') + circ(68, b - 62, 43, "#f6e3bd") + Array.from({ length: 6 }, (_, j) => rect(36, b - 90 + j * 11, 64, 5, "#8a6a4a", 'rx="2"')).join("") + rect(126, b - 104, 74, 32, "#ffe28a", 'rx="5"') + lin(`M156 ${b - 102}v28`, "#d9402f", 4) + circ(144, b - 44, 14, "#f6e3bd") + circ(184, b - 44, 14, "#f6e3bd");
    const jarron = (b) => { let s = ""; for (let j = 0; j < 7; j++) { const x = 60 + (j - 3) * 17, y = b - 168 - k.e(-14, 22), c = k.de(["#ff7f8a", "#ffd45e", "#fff0dc"]); s += lin(`M60 ${b - 80}Q${f(60 + (j - 3) * 6)} ${f(b - 130)} ${f(x)} ${f(y)}`, "#4f9a5a", 4) + [0, 72, 144, 216, 288].map((a) => circ(x + Math.cos((a * TAU) / 360) * 10, y + Math.sin((a * TAU) / 360) * 10, 9, c)).join("") + circ(x, y, 6, "#a8432f"); } return s + tra(`M42 ${b - 96}H78Q74 ${b - 74} 98 ${b - 48}Q106 ${b - 12} 84 ${b}H36Q14 ${b - 12} 22 ${b - 48}Q46 ${b - 74} 42 ${b - 96}Z`, "#3a5fb0") + lin(`M24 ${b - 46}q18 14 36 0t36 0`, "#fff6e4", 6) + tra(`M74 ${b - 74}Q98 ${b - 48} 98 ${b - 48}Q106 ${b - 12} 84 ${b}H70Q92 ${b - 30} 74 ${b - 74}Z`, "#1f3570", 'opacity=".6"'); };
    const obj = [[planta, 150], [gato, 252], [globoT, 176], [reloj, 150], [radio, 226], [jarron, 122], [planta, 150], [jarron, 122], [gato, 252], [reloj, 150]], orden = [[0, 2], [4, 5], [1, 3], [7, 6], [8, 2]];
    for (let e = 0; e < n; e++) {
      const y = 22 + e * (alto + 4), b = y + alto - 18;
      o += rect(24, y, W - 48, alto - 18, "#6e3a30") + rect(24, y, W - 48, 34, "#4a2422");
      let x = 34, puesto = 0, ult = ""; const cortes = [k.e(180, 520), k.e(900, 1180)];
      while (x < W - 60) {
        if (puesto < 2 && x > cortes[puesto]) { const [fn, w] = obj[orden[e][puesto++]]; o += elip(x + w / 2, b, w * 0.5, 7, "#2f1618", 'opacity=".5"') + g(`translate(${f(x + 6)} 0)`, fn(f(b))); x += w + 14; continue; }
        if (k.r() < 0.07 && x < W - 260) { let yy = b; for (let j = 0; j < k.i(3, 5); j++) { const h = k.e(24, 36), w = k.e(130, 168), c = k.de(lom); o += rect(x + (170 - w) / 2, yy - h, w, h, c, 'rx="3"') + rect(x + (170 - w) / 2, yy - h * 0.3, w, h * 0.3, oscuro(c, 0.28), 'rx="3"') + rect(x + (170 - w) / 2 + 14, yy - h, 8, h, claro(c, 0.4)) + rect(x + 60, yy - h * 0.62, 56, 6, claro(c, 0.5)); yy -= h; } x += 178; continue; }
        let c = k.de(lom); while (c === ult) c = k.de(lom); ult = c;
        const w = k.e(26, 54), h = k.e(128, 196);
        if (k.r() < 0.07 && x < W - 160) { o += libro(x + h * 0.2, b, w, h, c, -11); x += w + h * 0.21; continue; }
        if (x + w > W - 26) break; o += libro(x, b, w, h, c); x += w + 1.5;
      }
      o += rect(0, b, W, 22, madera) + rect(0, b, W, 6, claro(madera, 0.3)) + rect(0, b + 17, W, 5, oscuro(madera, 0.45));
      for (let j = 0; j < 9; j++) o += lin(`M${f(k.e(0, W))} ${f(b + k.e(9, 15))}h${f(k.e(60, 200))}`, oscuro(madera, 0.2), 2);
    }
    o += rect(0, 0, 26, H, madera) + rect(20, 0, 6, H, oscuro(madera, 0.35)) + rect(W - 26, 0, 26, H, madera) + rect(W - 26, 0, 6, H, claro(madera, 0.25)) + rect(0, 0, W, 24, madera) + rect(0, 18, W, 6, oscuro(madera, 0.4));
    return [svg(W, H, "", o), W, H];
  },

  tulipanes() {
    const k = kit(177), W = 1600, H = 1200, hz = 520, vx = 1010;
    const [cielo, d1] = lineal([[0, "#5aa9e6"], [1, "#fdeccb"]]);
    let o = rect(0, 0, W, hz + 10, cielo);
    for (let j = 0; j < 12; j++) o += nube(k, k.e(0, W), k.e(70, 400), k.e(50, 125), "#fffdf6", "#c9dcec");
    o += tra(`M0 ${hz}V470Q200 440 420 470T900 465T1600 450V${hz}Z`, "#7fa88a");
    for (let j = 0; j < 90; j++) { const x = k.e(0, W), r = k.e(9, 22); o += circ(x, hz - r * 0.6, r, k.de(["#4a8a5a", "#5f9f62", "#3a744f"])); }
    const fc = ["#e8344e", "#ffc93c", "#f77fb0", "#fff3e6", "#8a4fc0", "#ff7a3c"];
    o += rect(0, hz, W, H - hz, "#4a8a45");
    const N = 24; for (let j = 0; j < N; j++) { const a = -2300 + (j * 5600) / N, w = 5600 / N; o += tra(poli([[vx + (a - vx) * 0.012, hz], [vx + (a + w * 0.72 - vx) * 0.012, hz], [a + w * 0.72, H], [a, H]]), fc[j % 6]) + tra(poli([[vx + (a + w * 0.72 - vx) * 0.012, hz], [vx + (a + w - vx) * 0.012, hz], [a + w, H], [a + w * 0.72, H]]), "#35703c"); }
    for (let fila = 0; fila < 34; fila++) { const t = Math.pow(fila / 33, 2.1), y = hz + 12 + t * 470, esc = 0.012 + (0.988 * (y - hz)) / (H - hz), s = esc * 34; for (let j = 0; j < N; j++) { const c = fc[j % 6]; for (let q = 0; q < 5; q++) { const mx = -2300 + ((j + 0.06 + q * 0.145) * 5600) / N, x = vx + (mx - vx) * esc + k.e(-2, 2) * esc * 4; if (x < -40 || x > W + 40) continue; o += elip(x + s * 0.2, y + s * 0.35, s * 0.6, s * 0.65, oscuro(c, 0.28)) + elip(x, y, s * 0.55, s * 0.7, k.r() < 0.5 ? c : claro(c, 0.2)); } } }
    const molino = (x, y, s, a, c) => { let q = ""; for (let j = 0; j < 4; j++) { let r = rect(8, 0, 44, 180, "#fff6e4") + lin("M0 0V-0V184", "#5a3a2f", 9); for (let m = 1; m < 8; m++) r += lin(`M4 ${m * 23}H52`, "#8a5a44", 4); r += lin("M30 8V180M52 4V180", "#8a5a44", 4); q += g(`rotate(${a + j * 90})`, r); } return g(`translate(${x} ${y}) scale(${s})`, tra("M-62 0L-40 -190H40L62 0Z", c) + tra("M14 -190H40L62 0H24Z", oscuro(c, 0.3)) + rect(-74, -72, 148, 12, "#5a3a2f") + [-60, -30, 0, 30, 60].map((v) => lin(`M${v} -72V-94`, "#5a3a2f", 4)).join("") + lin("M-72 -94H72", "#5a3a2f", 5) + tra("M-46 -188Q0 -262 46 -188Z", "#7a3f34") + rect(-13, -44, 26, 44, "#2f5a6a", 'rx="12"') + rect(-10, -142, 20, 26, "#ffe9a0", 'stroke="#fff" stroke-width="4"') + g("translate(0 -196)", q + circ(0, 0, 13, "#5a3a2f"))); };
    o += molino(1190, hz + 32, 1.32, 24, "#c8604a") + molino(420, hz + 16, 0.72, 60, "#4f7a8a") + molino(720, hz + 8, 0.46, 10, "#a8683a");
    const granja = g(`translate(1450 ${hz + 24})`, rect(-70, -52, 150, 52, "#b8483a") + tra("M-84 -50L-54 -104H64L94 -50Z", "#4a3a44") + [-50, -14, 22].map((x) => rect(x, -38, 20, 20, "#ffe9a0", 'stroke="#fff" stroke-width="4"')).join("") + rect(56, -34, 16, 34, "#fff"));
    o += granja;
    const tulipan = (x, y, s, c, a) => g(`translate(${f(x)} ${f(y)}) rotate(${f(a)}) scale(${f(s * 10) / 10})`, lin("M0 0Q6 90 0 330", "#3f8a45", 11) + tra("M2 200Q-70 130 -62 10Q-14 90 6 210Z", "#4f9f50") + tra("M2 220Q72 160 74 50Q22 110 -2 230Z", "#2f7a42") + tra("M-46 -52Q-58 -110 -34 -132Q0 -104 34 -132Q58 -110 46 -52Q34 6 0 8Q-34 6 -46 -52Z", oscuro(c, 0.25)) + tra("M-46 -52Q-58 -110 -40 -130Q2 -84 2 8Q-34 6 -46 -52Z", c) + tra("M46 -52Q58 -110 40 -130Q-2 -84 -2 8Q34 6 46 -52Z", oscuro(c, 0.1)) + tra("M0 8Q-32 -40 0 -118Q32 -40 0 8Z", claro(c, 0.25)));
    for (let j = 0; j < 17; j++) o += tulipan(j * 100 + k.e(-26, 26), 1050 + k.e(-30, 30), 0.72, fc[(j * 5) % 6], k.e(-7, 7));
    for (let j = 0; j < 12; j++) o += tulipan(j * 144 + k.e(-30, 30), 1160 + k.e(-40, 26), 1.12, fc[(j * 5 + 2) % 6], k.e(-9, 9));
    return [svg(W, H, d1, o), W, H];
  },

  cosmos() {
    const k = kit(204), W = 1600, H = 1200;
    let defs = "", o = "";
    const usa = ([u, d]) => ((defs += d), u);
    o += rect(0, 0, W, H, usa(lineal([[0, "#0c1033"], [0.5, "#2a1a5e"], [1, "#0e2350"]], 0, 0, 1, 1)));
    const neb = ["#ff4f8a", "#5f5fe8", "#22b8c0", "#ff9a4a", "#a04fe0"];
    for (let j = 0; j < 46; j++) { const t = j / 45, x = t * 1800 - 100 + k.e(-150, 150), y = 1080 - t * 960 + k.e(-190, 190); o += circ(x, y, k.e(130, 300), usa(radial([[0, neb[j % 5], 0.36], [1, neb[j % 5], 0]]))); }
    for (let j = 0; j < 900; j++) o += circ(k.e(0, W), k.e(0, H), Math.pow(k.r(), 3) * 3.6 + 0.7, k.de(["#ffffff", "#ffe9b8", "#b8e0ff", "#ffc0d8"]), `opacity="${f(k.e(0.4, 1))}"`);
    for (let j = 0; j < 34; j++) { const s = k.e(9, 26); o += g(`translate(${f(k.e(0, W))} ${f(k.e(0, H))})`, tra(`M0 ${-s}Q${s * 0.12} ${-s * 0.12} ${s} 0Q${s * 0.12} ${s * 0.12} 0 ${s}Q${-s * 0.12} ${s * 0.12} ${-s} 0Q${-s * 0.12} ${-s * 0.12} 0 ${-s}Z`, "#fff6d8")); }
    const planeta = (x, y, r, c, tipo, anillo) => {
      const id = "p" + ids++; defs += `<clipPath id="${id}"><circle r="${r}"/></clipPath>`; let s = circ(0, 0, r, c[0]);
      if (tipo === 0) for (let j = 0; j < 11; j++) { const yy = -r + (j * r * 2) / 11; let d = `M${-r} ${f(yy)}`; for (let q = 0; q < 8; q++) d += `q${f(r / 8)} ${f(k.e(-10, 10))} ${f(r / 4)} 0`; s += tra(d + `V${f(yy + r * k.e(0.08, 0.18))}H${-r}Z`, c[1 + (j % (c.length - 1))]); }
      if (tipo === 0) s += elip(r * 0.25, r * 0.3, r * 0.2, r * 0.1, c[1]) + elip(r * 0.25, r * 0.3, r * 0.12, r * 0.055, claro(c[0], 0.4));
      if (tipo === 1) for (let j = 0; j < 17; j++) { const a = k.e(0, TAU), d = r * k.e(0, 0.9), q = r * k.e(0.06, 0.2); s += circ(Math.cos(a) * d, Math.sin(a) * d, q, c[1]) + circ(Math.cos(a) * d + q * 0.16, Math.sin(a) * d + q * 0.16, q * 0.8, c[2]); }
      if (tipo === 2) for (let j = 0; j < 9; j++) { const a = k.e(0, TAU), d = r * k.e(0.1, 0.85); s += tra(mancha(k, Math.cos(a) * d, Math.sin(a) * d, r * k.e(0.15, 0.36), r * k.e(0.1, 0.24)), c[1 + (j % 2)]); }
      s += circ(-r * 0.32, -r * 0.32, r * 1.34, usa(radial([[0.62, "#0a0a2a", 0], [1, "#0a0a2a", 0.82]]))) + circ(-r * 0.4, -r * 0.42, r * 0.6, usa(radial([[0, "#fff", 0.4], [1, "#fff", 0]])));
      const an = (m) => { let q = ""; [[1.95, "#ffd9a0", 0.13], [1.7, "#e88f7a", 0.12], [1.46, "#fff0d0", 0.08]].forEach(([e, col, w]) => { q += `<path d="M${f(-r * e)} 0A${f(r * e)} ${f(r * e * 0.27)} 0 0 ${m} ${f(r * e)} 0" fill="none" stroke="${col}" stroke-width="${f(r * w)}"/>`; }); return q; };
      return g(`translate(${x} ${y}) rotate(-20)`, circ(0, 0, r * 1.18, c[0], 'opacity=".13"') + (anillo ? an(1) : "") + `<g clip-path="url(#${id})">${s}</g>` + (anillo ? an(0) : ""));
    };
    o += planeta(1130, 400, 215, ["#f2a65a", "#d9703f", "#ffd9a0", "#b84a3f"], 0, true) + planeta(300, 290, 150, ["#2f8fd0", "#5fc07a", "#e8f4d8"], 2) + planeta(520, 880, 190, ["#e0567f", "#a82f6a", "#c7447a"], 1) + planeta(1370, 960, 125, ["#5fd0c0", "#2f8f9a", "#a8f0d8"], 0) + planeta(760, 180, 62, ["#d8d0e8", "#a89fc0", "#bfb5d5"], 1) + planeta(90, 700, 70, ["#ffd45e", "#f29a3c", "#fff0b0"], 0) + planeta(950, 1070, 58, ["#8f6be8", "#5f3fb8", "#7a55d0"], 1);
    for (let j = 0; j < 66; j++) { const t = j / 65, x = 90 + t * 1500, y = 610 + Math.sin(t * 5) * 70 + k.e(-44, 44), r = k.e(6, 23); if (Math.hypot(x - 1130, y - 400) < 240) continue; o += tra(mancha(k, x, y, r, r * 0.8, 7, 0.28), "#7a6a8f") + tra(mancha(k, x - r * 0.2, y - r * 0.2, r * 0.6, r * 0.5, 7, 0.2), "#b5a5c5"); }
    o += g("translate(800 690) rotate(48) scale(1.25)", tra("M-26 92Q-40 170 0 250Q40 170 26 92Z", "#ff7a2b") + tra("M-15 92Q-22 140 0 190Q22 140 15 92Z", "#ffe25a") + tra("M-44 30Q-92 60 -84 122L-34 88Z", "#e2405a") + tra("M44 30Q92 60 84 122L34 88Z", "#a82545") + tra("M0 -150Q62 -80 48 40L32 96H-32L-48 40Q-62 -80 0 -150Z", "#f6f0ff") + tra("M0 -150Q62 -80 48 40L32 96H8Q34 -40 0 -150Z", "#bfb0dc") + tra("M0 -150Q34 -112 44 -70H-44Q-34 -112 0 -150Z", "#e2405a") + circ(0, -22, 27, "#e2405a") + circ(0, -22, 19, "#5fd0f0") + circ(-6, -28, 6, "#fff") + rect(-36, 58, 72, 12, "#e2405a") + tra("M-7 40H7V128L0 140L-7 128Z", "#e2405a"));
    o += g("translate(250 1060) rotate(-24)", rect(-150, -26, 100, 52, "#2f5fd0") + rect(50, -26, 100, 52, "#2f5fd0") + [-125, -100, -75, 75, 100, 125].map((x) => rect(x - 1.5, -26, 3, 52, "#a8d0ff")).join("") + rect(-150, -1.5, 300, 3, "#a8d0ff") + rect(-34, -36, 68, 72, "#ffd45e", 'rx="8"') + rect(8, -36, 26, 72, "#d99a2f", 'rx="8"') + tra("M-34 -44Q0 -86 34 -44Z", "#f6f0ff") + lin("M0 -64V-92", "#fff", 5) + circ(0, -94, 6, "#ff4f8a"));
    o += g("translate(1330 150) rotate(152)", tra("M0 -15L330 0L0 15Z", usa(lineal([[0, "#fff6d8", 0.95], [1, "#6fd0ff", 0]], 0, 0, 1, 0))) + circ(0, 0, 19, "#fff"));
    return [svg(W, H, defs, o), W, H];
  },

  tucan() {
    const k = kit(231), W = 1200, H = 1600;
    const [fondo, d1] = radial([[0, "#ffe9a0"], [0.45, "#7fcf9a"], [1, "#0f5a52"]], 0.55, 0.38, 0.75);
    let o = rect(0, 0, W, H, fondo);
    const palma = (x, y, a, l, c) => { let s = lin(`M0 0Q${f(l / 2)} ${f(-l * 0.14)} ${f(l)} ${f(l * 0.05)}`, claro(c, 0.2), 8); for (let t = 0.06; t < 1; t += 0.055) { const px = l * t, py = -l * 0.28 * t * (1 - t) + l * 0.05 * t * t, m = l * 0.44 * Math.sin(Math.PI * (0.16 + t * 0.78)); for (const q of [-1, 1]) s += g(`translate(${f(px)} ${f(py)}) rotate(${f(q * (64 - t * 34))})`, tra(hoja(m, m * 0.085 + 5), q < 0 ? claro(c, 0.14) : c)); } return g(`translate(${f(x)} ${f(y)}) rotate(${f(a)})`, s); };
    const monstera = (x, y, a, s, c) => { let d = "M0 0C-50 -50 -120 -50 -130 20", v = ""; const b = [[-130, 20], [-128, 80], [-112, 135], [-80, 185], [-36, 225]]; for (let j = 0; j < 4; j++) { const [p, q] = b[j], [p2, q2] = b[j + 1]; d += `Q${f(p * 0.62)} ${f(q + 14)} ${f(p * 0.38)} ${q + 6}Q${f(p * 0.7)} ${q + 24} ${p2} ${q2}`; } d += "Q-14 246 0 262Q14 246 36 225"; for (let j = 4; j > 0; j--) { const [p, q] = b[j - 1], [p2, q2] = b[j]; d += `L${-p2} ${q2}Q${f(-p * 0.7)} ${q + 24} ${f(-p * 0.38)} ${q + 6}Q${f(-p * 0.62)} ${f(q + 14)} ${-p} ${q}`; } d += "C120 -50 50 -50 0 0Z"; for (const [p, q] of b) v += lin(`M0 ${f(q * 0.55 + 20)}Q${f(p * 0.5)} ${f(q * 0.7 + 14)} ${f(p * 0.86)} ${q + 4}M0 ${f(q * 0.55 + 20)}Q${f(-p * 0.5)} ${f(q * 0.7 + 14)} ${f(-p * 0.86)} ${q + 4}`, claro(c, 0.32), 4); return g(`translate(${f(x)} ${f(y)}) rotate(${f(a)}) scale(${s})`, g("translate(9 12)", tra(d, "#062b2c", 'opacity=".4"')) + tra(d, c) + v + lin("M0 -4V254", claro(c, 0.42), 7)); };
    const vs = ["#5fb583", "#3f9f78", "#2f8a6a"];
    for (let j = 0; j < 16; j++) { const lado = j % 2; o += palma(lado ? W + 40 : -40, k.e(-80, H), lado ? 180 + k.e(-45, 45) : k.e(-45, 45), k.e(330, 520), vs[j % 3]); }
    const vo = ["#0f6f5a", "#1a8562", "#0c5550", "#2a9a5f"];
    [[60, 90, -40], [330, -30, 10], [650, -50, -8], [1000, 0, 25], [1160, 240, 70], [10, 420, -80], [1200, 620, 80], [-10, 790, -70]].forEach(([x, y, a], j) => (o += monstera(x, y, a, f(k.e(1, 1.3) * 10) / 10, vo[j % 4])));
    o += lin("M-40 1150Q300 1070 640 1110T1260 1030", "#3f2a2a", 62) + lin("M-40 1136Q300 1056 640 1096T1260 1016", "#8a5a3c", 40) + lin("M-20 1130Q300 1048 640 1088T1240 1010", "#b8824f", 9);
    for (let j = 0; j < 24; j++) { const x = k.e(0, W); o += circ(x, 1120 + Math.sin(x / 190) * -14 - x * 0.03 + k.e(-24, 24), k.e(7, 18), k.de(["#6fae4f", "#8fc75a", "#4f8f47"])); }
    // tucán
    o += g("translate(120 60)",
      tra("M420 1000Q470 1290 400 1440L470 1410L500 1450L545 1400Q590 1200 540 980Z", "#101428") + tra("M500 1000Q560 1200 545 1400Q590 1200 540 980Z", "#2a3152") + tra("M430 1000Q420 1070 450 1110L560 1080L560 980Z", "#e2344a") +
      tra("M330 560Q260 760 330 930Q390 1060 520 1060Q650 1030 660 850Q670 700 590 560Z", "#141a30") +
      tra("M560 620Q690 760 650 960Q620 1060 540 1080Q560 900 500 760Z", "#263055") + [0, 1, 2, 3, 4].map((j) => lin(`M${548 + j * 9} ${720 + j * 52}Q${600 + j * 6} ${770 + j * 50} ${646 - j * 6} ${760 + j * 52}`, "#46548a", 7)).join("") +
      tra("M310 470Q250 640 330 780Q420 800 480 700Q520 600 500 470Z", "#fff3d8") + tra("M316 690Q330 760 346 790Q420 800 480 700Q400 760 316 690Z", "#ffb43c") + tra("M330 770Q400 800 450 752Q430 820 350 818Z", "#e2344a") +
      tra("M300 470Q290 330 430 318Q590 320 610 470Q620 560 590 600Q540 620 500 540Q470 480 400 480Q340 480 300 470Z", "#141a30") + tra("M470 330Q590 340 604 470Q560 380 470 330Z", "#3a466f") +
      tra("M390 366Q250 300 90 390Q-30 460 -34 580Q-20 610 0 580Q70 500 200 500Q320 500 390 470Z", "#ff9f1f") + tra("M390 366Q250 300 90 390Q10 435 -18 500Q80 420 210 410Q320 404 392 414Z", "#ffd23f") + tra("M390 470Q320 500 200 500Q90 500 14 570Q110 540 210 540Q340 540 396 500Z", "#e2562f") + tra("M90 390Q-30 460 -34 580Q-20 610 0 580Q18 556 44 540Q30 470 90 390Z", "#141a30") + tra("M372 358Q404 420 388 506L412 500Q430 420 402 352Z", "#141a30") + lin("M20 540Q120 470 380 462", "#a83a1f", 5) +
      circ(462, 420, 50, "#3fb8e0") + circ(462, 420, 34, "#ffffff") + circ(458, 420, 22, "#141a30") + circ(450, 412, 7, "#fff") +
      [400, 480].map((x) => [0, 22, 44].map((q) => lin(`M${x + q} 1010q-8 24 0 50`, "#4a78a8", 15)).join("")).join(""));
    const hib = (x, y, r, c) => { let s = ""; for (let j = 0; j < 5; j++) s += g(`rotate(${j * 72})`, tra(`M0 0C${f(r * 0.1)} ${f(-r * 0.7)} ${f(r * 1.05)} ${f(-r * 0.75)} ${r} 0C${f(r * 1.0)} ${f(r * 0.5)} ${f(r * 0.4)} ${f(r * 0.4)} 0 0Z`, j % 2 ? c : claro(c, 0.12), `stroke="${oscuro(c, 0.3)}" stroke-width="2"`) + lin(`M${f(r * 0.15)} 0Q${f(r * 0.5)} ${f(-r * 0.15)} ${f(r * 0.85)} ${f(-r * 0.1)}M${f(r * 0.15)} 0L${f(r * 0.8)} ${f(r * 0.12)}`, oscuro(c, 0.25), 3)); return g(`translate(${x} ${y}) rotate(${f(k.e(0, 70))})`, g("translate(8 12)", circ(0, 0, r * 0.8, "#062b2c", 'opacity=".4"')) + s + circ(0, 0, r * 0.17, "#7a1238") + lin(`M0 0Q${f(r * 0.3)} ${f(-r * 0.5)} ${f(r * 0.72)} ${f(-r * 0.62)}`, "#ffe28a", 8) + [0, 1, 2, 3].map((j) => circ(r * (0.5 + j * 0.08), -r * (0.5 + j * 0.05), 6, "#ff9f1f")).join("")); };
    [[110, 1330, -30], [360, 1390, 12], [980, 1290, 30], [760, 1430, -14], [1170, 1440, 45], [20, 1560, -50], [560, 1540, 4]].forEach(([x, y, a], j) => (o += monstera(x, y - 60, a, 1.2, vo[(j + 1) % 4])));
    o += hib(980, 1190, 130, "#f0386a") + hib(190, 1290, 150, "#ff6a3c") + hib(690, 1480, 135, "#ff7fb0") + hib(1090, 1460, 110, "#ffc23c") + hib(420, 1530, 95, "#f0386a") + hib(1090, 190, 100, "#ff7fb0") + hib(60, 980, 85, "#ffc23c");
    const mari = (x, y, s, a, c) => g(`translate(${x} ${y}) rotate(${a}) scale(${s})`, [1, -1].map((m) => g(`scale(${m} 1)`, tra("M3 -6C30 -70 96 -74 92 -34C88 0 40 8 3 6Z", c) + tra("M3 4C40 6 70 28 56 56C36 72 8 40 3 14Z", oscuro(c, 0.2)) + lin("M10 -10Q50 -50 84 -44M10 0Q50 -14 82 -22", "#141a30", 4) + circ(74, -46, 6, "#fff"))).join("") + elip(0, 4, 6, 28, "#141a30") + lin("M-2 -24Q-12 -46 -20 -48M2 -24Q12 -46 20 -48", "#141a30", 3));
    o += mari(930, 520, 1.25, 20, "#3f8fe8") + mari(1010, 860, 0.95, -25, "#ff8a2b") + mari(170, 330, 0.9, -15, "#ffd23f") + mari(300, 1010, 0.7, 30, "#3f8fe8");
    return [svg(W, H, d1, o), W, H];
  },
};

await mkdir(SALIDA, { recursive: true });
const pedidas = process.argv.slice(2);
await Promise.all(
  Object.entries(laminas).filter(([n]) => !pedidas.length || pedidas.includes(n)).map(async ([nombre, dibujar]) => {
    const [texto, w, h] = dibujar();
    await sharp(Buffer.from(texto), { limitInputPixels: false, unlimited: true }).resize(w, h).jpeg({ quality: 88, mozjpeg: true }).toFile(path.join(SALIDA, nombre + ".jpg"));
    console.log(nombre, w + "x" + h, Math.round(texto.length / 1024) + " KB svg");
  }),
);
