"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { borrarArmado, calificar, alternarGuardado, ponerMovimiento, ponerSonido, reloj, useCalmado, useDatos, useMias, type Armado, type Lista } from "@/lib/guardado";
import { borrarCuenta, misRivales, pendienteDeTraer, salir, traerDelNavegador, useCuenta, type Rival } from "@/lib/nube";
import { FormaCuenta } from "./Acceso";
import { useDuelos } from "./Competir";
import Configurar from "./Configurar";
import { Icono, type NombreIcono } from "./Iconos";
import { Bandera, Cargando, errorDe, Estrellas, Foto, Marco, Miniatura, useLamina } from "./Piezas";
import type { Lamina } from "@/lib/catalogo";

const VISTAS = [["armados", "Mis rompecabezas", "pieza"], ["favorito", "Favoritos", "corazon"], ["despues", "Para después", "despues"], ["rivales", "Rivales", "duelo"], ["cuenta", "Cuenta", "persona"]] as const satisfies readonly (readonly [string, string, NombreIcono])[];
const fecha = (t: number) => new Date(t).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });

function Vacio({ children, a = "/#catalogo", texto = "Ir al catálogo" }: { children: React.ReactNode; a?: string; texto?: string }) {
  return <div className="vacio"><p>{children}</p><Link className="boton" href={a}>{texto}</Link></div>;
}

function FilaArmado({ a, duelo }: { a: Armado; duelo?: { rival: { nombre: string } | null; gane: boolean | null } }) {
  const [borrar, setBorrar] = useState(false);
  // Si es una foto mía, con el nombre que tiene ahora.
  const titulo = useMias().find((l) => l.id === a.lamina)?.titulo ?? a.titulo;
  return (
    <li className="armado">
      <Miniatura id={a.lamina} />
      <div>
        <b>{titulo}</b>
        <span>{a.cols * a.filas} piezas{a.giro && ", giradas"} · {fecha(a.fecha)}</span>
        {duelo?.rival && <span className="etiqueta" data-gana={duelo.gane || undefined}>{duelo.gane ? "Le ganaste a" : "Ganó"} {duelo.rival.nombre}</span>}
      </div>
      <time>{reloj(a.ms)}</time>
      <Estrellas valor={a.calificacion} poner={(n) => calificar(a.id, n)} texto={`Calificación de ${titulo}`} />
      {borrar ? <span className="confirma"><button onClick={() => borrarArmado(a.id)}>Borrar</button><button onClick={() => setBorrar(false)}>Conservar</button></span>
        : <button className="redondo" aria-label={`Borrar ${titulo} del historial`} onClick={() => setBorrar(true)}><Icono n="basura" t={20} /></button>}
    </li>
  );
}

function Guardada({ id, lista, abrir }: { id: string; lista: Lista; abrir: (l: Lamina) => void }) {
  const l = useLamina(id);
  if (!l) return null;
  return (
    <div className="tarjeta" style={{ "--asp": l.ancho / l.alto, "--n": 0 } as React.CSSProperties}>
      <button className="tarjeta-abre" onClick={() => abrir(l)}><span className="tarjeta-foto" data-lista><Foto lamina={l} sizes="30vw" /></span><span className="tarjeta-pie">{l.titulo}<small>{l.tema}</small></span></button>
      <button className="tarjeta-favorita" aria-pressed aria-label={`Quitar ${l.titulo}`} onClick={() => alternarGuardado(id, lista)}><Icono n={lista === "favorito" ? "corazon" : "despues"} t={20} /></button>
    </div>
  );
}

function Rivales({ duelos }: { duelos: ReturnType<typeof useDuelos> }) {
  const [rivales, setRivales] = useState<Rival[] | null>(null);
  useEffect(() => { let vivo = true; void misRivales().then((r) => vivo && setRivales(r), () => vivo && setRivales([])); return () => { vivo = false; }; }, []);
  if (!rivales || !duelos) return <Cargando texto="Buscando tus competencias" />;
  const jugados = duelos.filter((d) => d.gane !== null);
  if (!jugados.length) return <Vacio a="/competir" texto="Retar a alguien">Aquí verás contra quién has jugado y quién va ganando.</Vacio>;
  return (
    <>
      <ul className="rivales">
        {rivales.map((r, i) => <li key={r.rival_id ?? `x${i}`}><span><Bandera pais={r.pais} /> <b>{r.nombre}</b></span><span className="marcador"><b>{r.ganadas}</b> a <b>{r.perdidas}</b></span><small>{r.ganadas > r.perdidas ? "Vas ganando" : r.ganadas < r.perdidas ? "Va ganando" : "Van empatados"}</small></li>)}
      </ul>
      <h2>Competencias jugadas</h2>
      <ul className="armados">
        {jugados.map((d) => (
          <li key={d.id} className="armado"><Miniatura id={d.imagen} /><div><b>Contra {d.rival?.nombre}</b><span>{fecha(d.fecha)}</span><span className="etiqueta" data-gana={d.gane || undefined}>{d.gane ? "Ganaste" : "Perdiste"}</span></div>
            <span className="tiempos">Tú {d.mio ? reloj(d.mio) : "sin terminar"}<br />Rival {d.suyo ? reloj(d.suyo) : "sin terminar"}</span><Link className="enlace" href={`/duelo/${d.id}`}>Ver</Link></li>
        ))}
      </ul>
    </>
  );
}

function Traer() {
  const [hay, setHay] = useState<Awaited<ReturnType<typeof pendienteDeTraer>> | null>(null), [ocupado, setOcupado] = useState(false), [error, setError] = useState<string | null>(null);
  useEffect(() => { let vivo = true; void pendienteDeTraer().then((h) => vivo && setHay(h)); return () => { vivo = false; }; }, []);
  if (!hay || !(hay.armados + hay.partidas + hay.fotos + hay.listas)) return null;
  const partes = [hay.armados && `${hay.armados} ${hay.armados === 1 ? "armado" : "armados"}`, hay.partidas && `${hay.partidas} a medias`, hay.fotos && `${hay.fotos} ${hay.fotos === 1 ? "foto" : "fotos"}`, hay.listas && `${hay.listas} ${hay.listas === 1 ? "guardado" : "guardados"}`].filter(Boolean).join(", ");
  return (
    <section className="bloque tono traer">
      <p><b>En este navegador hay cosas hechas sin cuenta:</b> {partes}.</p>
      <button className="boton" disabled={ocupado} onClick={async () => { setOcupado(true); setError(null); try { await traerDelNavegador(); setHay(null); } catch (e) { setError(errorDe(e)); setOcupado(false); } }}>{ocupado ? "Pasando…" : "Pasar a mi cuenta"}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function Interruptor({ id, texto, valor, poner }: { id: string; texto: string; valor: boolean; poner: (v: boolean) => void }) {
  return <label className="interruptor"><input id={id} type="checkbox" checked={valor} onChange={(e) => poner(e.target.checked)} /><i aria-hidden="true" /><span><b>{texto}</b></span></label>;
}

export default function Perfil() {
  const cuenta = useCuenta(), datos = useDatos(), calmado = useCalmado(), duelos = useDuelos();
  const [vista, setVista] = useState<(typeof VISTAS)[number][0]>("armados"), [elegida, setElegida] = useState<Lamina | null>(null);
  const [borrar, setBorrar] = useState(false), [error, setError] = useState<string | null>(null);
  if (cuenta.estado === "cargando") return <Marco><main className="hoja"><Cargando texto="Abriendo tu perfil" /></main></Marco>;
  const dentro = !!cuenta.perfil, { armados, guardados } = datos;
  const vistas = VISTAS.filter(([v]) => dentro || v !== "rivales"), ganadas = duelos?.filter((d) => d.gane).length ?? 0;
  return (
    <Marco>
      <main className="hoja">
        <div className="perfil-cabeza">
          <h1>{cuenta.perfil ? <>{cuenta.perfil.nombre} <Bandera pais={cuenta.perfil.pais} /></> : "Tu perfil"}</h1>
          <dl className="cifras">
            <div><dt>{armados.length === 1 ? "armado" : "armados"}</dt><dd>{armados.length}</dd></div>
            <div><dt>de juego</dt><dd>{reloj(armados.reduce((s, a) => s + a.ms, 0))}</dd></div>
            {dentro && <div><dt>{ganadas === 1 ? "victoria" : "victorias"}</dt><dd>{ganadas}</dd></div>}
          </dl>
        </div>
        {dentro && <Traer />}
        {!dentro && vista !== "cuenta" && <section className="bloque tono traer"><p><b>Esto se guarda solo en este navegador.</b> Con una cuenta lo ves en todos tus dispositivos y puedes competir.</p><button className="boton" onClick={() => setVista("cuenta")}>Crear cuenta o entrar</button></section>}
        <div className="filtros" role="group" aria-label="Secciones del perfil">
          {vistas.map(([v, t, i]) => <button key={v} aria-pressed={vista === v} onClick={() => setVista(v)}><Icono n={i} t={20} /> {t}</button>)}
        </div>
        {vista === "armados" && (armados.length
          ? <ul className="armados">{armados.map((a) => <FilaArmado key={a.id} a={a} duelo={a.duelo ? duelos?.find((d) => String(d.id) === a.duelo) : undefined} />)}</ul>
          : <Vacio>Cuando completes un rompecabezas, aquí verás tu tiempo y podrás calificarlo.</Vacio>)}
        {(vista === "favorito" || vista === "despues") && (guardados[vista].length
          ? <div className="rejilla chica">{guardados[vista].map((id) => <Guardada key={id} id={id} lista={vista} abrir={setElegida} />)}</div>
          : <Vacio>{vista === "favorito" ? "Toca el corazón de una imagen para tenerla a la mano." : "Abre una imagen y elige «Para después» para armarla otro día."}</Vacio>)}
        {vista === "rivales" && dentro && <Rivales duelos={duelos} />}
        {vista === "cuenta" && <div className="mi-cuenta">
          {dentro ? <p>Entraste como <b>{cuenta.correo}</b></p> : <FormaCuenta listo={() => setVista("armados")} />}
          <div className="ajustes"><Interruptor id="ajuste-sonido" texto="Sonidos" valor={datos.ajustes.sonido} poner={ponerSonido} /><Interruptor id="ajuste-animar" texto="Animaciones" valor={!calmado} poner={ponerMovimiento} /></div>
          {cuenta.estado === "dentro" && <div className="cuenta-salida">
            <button className="boton linea" onClick={() => void salir()}>Cerrar sesión</button>
            {borrar ? <div className="confirma"><span>Se borran tus fotos, tu historial y tus listas. No se puede deshacer.</span><button onClick={() => void borrarCuenta().catch((e) => setError(errorDe(e)))}>Borrar mi cuenta</button><button onClick={() => setBorrar(false)}>Conservarla</button></div>
              : <button className="enlace" onClick={() => setBorrar(true)}>Borrar mi cuenta</button>}
            {error && <p className="error" role="alert">{error}</p>}
          </div>}
        </div>}
      </main>
      {elegida && <Configurar key={elegida.id} lamina={elegida} cerrar={() => setElegida(null)} />}
    </Marco>
  );
}
