# Piezario

Rompecabezas en línea. Elige una lámina o sube tu foto, decide cuántas piezas (de 6 a 1000) y ármala a tu ritmo o contra alguien.

**Juega en línea: [piezario.vercel.app](https://piezario.vercel.app)**

[![Portada de Piezario](docs/portada.jpg)](https://piezario.vercel.app)

## Qué puedes hacer

- **Armar sin cuenta.** El avance se guarda en tu dispositivo.
- **Competir con un código** de 2 letras y 3 números, que dura un día.
- **Jugar el reto del día:** la misma imagen para todos y un solo intento.
- **Guardar tu historial** con tiempo, calificación, favoritos y lista para después.
- **Elegir el color** de la app y el modo claro u oscuro.

Funciona en computadora, tablet y celular, en vertical y horizontal.

## Capturas

| Elegir piezas | Armar |
| --- | --- |
| <img src="docs/capturas/configurar.jpg" alt="Ventana para elegir cuántas piezas"> | <img src="docs/capturas/mesa.jpg" alt="Mesa con un rompecabezas de 48 piezas a medio armar"> |
| **Retar con un código** | **Duelo en vivo** |
| <img src="docs/capturas/sala.jpg" alt="Sala de espera con el código de cinco caracteres"> | <img src="docs/capturas/duelo.jpg" alt="Duelo con el avance del rival arriba"> |
| **Resultado** | **Perfil** |
| <img src="docs/capturas/ganador.jpg" alt="Pantalla de victoria con los tiempos"> | <img src="docs/capturas/perfil.jpg" alt="Historial con tiempos y calificaciones"> |
| **Reto del día** | **Modo oscuro y colores** |
| <img src="docs/capturas/reto.jpg" alt="Reto del día"> | <img src="docs/capturas/oscuro.jpg" alt="Portada en modo oscuro con el selector de color"> |

En el celular, vertical y horizontal:

<p>
  <img src="docs/capturas/celular-inicio.jpg" alt="Portada en el celular" width="190">
  <img src="docs/capturas/celular-mesa.jpg" alt="Mesa en el celular" width="190">
  <img src="docs/capturas/celular-competir.jpg" alt="Competir en el celular" width="190">
  <img src="docs/capturas/celular-oscuro.jpg" alt="Modo oscuro en el celular" width="190">
</p>

<img src="docs/capturas/duelo-celular.jpg" alt="Duelo en el celular en horizontal" width="600">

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
2. Publica la función de registro: `npx supabase functions deploy registrar --project-ref TU_PROYECTO`. Crea las cuentas sin pedir que se confirme el correo.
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
