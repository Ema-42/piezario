"use client";
// Piezas pequeñas que se repiten en varias pantallas.
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CATALOGO, type Lamina } from "@/lib/catalogo";
import { COLORES, gamaDe } from "@/lib/colores";
import { ponerColor, ponerColorLibre, ponerOscuro, useDatos, useMias } from "@/lib/guardado";
import { buscarLamina, useCuenta } from "@/lib/nube";
import { Icono, Marca, type NombreIcono } from "./Iconos";

const RUTAS: [string, string, NombreIcono][] = [["/", "Armar", "pieza"], ["/competir", "Competir", "duelo"], ["/reto", "Reto de hoy", "reto"], ["/perfil", "Perfil", "persona"]];

function BotonTema() {
  const oscuro = !!useDatos().ajustes.oscuro;
  return (
    <button className="redondo tema-boton" aria-label="Modo oscuro" aria-pressed={oscuro} title={oscuro ? "Pasar a claro" : "Pasar a oscuro"}
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); ponerOscuro(document.documentElement.dataset.tema !== "oscuro", r.x + r.width / 2, r.y + r.height / 2); }}>
      <Icono n="luna" t={24} /><Icono n="sol" t={24} />
    </button>
  );
}

function SelectorColor() {
  const { color: actual = "verde", libre, oscuro } = useDatos().ajustes, [prueba, setPrueba] = useState<string | null>(null);
  const tono = actual === "libre" && libre ? libre.tonos.principal : (COLORES.find(([c]) => c === actual) ?? COLORES[0])[2], propio = prueba ?? libre?.hex;
  // La barra del navegador en el celular también toma el color.
  useEffect(() => { document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--principal").trim()); }, [tono, oscuro]);
  // Un color elegido antes del modo oscuro se completa con su gama de noche.
  useEffect(() => { if (actual === "libre" && libre && !libre.noche) ponerColorLibre(libre.hex); }, [actual, libre]);
  return (
    <>
      <button className="redondo color-boton" popoverTarget="color-panel" aria-label="Color principal"><i /></button>
      <div id="color-panel" className="color-panel" popover="auto">
        <p id="color-titulo">Color principal</p>
        <div role="radiogroup" aria-labelledby="color-titulo">
          {COLORES.map(([c, nombre, tono]) => (
            <button key={c} role="radio" aria-checked={c === actual} style={{ "--c": tono } as React.CSSProperties} onClick={() => ponerColor(c)}><i>{c === actual && <Icono n="bien" />}</i>{nombre}</button>
          ))}
        </div>
        <label className="color-libre" data-activo={actual === "libre" || undefined}>
          <i style={propio ? ({ "--c": gamaDe(propio).tonos.principal } as React.CSSProperties) : undefined}>{actual === "libre" && <Icono n="bien" />}</i>
          <span>{propio ? "Tu color" : "Elegir otro color"}</span>
          <input id="color-libre" type="color" value={propio ?? tono} onClick={() => { if (propio) ponerColorLibre(propio); }} onChange={(e) => { setPrueba(e.target.value); ponerColorLibre(e.target.value); }} />
        </label>
      </div>
    </>
  );
}

/** Cabecera, contenido y, en el celular, la barra de pestañas. */
export function Marco({ children, clase = "" }: { children: React.ReactNode; clase?: string }) {
  const ruta = usePathname(), { estado, perfil } = useCuenta();
  return (
    <div className={`pagina ${clase}`}>
      <header className="cabecera">
        <Link href="/" aria-label="Piezario, inicio"><Marca /></Link>
        <nav aria-label="Principal">
          {RUTAS.map(([r, t, i]) => (
            <Link key={r} href={r} aria-current={ruta === r ? "page" : undefined}><Icono n={i} t={24} /><span>{r === "/perfil" ? (perfil ? perfil.nombre.split(" ")[0] : estado === "fuera" ? "Entrar" : t) : t}</span></Link>
          ))}
        </nav>
        <BotonTema />
        <SelectorColor />
      </header>
      {children}
    </div>
  );
}

export function Bandera({ pais }: { pais: string | null | undefined }) {
  // eslint-disable-next-line @next/next/no-img-element
  return pais ? <img className="bandera" src={`/banderas/${pais}.svg`} alt={pais} width={24} height={16} loading="lazy" /> : null;
}

export function Foto({ lamina, sizes, alCargar }: { lamina: Lamina; sizes: string; alCargar?: () => void }) {
  return lamina.foto
    ? <Image src={lamina.foto} alt="" sizes={sizes} placeholder="blur" onLoad={alCargar} />
    // eslint-disable-next-line @next/next/no-img-element
    : <img src={lamina.src} alt="" ref={(e) => { if (e?.complete) alCargar?.(); }} onLoad={alCargar} />;
}

/** undefined = buscando, null = ya no está. */
export function useLamina(id: string | null): Lamina | null | undefined {
  const mias = useMias(), local = CATALOGO.find((l) => l.id === id) ?? mias.find((l) => l.id === id);
  const [otra, setOtra] = useState<{ id: string; l: Lamina | null } | null>(null);
  useEffect(() => {
    if (local || !id) return;
    let vivo = true;
    void buscarLamina(id).catch(() => undefined).then((l) => { if (vivo) setOtra({ id, l: l ?? null }); });
    return () => { vivo = false; };
  }, [id, local]);
  return local ?? (id ? (otra?.id === id ? otra.l : undefined) : null);
}

export function Miniatura({ id }: { id: string | null }) {
  const l = useLamina(id);
  return <span className="miniatura">{l ? <Foto lamina={l} sizes="120px" /> : <Icono n="pieza" t={30} />}</span>;
}

export function Estrellas({ valor, poner, texto = "Tu calificación" }: { valor: number | null; poner: (n: number) => void; texto?: string }) {
  return (
    <span className="estrellas" role="radiogroup" aria-label={texto}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={valor === n} aria-label={`${n} de 5`} data-llena={n <= (valor ?? 0) || undefined} onClick={() => poner(n)}><Icono n="estrella" t={26} /></button>
      ))}
    </span>
  );
}

export function Cargando({ texto, avance }: { texto: string; avance?: number }) {
  return (
    <div className="cargando">
      <svg viewBox="8 6 54 50" aria-hidden="true"><path d="M14 20h11c3 0 3-2 2-4a6 6 0 1 1 11 0c-1 2-1 4 2 4h10v10c0 3 2 3 4 2a6 6 0 1 1 0 11c-2-1-4-1-4 2v9H14V44c0-3 2-3 4-2a6 6 0 1 0 0-11c-2 1-4 1-4-2z" /></svg>
      <p role="status">{texto}</p>
      {avance !== undefined && <span className="barra"><i style={{ width: `${avance * 100}%` }} /></span>}
    </div>
  );
}

export function Aviso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <main className="aviso"><h1>{titulo}</h1>{children}</main>;
}

/** Hora del servidor aproximada, para que los relojes coincidan entre dispositivos. */
export function useAhora(desfase: number, cada = 250) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const f = () => setT(Date.now() + desfase), primero = setTimeout(f), i = setInterval(f, cada);
    return () => { clearTimeout(primero); clearInterval(i); };
  }, [desfase, cada]);
  return t;
}

export const errorDe = (e: unknown) => (e instanceof Error ? e.message : "Algo falló. Inténtalo de nuevo.");
