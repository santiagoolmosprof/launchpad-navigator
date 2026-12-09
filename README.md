# Gremio

Suite de aplicaciones creativas que funcionan en el navegador (antes llamada Atelier). La portada (`/`) muestra los archivos recientes y las apps disponibles y las abre.

Cada app tiene nombre propio; internamente se siguen usando los identificadores antiguos (rutas, carpetas y claves de almacenamiento), así que los datos guardados no se pierden.

## Apps

| App | Ruta | Carpeta |
| --- | --- | --- |
| Gaudí (ilustración vectorial) | `/vector` | `src/apps/vector` |
| Pardo (procesador de textos) | `/folio` | `src/apps/folio` |
| Lope (escritura de guion) | `/guion` | `src/apps/guion` |

Las demás apps (Mallo, Cajal, Clara, Goya) aparecen como «Pronto» o «Próximamente».

## Identidad visual

El sistema visual está en `src/suite/brand`:

- `palette.ts`: paleta de cada app en cinco tonos (oscuro, principal, medio, claro y selección), más el marfil y la tinta comunes.
- `Pattern.tsx`: retícula Bauhaus de módulos con cuartos de círculo, semicírculos y círculos. La misma geometría da el banner multicolor de la portada y los banners monocromos de cada biblioteca.
- `AppGlyph.tsx`: iconos de las apps, logotipo en minúsculas con punto («gremio.», «lope.») y símbolo de la suite.
- `TemplateArt.tsx`: miniaturas geométricas de las plantillas.
- `gremio.css`: cabecera, portada, tarjetas de archivo y bibliotecas. Los colores salen de las variables `--tone-*` de cada app.

Los editores son sobrios: el color de la app solo aparece en botones activos, selecciones y acciones principales. Todos tienen modo claro y oscuro.

## Estructura común

Todas las apps usan los componentes de `src/suite/shell`, para que se vean y se usen igual:

- `AppFrame`: marco de la app (tema y color de marca).
- `AppHeader`: logotipo «gremio.» (vuelve a la portada), icono de la app (abre la biblioteca), nombre y título del archivo, estado de guardado, menús (Archivo, Edición…), selector de modos y acciones a la derecha.
- `Toolbar`, `ToolGroup`, `ToolButton`: barra de herramientas propia de cada app.
- `SidePanel`: paneles laterales.
- `StatusBar`, `ZoomControl`: barra de estado.
- `Library`: página «Mis archivos» con plantillas, búsqueda, renombrar, duplicar y eliminar.

Los menús se describen con los tipos de `src/suite/shell/menu.ts`. Los estilos están en `src/suite/shell/shell.css` y solo usan variables del tema de cada app.

## Archivos y compatibilidad entre apps

- **Formato `.atelier`** (`src/suite/storage/atelier.ts`): contenedor JSON común con `kind` (folio, guion, vector), `id`, fechas, título y el contenido propio de la app. Es el formato nativo sin pérdidas; cada app sigue exportando sus formatos estándar (DOCX, Fountain, FDX, SVG, PDF).
- **Almacén común** (`src/suite/storage/registry.ts`): todos los documentos viven en IndexedDB. `docStore(kind)` guarda el contenido en `atelier:<kind>:<id>` y una entrada en el registro `atelier:registry`, que alimenta los recientes y la búsqueda del menú principal. Folio y Guion migran solos sus datos antiguos (sin borrarlos).
- **Bandeja entre apps**: `putInbox(file)` + navegar a `/<kind>?inbox` entrega un archivo a otra app (abrir un `.gremio` desde la portada, «Enviar a Pardo»). `/<kind>?doc=<id>` abre un documento concreto.
- **Portapapeles** (`src/suite/clipboard.ts`): al copiar se escriben texto, HTML con formato y los datos de la suite (`application/x-atelier+json`, también incrustados en el HTML). Copiar escenas en Guion y pegarlas en Folio, Word o Google Docs conserva el formato de guion; copiarlas de Folio y pegarlas en Guion recupera los elementos.
- **Guion ↔ Folio** (`src/suite/bridges/script-html.ts`): los elementos de guion son párrafos con `data-script`; Folio los maqueta y los exporta a DOCX con el formato estándar.

- **Buscar y reemplazar** (`src/suite/shell/FindReplace.tsx`): común a las apps de texto, con mayúsculas, palabra completa y ámbitos propios de cada app (en Guion: por elemento o por personaje).

### Folio

- **Vista de páginas** (`lib/pagination.ts`): mide cada bloque y separa las páginas con huecos exactos, así que lo que se ve es lo que se imprime. Los títulos pasan de página con el texto que les sigue.
- **Encabezado y pie** con campos `{página}`, `{páginas}`, `{título}` y `{fecha}`; «|» separa izquierda | centro | derecha. Primera página diferente para portadas.
- **Salto de página** (Ctrl+Intro), **índice automático** con números de página y **notas al pie** (Ctrl+Alt+F; doble clic para editar).
- **Estilos con nombre** (`lib/styles.ts`): Normal, Título, Subtítulo, Título 1-3, Cita, Leyenda y Código, redefinibles por documento.
- **Formatos**: PDF directo con texto real (`lib/pdf.ts`), Word, OpenDocument y Markdown en los dos sentidos (`lib/formats.ts`), texto y HTML. Todo lo que se importa se sanea.

### Guion

- Papel carta o A4, formato de cine, comedia multicámara (diálogo a doble espacio), teatro y audio.
- Plantillas de televisión: serie de una hora (teaser y cuatro actos) y comedia multicámara.
- Diálogo simultáneo (Ctrl+Mayús+D) en el editor, el PDF, Fountain (`^`) y Final Draft (`<DualDialogue>`).
- Revisiones con color, páginas bloqueadas (A/B) y PDF con las páginas revisadas en color.

Para que una app nueva sea compatible: guarda con `docStore`, recoge `takeDocParam()` y `takeInbox()` al arrancar, y abre y exporta `.atelier`.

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

Stack: Vite, React 19, Tailwind CSS 4, react-router. Todo se guarda en el navegador (IndexedDB, almacén común de la suite).
