# Piezario

Rompecabezas en línea. Elige una lámina o sube tu foto, decide cuántas piezas (de 6 a 600) y ármala a tu ritmo o contra alguien.

![Portada de Piezario](docs/portada.jpg)

## Qué puedes hacer

- **Armar sin cuenta.** El avance se guarda en tu dispositivo.
- **Competir con un código** de 2 letras y 3 números, que dura un día.
- **Jugar el reto del día:** la misma imagen para todos y un solo intento.
- **Guardar tu historial** con tiempo, calificación, favoritos y lista para después.
- **Elegir el color** de la app y el modo claro u oscuro.

Funciona en computadora, tablet y celular, en vertical y horizontal.

## Instalar y abrir

Necesitas [Node.js](https://nodejs.org) 22 o más reciente.

```bash
git clone https://github.com/Ema-42/piezario.git
cd piezario
npm install
cp .env.example .env.local
```

Luego, en dos terminales:

```bash
npm run base   # base de datos local
npm run dev    # la app, en http://localhost:3000
```

No hace falta instalar una base de datos: `npm run base` trae una de prueba. Para vaciarla, usa `npm run base -- --limpia`.

## Usar Supabase

La base local es solo para desarrollo. Para publicar la app:

1. Crea un proyecto en [Supabase](https://supabase.com) y aplica el archivo de `supabase/migrations/`.
2. En **Authentication → Sign In / Providers → Email**, apaga **Confirm email**.
3. Pon la URL y la clave publicable del proyecto en `.env.local`.

## Controles de la mesa

| Acción | Táctil | Teclado y ratón |
| --- | --- | --- |
| Tomar una pieza | Arrastrar o mantener el dedo | Arrastrar |
| Acercar | Pellizcar o doble toque | Rueda |
| Centrar | Botón de encuadre | `0` |
| Pedir una pista (no al competir) | Botón del foco | `P` |
| Girar la pieza que llevas | | `R` o clic derecho |

## Cómo está organizado

| Carpeta | Contenido |
| --- | --- |
| `src/app` | Páginas y estilos |
| `src/componentes` | Pantallas y piezas de la interfaz |
| `src/lib` | Motor del juego, guardado, cuentas y colores |
| `src/arte` | Láminas del catálogo |
| `supabase/migrations` | Tablas, permisos y reglas |
| `scripts` | Base local y generadores de láminas y países |

Hecho con Next.js, React, TypeScript y Supabase.
