import { Clapperboard, FileText, Image, LayoutGrid, PenTool, Presentation, Sheet, type LucideIcon } from "lucide-react";

import { tt } from "@/suite/i18n";
import { PALETTES, type Tones } from "./brand/palette";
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
  /** Color principal de la app (su paleta completa está en `tones`). */
  color: string;
  /** Qué se guarda en la app, para «Mis …» y la ruta de la biblioteca. */
  files?: string;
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
    name: "Gaudí",
    kind: tt("Ilustración vectorial"),
    description: tt("Pluma Bézier, formas, texto, capas, buscatrazos, degradados y exportación SVG/PNG."),
    icon: PenTool,
    path: "/vector",
    files: tt("Mis proyectos"),
    color: PALETTES.vector.main,
  },
  {
    id: "folio",
    name: "Pardo",
    kind: tt("Procesador de textos"),
    description: tt("Documentos con estilos, tablas, imágenes e índice; importa y exporta Word."),
    icon: FileText,
    path: "/folio",
    files: tt("Mis documentos"),
    color: PALETTES.folio.main,
  },
  {
    id: "guion",
    name: "Lope",
    kind: tt("Escritura de guion"),
    description: tt("Guiones de cine, teatro y audio con formato profesional, tarjetas, informes y desglose de producción."),
    icon: Clapperboard,
    path: "/guion",
    files: tt("Mis guiones"),
    color: PALETTES.guion.main,
  },
  {
    id: "mesa",
    name: "Mallo",
    kind: tt("Lienzo infinito"),
    description: tt("Reúne en un tablero los archivos de todas las apps de la suite."),
    icon: LayoutGrid,
    color: PALETTES.mesa.main,
  },
  {
    id: "hojas",
    name: "Cajal",
    kind: tt("Hojas de cálculo"),
    description: tt("Tablas, fórmulas y gráficos."),
    icon: Sheet,
    path: "/hojas",
    files: tt("Mis hojas"),
    color: PALETTES.hojas.main,
  },
  {
    id: "diapositivas",
    name: "Clara",
    kind: tt("Presentaciones"),
    description: tt("Presentaciones con diseños y transiciones."),
    icon: Presentation,
    path: "/diapositivas",
    files: tt("Mis presentaciones"),
    color: PALETTES.diapositivas.main,
  },
  {
    id: "foto",
    name: "Goya",
    kind: tt("Pintura digital"),
    description: tt("Pintura e imagen por capas, con presión, máscaras y ajustes."),
    icon: Image,
    path: "/foto",
    files: tt("Mis cuadros"),
    color: PALETTES.foto.main,
  },
];

export const getApp = (id: SuiteAppId) => SUITE_APPS.find((a) => a.id === id)!;
export const tonesOf = (id: SuiteAppId): Tones => PALETTES[id];
/** Nombre de la suite. */
export const SUITE_NAME = "Gremio";
