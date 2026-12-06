import type { BrushTexture } from "./store";
import type { Texture } from "./types";

/** Pinceles con textura: nombre y efecto según el grosor del pincel. */
export const BRUSH_TEXTURES: { id: BrushTexture; label: string; tip: string }[] = [
  { id: "none", label: "Liso", tip: "Sin textura" },
  { id: "pencil", label: "Lápiz", tip: "Grafito: grano fino y bordes casi limpios" },
  { id: "chalk", label: "Tiza", tip: "Tiza sobre papel: mucho grano y bordes rotos" },
  { id: "charcoal", label: "Carboncillo", tip: "Carboncillo: bordes irregulares y grano grueso" },
  { id: "dry", label: "Pincel seco", tip: "Pincel con poca pintura: poros grandes y bordes desflecados" },
];

export function brushTexture(kind: BrushTexture, size: number): Texture | undefined {
  const s = Math.max(1, size);
  const seed = Math.floor(Math.random() * 1000);
  switch (kind) {
    case "pencil": return { rough: s * 0.12, grain: 0.2, size: 0.5, seed };
    case "chalk": return { rough: s * 0.35, grain: 0.55, size: 0.9, seed };
    case "charcoal": return { rough: s * 0.6, grain: 0.4, size: Math.max(1.2, s * 0.25), seed };
    case "dry": return { rough: s * 0.45, grain: 0.45, size: Math.max(1.5, s * 0.5), seed };
    default: return undefined;
  }
}
