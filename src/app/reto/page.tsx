import type { Metadata } from "next";
import Reto from "@/componentes/Reto";

export const metadata: Metadata = { title: "Reto de hoy" };

export default function Pagina() {
  return <Reto />;
}
