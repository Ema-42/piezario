"use client";
// Mini rompecabezas de la portada: se arma solo y deja unas piezas para que las coloques.
import { useMemo, useRef, useState } from "react";
import { Corte } from "@/lib/corte";
import { sonar } from "@/lib/sonido";
import type { Lamina } from "@/lib/catalogo";

const COLS = 5, FILAS = 4;
const SUELTAS: Record<number, [number, number, number]> = { 7: [-2.2, 1.75, -9], 13: [1.3, 0.95, 10], 16: [1.25, 0.32, 6] };

export default function Muestra({ lamina, alTerminar }: { lamina: Lamina; alTerminar: () => void }) {
  const { ancho: W, alto: H } = lamina;
  const corte = useMemo(() => new Corte(W, H, COLS, FILAS, 20), [W, H]);
  const svg = useRef<SVGSVGElement>(null);
  const [pos, setPos] = useState<Record<number, [number, number, number] | null>>(() =>
    Object.fromEntries(Object.entries(SUELTAS).map(([p, [x, y, a]]) => [p, [x * corte.cw, y * corte.ch, a]])));
  const [activa, setActiva] = useState<{ p: number; x: number; y: number } | null>(null);
  const orden = [...Array(COLS * FILAS).keys()].filter((p) => !pos[p]).concat(Object.keys(pos).map(Number).filter((p) => pos[p]).sort((a, b) => Number(a === activa?.p) - Number(b === activa?.p)));
  const lista = Object.values(pos).every((v) => !v);

  const punto = (e: React.PointerEvent) => {
    const m = svg.current!.getScreenCTM()!.inverse();
    return { x: e.clientX * m.a + m.e, y: e.clientY * m.d + m.f };
  };
  const soltar = (p: number) => {
    setActiva(null);
    const v = pos[p];
    if (!v || Math.hypot(v[0], v[1]) > corte.min * 0.42) return sonar("suelta");
    sonar("encaja", 0.4);
    const nuevo = { ...pos, [p]: null };
    setPos(nuevo);
    if (Object.values(nuevo).every((n) => !n)) { sonar("fin"); alTerminar(); }
  };

  return (
    <svg ref={svg} className="muestra" viewBox={`${-W * 0.05} ${-H * 0.05} ${W * 1.1} ${H * 1.17}`} role="img" aria-label="Rompecabezas de muestra con tres piezas por colocar">
      <defs>{orden.map((p) => <clipPath key={p} id={`mu${p}`}><path d={corte.contorno(p)} /></clipPath>)}</defs>
      <rect x={-14} y={-14} width={W + 28} height={H + 28} rx={26} className="muestra-marco" />
      {orden.map((p) => {
        const v = pos[p], suelta = !!v, c = p % COLS, f = Math.floor(p / COLS), d = corte.contorno(p);
        const cx = (c + 0.5) * corte.cw, cy = (f + 0.5) * corte.ch;
        return (
          <g key={p} className={suelta ? "mu-suelta" : "mu"} data-activa={activa?.p === p || undefined}
            style={{ transform: v ? `translate(${v[0]}px, ${v[1]}px) rotate(${activa?.p === p ? 0 : v[2]}deg)` : "none", transformOrigin: `${cx}px ${cy}px` }}
            onPointerDown={suelta ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); const q = punto(e); setActiva({ p, x: q.x - v[0], y: q.y - v[1] }); sonar("toma"); } : undefined}
            onPointerMove={activa?.p === p ? (e) => { const q = punto(e); setPos((s) => ({ ...s, [p]: [q.x - activa.x, q.y - activa.y, 0] })); } : undefined}
            onPointerUp={activa?.p === p ? () => soltar(p) : undefined}
            onPointerCancel={activa?.p === p ? () => setActiva(null) : undefined}>
            <g className="mu-cae" style={{ "--x": `${(c - 2) * 190 + (f % 2 ? 160 : -160)}px`, "--y": `${(f - 1.5) * 260 - 120}px`, "--g": `${((p * 47) % 90) - 45}deg`, "--d": `${120 + ((p * 7) % 20) * 42}ms`, transformOrigin: `${cx}px ${cy}px` } as React.CSSProperties}>
              {suelta && <path d={d} className="mu-sombra" />}
              <image href={lamina.src} width={W} height={H} clipPath={`url(#mu${p})`} />
              <path d={d} className="mu-filo" />
            </g>
          </g>
        );
      })}
      {lista && <rect width={W} height={H} className="mu-brillo" />}
    </svg>
  );
}
