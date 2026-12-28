"use client";
import Link from "next/link";
import { startTransition, useCallback, useEffect, useRef, useState, ViewTransition } from "react";
import { CATALOGO, TEMAS, type Lamina } from "@/lib/catalogo";
import { agregarFoto, alternarGuardado, ponerMovimiento, useCalmado, useDatos, useMias } from "@/lib/guardado";
import { useCuenta } from "@/lib/nube";
import Configurar from "./Configurar";
import { Icono } from "./Iconos";
import Muestra from "./Muestra";
import { Foto, Marco } from "./Piezas";
import { PorCodigo } from "./Competir";
import { RetoDeHoy } from "./Reto";

const GLOBOS = CATALOGO.find((l) => l.id === "globos")!;

export function Tarjeta({ lamina, abierta, abrir, avance, orden, favorita }: { lamina: Lamina; abierta: boolean; abrir: () => void; avance?: number; orden: number; favorita?: boolean }) {
  const [lista, setLista] = useState(false);
  const aspecto = lamina.ancho / lamina.alto;
  return (
    <ViewTransition default="none" update="reacomodo" enter="aparece" exit="desaparece">
      <div className="tarjeta" style={{ "--asp": aspecto, "--n": orden } as React.CSSProperties}>
        <button className="tarjeta-abre" onClick={abrir}>
        <span className="tarjeta-foto" data-lista={lista || undefined}>
          {!abierta && (
            <ViewTransition name={`foto-${lamina.id}`} share="morfo" default="none">
              <Foto lamina={lamina} sizes="(max-width: 700px) 60vw, 30vw" alCargar={() => setLista(true)} />
            </ViewTransition>
          )}
          {avance !== undefined && <span className="tarjeta-avance"><i style={{ width: `${avance * 100}%` }} /></span>}
        </span>
        <span className="tarjeta-pie">{lamina.titulo}<small>{avance !== undefined ? `${Math.round(avance * 100)} % armado` : lamina.tema}</small></span>
        </button>
        {favorita !== undefined && <button className="tarjeta-favorita" aria-pressed={favorita} aria-label={`${favorita ? "Quitar de" : "Guardar en"} favoritos: ${lamina.titulo}`} onClick={() => alternarGuardado(lamina.id, "favorito")}><Icono n="corazon" t={20} /></button>}
      </div>
    </ViewTransition>
  );
}

export default function Portada() {
  const mias = useMias().filter((l) => !l.retirada), datos = useDatos(), calmado = useCalmado(), cuenta = useCuenta();
  const [filtro, setFiltro] = useState<string>("Todo");
  const [elegida, setElegida] = useState<Lamina | null>(null);
  const [nueva, setNueva] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [arrastre, setArrastre] = useState(false);
  const [lograda, setLograda] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);

  const elegir = (l: Lamina | null) => startTransition(() => { setElegida(l); setNueva(null); });
  const subir = useCallback(async (f?: File | null) => {
    if (!f) return;
    setError(null);
    setSubiendo(true);
    try {
      const l = await agregarFoto(f);
      startTransition(() => { setFiltro("Todo"); setElegida(l); setNueva(l.id); });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo abrir la imagen.");
    } finally {
      setSubiendo(false);
    }
  }, []);

  useEffect(() => {
    let dentro = 0;
    const conArchivo = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const entra = (e: DragEvent) => { if (conArchivo(e)) { dentro++; setArrastre(true); } };
    const sale = (e: DragEvent) => { if (conArchivo(e) && --dentro <= 0) { dentro = 0; setArrastre(false); } };
    const sobre = (e: DragEvent) => { if (conArchivo(e)) e.preventDefault(); };
    const suelta = (e: DragEvent) => { if (!conArchivo(e)) return; e.preventDefault(); dentro = 0; setArrastre(false); void subir(e.dataTransfer!.files[0]); };
    const pega = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((v) => v.type.startsWith("image/")); if (f) void subir(f); };
    window.addEventListener("dragenter", entra);
    window.addEventListener("dragleave", sale);
    window.addEventListener("dragover", sobre);
    window.addEventListener("drop", suelta);
    window.addEventListener("paste", pega);
    return () => {
      window.removeEventListener("dragenter", entra);
      window.removeEventListener("dragleave", sale);
      window.removeEventListener("dragover", sobre);
      window.removeEventListener("drop", suelta);
      window.removeEventListener("paste", pega);
    };
  }, [subir]);

  const todas = [...mias, ...CATALOGO];
  const filtros = ["Todo", ...(mias.length ? ["Mis fotos"] : []), ...(datos.guardados.favorito.length ? ["Favoritos"] : []), ...(datos.guardados.despues.length ? ["Para después"] : []), ...TEMAS];
  const vista = filtros.includes(filtro) ? filtro : "Todo";
  const de = (l: string[]) => l.flatMap((id) => todas.find((v) => v.id === id) ?? []);
  const visibles = vista === "Todo" ? todas : vista === "Favoritos" ? de(datos.guardados.favorito) : vista === "Para después" ? de(datos.guardados.despues) : todas.filter((l) => l.tema === vista);
  const avance = (id: string) => { const p = datos.partidas[id]; return p && p.fijas.length / (p.cols * p.filas); };
  const pendientes = Object.values(datos.partidas).sort((a, b) => b.fecha - a.fecha).map((p) => ({ p, l: todas.find((l) => l.id === p.id) })).filter((v) => v.l).slice(0, 4);

  return (
    <Marco>
    <main className="portada">
      <input id="archivo" ref={archivo} type="file" accept="image/*" hidden onChange={(e) => { void subir(e.target.files?.[0]); e.target.value = ""; }} />
      <section className="hero">
        <div className="hero-texto">
          <h1>Arma la imagen que quieras</h1>
          <p>Elige una lámina o sube tu foto, decide cuántas piezas y ármala a tu ritmo o contra alguien.</p>
          <div className="hero-botones">
            <button className="boton" onClick={() => archivo.current?.click()} disabled={subiendo}><Icono n="subir" /> {subiendo ? "Preparando tu foto…" : "Subir mi foto"}</button>
            <a className="boton linea" href="#catalogo">Ver el catálogo</a>
          </div>
          {calmado && datos.ajustes.movimiento === undefined && <button className="enlace" onClick={() => ponerMovimiento(true)}>Activar animaciones</button>}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <div className="hero-juego">
          <Muestra key={String(calmado)} lamina={GLOBOS} alTerminar={() => setLograda(true)} />
          <p aria-live="polite">{lograda ? <>¡Lo tienes! <button className="enlace" onClick={() => elegir(GLOBOS)}>Ármalo completo</button></> : "Faltan tres piezas. Arrástralas a su lugar."}</p>
        </div>
      </section>

      <section className="dos">
        <PorCodigo />
        <RetoDeHoy />
      </section>

      <section className="catalogo" id="catalogo">
        {pendientes.length > 0 && (
          <div className="pendientes">
            <h2>Sigue donde te quedaste</h2>
            <div className="pendientes-fila">
              {pendientes.map(({ p, l }) => (
                <Link key={p.id} className="pendiente" href={`/jugar/${p.id}?piezas=${p.cols * p.filas}${p.rotar ? "&giro=1" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={l!.src} alt="" />
                  <span><b>{l!.titulo}</b>{p.fijas.length} de {p.cols * p.filas} piezas<i className="barra"><i style={{ width: `${(p.fijas.length / (p.cols * p.filas)) * 100}%` }} /></i></span>
                </Link>
              ))}
            </div>
          </div>
        )}
        <div className="catalogo-cabeza">
          <h2>Catálogo</h2>
          <div className="filtros" role="group" aria-label="Filtrar por tema">
            {filtros.map((t) => <button key={t} aria-pressed={vista === t} onClick={() => startTransition(() => setFiltro(t))}>{t}</button>)}
          </div>
        </div>
        <div className="rejilla">
          <div className="tarjeta sube" style={{ "--asp": 1.1, "--n": 0 } as React.CSSProperties}><button className="tarjeta-abre" onClick={() => archivo.current?.click()} disabled={subiendo}>
            <span className="tarjeta-foto" data-lista data-subiendo={subiendo || undefined}><Icono n="mas" t={38} /><b>{subiendo ? "Preparando…" : "Tu propia imagen"}</b><span>Súbela, arrástrala aquí o pégala</span></span>
            <span className="tarjeta-pie">Nueva<small>JPG, PNG o WebP</small></span>
          </button></div>
          {visibles.map((l, i) => <Tarjeta key={l.id} lamina={l} orden={i + 1} abierta={elegida?.id === l.id} abrir={() => elegir(l)} avance={avance(l.id)} favorita={datos.guardados.favorito.includes(l.id)} />)}
        </div>
        <footer><p>{cuenta.estado === "dentro" ? "Tus fotos y partidas se guardan en tu cuenta. Solo las ve quien compite contigo con esa foto." : "Sin cuenta, tus fotos y partidas se quedan solo en este navegador."}</p><button className="enlace" onClick={() => ponerMovimiento(calmado)}>{calmado ? "Activar animaciones" : "Quitar animaciones"}</button></footer>
      </section>

      {elegida && <Configurar key={elegida.id} lamina={elegida} nueva={nueva === elegida.id} cerrar={() => elegir(null)} />}
      <div className="suelta" data-ver={arrastre || undefined} aria-hidden={!arrastre}><p>Suelta tu imagen para hacerla rompecabezas</p></div>
    </main>
    </Marco>
  );
}
