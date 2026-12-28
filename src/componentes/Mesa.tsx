"use client";
// La mesa de juego: la comparten el modo libre, las competencias y el reto del día.
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Lamina } from "@/lib/catalogo";
import { esCalmado, ponerSonido, reloj, useDatos } from "@/lib/guardado";
import { Motor, type Estado, type Resumen } from "@/lib/motor";
import { sonar } from "@/lib/sonido";
import { Icono, type NombreIcono } from "./Iconos";
import { Aviso, Cargando } from "./Piezas";

export type Reglas = { cols: number; filas: number; giro: boolean; semilla: number; revoltijo?: number };
type Props = {
  lamina: Lamina;
  reglas: Reglas;
  previo: () => Estado | null;
  guardar: (e: Estado) => void;
  fin: (ms: number) => void;
  avance?: (colocadas: number) => void;
  /** Reloj propio (el del servidor); si falta, manda el de la mesa. */
  tiempo?: () => number;
  /** En competencia no hay pista ni guía de fondo. */
  compite?: boolean;
  volver: string;
  encabezado?: React.ReactNode;
  resultado?: React.ReactNode;
  children?: React.ReactNode;
};

function Boton({ n, texto, activo, clase = "", ...p }: { n: NombreIcono; texto: string; activo?: boolean; clase?: string; onClick: () => void; disabled?: boolean }) {
  return <button className={`redondo ${clase}`} aria-label={texto} data-ayuda={texto} aria-pressed={activo} {...p}><Icono n={n} /></button>;
}

function Tiempo({ lee }: { lee: () => number }) {
  const [ms, setMs] = useState(0);
  const leer = useEffectEvent(lee);
  useEffect(() => { const t = setInterval(() => setMs(leer()), 250); return () => clearInterval(t); }, []);
  return <time>{reloj(ms)}</time>;
}

export default function Mesa({ lamina, reglas, previo, guardar, fin, avance, tiempo, compite, volver, encabezado, resultado, children }: Props) {
  const { ajustes, armados } = useDatos();
  const { cols, filas, giro, semilla, revoltijo } = reglas, total = cols * filas;
  const [corte, setCorte] = useState(0);
  const [fase, setFase] = useState<"carga" | "juego" | "fin" | "error">("carga");
  const [res, setRes] = useState<Resumen>({ colocadas: 0, total: 0, enBandeja: 0, sueltas: 0 });
  const [guia, setGuia] = useState(false), [bordes, setBordes] = useState(false), [foto, setFoto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null), lienzo = useRef<HTMLCanvasElement>(null), mesa = useRef<HTMLDivElement>(null), caja = useRef<HTMLDivElement>(null);
  const motor = useRef<Motor | null>(null);
  const alPrevio = useEffectEvent(previo), alGuardar = useEffectEvent(guardar);
  const alSonar = useEffectEvent((s: Parameters<typeof sonar>[0], a: number) => { if (ajustes.sonido) sonar(s, a); });
  const alCambiar = useEffectEvent((r: Resumen) => { setRes(r); avance?.(r.colocadas); });
  const alTerminar = useEffectEvent((ms: number) => { setFase("fin"); fin(ms); });

  useEffect(() => {
    let cancelado = false, m: Motor | null = null, ro: ResizeObserver | null = null;
    void (async () => {
      const img = new window.Image();
      img.src = lamina.src;
      try { await img.decode(); } catch { if (!cancelado) setFase("error"); return; }
      if (cancelado) return;
      const p = alPrevio();
      m = new Motor(lienzo.current!, {
        imagen: img, ancho: lamina.ancho, alto: lamina.alto, cols, filas, rotar: giro, semilla, revoltijo, calmado: esCalmado(),
        previo: p && p.cols === cols && p.filas === filas && p.rotar === giro ? p : null,
      }, {
        cambio: (r) => alCambiar(r),
        // Una mesa sin tocar no cuenta como partida pendiente.
        guardar: (e) => { if (e.fijas.length || e.grupos.length) alGuardar(e); },
        sonido: (s, a) => alSonar(s, a),
        fin: (ms) => alTerminar(ms),
      });
      await m.cortar((v) => !cancelado && setCorte(v), () => cancelado);
      if (cancelado) return;
      let hueco = { x: 0, y: 0, w: 1, h: 1 }, eje: "x" | "y" = "y";
      const medir = () => {
        if (!raiz.current || !mesa.current) return;
        const b = raiz.current.getBoundingClientRect();
        const rel = (e: HTMLElement) => { const q = e.getBoundingClientRect(); return { x: q.left - b.left, y: q.top - b.top, w: q.width, h: q.height }; };
        // Al terminar, la bandeja deja su lugar al resultado: se conserva la última medida.
        if (caja.current) {
          hueco = rel(caja.current);
          eje = getComputedStyle(caja.current).getPropertyValue("--eje").trim() === "x" ? "x" : "y";
        }
        m!.medir(b.width, b.height, rel(mesa.current), hueco, eje);
      };
      medir();
      m.iniciar();
      motor.current = m;
      if (process.env.NODE_ENV !== "production") (window as unknown as { motor: Motor }).motor = m;
      ro = new ResizeObserver(medir);
      ro.observe(raiz.current!);
      ro.observe(mesa.current!);
      ro.observe(caja.current!);
      setFase("juego");
    })();
    return () => { cancelado = true; ro?.disconnect(); m?.destruir(); motor.current = null; };
  }, [lamina.src, lamina.ancho, lamina.alto, cols, filas, giro, semilla, revoltijo]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const m = motor.current;
      if (!m || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "r") m.girar();
      else if (k === "+" || k === "=") m.zoom(1.25, undefined, undefined, true);
      else if (k === "-") m.zoom(0.8, undefined, undefined, true);
      else if (k === "0") m.encuadrar();
      else if (k === "p" && !compite) m.darPista();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [compite]);

  // Que la pantalla del celular no se apague mientras se piensa.
  useEffect(() => {
    let luz: WakeLockSentinel | undefined, fuera = false;
    const pedir = () => { if (!document.hidden) void navigator.wakeLock?.request("screen").then((l) => { if (fuera) void l.release(); else luz = l; }, () => undefined); };
    pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => { fuera = true; document.removeEventListener("visibilitychange", pedir); void luz?.release(); };
  }, []);

  if (fase === "error") return <Aviso titulo="No pudimos abrir esa imagen"><Link className="boton" href="/">Ir al catálogo</Link></Aviso>;

  return (
    <main className="juego" ref={raiz} data-fase={fase} data-compite={compite || undefined}>
      <div className="mesa" ref={mesa} />
      <aside className="bandeja">
        {fase === "fin" ? resultado : (
          <>
            <div className="bandeja-cabeza">
              <span><b>{res.enBandeja}</b> por colocar</span>
              <Boton n="bordes" texto="Solo orillas" activo={bordes} onClick={() => { setBordes(!bordes); motor.current?.verSoloBordes(!bordes); }} />
              <Boton n="mezclar" texto="Mezclar" onClick={() => motor.current?.mezclar()} />
              <Boton n="recoger" texto="Recoger sueltas" disabled={!res.sueltas} onClick={() => motor.current?.recoger()} />
              <Boton n="centrar" clase="solo-angosto" texto="Centrar" onClick={() => motor.current?.encuadrar()} />
            </div>
            <div className="bandeja-caja" ref={caja} />
            {fase === "juego" && res.enBandeja === 0 && <p className="bandeja-vacia">Todas las piezas están en la mesa.</p>}
          </>
        )}
      </aside>
      <canvas ref={lienzo} aria-label={`Rompecabezas de ${lamina.titulo}: ${res.colocadas} de ${total} piezas colocadas`} />
      <header className="barra-juego">
        <Link className="redondo" href={volver} aria-label="Salir"><Icono n="atras" /></Link>
        <div className="estado">
          {encabezado ?? <><b>{lamina.titulo}</b><span className="barra"><i style={{ width: `${(res.colocadas / total) * 100}%` }} /></span></>}
          <span className="cuenta"><span>{res.colocadas}/{total}</span> {fase !== "fin" && <Tiempo lee={tiempo ?? (() => motor.current?.tiempo() ?? 0)} />}</span>
        </div>
        {fase !== "fin" && <>
          {!compite && <Boton n="pista" texto="Pista" onClick={() => motor.current?.darPista()} />}
          <Boton n="ojo" texto="Ver la imagen" activo={foto} onClick={() => setFoto(!foto)} />
          {!compite && <Boton n="guia" texto="Guía de fondo" activo={guia} onClick={() => { setGuia(!guia); motor.current?.verGuia(!guia); }} />}
        </>}
        <Boton n={ajustes.sonido ? "sonido" : "mudo"} texto={ajustes.sonido ? "Silenciar" : "Activar sonido"} onClick={() => ponerSonido(!ajustes.sonido)} />
        <Boton n="pantalla" clase="solo-ancho" texto="Pantalla completa" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => undefined)} />
      </header>
      {fase === "juego" && <div className="zoom">
        <Boton n="mas" texto="Acercar" onClick={() => motor.current?.zoom(1.35, undefined, undefined, true)} />
        <Boton n="menos" texto="Alejar" onClick={() => motor.current?.zoom(0.74, undefined, undefined, true)} />
        <Boton n="centrar" texto="Centrar" onClick={() => motor.current?.encuadrar()} />
      </div>}
      {fase === "juego" && !armados.length && res.enBandeja === total && <p className="consejo">Arrastra una pieza a la mesa. Desliza la bandeja para ver más.</p>}
      <button className="referencia" data-ver={(foto && fase === "juego") || undefined} tabIndex={foto ? 0 : -1} aria-hidden={!foto} aria-label="Ocultar la imagen" onClick={() => setFoto(false)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={lamina.src} alt="" />
      </button>
      <div className="telon" aria-hidden={fase !== "carga"}><Cargando texto={fase === "carga" ? (corte ? "Cortando las piezas" : "Abriendo la caja") : ""} avance={corte} /></div>
      {children}
    </main>
  );
}
