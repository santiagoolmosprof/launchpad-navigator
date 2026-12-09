import { Clapperboard, FileText, Image, LayoutGrid, PenTool, Presentation, Sheet, type LucideIcon } from "lucide-react";

import { tt } from "@/suite/i18n";
export type SuiteAppId = "vector" | "folio" | "guion" | "mesa" | "hojas" | "diapositivas" | "foto";

export type SuiteApp = {
  id: SuiteAppId;
  name: string;
  /** Qué tipo de programa es, en pocas palabras. */
  kind: string;
  description: string;
  icon: LucideIcon;
  /** Ruta de entrada; ausente si la app aún no existe. */
  path?: string;
  /** Color de marca (CSS) para el icono en el menú principal. */
  color: string;
};

/**
 * Registro central de las apps de la suite. Para añadir una app nueva:
 * 1. Crea su carpeta en src/apps/<id>.
 * 2. Añade sus rutas en src/App.tsx.
 * 3. Añade aquí su entrada con `path` (y su tema en src/index.css si lo necesita).
 */
export const SUITE_APPS: SuiteApp[] = [
  {
    id: "vector",
    name: "Vector",
    kind: tt("Ilustración vectorial"),
    description: tt("Pluma Bézier, formas, texto, capas, buscatrazos, degradados y exportación SVG/PNG."),
    icon: PenTool,
    path: "/vector",
    color: "oklch(0.72 0.17 50)",
  },
  {
    id: "folio",
    name: "Folio",
    kind: tt("Procesador de textos"),
    description: tt("Documentos con estilos, tablas, imágenes e índice; importa y exporta Word."),
    icon: FileText,
    path: "/folio",
    color: "oklch(0.52 0.15 255)",
  },
  {
    id: "guion",
    name: "Guion",
    kind: tt("Escritura de guion"),
    description: tt("Guiones de cine, teatro y audio con formato profesional, tarjetas, informes y desglose de producción."),
    icon: Clapperboard,
    path: "/guion",
    color: "oklch(0.55 0.17 15)",
  },
  {
    id: "mesa",
    name: "Mesa",
    kind: tt("Lienzo infinito"),
    description: tt("Reúne en un tablero los archivos de todas las apps de la suite."),
    icon: LayoutGrid,
    color: "oklch(0.7 0.12 230)",
  },
  {
    id: "hojas",
    name: "Hojas",
    kind: tt("Hojas de cálculo"),
    description: tt("Tablas, fórmulas y gráficos."),
    icon: Sheet,
    color: "oklch(0.68 0.14 145)",
  },
  {
    id: "diapositivas",
    name: "Diapositivas",
    kind: tt("Presentaciones"),
    description: tt("Presentaciones con diseños y transiciones."),
    icon: Presentation,
    color: "oklch(0.68 0.16 20)",
  },
  {
    id: "foto",
    name: "Foto",
    kind: tt("Edición de imagen"),
    description: tt("Retoque de fotos por capas, ajustes y filtros."),
    icon: Image,
    color: "oklch(0.65 0.16 300)",
  },
];

export const getApp = (id: SuiteAppId) => SUITE_APPS.find((a) => a.id === id)!;
