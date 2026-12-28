import type { Metadata } from "next";
import Perfil from "@/componentes/Perfil";

export const metadata: Metadata = { title: "Perfil" };

export default function Pagina() {
  return <Perfil />;
}
