import type { NextConfig } from "next";

const baseLocal = process.env.NEXT_PUBLIC_SUPABASE_URL === "local";

const nextConfig: NextConfig = {
  // El indicador de desarrollo tapaba los controles de la mesa.
  devIndicators: false,
  // Para probar en el celular o la tablet desde la misma red.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  rewrites: async () => (baseLocal ? [{ source: "/base/:ruta*", destination: "http://127.0.0.1:54321/:ruta*" }] : []),
};

export default nextConfig;
