import type { Metadata, Viewport } from "next";
import { Gabarito } from "next/font/google";
import { GUION_CALMADO } from "@/lib/guion";
import "./globals.css";

const letra = Gabarito({ subsets: ["latin", "latin-ext"], variable: "--f-letra" });

export const metadata: Metadata = {
  title: { default: "Piezario", template: "%s · Piezario" },
  description: "Rompecabezas en línea: arma láminas o tus propias fotos, reta a alguien con un código y guarda tus tiempos.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#9bd45c" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning className={letra.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: GUION_CALMADO }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
