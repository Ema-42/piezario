import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Duelo from "@/componentes/Duelo";

export const metadata: Metadata = { title: "Competencia" };

export default async function Pagina({ params }: PageProps<"/duelo/[id]">) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  return <Duelo key={id} id={Number(id)} />;
}
