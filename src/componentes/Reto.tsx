"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CATALOGO, type Lamina } from "@/lib/catalogo";
import { semillaDe } from "@/lib/corte";
import { reloj } from "@/lib/guardado";
import { leerMesa, ponerMesa, quitarMesa } from "@/lib/mesas";
import { empezarReto, terminarReto, traerArmados, useCuenta, verReto, type Reto as Datos } from "@/lib/nube";
import Acceso from "./Acceso";
import Mesa from "./Mesa";
import { Bandera, Cargando, errorDe, Foto, Marco, useAhora } from "./Piezas";

/** La misma cuadrícula que usa la base (terminar_reto). */
const cuadricula = (l: Lamina) => (l.ancho > l.alto ? { cols: 8, filas: 6 } : l.ancho < l.alto ? { cols: 6, filas: 8 } : { cols: 7, filas: 7 });

function useReto() {
  const { id, estado } = useCuenta();
  const [r, setR] = useState<Datos | null>(null), [error, setError] = useState(false), [vez, setVez] = useState(0);
  useEffect(() => {
    if (estado === "cargando") return;
    let vivo = true;
    void verReto().then((v) => { if (vivo) { setR(v); setError(false); } }, () => vivo && setError(true));
    return () => { vivo = false; };
  }, [id, estado, vez]);
  return { r, error, refrescar: () => setVez((v) => v + 1) };
}

function Falta({ r }: { r: Datos }) {
  const [desfase] = useState(() => Date.parse(r.ahora) - Date.now()), ahora = useAhora(desfase, 1000);
  return <time>{ahora ? reloj(Date.parse(r.cambia_en) - ahora) : "–"}</time>;
}

export function RetoDeHoy() {
  const { r } = useReto(), l = CATALOGO.find((v) => v.id === r?.clave);
  return (
    <section className="bloque oscuro reto-hoy">
      <div>
        <h2>Reto de hoy</h2>
        <p>La misma imagen para todos, un solo intento.</p>
        <Link className="boton principal" href="/reto">{r?.mio?.duracion_ms ? "Ver la tabla" : "Ver el reto"}</Link>
      </div>
      <span className="reto-foto">{l && <Foto lamina={l} sizes="260px" />}</span>
    </section>
  );
}

export default function Reto() {
  const cuenta = useCuenta(), { r, error: caido, refrescar } = useReto();
  const [juego, setJuego] = useState<{ dia: string; inicio: number } | null>(null), [pide, setPide] = useState(false), [ocupado, setOcupado] = useState(false), [error, setError] = useState<string | null>(null);
  const [completo, setCompleto] = useState(false), [ms, setMs] = useState<number | null>(null);
  const l = CATALOGO.find((v) => v.id === r?.clave), clave = `reto:${juego?.dia}:${cuenta.id}`;

  const empezar = async () => {
    setPide(false);
    setOcupado(true);
    setError(null);
    try {
      const t0 = Date.now(), e = await empezarReto();
      if (e.duracion_ms) refrescar();
      else setJuego({ dia: e.dia, inicio: Date.parse(e.iniciado_en) - (Date.parse(e.ahora) - (t0 + Date.now()) / 2) });
    } catch (e) {
      setError(errorDe(e));
    } finally {
      setOcupado(false);
    }
  };
  useEffect(() => {
    if (!completo || !juego) return;
    let vivo = true, reloj = 0;
    const mandar = async () => {
      try {
        const f = await terminarReto(juego.dia);
        quitarMesa(clave);
        void traerArmados().catch(() => undefined);
        if (vivo) setMs(f.duracion_ms ?? 0);
      } catch { if (vivo) reloj = window.setTimeout(mandar, 1500); }
    };
    void mandar();
    return () => { vivo = false; clearTimeout(reloj); };
  }, [completo, juego, clave]);

  if (juego && l) return (
    <Mesa lamina={l} reglas={{ ...cuadricula(l), giro: false, semilla: semillaDe("reto" + juego.dia), revoltijo: semillaDe("mesa" + juego.dia) }} compite volver="/"
      previo={() => leerMesa(clave)} guardar={(e) => ponerMesa(clave, e)} tiempo={() => Date.now() - juego.inicio} fin={() => setCompleto(true)}
      resultado={<div className="logro">
        <h1>¡Reto completo!</h1>
        {ms === null ? <p role="status">Registrando tu tiempo…</p> : <><dl><div><dt>Tu tiempo</dt><dd>{reloj(ms)}</dd></div></dl><button className="boton" onClick={() => { setJuego(null); setCompleto(false); setMs(null); refrescar(); }}>Ver la tabla de hoy</button></>}
      </div>} />
  );

  const total = l ? cuadricula(l).cols * cuadricula(l).filas : 0, mio = r?.mio;
  return (
    <Marco>
      <main className="hoja">
        <h1>Reto de hoy</h1>
        {caido && !r ? <p className="error">No pudimos traer el reto. Revisa tu conexión y <button className="enlace" onClick={refrescar}>vuelve a intentar</button>.</p> : !r || !l ? <Cargando texto="Trayendo el reto" /> : (
          <div className="reto">
            <div className="reto-imagen" style={{ aspectRatio: `${l.ancho} / ${l.alto}`, "--asp": l.ancho / l.alto } as React.CSSProperties}><Foto lamina={l} sizes="(max-width: 820px) 94vw, 50vw" /></div>
            <div className="reto-datos">
              <h2>{l.titulo}</h2>
              <p>{total} piezas. Todos arman la misma imagen con el mismo corte. Cambia en <Falta key={r.ahora} r={r} />.</p>
              {mio?.duracion_ms ? <p className="reto-mio">Tu tiempo de hoy: <b>{reloj(mio.duracion_ms)}</b></p> : <>
                <button className="boton" disabled={ocupado} onClick={() => (cuenta.perfil ? void empezar() : setPide(true))}>{ocupado ? "Un momento…" : mio ? "Seguir con mi reto" : "Empezar"}</button>
                <p className="menor">{mio ? "Tu reloj sigue corriendo." : "Tienes un solo intento y el reloj no se detiene, aunque salgas."} <Link href={`/jugar/${l.id}?piezas=${total}`}>Practicar sin reloj</Link></p>
              </>}
              {error && <p className="error" role="alert">{error}</p>}
              <h3>Mejores tiempos de hoy</h3>
              {!cuenta.perfil ? <p>Entra a tu cuenta para ver la tabla.</p> : r.tabla.length ? (
                <ol className="tabla">{r.tabla.map((f, i) => <li key={i} data-yo={f.soy_yo || undefined}><b>{f.lugar}</b><span><Bandera pais={f.pais} /> {f.nombre}{f.soy_yo && " (tú)"}</span><small>{reloj(f.duracion_ms)}</small></li>)}</ol>
              ) : <p>Nadie lo ha terminado todavía. El primer lugar está libre.</p>}
            </div>
          </div>
        )}
      </main>
      {pide && <Acceso motivo="Para aparecer en la tabla necesitas una cuenta." cerrar={() => setPide(false)} listo={() => void empezar()} />}
    </Marco>
  );
}
