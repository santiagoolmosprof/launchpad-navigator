# Atelier

Suite de aplicaciones creativas que funcionan en el navegador. El menú principal (`/`) muestra las apps disponibles y las abre.

## Apps

| App | Ruta | Carpeta |
| --- | --- | --- |
| Vector (editor vectorial) | `/vector` | `src/apps/vector` |
| Folio (procesador de textos) | `/folio` | `src/apps/folio` |
| Guion (escritura de guion) | `/guion` | `src/apps/guion` |

Las demás apps del menú (Mesa, Hojas, Diapositivas, Foto) aparecen como "Próximamente".

## Estructura común

Todas las apps usan los componentes de `src/suite/shell`, para que se vean y se usen igual:

- `AppFrame`: marco de la app (tema y color de marca).
- `AppHeader`: botón del menú de Atelier, icono de la app, nombre y título del archivo, estado de guardado, menús (Archivo, Edición…), selector de modos y acciones a la derecha.
- `Toolbar`, `ToolGroup`, `ToolButton`: barra de herramientas propia de cada app.
- `SidePanel`: paneles laterales.
- `StatusBar`, `ZoomControl`: barra de estado.
- `Library`: página «Mis archivos» con plantillas, búsqueda, renombrar, duplicar y eliminar.

Los menús se describen con los tipos de `src/suite/shell/menu.ts`. Los estilos están en `src/suite/shell/shell.css` y solo usan variables del tema de cada app.

## Añadir una app

1. Crea su carpeta en `src/apps/<id>` y monta su interfaz con los componentes de `src/suite/shell`.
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
