"use client";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, ViewTransition } from "react";
import type { Lamina } from "@/lib/catalogo";
import { Corte, masCercana, rejillasPara, semillaDe } from "@/lib/corte";
import { alternarGuardado, borrarPartida, mejorMarca, quitarFoto, reloj, useDatos } from "@/lib/guardado";
import { crearDuelo, useCuenta } from "@/lib/nube";
import Acceso from "./Acceso";
import { Icono } from "./Iconos";
import { errorDe } from "./Piezas";

const NIVELES: [number, string][] = [[30, "Un ratito"], [70, "Tranquilo"], [150, "Para la tarde"], [300, "Con paciencia"], [Infinity, "Maratón"]];
const ATAJOS = [24, 48, 108, 204, 406];

export default function Configurar({ lamina, cerrar, retar = false }: { lamina: Lamina; cerrar: () => void; retar?: boolean }) {
  const router = useRouter();
  const datos = useDatos(), cuenta = useCuenta();
  const partida = retar ? undefined : datos.partidas[lamina.id];
  const dialogo = useRef<HTMLDialogElement>(null);
  const opciones = useMemo(() => rejillasPara(lamina.ancho / lamina.alto), [lamina]);
  const [i, setI] = useState(() => masCercana(opciones, partida ? partida.cols * partida.filas : 48));
  const [giro, setGiro] = useState(partida?.rotar ?? false);
  const [escrito, setEscrito] = useState<string | null>(null);
  const [borrar, setBorrar] = useState(false);
  const [yendo, ir] = useTransition();
  const [pide, setPide] = useState(false), [creando, setCreando] = useState(false), [error, setError] = useState<string | null>(null);
  const r = opciones[i];
  const lineas = useMemo(() => new Corte(lamina.ancho, lamina.alto, r.cols, r.filas, semillaDe(lamina.id + r.total)).lineas(), [lamina, r]);
  const marca = mejorMarca(datos, lamina.id, r.total, giro);
  const nivel = NIVELES.find(([n]) => r.total <= n)![1];

  useLayoutEffect(() => {
    const d = dialogo.current!;
    if (!d.open) d.showModal();
    // El foco entra por el título y no por el botón de cerrar.
    d.querySelector("h2")?.focus({ preventScroll: true });
    return () => d.close();
  }, []);
  useEffect(() => router.prefetch(`/jugar/${lamina.id}`), [router, lamina.id]);

  const jugar = (total: number, rotar: boolean) => ir(() => router.push(`/jugar/${lamina.id}?piezas=${total}${rotar ? "&giro=1" : ""}`));
  const crear = async () => {
    setPide(false);
    setCreando(true);
    setError(null);
    try {
      const d = await crearDuelo(lamina.id, r.cols, r.filas, giro);
      ir(() => router.push(`/duelo/${d.id}`));
    } catch (e) {
      setError(errorDe(e));
    } finally {
      setCreando(false);
    }
  };
  const lanzar = () => (cuenta.perfil ? void crear() : setPide(true));
  const confirmar = () => { if (escrito !== null) { const n = parseInt(escrito, 10); if (n) setI(masCercana(opciones, n)); setEscrito(null); } };

  return (
    <dialog ref={dialogo} className="config" data-yendo={yendo || undefined} aria-labelledby="config-titulo"
      onCancel={(e) => { e.preventDefault(); cerrar(); }} onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className="config-caja">
        <div className="config-foto">
          <ViewTransition name={`foto-${lamina.id}`} share="morfo" default="none">
            <div className="config-marco" style={{ aspectRatio: `${lamina.ancho} / ${lamina.alto}`, "--asp": lamina.ancho / lamina.alto } as React.CSSProperties}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={lamina.src} alt={lamina.titulo} />
              <svg key={r.total} viewBox={`0 0 ${lamina.ancho} ${lamina.alto}`} aria-hidden="true"><path d={lineas} className="corte-sombra" /><path d={lineas} className="corte-luz" /></svg>
            </div>
          </ViewTransition>
        </div>
        <div className="config-panel">
          <button className="redondo config-cerrar" onClick={cerrar} aria-label="Cerrar"><Icono n="cerrar" /></button>
          <h2 id="config-titulo" tabIndex={-1}>{lamina.titulo}</h2>
          {!retar && <div className="listas">
            <button aria-pressed={datos.guardados.favorito.includes(lamina.id)} onClick={() => alternarGuardado(lamina.id, "favorito")}><Icono n="corazon" t={20} /> Favorito</button>
            <button aria-pressed={datos.guardados.despues.includes(lamina.id)} onClick={() => alternarGuardado(lamina.id, "despues")}><Icono n="despues" t={20} /> Para después</button>
          </div>}
          <div className="cantidad">
            <button className="redondo" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0} aria-label="Menos piezas"><Icono n="menos" /></button>
            <label>
              <input id="piezas-numero" inputMode="numeric" aria-label="Número de piezas" value={escrito ?? r.total}
                onChange={(e) => setEscrito(e.target.value.replace(/\D/g, "").slice(0, 3))} onBlur={confirmar} onFocus={(e) => e.target.select()}
                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
              <span>piezas, {r.cols} × {r.filas}</span>
            </label>
            <button className="redondo" onClick={() => setI(Math.min(opciones.length - 1, i + 1))} disabled={i === opciones.length - 1} aria-label="Más piezas"><Icono n="mas" /></button>
          </div>
          <input id="piezas-control" className="deslizador" type="range" min={0} max={opciones.length - 1} value={i} aria-label="Cantidad de piezas" aria-valuetext={`${r.total} piezas`}
            style={{ "--p": `${(i / (opciones.length - 1)) * 100}%` } as React.CSSProperties} onChange={(e) => setI(+e.target.value)} />
          <div className="atajos">
            {ATAJOS.map((n) => { const j = masCercana(opciones, n); return <button key={n} aria-pressed={j === i} onClick={() => setI(j)}>{opciones[j].total}</button>; })}
          </div>
          <p className="nivel"><strong>{nivel}</strong>{marca !== undefined && <> · tu mejor tiempo: {reloj(marca)}</>}</p>
          <label className="interruptor">
            <input id="modo-giro" type="checkbox" checked={giro} onChange={(e) => setGiro(e.target.checked)} />
            <i aria-hidden="true" />
            <span><b>Piezas giradas</b>Toca una pieza para darle un cuarto de vuelta.</span>
          </label>
          <div className="config-acciones">
            {partida && <button className="boton" disabled={yendo} onClick={() => jugar(partida.cols * partida.filas, partida.rotar)}>
              Continuar: {partida.fijas.length} de {partida.cols * partida.filas}</button>}
            {!retar && <button className={partida ? "boton suave" : "boton"} disabled={yendo} onClick={() => { borrarPartida(lamina.id); jugar(r.total, giro); }}>
              {yendo ? "Preparando la mesa…" : partida ? `Empezar de nuevo con ${r.total}` : `Armar ${r.total} piezas`}</button>}
            <button className={retar ? "boton" : "boton linea"} disabled={yendo || creando} onClick={lanzar}><Icono n="duelo" /> {creando ? "Creando el código…" : retar ? `Crear código con ${r.total} piezas` : "Retar a alguien"}</button>
            {error && <p className="error" role="alert">{error}</p>}
            {retar && lamina.tema === "Mis fotos" && <p className="menor">Tu rival verá esta foto.</p>}
            {!retar && lamina.tema === "Mis fotos" && (borrar
              ? <div className="confirma"><span>¿Quitar esta foto y su partida?</span><button onClick={() => { cerrar(); void quitarFoto(lamina.id); }}>Quitar</button><button onClick={() => setBorrar(false)}>Conservar</button></div>
              : <button className="enlace" onClick={() => setBorrar(true)}><Icono n="basura" t={18} /> Quitar de mis fotos</button>)}
          </div>
        </div>
      </div>
      {pide && <Acceso motivo="Para competir necesitas una cuenta: así cada quien guarda sus victorias." cerrar={() => setPide(false)} listo={() => void crear()} />}
    </dialog>
  );
}
