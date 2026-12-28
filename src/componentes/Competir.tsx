"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { CATALOGO, type Lamina } from "@/lib/catalogo";
import { useMias } from "@/lib/guardado";
import { misDuelos, ranking, unirse, useCuenta, type MiDuelo } from "@/lib/nube";
import Acceso from "./Acceso";
import Configurar from "./Configurar";
import { Icono } from "./Iconos";
import { Bandera, errorDe, Marco, Miniatura } from "./Piezas";
import { Tarjeta } from "./Portada";

/** Limpia lo que se escribe o pega: dos letras y tres números. */
function aCodigo(t: string) {
  let c = "";
  for (const v of t.toUpperCase()) if (c.length < 2 ? /[A-Z]/.test(v) : c.length < 5 && /\d/.test(v)) c += v;
  return c;
}

export function PorCodigo({ inicial = "" }: { inicial?: string }) {
  const router = useRouter(), cuenta = useCuenta();
  const [codigo, setCodigo] = useState(() => aCodigo(inicial)), [pide, setPide] = useState(false), [ocupado, setOcupado] = useState(false), [error, setError] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const entrar = async () => {
    setPide(false);
    setOcupado(true);
    setError(null);
    try {
      const r = await unirse(codigo);
      router.push(`/duelo/${r.id}`);
    } catch (e) {
      setError(errorDe(e));
      setOcupado(false);
      campo.current?.select();
    }
  };
  const mandar = (e: React.FormEvent) => {
    e.preventDefault();
    if (codigo.length < 5) { setError("El código lleva 2 letras y 3 números, como TR083."); return campo.current?.focus(); }
    if (cuenta.perfil) void entrar(); else setPide(true);
  };
  return (
    <section className="bloque tono">
      <h2>¿Te retaron?</h2>
      <p>Escribe el código de 2 letras y 3 números.</p>
      <form className="codigo-forma" onSubmit={mandar}>
        <input id="codigo" ref={campo} aria-label="Código de la competencia" placeholder="TR083" value={codigo} maxLength={9} autoComplete="off" autoCapitalize="characters" spellCheck={false} inputMode={codigo.length < 2 ? "text" : "numeric"}
          onChange={(e) => { setCodigo(aCodigo(e.target.value)); setError(null); }} />
        <button className="boton" disabled={ocupado}>{ocupado ? "Entrando…" : "Entrar"}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {pide && <Acceso motivo="Para competir necesitas una cuenta: así cada quien guarda sus victorias." cerrar={() => setPide(false)} listo={() => void entrar()} />}
    </section>
  );
}

export function useDuelos() {
  const { perfil } = useCuenta();
  const [duelos, setDuelos] = useState<MiDuelo[] | null>(null);
  useEffect(() => {
    if (!perfil) return;
    let vivo = true;
    void misDuelos().then((d) => vivo && setDuelos(d), () => vivo && setDuelos([]));
    return () => { vivo = false; };
  }, [perfil]);
  return perfil ? duelos : null;
}

function Ranking() {
  const { perfil } = useCuenta();
  const [filas, setFilas] = useState<Awaited<ReturnType<typeof ranking>> | null>(null);
  useEffect(() => { let vivo = true; if (perfil) void ranking().then((f) => vivo && setFilas(f), () => vivo && setFilas([])); return () => { vivo = false; }; }, [perfil]);
  if (!perfil) return <p>Entra a tu cuenta para ver quién gana más.</p>;
  if (!filas) return <p className="espera">Cargando…</p>;
  if (!filas.length) return <p>Todavía no hay competencias terminadas. La primera victoria encabeza la lista.</p>;
  return (
    <ol className="tabla">
      {filas.map((f, i) => <li key={i} data-yo={f.soy_yo || undefined}><b>{f.lugar}</b><span><Bandera pais={f.pais} /> {f.nombre}{f.soy_yo && " (tú)"}</span><small>{f.ganadas} de {f.jugadas} ganadas</small></li>)}
    </ol>
  );
}

export default function Competir({ codigo }: { codigo: string }) {
  const mias = useMias().filter((l) => !l.retirada), abiertas = useDuelos()?.filter((d) => d.abierto) ?? [];
  const [elegida, setElegida] = useState<Lamina | null>(null);
  const elegir = (l: Lamina | null) => startTransition(() => setElegida(l));
  return (
    <Marco>
      <main className="hoja">
        <h1>Compite con un código</h1>
        <div className="dos">
          <PorCodigo inicial={codigo} />
          <section className="bloque claro">
            <h2>Cómo funciona</h2>
            <ol className="pasos">
              <li>Elige una imagen y cuántas piezas.</li>
              <li>Manda tu código. Dura un día.</li>
              <li>Empiezan al mismo tiempo, con el mismo corte. Gana quien termine primero.</li>
            </ol>
          </section>
        </div>
        {abiertas.length > 0 && <section>
          <h2>Abiertas ahora</h2>
          <div className="fichas">
            {abiertas.map((d) => <Link key={d.id} className="ficha" href={`/duelo/${d.id}`}><Miniatura id={d.imagen} /><span><b>{d.codigo}</b>{d.rival ? `Contra ${d.rival.nombre}` : "Esperando a tu rival"}</span><Icono n="atras" /></Link>)}
          </div>
        </section>}
        <section>
          <h2>Elige con cuál retar</h2>
          <div className="rejilla chica">{[...mias, ...CATALOGO].map((l, i) => <Tarjeta key={l.id} lamina={l} orden={i} abierta={elegida?.id === l.id} abrir={() => elegir(l)} />)}</div>
        </section>
        <section><h2>Ranking general</h2><Ranking /></section>
      </main>
      {elegida && <Configurar key={elegida.id} lamina={elegida} retar cerrar={() => elegir(null)} />}
    </Marco>
  );
}
