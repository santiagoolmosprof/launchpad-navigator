# Prompt inicial para Claude Code

Quiero que construyas **GOYA**, mi aplicación profesional de pintura digital y edición ráster para **Gremio**. El ZIP de GOYA contiene la implementación previa, que se desarrolló con el nombre Gremio Paint. Estúdiala completa y úsala como referencia para entender los flujos, ejemplos y resultados esperados. Puedes aprovechar el código, refactorizarlo o generar una nueva implementación desde cero si la auditoría demuestra que esa ruta produce una base mejor. La decisión debe estar respaldada por pruebas y por un prototipo de los puntos de mayor riesgo. Puedes sustituir módulos por separado. Conserva una copia funcional hasta que su reemplazo cumpla los criterios de aceptación.

## Primer trabajo en el repositorio

1. Lee `CLAUDE.md`, `docs/traspaso-goya.md`, `docs/feature-matrix.md` y `docs/auditoria-funcional.md`. Recorre el código, los archivos nativos y las pruebas. Instala las dependencias, compila, ejecuta la suite y abre el editor para comprobar los flujos esenciales.
2. Audita cada capacidad de la matriz. Distingue lo comprobado, parcial, experimental, pendiente y no verificable en este entorno. Evalúa exactitud de píxel, experiencia táctil, latencia, memoria, compatibilidad de archivo y mantenibilidad. Confronta cada afirmación con código y evidencia reproducible.
3. Recomienda reutilizar, reemplazar por módulos o reconstruir, con razones y un plan de migración. Tras registrar el diagnóstico, empieza a implementar. Completa incrementos verificables y mantenlos integrados. Para cada módulo reconstruido, incorpora los casos de aceptación existentes y compara su comportamiento con la base.
4. Si necesitas integrar un servicio o repositorio de Gremio que no está disponible, trabaja con una interfaz de integración y fixtures locales. Pídeme solo los contratos, tokens visuales o accesos concretos que desbloqueen la integración real. La interfaz autónoma debe continuar funcionando sin el Hub.

## Producto y experiencia

GOYA debe servir a ilustradores, concept artists, diseñadores, fotógrafos, artistas de texturas, cómic y animación 2D. Usa la identidad de Gremio, con un escritorio profesional compacto y un espacio de trabajo pensado para iPad. Usa Photoshop, Procreate, Krita, Clip Studio Paint y Affinity como referencias funcionales. Diseña los controles y la iconografía con la identidad propia de GOYA.

En iPad, prioriza lienzo, acceso rápido a pinceles/capas/color, controles laterales alcanzables, navegación táctil, Pencil con presión e inclinación cuando la plataforma las exponga y pistas claras al editar guías y transformaciones. Conserva los modos de color Disc, Classic, Harmony, Value y Palettes, las paletas con colores fijados y las guías de perspectiva con ojo de pez ajustable. Mide los trazos con eventos grabados y posteriormente con Pencil físico. Comprueba los trazos anchos y rápidos, baja presión, textura, giros, zoom fraccional, bordes y costuras de teselas.

## Arquitectura

Mantén motores de documento/capas, render/composición, pincel, selección, transformación, ajustes/filtros, color, historial, archivos, input y workspace con límites claros. Conserva edición ráster real por teselas e independencia de React. Aprovecha WebGL2/WebGPU, OffscreenCanvas, Web Workers y WASM cuando las mediciones lo justifiquen, con fallback y pruebas de paridad. Separa almacenamiento local, cachés y adaptadores del Hub. IndexedDB y OPFS deben migrarse con cuidado. Prepara la ruta a PWA y Tauri sin bloquear la aplicación web. Evita depender de red para pintar, editar, guardar o recuperar.

## Funciones que deben quedar cerradas

La matriz del ZIP conserva la lista por requisito, dependencias, riesgos y aceptación. Úsala como lista de trabajo, incluyendo estas familias:

- Pinceles avanzados y Brush Studio, mezcla húmeda, smudge, presión, estabilización, presets, importación de puntas y bibliotecas. Capas profesionales, máscaras, clipping, grupos, objetos inteligentes, ajustes y modos de fusión comprobados.
- Selección por color y luminosidad, Quick Mask, refinamiento de borde, transformación, recorte, mallas, deformación por anclajes, herramientas de trazado y asistencia de dibujo. Reglas, perspectiva y simetría editables.
- Edición fotográfica, retoque, filtros, efectos de capa, Licuar, curvas, niveles, histogramas, LUT, perfiles ICC y workflows de color administrados de alta profundidad. Valida cálculos, conversiones y metadatos con fixtures.
- Texto y vectores editables, artboards, reglas y guías, referencia y bibliotecas de activos. Importación y exportación con compatibilidad documentada, empezando por PSD y OpenRaster. Evalúa PSB, RAW, TIFF, EXR y demás formatos por módulo.
- Animación y exportación, desarrollo RAW, fotografía computacional, 3D, automatización, acciones, extensiones y herramientas opcionales de IA con procesamiento local cuando sea viable.
- Producción. Historial recuperable, autosave, seguridad de dependencias, accesibilidad, pruebas de hardware, offline, rendimiento y empaquetado. Integra registro del Hub, tokens, temas, archivos recientes, acuerdos de activos y preferencias reales de Gremio.

## Condiciones de aceptación

La aplicación debe crear un documento transparente 4096 × 4096 en hardware compatible, pintar y borrar píxeles, reflejar la presión, permitir capas y reordenamiento, respetar selección, máscara y clipping, componer correctamente y transformar sin corromper píxeles. La navegación deja la obra intacta. Debe deshacer/rehacer, guardar un archivo con capas, reabrirlo sin perder propiedades admitidas, exportar PNG transparente y funcionar offline una vez inicializada. Para cada mejora de formato, añade archivos de prueba y round trips y comunica pérdidas o conversiones de forma explícita.

Asegura que las funciones visibles ejecuten operaciones reales. Preserva documentos antiguos `.gremio` y los actuales `.goya`; introduce migraciones verificadas si reconstruyes. Mantén pruebas de píxel y de interacción, perfiles de rendimiento reproducibles y estado de plataforma. No des por hecho que la simulación de Chromium equivale a Pencil o Safari en hardware físico. No publiques código ni compartas archivos privados sin autorización. Mantén el motor usable sin IA, telemetría ni cuentas de terceros.

Empieza por la auditoría y una primera entrega implementada y probada. Devuélveme el diagnóstico, la decisión de arquitectura, los resultados y el estado real de lo que queda.
