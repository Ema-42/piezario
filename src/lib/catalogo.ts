import type { StaticImageData } from "next/image";
import arrecife from "@/arte/arrecife.jpg";
import azulejos from "@/arte/azulejos.jpg";
import ciudad from "@/arte/ciudad.jpg";
import cosmos from "@/arte/cosmos.jpg";
import fiordo from "@/arte/fiordo.jpg";
import frutas from "@/arte/frutas.jpg";
import globos from "@/arte/globos.jpg";
import ladera from "@/arte/ladera.jpg";
import librero from "@/arte/librero.jpg";
import medianoche from "@/arte/medianoche.jpg";
import tucan from "@/arte/tucan.jpg";
import tulipanes from "@/arte/tulipanes.jpg";

export const TEMAS = ["Paisajes", "Ciudades", "Naturaleza", "Patrones"] as const;
export type Tema = (typeof TEMAS)[number];

export type Lamina = { id: string; titulo: string; tema: Tema | "Mis fotos"; ancho: number; alto: number; src: string; foto?: StaticImageData; retirada?: boolean };

const lamina = (id: string, titulo: string, tema: Tema, foto: StaticImageData): Lamina => ({ id, titulo, tema, ancho: foto.width, alto: foto.height, src: foto.src, foto });

/** Para sumar una imagen: ponla en src/arte, impórtala arriba y agrégala aquí. */
export const CATALOGO: Lamina[] = [
  lamina("fiordo", "Fiordo al atardecer", "Paisajes", fiordo),
  lamina("ladera", "Casas de la ladera", "Ciudades", ladera),
  lamina("arrecife", "Vuelta por el arrecife", "Naturaleza", arrecife),
  lamina("librero", "El librero de los gatos", "Patrones", librero),
  lamina("tucan", "Tucán en la selva", "Naturaleza", tucan),
  lamina("globos", "Globos sobre el valle", "Paisajes", globos),
  lamina("frutas", "Fruta partida", "Patrones", frutas),
  lamina("ciudad", "Bahía de noche", "Ciudades", ciudad),
  lamina("medianoche", "Jardín de medianoche", "Naturaleza", medianoche),
  lamina("azulejos", "Muro de azulejos", "Patrones", azulejos),
  lamina("tulipanes", "Campo de tulipanes", "Paisajes", tulipanes),
  lamina("cosmos", "Ruta a Saturno", "Naturaleza", cosmos),
];
