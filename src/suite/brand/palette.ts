/**
 * Gremio — sistema de color.
 *
 * El núcleo (portada) es multicolor: cada app aporta su color. Dentro de cada app todo es
 * monocromo: cinco tonos de su color más la superficie marfil y el texto cálido comunes.
 */
export type Tones = {
  /** Oscuro: sombras de la geometría, texto sobre selección. */
  dark: string;
  /** Principal: banner, botones activos, bandas de las tarjetas. */
  main: string;
  medium: string;
  light: string;
  /** Selección: fondos suaves, elementos seleccionados. */
  sel: string;
};

export const SURFACE = "#F5F2EB";
export const INK = "#352F2B";
export const CREAM = "#EAE3D6";
/** Naranja del área de marca de la portada. */
export const GREMIO_ORANGE = "#C46F45";

export const PALETTES = {
  vector: { dark: "#A44C29", main: "#C96C3C", medium: "#D58A53", light: "#E2A36E", sel: "#EBD5C4" },
  folio: { dark: "#304E79", main: "#456B9C", medium: "#6085B1", light: "#83A3C4", sel: "#D5DFEA" },
  guion: { dark: "#89392F", main: "#AF4B40", medium: "#C36A5C", light: "#D68176", sel: "#EAD1CA" },
  mesa: { dark: "#3F6E7B", main: "#56899A", medium: "#73A0AE", light: "#97BAC5", sel: "#D5E4E8" },
  hojas: { dark: "#55703D", main: "#6E8A52", medium: "#88A068", light: "#A9BD84", sel: "#DCE5CD" },
  diapositivas: { dark: "#A05A50", main: "#C27A6E", medium: "#D0968B", light: "#DFB1A7", sel: "#F0DCD5" },
  foto: { dark: "#5C4D80", main: "#7A6A9E", medium: "#9285B2", light: "#AEA3C8", sel: "#E0DBEA" },
} satisfies Record<string, Tones>;

export type PaletteId = keyof typeof PALETTES;

/** Mezcla dos colores hexadecimales (t = 0 → a, t = 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
