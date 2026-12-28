"use client";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PAISES, type Pais } from "@/lib/paises";
import { completarPerfil, crearCuenta, entrar, esGmail, hayNube, useCuenta } from "@/lib/nube";
import { Icono } from "./Iconos";
import { Bandera, errorDe } from "./Piezas";

const llano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function SelectorPais({ valor, poner }: { valor: Pais | null; poner: (p: Pais) => void }) {
  const [abierto, setAbierto] = useState(false), [texto, setTexto] = useState(""), [i, setI] = useState(0);
  const id = useId(), lista = useRef<HTMLUListElement>(null), campo = useRef<HTMLInputElement>(null);
  const halladas = useMemo(() => {
    const q = llano(texto.trim());
    if (!q) return PAISES;
    const puntos = (p: Pais) => { const n = llano(p[1]); return n.startsWith(q) ? 0 : n.split(/[\s-]/).some((v) => v.startsWith(q)) ? 1 : n.includes(q) || p[2].includes(q) || p[0].toLowerCase() === q ? 2 : 9; };
    return PAISES.map((p) => [puntos(p), p] as const).filter(([n]) => n < 9).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
  }, [texto]);
  useEffect(() => { lista.current?.children[i]?.scrollIntoView({ block: "nearest" }); }, [i, abierto]);
  const elegir = (p?: Pais) => { if (p) poner(p); setAbierto(false); setTexto(""); };
  return (
    <div className="pais" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) elegir(); }}>
      <span className="pais-marca">{!abierto && valor ? <Bandera pais={valor[0]} /> : <Icono n="buscar" t={20} />}</span>
      <input ref={campo} id="cuenta-pais" role="combobox" aria-expanded={abierto} aria-controls={id} aria-activedescendant={abierto && halladas[i] ? `${id}-${halladas[i][0]}` : undefined} aria-autocomplete="list" autoComplete="off" required
        placeholder={valor && abierto ? valor[1] : "Busca tu país"} value={abierto ? texto : valor?.[1] ?? ""}
        onFocus={() => { setAbierto(true); setI(0); }} onClick={() => setAbierto(true)} onChange={(e) => { setTexto(e.target.value); setI(0); setAbierto(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAbierto(true); setI(Math.max(0, Math.min(halladas.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))); }
          else if (e.key === "Enter" && abierto) { e.preventDefault(); elegir(halladas[i]); }
          else if (e.key === "Escape" && abierto) { e.preventDefault(); e.stopPropagation(); elegir(); }
        }} />
      {abierto && (
        <ul id={id} role="listbox" ref={lista} aria-label="Países">
          {halladas.map((p, j) => (
            <li key={p[0]} id={`${id}-${p[0]}`} role="option" aria-selected={j === i} onPointerDown={(e) => e.preventDefault()} onClick={() => { elegir(p); campo.current?.blur(); }}><Bandera pais={p[0]} /><span>{p[1]}</span><small>{p[2]}</small></li>
          ))}
          {!halladas.length && <li className="nada">No hay países con ese nombre.</li>}
        </ul>
      )}
    </div>
  );
}

export function FormaCuenta({ motivo, listo }: { motivo?: string; listo?: () => void }) {
  const cuenta = useCuenta(), completar = cuenta.estado === "dentro" && !cuenta.perfil;
  const [modo, setModo] = useState<"crear" | "entrar">("crear");
  const [nombre, setNombre] = useState(""), [pais, setPais] = useState<Pais | null>(null), [correo, setCorreo] = useState(""), [celular, setCelular] = useState(""), [clave, setClave] = useState("");
  const [ver, setVer] = useState(false), [error, setError] = useState<string | null>(null), [ocupado, setOcupado] = useState(false);
  const crear = modo === "crear" || completar;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const numero = celular.replace(/\D/g, "");
    const falta = crear && nombre.trim().length < 2 ? "Escribe tu nombre."
      : crear && !pais ? "Elige tu país de la lista."
      : !completar && !esGmail(correo) ? "Usa un correo de Gmail, por ejemplo tunombre@gmail.com."
      : crear && numero && (numero.length < 6 || numero.length + pais![2].length - 1 > 15) ? "Revisa el número de celular."
      : !completar && clave.length < 8 ? "La contraseña lleva al menos 8 caracteres." : null;
    if (falta) return setError(falta);
    setError(null);
    setOcupado(true);
    try {
      const datos = () => ({ nombre: nombre.trim(), pais: pais![0], telefono: numero ? pais![2] + numero : null });
      if (completar) await completarPerfil(datos());
      else if (crear) await crearCuenta(correo, clave, datos());
      else await entrar(correo, clave);
      listo?.();
    } catch (err) {
      setError(errorDe(err));
    } finally {
      setOcupado(false);
    }
  };

  if (!hayNube) return <p className="error">Las cuentas todavía no están conectadas. Puedes seguir armando sin cuenta.</p>;
  return (
    <form className="cuenta-forma" onSubmit={enviar} noValidate>
      <h2 tabIndex={-1}>{completar ? "Completa tu cuenta" : crear ? "Crea tu cuenta" : "Entra a tu cuenta"}</h2>
      {motivo && <p>{motivo}</p>}
      {crear && <>
        <label>Nombre<input id="cuenta-nombre" autoComplete="name" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
        <label htmlFor="cuenta-pais">País</label>
        <SelectorPais valor={pais} poner={setPais} />
      </>}
      {!completar && <label>Correo de Gmail<input id="cuenta-correo" type="email" inputMode="email" autoComplete="email" placeholder="tunombre@gmail.com" value={correo} onChange={(e) => setCorreo(e.target.value)} /></label>}
      {crear && <label>Celular (opcional)<span className="con-prefijo"><i>{pais ? <><Bandera pais={pais[0]} /> {pais[2]}</> : "+"}</i><input id="cuenta-celular" type="tel" inputMode="tel" autoComplete="tel-national" value={celular} onChange={(e) => setCelular(e.target.value)} /></span></label>}
      {!completar && <label>Contraseña<span className="con-boton"><input id="cuenta-clave" type={ver ? "text" : "password"} autoComplete={crear ? "new-password" : "current-password"} value={clave} onChange={(e) => setClave(e.target.value)} /><button type="button" className="redondo" aria-label={ver ? "Ocultar contraseña" : "Ver contraseña"} aria-pressed={ver} onClick={() => setVer(!ver)}><Icono n="ojo" /></button></span></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="boton" disabled={ocupado}>{ocupado ? "Un momento…" : completar ? "Guardar" : crear ? "Crear cuenta" : "Entrar"}</button>
      {crear && !completar && <p className="menor">Tus rivales solo ven tu nombre y tu país. Guarda bien tu contraseña: por ahora no hay forma de recuperarla.</p>}
      {!completar && <button type="button" className="enlace" onClick={() => { setModo(crear ? "entrar" : "crear"); setError(null); }}>{crear ? "Ya tengo cuenta" : "Crear una cuenta nueva"}</button>}
    </form>
  );
}

/** La misma forma, en una ventana, para seguir con lo que se estaba haciendo. */
export default function Acceso({ motivo, listo, cerrar }: { motivo: string; listo: () => void; cerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = dialogo.current!;
    if (!d.open) d.showModal();
    d.querySelector("h2")?.focus({ preventScroll: true });
    return () => d.close();
  }, []);
  return (
    <dialog ref={dialogo} className="ventana" aria-label="Tu cuenta" onCancel={(e) => { e.preventDefault(); e.stopPropagation(); cerrar(); }} onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) cerrar(); }}>
      <div className="ventana-caja">
        <button className="redondo config-cerrar" onClick={cerrar} aria-label="Cerrar"><Icono n="cerrar" /></button>
        <FormaCuenta motivo={motivo} listo={listo} />
      </div>
    </dialog>
  );
}
