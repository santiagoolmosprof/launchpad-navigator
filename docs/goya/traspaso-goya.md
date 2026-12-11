# GOYA · Traspaso para desarrollo

GOYA es la evolución de Gremio Paint para Gremio. Este paquete es un punto de partida ejecutable con el código fuente del editor, la configuración, un ejemplo incluido, pruebas y documentación. La [matriz de requisitos](feature-matrix.md) recoge los pendientes de la especificación original. El [prompt](../PROMPT-CLAUDE-CODE.md) está listo para pegar en Claude Code.

## Cómo abrirlo

Descomprime el ZIP, abre la carpeta GOYA como proyecto de Claude Code e instala Node.js 22.12 o posterior. El paquete se comprobó con Node.js 24.

```sh
npm ci
npm run dev
npm run build
npx playwright install chromium
npm test
```

Vite muestra la URL local al arrancar. Para probar producción, ejecuta `npm run preview -- --port 3000`. La prueba offline requiere localhost o HTTPS. La suite administra servidores locales en los puertos 3000 y 3001. Cierra cualquier servidor ajeno a la suite que use esos puertos antes de ejecutarla. Si Chromium ya está instalado, puedes usar `GREMIO_CHROMIUM=/ruta/a/chromium npm test`. El archivo de bloqueo contiene las versiones exactas de dependencias.

## Mapa del código

| Entrada | Qué hace y dónde mirar al cambiarla |
|---|---|
| `src/main.tsx` y `src/workspace.ts` | Menús, documentos activos, comandos, atajos, diálogo de exportación, estado Zustand y variantes de tablet/escritorio. Es el punto con mayor acoplamiento de interfaz y un candidato a extracción de comandos. |
| `src/Viewport.tsx` y `src/engine/renderer.ts` | Eventos de entrada, paneo y gestos, cámara, programación de fotogramas, presentación WebGL2 y fallback Canvas 2D. La cámara transforma la vista en coordenadas del documento. Los cambios de cámara quedan fuera del historial de píxeles. |
| `src/engine/document.ts` | Modelo de documento, teselas de 256 px, capas y grupos, máscaras, composición en Canvas 2D, historial y límites. Las claves de tesela se reutilizan en los otros motores. |
| `src/engine/brush.ts`, `src/BrushPad.tsx` | Conversión de presión, interpolación y colocación de puntas, caché de muestras, simetría, borrado y lienzo de prueba. Un trazo agrupa los cambios de teselas en una entrada de historial. |
| `src/engine/selection.ts`, `refine-selection.ts`, `gradient.ts` | Selecciones geométricas o alfa, modos de combinación, calado, herramientas contiguas y degradados. Las operaciones que cambian píxeles usan la selección activa y la máscara cuando corresponde. |
| `src/engine/resample.ts`, `transform.ts`, `perspective*.ts`, `mesh.ts`, `liquify.ts` | Remuestreo, transformaciones, recorte, deformación por malla y Licuar. Las superposiciones React controlan las previsualizaciones y confirman cambios en una operación. |
| `src/engine/perspective-guide.ts`, `src/PerspectiveGuide.tsx` | Guías y asistencia en coordenadas del documento. Guías rectas y curvas, ojo de pez expansible, rejillas y reglas. Se guardan con el documento y se excluyen de la composición. |
| `src/engine/adjustments.ts`, `point-adjustments.ts`, `curves.ts` | Filtros ráster y capas de ajuste que procesan la composición inferior. Curvas, niveles y vistas previas. |
| `src/Panels.tsx`, `src/ColourDisc.tsx`, `src/ColourViews.tsx`, `src/palette*.ts` | Paneles, selector de color y paletas. La imagen para extraer colores se decodifica de forma local. |
| `src/engine/files.ts`, `vite.config.ts`, `public/manifest.webmanifest` | Importación, serialización, exportación, autosave IndexedDB, caché offline generada y metadatos PWA. |
| `tests/*.spec.ts` | Pruebas mediante navegador e importaciones del motor. Incluyen comparaciones de píxeles, transparencia, formatos y gestos. |

## Formato y migración de marca

GOYA escribe `.goya` con identificador JSON `goya`. El lector acepta `.gremio` con el identificador original `gremio-paint`. Ambos usan el mismo esquema versionado, con PNG de teselas. V1 cubre ráster básico, v2 jerarquía y capas de ajuste, y v3 admite guías. El lector valida las versiones, los campos y las restricciones para comunicar incompatibilidades. No renombres únicamente el archivo al migrar un proveedor externo.

Las claves heredadas de IndexedDB, localStorage y caché del service worker se conservan para respetar los datos del mismo origen. Una instalación en otro dominio o localhost tiene almacenamiento separado. Descarga los documentos existentes como archivo nativo e impórtalos en la nueva instalación. El ZIP no contiene los documentos guardados en el navegador, configuraciones de publicación ni secretos.

## Integración con Gremio

El repositorio del Hub, los tokens oficiales y sus contratos de integración no estaban disponibles en el workspace. El editor compila como aplicación autónoma. Antes de enlazarlo con la suite, confirma el identificador y la ruta de GOYA, tokens visuales, contrato de navegación, preferencias, formato de entrega de activos y ciclo de vida de los documentos. Usa adaptadores para acoplar esos contratos a la entrada y el almacenamiento. Prueba el flujo autónomo y el del host por separado, especialmente alcance del worker, rutas de assets y origen de almacenamiento.

## Qué aprovechar y qué revisar

- Usa las pruebas como contrato, incluso al reconstruir. El motor de teselas, historial, máscaras, guías, renderizado y serialización dan un punto verificable de comparación.
- Evalúa separar el modelo grande de documento, los menús de `main.tsx` y el renderizado Canvas 2D de la capa de plataforma. Mide antes de mover composición y codificación a WebGPU o workers.
- El motor usa RGBA8 y APIs Canvas. Mantiene teselas dispersas, pero la exportación a imagen se aplanará en un lienzo completo. Más capas, imágenes densas de gran tamaño, importadores y alta profundidad requieren perfiles de memoria, límites explícitos y pruebas.
- No se ha comprobado Pencil físico, Safari ni la instalación real del Hub. El test de presión y los gestos táctiles de Chromium son reproducibles y cubren sólo el navegador simulado.
- El ejemplo `public/alpine-study.jpg` se incluye como recurso de desarrollo. Revisa la procedencia y las licencias de recursos y dependencias antes de redistribuir GOYA comercialmente.

## Trabajo pendiente

El cambio de nombre incluye zoom a la selección y exportación WebP cuando el navegador ofrece un codificador compatible. Queda por cerrar la matriz profesional. Entre los bloques grandes están Brush Studio y simulación húmeda, máscaras y selecciones avanzadas, capas de texto/vectoriales y objetos inteligentes, color administrado y alta profundidad, PSD/PSB, RAW, filtros y estilos adicionales, animación, automatización/extensiones, pintura 3D y validación de Gremio. Las pruebas actuales cubren la base implementada y no acreditan equivalencia profesional con otros editores.

Para continuar, empieza por una auditoría de la matriz con evidencia en ejecución. Decide entre reutilización, refactor por módulos o reconstrucción después de un prototipo que mida latencia, memoria, compatibilidad del formato y paridad visual. Mantén el producto operativo durante esa transición.
