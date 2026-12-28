// Genera la lista de países (nombre, prefijo) y copia sus banderas. Uso: node scripts/paises.mjs
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { getCountries, getCountryCallingCode } from "libphonenumber-js/min";
const nombres = new Intl.DisplayNames(["es-MX"], { type: "region" });
mkdirSync("public/banderas", { recursive: true });
const lista = getCountries().filter((c) => /^[A-Z]{2}$/.test(c) && existsSync(`node_modules/country-flag-icons/3x2/${c}.svg`))
  .map((c) => [c, nombres.of(c), "+" + getCountryCallingCode(c)]).filter(([c, n]) => n && n !== c).sort((a, b) => a[1].localeCompare(b[1], "es"));
for (const [c] of lista) copyFileSync(`node_modules/country-flag-icons/3x2/${c}.svg`, `public/banderas/${c}.svg`);
writeFileSync("src/lib/paises.ts", `// Generado por scripts/paises.mjs\nexport type Pais = readonly [codigo: string, nombre: string, prefijo: string];\nexport const PAISES: Pais[] = ${JSON.stringify(lista).replaceAll("],[", "],\n  [").replace("[[", "[\n  [").replace("]]", "],\n]")};\n`);
console.log(lista.length, "países");
