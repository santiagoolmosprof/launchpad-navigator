# Auditoría funcional de GOYA

Las referencias de flujo son Krita, Photoshop y Procreate. La [matriz completa](feature-matrix.md) conserva las dependencias, limitaciones y casos de aceptación por requisito.

| Área | Cobertura actual | Brecha frente a los flujos de referencia |
|---|---|---|
| Documentos y archivos | Creación, varias pestañas, PNG/JPEG, recuperación local y archivo editable propio. Chromium comprueba documentos transparentes de 4096 × 4096 y recuperación sin conexión. | PSD/PSB, OpenRaster y preservación de metadatos de terceros. Falta validar recuperación tras cierre abrupto, acceso al almacenamiento y límites por navegador. |
| Pintura | Pincel, lápiz, borrador, presión, opacidad, tamaño, once pinceles, flujo y suavizado ajustables, búsqueda, favoritos, lienzo de prueba y simetría vertical, horizontal y de cuadrantes. | Editor de puntas y curvas de presión, mezcla húmeda, smudge, colecciones y compatibilidad ABR. Presión verificada con eventos de lápiz sintéticos. |
| Capas | Capas ráster, máscaras, recorte por alfa, 17 modos de fusión, historial, bloqueo alfa y copia aplanada de capas visibles. Grupos anidados con composición aislada, máscara, opacidad y visibilidad. | Vínculos, selección múltiple, modo de grupo Pass Through, capas vectoriales, texto y objetos inteligentes. |
| Selecciones y relleno | Marco rectangular y elíptico, lazo, varita con tolerancia, bote contiguo, modos de suma, resta e intersección, inversión de cobertura, recuperación de la selección anterior y calado de 1–64 px y degradados lineales o radiales que respetan la selección. | Selección no contigua por color, refinamiento avanzado de bordes. |
| Ajustes y filtros | Inversión, escala de grises, brillo, contraste, saturación, exposición, umbral, posterización y desenfoque gaussiano. Capas no destructivas de brillo, contraste, saturación, exposición, niveles, curvas por canal, inversión, grises, umbral y posterización, con máscara, opacidad, recorte por alfa y comparación en directo. | Equilibrio de color, histogramas independientes por documento y filtros editables de desenfoque y enfoque. |
| Vista y transformación | Zoom, desplazamiento, rotación y espejo de vista. Traslación de capa por arrastre y transformación afín con pivote editable y tiradores en el lienzo, con previsualización para una capa completa o sus píxeles seleccionados. Perspectiva de cuatro esquinas, deformación por malla, recorte rectangular y recorte en perspectiva con tamaño de salida configurable. Los tests comparan la exportación antes y después de navegar. | Deformación por puntos de anclaje. |
| Color y salida | Selector HSV y hexadecimal, muestras, cuentagotas, PNG transparente, JPEG sobre blanco y copia aplanada. | ICC, CMYK, pruebas de color, 16/32 bits, LUT, exportación por capas y perfiles. |
| Espacio de trabajo | Barra de herramientas, opciones contextuales, paneles de color, pinceles, capas, historial y navegador. Tema oscuro/claro y modo Zen. | Paneles flotantes, espacios guardados, atajos configurables y validación física en iPad. |
| Producción | PWA y motor independiente de React. Pruebas en Chromium con WebGL2 y fallback Canvas 2D. | Animación, RAW y retoque fotográfico, automatización, plug-ins y pintado 3D. |

## Orden de implementación

1. Refinamiento de bordes.
2. Deformación por puntos de anclaje.
3. Editor de pinceles, estabilización y mezcla. Validar presión, inclinación, gestos y latencia con tabletas reales.
4. Histograma independiente. Añadir texto editable y perfiles de color.
5. PSD y OpenRaster con pruebas de ida y vuelta y avisos explícitos para elementos incompatibles. Animación y módulos fotográficos conservan sus fases propias.

## Límites de las funciones nuevas

Los comandos ráster de Filter editan píxeles de forma reversible mediante el historial. Las capas de ajuste mantienen los píxeles de origen y operan sobre la composición inferior del mismo grupo. El desenfoque usa Canvas 2D y toma muestras de los bloques vecinos. El relleno sólido admite regiones de hasta 16 777 216 píxeles por operación. La simetría usa los ejes centrales del documento y su estado es de sesión. La copia aplanada preserva la transparencia visible y deja abierto el documento original.

La varita limita la región contigua a 8 388 608 píxeles. La transformación afín admite hasta 384 bloques de salida y un pivote editable. El pivote predeterminado es el centro de la selección o el centro del documento. Al transformar píxeles seleccionados, la máscara de la capa conserva su posición. Los archivos con bloqueo alfa requieren una versión de Gremio que reconozca ese campo opcional.


## Rendimiento del trazo

En la comparación de rendimiento del prototipo con caché de puntas en Chromium, el mismo trazo sintético de 360 muestras de presión sobre un documento de 4096 × 4096 pasó de 417 asignaciones de lienzo a 26–27. La mediana del tiempo de procesamiento en tres ejecuciones pasó de 178,5 a 65,7 ms para el trazo completo. La medición excluye la entrada física y el tiempo hasta que se ilumina la pantalla.

Las puntas se reutilizan por pincel y color. El viewport consume las muestras de movimiento en el siguiente fotograma y solo notifica la interfaz general al confirmar el trazo. WebGL actualiza las texturas que cambiaron y reutiliza las demás aunque se hayan desalojado de la caché CPU. El panel de diagnóstico muestra el intervalo entre la entrada registrada y el envío al renderizador. Queda por medir con Apple Pencil y Safari en un iPad físico.


El formato nativo v2 conserva la jerarquía, los grupos y las capas de ajuste. Gremio sigue abriendo los documentos v1. El motor admite hasta 12 niveles de anidación. Los ajustes calculan sus valores por bloque en CPU, incluida la máscara, y conservan el alfa de la composición. El desenfoque gaussiano sigue disponible como operación ráster.


La pluma redonda sólida construye una silueta continua de radio variable entre muestras. La trayectoria usa interpolación cúbica causal en los cambios de dirección. El aerosol alterna ocho patrones de partículas más densos y los deposita a menor separación. Curvas guarda hasta 16 puntos, permite elegir RGB o un canal individual y muestra un histograma de la composición inferior del grupo a resolución de muestra.
Los tiradores permiten trasladar, escalar, girar y cambiar el pivote. La previsualización ráster se actualiza al soltar. El calado calcula la cobertura alfa a través de los límites de bloque y se puede deshacer.

La perspectiva usa una homografía de cuatro puntos y limita el cuadrilátero a formas convexas. La inversión conserva la cobertura parcial de los bordes sin materializar todos los bloques del documento.

## Guías de perspectiva

Hay guías rectas de uno, dos y tres puntos, además de un modo personalizado con hasta 12 puntos independientes. Ojo de pez proyecta rectas del espacio 3D con un modelo equidistante. A 180° se ven cinco puntos de fuga. El centro, el radio, el giro y el campo de visión son ajustables. Las guías rectas tienen horizonte, densidad y opacidad configurables. La asistencia puede seguir direcciones rectas o curvas. Los archivos nativos v3 guardan la guía y los PNG y JPEG exportados contienen únicamente la composición.

El recorte en perspectiva remuestrea por separado cada capa y máscara, mantiene la jerarquía y permite deshacer el cambio de tamaño. Los degradados se aplican como una operación de historial, con blanco y negro interpretados como cobertura cuando se edita una máscara.

La malla ofrece 2 × 2, 3 × 3 o 4 × 4 celdas y admite nodos interiores y de contorno. Cada celda usa un mapeo bilineal inverso. La densidad nueva parte de la forma actual. La vista previa se calcula al soltar y permite cancelar antes de modificar los píxeles.

Licuar utiliza un campo de desplazamiento disperso y pinceles de empuje, contracción, expansión, giro y restauración. El borrador de deformación admite deshacer pinceladas y restablecer. La vista previa se actualiza al soltar. Incluye congelación y descongelación con cobertura gradual, previsualización de la protección y suavizado del campo. Permite superponer una imagen de referencia local con opacidad y visibilidad ajustables. Se descarta al cerrar Licuar y se excluye de la exportación. Sigue pendiente el ajuste de densidad.
