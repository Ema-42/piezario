import type { Metadata } from "next";
import Competir from "@/componentes/Competir";

export const metadata: Metadata = { title: "Competir" };

export default async function Pagina({ searchParams }: PageProps<"/competir">) {
  const { codigo } = await searchParams;
  return <Competir codigo={typeof codigo === "string" ? codigo : ""} />;
}
