# MeowCV Web

Aplicacion web que replica MeowCV: usa la camara local y MediaPipe Face Landmarker para asociar expresiones faciales con memes de gatos.

## Arquitectura

- `client/`: React + TypeScript + Vite. Ejecuta la deteccion en el navegador; no transmite imagenes ni landmarks.
- `src/functions/meme.ts`: Azure Function HTTP publica bajo `GET /api/meme/config`.
- `src/shared/logic/meme/getMemeConfig.ts`: entrega los umbrales y catalogo de reacciones para el cliente.

## Endpoints

- `GET /api/meme/config`: configuracion de deteccion y reacciones.

## Variables de entorno

- `ENV`: entorno de ejecucion de Azure Functions.
