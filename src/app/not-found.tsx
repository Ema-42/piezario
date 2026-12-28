import Link from "next/link";

export default function NoEncontrada() {
  return (
    <main className="aviso">
      <h1>Aquí falta una pieza</h1>
      <p>Esta página no existe o cambió de lugar.</p>
      <Link className="boton" href="/">Ir al catálogo</Link>
    </main>
  );
}
