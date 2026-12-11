# Goya en Gremio: diagnóstico, decisión y estado

Fecha: 11 de diciembre de 2026.

## Auditoría del paquete GOYA

Comprobaciones hechas con el paquete original, antes de integrarlo:

- **Dependencias:** `npm ci` instala sin problemas.
- **Compilación:** `npm run build` funciona (TypeScript 7 y Vite 8).
- **Pruebas:** las 54 pruebas de Playwright pasan con Chromium headless.

Estado de la matriz de funciones (`feature-matrix.md`):

| Estado | Familias | Lectura |
|---|---|---|
| Completo | 14 | Verificado aquí con pruebas de navegador |
| Parcial | 32 | Funciona, pero tiene límites documentados |
| Experimental | 4 | Importación BMP/GIF/AVIF y alguna ruta de GPU |
| Planificado | 39 | Sin implementar: PSD/TIFF, texto editable, pinceles avanzados, animación, IA, nube… |

**No verificable desde aquí:**
- Apple Pencil en un iPad real y Safari con hardware real.
- Presión y latencia en tabletas físicas.
- WebGPU con aceleración real.

Chromium con presión simulada no equivale a nada de eso.

## Decisión de arquitectura

Se **reutiliza** el código de GOYA y se integra en Gremio como la app `foto`. No se reescribe. Motivos:

1. **Pruebas:** las 54 pruebas cubren los criterios de aceptación y pasan.
2. **Motores independientes de React:**
   - Documento con teselas de 256 px, historial, selección, transformaciones, pinceles y renderizado WebGL2 con alternativa en Canvas 2D.
   - Están en `src/apps/foto/engine`, sin dependencias de la interfaz.
3. **Riesgo:** reescribirlo costaría semanas y perdería esa cobertura sin una mejora demostrable.

Se refactorizará módulo a módulo cuando una función nueva lo exija; por ejemplo, separar `GoyaEditor.tsx`, que es muy grande, al rediseñar sus paneles.

## Integración hecha

- **Rutas y portada:**
  - `/foto` (alias `/goya`) abre el editor.
  - `/foto?menu=1` abre el menú principal: banner animado morado, 7 plantillas de lienzo y «Mis cuadros».
- **Almacenamiento:**
  - Se conserva el almacén IndexedDB `gremio-paint` y las claves de `localStorage` de GOYA. Los cuadros guardados antes en el mismo origen se siguen abriendo y aparecen solos en «Mis cuadros».
  - Cada guardado se refleja en el registro común con una miniatura, así que aparece en Recientes de la portada.
- **Formatos:** `.goya` y `.gremio` (formato `gremio-paint`, versiones 1–3) se abren sin cambios. Como el formato no cambia, no hace falta migración.
- **Identidad Gremio:**
  - Tema marfil con Inter y el morado de Goya en lo activo.
  - Sigue el tema claro u oscuro de la suite.
  - Estilos aislados bajo `.goya-root`.
- **Español:**
  - Diccionario de unas 520 entradas con patrones para las etiquetas variables, aplicado con un traductor del DOM (`translate.ts`). El código del editor queda intacto.
  - Los nombres por defecto que crea el motor («Capa 2», «Sin título») se traducen con `engine/names.ts`, que no depende de Gremio.
  - En inglés, la interfaz es la original.
- **Sin conexión:**
  - El service worker de Gremio sustituye al de GOYA.
  - Precarga también el JPG de ejemplo y controla la pestaña desde la primera visita (`clientsClaim`).

## Funciones nuevas de la matriz

**OpenRaster (.ora)**, para importar y exportar (Archivo › Exportar OpenRaster, Abrir archivo, Importar en el menú principal):
- Grupos como pilas anidadas.
- Opacidad, visibilidad, bloqueo y modos de fusión.
- La máscara de recorte se guarda como `svg:src-atop`.
- Cada capa se recorta a sus teselas con contenido: un 4K disperso pesa menos de 400 KB.
- Las máscaras de capa se aplican a los píxeles al exportar, porque OpenRaster no tiene máscaras.
- Las capas de ajuste se omiten y se avisa de cuántas.
- Prueba de ida y vuelta: `e2e/goya/openraster.spec.ts`.

## Pruebas

- **Navegador** (`npm run build && npm run test:goya`): 54 pasan. Son las 53 heredadas, adaptadas a `/foto`, más la de OpenRaster.
- **Prueba retirada:** `offline-auth.spec.ts` comprobaba una ruta de inicio de sesión con ChatGPT que no existe en Gremio. Se guarda en `docs/goya/offline-auth.spec.ts.txt`.
- **Unitarias** (`npx vitest run`): 177 pasan, 5 de ellas de la traducción de Goya.

## Pendiente real

- **Verificación en hardware:** iPad con Apple Pencil, Safari real y tabletas Wacom. Ninguna se ha probado.
- **Planificadas de la matriz (39 familias):**
  - PSD/PSB y TIFF.
  - Texto editable (aparece en el menú como «próximamente»).
  - Selección por gama de color.
  - Pinceles con textura y dinámica avanzada.
  - Animación y capas de vídeo.
  - Gestión de color (perfiles ICC, CMYK).
  - Colaboración.
  - Tauri o app de escritorio.
- **Traducción:** algunos mensajes poco frecuentes pueden salir aún en inglés; no se han recorrido una por una todas las pantallas.
- **Licencia:** la imagen de ejemplo `public/goya/alpine-study.jpg` es un recurso de desarrollo. Hay que comprobar su licencia antes de distribuirla comercialmente.
