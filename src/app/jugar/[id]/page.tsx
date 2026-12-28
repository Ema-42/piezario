import type { Metadata } from "next";
import Libre from "@/componentes/Libre";
import { CATALOGO } from "@/lib/catalogo";

export async function generateMetadata({ params }: PageProps<"/jugar/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: CATALOGO.find((l) => l.id === id)?.titulo ?? "Mi foto" };
}

export default async function Jugar({ params, searchParams }: PageProps<"/jugar/[id]">) {
  const { id } = await params;
  const { piezas, giro } = await searchParams;
  return <Libre key={`${id}-${piezas}-${giro}`} id={id} piezas={Number(piezas) || 48} giro={giro === "1"} />;
}
