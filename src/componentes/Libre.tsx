"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { masCercana, rejillasPara, semillaDe } from "@/lib/corte";
import { borrarPartida, calificar, guardarPartida, leer, mejorMarca, partidaDe, registrarArmado, reloj, useDatos } from "@/lib/guardado";
import { idVigente, useCuenta } from "@/lib/nube";
import Mesa from "./Mesa";
import Link from "next/link";
import { Aviso, Cargando, Estrellas, useLamina } from "./Piezas";

type Fin = { ms: number; previa?: number; armado: string };

export default function Libre({ id, piezas, giro }: { id: string; piezas: number; giro: boolean }) {
  const router = useRouter(), cuenta = useCuenta(), datos = useDatos(), lamina = useLamina(id);
  const [vuelta, setVuelta] = useState(0), [fin, setFin] = useState<Fin | null>(null);
  if (lamina === null) return (
    <Aviso titulo="No encontramos esa imagen">
      <p>{cuenta.estado === "dentro" ? "Puede que la hayas quitado de tus fotos." : "Si es una foto tuya, entra con tu cuenta o ábrela en el dispositivo donde la subiste."}</p>
      <Link className="boton" href="/">Ir al catálogo</Link>
    </Aviso>
  );
  // Hasta saber de quién es la sesión no se abre la mesa: así la partida se guarda donde toca.
  if (!lamina || cuenta.estado === "cargando") return <div className="telon"><Cargando texto="Abriendo la caja" /></div>;
  const opciones = rejillasPara(lamina.ancho / lamina.alto), r = opciones[masCercana(opciones, piezas)];
  const nota = fin && (datos.armados.find((a) => a.id === idVigente(fin.armado) || a.id === fin.armado)?.calificacion ?? null);

  return (
    <Mesa key={vuelta} lamina={lamina} reglas={{ cols: r.cols, filas: r.filas, giro, semilla: semillaDe(id + r.total) }} volver="/"
      previo={() => partidaDe(id) ?? null} guardar={(e) => guardarPartida(id, e)}
      fin={(ms) => {
        const previa = mejorMarca(leer(), id, r.total, giro);
        borrarPartida(id);
        setFin({ ms, previa, armado: registrarArmado(lamina, r.cols, r.filas, giro, ms) });
      }}
      resultado={fin && (
        <div className="logro">
          <h1>¡Quedó completo!</h1>
          <dl><div><dt>Tiempo</dt><dd>{reloj(fin.ms)}</dd></div><div><dt>Piezas</dt><dd>{r.total}</dd></div></dl>
          <p>{fin.previa === undefined ? "Es tu primera marca con esta cantidad." : fin.ms < fin.previa ? `Mejoraste tu marca de ${reloj(fin.previa)}.` : `Tu mejor tiempo sigue siendo ${reloj(fin.previa)}.`}</p>
          <div className="logro-nota"><span>¿Qué te pareció?</span><Estrellas valor={nota} poner={(n) => calificar(idVigente(fin.armado), n)} /></div>
          <button className="boton" onClick={() => router.push("/#catalogo")}>Elegir otra imagen</button>
          <button className="boton linea" onClick={() => { setFin(null); setVuelta(vuelta + 1); }}>Armarla de nuevo</button>
        </div>
      )} />
  );
}
