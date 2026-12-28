const TRAZOS = {
  atras: "M15 5l-7 7 7 7",
  cerrar: "M6 6l12 12M18 6L6 18",
  mas: "M12 5v14M5 12h14",
  menos: "M5 12h14",
  subir: "M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3",
  guia: "M4 4h16v16H4zM4 15l4-4 4 4 3-3 5 5M15.5 8.5h.01",
  ojo: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z",
  pista: "M9 18h6M10 21h4M12 3a6 6 0 00-3.6 10.8c.6.5.9 1.2.9 2V16h5.4v-.2c0-.8.3-1.5.9-2A6 6 0 0012 3z",
  sonido: "M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12",
  mudo: "M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5",
  pantalla: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  centrar: "M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M12 9v6M9 12h6",
  bordes: "M4 4h16v16H4zM9 9h6v6H9z",
  mezclar: "M3 7h4l10 10h4M18 14l3 3-3 3M3 17h4l2.5-2.5M14 9.5L17 7h4M18 4l3 3-3 3",
  recoger: "M12 4v10M8 10l4 4 4-4M4 15v4a1 1 0 001 1h14a1 1 0 001-1v-4",
  basura: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  reiniciar: "M4 5v5h5M4.6 10A8 8 0 1112 20a8 8 0 01-7.4-5",
  pieza: "M4 7.500h4.200c1 0 .9-.8.6-1.500a2.200 2.200 0 114 0c-.3.7-.4 1.500.6 1.500h4.100v4.200c0 1 .8.9 1.500.6a2.200 2.200 0 110 4c-.7-.3-1.500-.4-1.500.6v3.600H4z",
  duelo: "M8.500 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM2.500 20c0-3.300 2.700-6 6-6s6 2.700 6 6M15.500 4.400a3.500 3.500 0 010 6.200M17.500 14.500c2.400.8 4 3 4 5.500",
  reto: "M4 6h16v14H4zM4 10.500h16M8.500 3.500V7M15.500 3.500V7M9 15.500l2 2 4-4",
  persona: "M12 12a4 4 0 100-8 4 4 0 000 8zM4.500 20.500c0-3.900 3.400-6.500 7.500-6.500s7.500 2.600 7.500 6.500",
  corazon: "M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0112 7.200a4.300 4.300 0 017.500 2.600C19.500 15.400 12 20 12 20z",
  despues: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7.500V12l3.200 2",
  estrella: "M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1.100 5.900L12 16.800l-5.300 2.900 1.100-5.900L3.500 9.700l5.900-.8z",
  compartir: "M12 15V4M8 7.500L12 3.500l4 4M6 11H5v9h14v-9h-1",
  buscar: "M10.500 17a6.500 6.500 0 100-13 6.500 6.500 0 000 13zM15.500 15.500L20 20",
  luna: "M20 14.500A8.300 8.300 0 119.500 4a6.600 6.600 0 0010.500 10.500z",
  sol: "M12 16.500a4.500 4.500 0 100-9 4.500 4.500 0 000 9zM12 2v2.200M12 19.800V22M2 12h2.200M19.800 12H22M4.900 4.900l1.600 1.600M17.500 17.500l1.600 1.600M4.900 19.100l1.600-1.600M17.500 6.500l1.600-1.600",
  bien: "M5 12.500l4.500 4.500L19 7.500",
} as const;

export type NombreIcono = keyof typeof TRAZOS;

export function Icono({ n, t = 22 }: { n: NombreIcono; t?: number }) {
  return (
    <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TRAZOS[n]} />
    </svg>
  );
}

export function Marca() {
  return (
    <span className="marca">
      <svg viewBox="8 6 54 50" aria-hidden="true"><path d="M14 20h11c3 0 3-2 2-4a6 6 0 1 1 11 0c-1 2-1 4 2 4h10v10c0 3 2 3 4 2a6 6 0 1 1 0 11c-2-1-4-1-4 2v9H14V44c0-3 2-3 4-2a6 6 0 1 0 0-11c-2 1-4 1-4-2z" /></svg>
      Piezario
    </span>
  );
}
