# Atelier

Suite de aplicaciones creativas que funcionan en el navegador. El menú principal (`/`) muestra las apps disponibles y las abre.

## Apps

| App | Ruta | Carpeta |
| --- | --- | --- |
| Vector Studio (editor vectorial) | `/vector-studio` | `src/apps/vector-studio` |

Las demás apps del menú (Mesa, Hojas, Diapositivas, Foto) aparecen como "Próximamente".

## Añadir una app

1. Crea su carpeta en `src/apps/<id>`.
2. Añade su ruta en `src/App.tsx`.
3. Añade su entrada con `path` en `src/suite/apps.ts` y, si tiene tema propio, un bloque `[data-app="<id>"]` en `src/index.css`.

## Desarrollo

```sh
npm install
npm run dev     # http://localhost:8080
npm run build
npm test
```

Stack: Vite, React 19, Tailwind CSS 4, react-router. Todo se guarda en el navegador (IndexedDB / localStorage).
