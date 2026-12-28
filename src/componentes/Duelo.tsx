"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { calificar, reloj, useDatos } from "@/lib/guardado";
import { buscarLamina, pedirRevancha, rendirse, terminarDuelo, traerArmados, useCuenta, verDuelo, type Duelo as Datos, type Jugador } from "@/lib/nube";
import type { Lamina } from "@/lib/catalogo";
import { leerMesa, ponerMesa, quitarMesa } from "@/lib/mesas";
import { FormaCuenta } from "./Acceso";
import { Icono } from "./Iconos";
import Mesa from "./Mesa";
import { Aviso, Bandera, Cargando, errorDe, Estrellas, Marco, useAhora } from "./Piezas";

const primero = (j?: Jugador) => j?.nombre.split(" ")[0] ?? "Tu rival";

function Sala({ d, lamina, cancelar }: { d: Datos; lamina: Lamina | null; cancelar: () => void }) {
  const [aviso, setAviso] = useState("");
  const compartir = async () => {
    const url = `${location.origin}/competir?codigo=${d.codigo}`, text = `Te reto a armar un rompecabezas de ${d.cols * d.filas} piezas en Piezario. Código: ${d.codigo}`;
    if (navigator.share) { try { await navigator.share({ text, url }); return; } catch (e) { if (e instanceof Error && e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); setAviso("Copiado. Pégalo donde quieras mandarlo."); } catch { setAviso(`Manda este código: ${d.codigo}`); }
  };
  return (
    <Marco>
      <main className="sala">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {lamina && <img src={lamina.src} alt={lamina.titulo} />}
        <div>
          <h1>Comparte este código</h1>
          <p className="codigo-grande" aria-label={`Código ${d.codigo.split("").join(" ")}`}>{d.codigo.split("").map((c, i) => <span key={i}>{c}</span>)}</p>
          <p className="espera" role="status">Esperando a tu rival. En cuanto entre, empieza la cuenta.</p>
          <button className="boton" onClick={() => void compartir()}><Icono n="compartir" /> Mandar el código</button>
          {aviso && <p role="status">{aviso}</p>}
          <p className="menor">{d.cols * d.filas} piezas{d.giro && ", giradas"}. Vence {new Date(d.vence_en).toLocaleString("es", { weekday: "long", hour: "numeric", minute: "2-digit" })}. Puedes salir y volver desde Competir.</p>
          <button className="enlace" onClick={cancelar}>Cancelar competencia</button>
        </div>
      </main>
    </Marco>
  );
}

function Resultado({ d, yo, el }: { d: Datos; yo: Jugador; el?: Jugador }) {
  const router = useRouter(), { armados } = useDatos();
  const [error, setError] = useState<string | null>(null), [ocupado, setOcupado] = useState(false);
  const gane = d.ganador === yo.asiento, mio = armados.find((a) => a.duelo === String(d.id));
  useEffect(() => { if (yo.duracion_ms) void traerArmados().catch(() => undefined); }, [yo.duracion_ms]);
  const revancha = async () => {
    setOcupado(true);
    setError(null);
    try { router.push(`/duelo/${(await pedirRevancha(d.id)).id}`); } catch (e) { setError(errorDe(e)); setOcupado(false); }
  };
  const marca = (j?: Jugador) => (!j ? "" : j.duracion_ms ? reloj(j.duracion_ms) : j.rendido ? "Se rindió" : `${j.colocadas} de ${d.cols * d.filas}`);
  return (
    <div className="logro">
      <h1>{gane ? "¡Ganaste!" : `Ganó ${primero(el)}`}</h1>
      <ol className="podio">
        {[yo, el].filter((j) => j).sort((a) => (a!.asiento === d.ganador ? -1 : 1)).map((j) => <li key={j!.asiento} data-gana={j!.asiento === d.ganador || undefined}><span><Bandera pais={j!.pais} /> {j === yo ? "Tú" : j!.nombre}</span><b>{marca(j)}</b></li>)}
      </ol>
      {mio && <div className="logro-nota"><span>¿Qué te pareció?</span><Estrellas valor={mio.calificacion} poner={(n) => calificar(mio.id, n)} /></div>}
      {d.revancha && <p role="status"><b>Hay una revancha esperando.</b></p>}
      <button className="boton" disabled={ocupado || !d.imagen} onClick={() => void revancha()}>{ocupado ? "Un momento…" : d.revancha ? "Entrar a la revancha" : "Pedir revancha"}</button>
      {error && <p className="error" role="alert">{error}</p>}
      <Link className="boton linea" href="/competir">Volver a Competir</Link>
    </div>
  );
}

export default function Duelo({ id }: { id: number }) {
  const router = useRouter(), cuenta = useCuenta(), clave = `duelo:${id}:${cuenta.id}`;
  const [d, setD] = useState<Datos | null | undefined>(undefined), [desfase, setDesfase] = useState(0), [lamina, setLamina] = useState<Lamina | null | undefined>(undefined);
  const [corta, setCorta] = useState(false), [visto, setVisto] = useState(false), [pide, setPide] = useState(false);
  const [completo, setCompleto] = useState(false);
  const colocadas = useRef<number | undefined>(undefined), dentro = !!cuenta.perfil;

  const consultar = useCallback(async () => {
    const t0 = Date.now(), r = await verDuelo(id, colocadas.current);
    if (r) setDesfase((v) => { const n = Date.parse(r.ahora) - (t0 + Date.now()) / 2; return v && Math.abs(n - v) < 400 ? v : n; });
    setD(r);
    return r;
  }, [id]);
  useEffect(() => {
    if (!dentro) return;
    let vivo = true, reloj = 0;
    const vuelta = async () => {
      try { await consultar(); if (vivo) setCorta(false); } catch { if (vivo) setCorta(true); }
      if (vivo) reloj = window.setTimeout(vuelta, 1600);
    };
    void vuelta();
    return () => { vivo = false; clearTimeout(reloj); };
  }, [dentro, consultar]);

  // El servidor toma el tiempo: si falla la conexión, se insiste hasta lograrlo.
  useEffect(() => {
    if (!completo) return;
    let vivo = true, reloj = 0;
    const mandar = async () => {
      try { await terminarDuelo(id); quitarMesa(clave); await consultar(); } catch { if (vivo) { setCorta(true); reloj = window.setTimeout(mandar, 1500); } }
    };
    void mandar();
    return () => { vivo = false; clearTimeout(reloj); };
  }, [completo, id, clave, consultar]);

  const imagen = d?.imagen;
  const idImagen = imagen?.id;
  useEffect(() => {
    if (!imagen) return;
    let vivo = true;
    void buscarLamina(imagen.id, imagen).catch(() => undefined).then((l) => { if (vivo) setLamina(l ?? null); });
    return () => { vivo = false; };
    // La imagen no cambia durante la competencia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idImagen]);

  const inicia = d?.inicia_en ? Date.parse(d.inicia_en) : 0, ahora = useAhora(desfase, 200), falta = inicia - ahora;

  if (cuenta.estado === "cargando") return <div className="telon"><Cargando texto="Buscando la competencia" /></div>;
  if (!dentro) return <Marco><main className="hoja angosta"><FormaCuenta motivo="Entra con la cuenta que participa en esta competencia." /></main></Marco>;
  if (d === undefined) return <div className="telon"><Cargando texto={corta ? "Sin conexión. Reintentando" : "Buscando la competencia"} /></div>;
  if (!d) return <Aviso titulo="No estás en esta competencia"><p>Pide el código a quien te retó y escríbelo en Competir.</p><Link className="boton" href="/competir">Ir a Competir</Link></Aviso>;

  const yo = d.jugadores.find((j) => j.asiento === d.asiento)!, el = d.jugadores.find((j) => j.asiento !== d.asiento), total = d.cols * d.filas;
  const vencida = ahora > 0 && ahora > Date.parse(d.vence_en);
  const dejar = async () => { await rendirse(id).catch(() => undefined); quitarMesa(clave); router.push("/competir"); };

  if (d.terminada_en && !d.ganador) return <Aviso titulo="Competencia cancelada"><p>Se canceló antes de empezar.</p><Link className="boton" href="/competir">Volver a Competir</Link></Aviso>;
  if (vencida && !d.ganador) return <Aviso titulo="Este código ya venció"><p>Los códigos duran un día. Crea uno nuevo cuando quieran jugar.</p><Link className="boton" href="/competir">Volver a Competir</Link></Aviso>;
  if (!d.inicia_en) return <Sala d={d} lamina={lamina ?? null} cancelar={() => void dejar()} />;
  // Ya terminé antes (o me rendí) y volví a abrir la página.
  if (!completo && (yo.duracion_ms || yo.rendido || (vencida && d.ganador))) return <main className="resultado-solo"><Resultado d={d} yo={yo} el={el} /></main>;
  if (lamina === null) return <Aviso titulo="La imagen ya no está"><p>Quien creó la competencia quitó la foto.</p><Link className="boton" href="/competir">Volver a Competir</Link></Aviso>;
  if (!lamina) return <div className="telon"><Cargando texto="Trayendo la imagen" /></div>;

  const avance = (j?: Jugador) => (!j ? 0 : j.duracion_ms ? total : j.colocadas);
  return (
    <Mesa lamina={lamina} reglas={{ cols: d.cols, filas: d.filas, giro: d.giro, semilla: d.semilla, revoltijo: d.semilla }} compite volver="/competir"
      previo={() => leerMesa(clave)} guardar={(e) => ponerMesa(clave, e)} avance={(n) => { colocadas.current = n; }}
      tiempo={() => Math.max(0, Date.now() + desfase - inicia)} fin={() => setCompleto(true)}
      encabezado={<span className="rival"><Bandera pais={el?.pais} /><b>{primero(el)}</b><span className="barra"><i style={{ width: `${(avance(el) / total) * 100}%` }} /></span><span>{avance(el)}/{total}</span></span>}
      resultado={yo.duracion_ms ? <Resultado d={d} yo={yo} el={el} /> : <div className="logro"><h1>¡Quedó completo!</h1><p role="status">{corta ? "Sin conexión. Seguimos intentando registrar tu tiempo." : "Registrando tu tiempo…"}</p></div>}>
      {ahora > 0 && falta > 0 && (
        <div className="cuenta-atras" role="status">
          <p>{primero(yo)} contra {primero(el)}</p>
          <b key={Math.ceil(falta / 1000)}>{Math.min(5, Math.ceil(falta / 1000))}</b>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lamina.src} alt="" />
        </div>
      )}
      {d.ganador && !completo && !visto && (
        <div className="tostada" role="status">
          <p>{el?.rendido ? <><b>{primero(el)} se rindió: ganaste.</b> Si quieres, termina de armarlo.</> : <><b>{primero(el)} terminó en {reloj(el?.duracion_ms ?? 0)}.</b> Puedes seguir y guardar tu tiempo.</>}</p>
          <button className="enlace" onClick={() => setVisto(true)}>Seguir armando</button>
          <Link className="enlace" href="/competir">Salir</Link>
        </div>
      )}
      {!d.ganador && !completo && (pide
        ? <div className="tostada"><p><b>¿Rendirte?</b> Gana {primero(el)}.</p><button className="enlace" onClick={() => void dejar()}>Sí, rendirme</button><button className="enlace" onClick={() => setPide(false)}>Seguir</button></div>
        : falta <= 0 && <button className="rendirse" onClick={() => setPide(true)}>Rendirme</button>)}
      {corta && !completo && <p className="consejo" role="status">Sin conexión. Sigue armando, estamos reconectando.</p>}
    </Mesa>
  );
}

