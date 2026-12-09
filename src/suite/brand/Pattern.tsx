/**
 * Retícula constructiva Bauhaus de Gremio: módulos cuadrados con cuartos de círculo,
 * semicírculos y círculos. La misma geometría sirve para el banner multicolor de la
 * portada y para los banners monocromos de cada app; así todas comparten estructura.
 */
import { PALETTES, CREAM, type PaletteId, type Tones } from "./palette";

export type Shape = "solid" | "qTL" | "qTR" | "qBL" | "qBR" | "hT" | "hB" | "hL" | "hR" | "dot";
/** Tono de la paleta: oscuro, principal, medio, claro, selección o crema común. */
export type Tone = "d" | "m" | "md" | "l" | "s" | "c";
/** x, y, ancho, alto (en módulos), forma, fondo (o null) y color de la forma. */
export type Cell = [number, number, number, number, Shape, Tone | null, Tone?];

function shapePath(shape: Shape, x: number, y: number, w: number, h: number): string {
  switch (shape) {
    case "qTL": return `M${x} ${y}H${x + w}A${w} ${h} 0 0 1 ${x} ${y + h}Z`;
    case "qTR": return `M${x + w} ${y}V${y + h}A${w} ${h} 0 0 1 ${x} ${y}Z`;
    case "qBR": return `M${x + w} ${y + h}H${x}A${w} ${h} 0 0 1 ${x + w} ${y}Z`;
    case "qBL": return `M${x} ${y + h}V${y}A${w} ${h} 0 0 1 ${x + w} ${y + h}Z`;
    case "hT": { const r = Math.min(h, w / 2); return `M${x} ${y}H${x + w}A${w / 2} ${r} 0 0 1 ${x} ${y}Z`; }
    case "hB": { const r = Math.min(h, w / 2); return `M${x} ${y + h}H${x + w}A${w / 2} ${r} 0 0 0 ${x} ${y + h}Z`; }
    case "hL": { const r = Math.min(w, h / 2); return `M${x} ${y}V${y + h}A${r} ${h / 2} 0 0 0 ${x} ${y}Z`; }
    case "hR": { const r = Math.min(w, h / 2); return `M${x + w} ${y}V${y + h}A${r} ${h / 2} 0 0 1 ${x + w} ${y}Z`; }
    default: return "";
  }
}

const toneColor = (tones: Tones, t: Tone) =>
  t === "d" ? tones.dark : t === "m" ? tones.main : t === "md" ? tones.medium : t === "l" ? tones.light : t === "s" ? tones.sel : CREAM;

/** Composición del banner (8 × 2 módulos). Se repite en horizontal si hace falta más ancho. */
export const BANNER: Cell[] = [
  [0, 0, 2, 2, "qBR", "l", "m"],
  [1, 1, 1, 1, "qBR", null, "c"],
  [2, 0, 1, 1, "hB", "c", "d"],
  [2, 1, 1, 1, "qTL", "md", "d"],
  [3, 0, 1, 1, "qBL", "m", "c"],
  [3, 1, 1, 1, "qTR", "l", "m"],
  [4, 0, 1, 1, "qTR", "d", "md"],
  [4, 1, 1, 1, "hT", "c", "l"],
  [5, 0, 1, 2, "hL", "md", "c"],
  [6, 0, 2, 2, "qBL", "c", "m"],
  [6, 1, 1, 1, "qBL", null, "d"],
  [7, 0, 1, 1, "qTR", null, "l"],
];
export const BANNER_COLS = 8;

/**
 * Colores por grupo de columnas en la portada: cada pareja de columnas toma el color de una app.
 * Así el núcleo es multicolor con la misma geometría que los banners de cada app.
 */
const HOME_GROUPS: PaletteId[] = ["folio", "guion", "hojas", "mesa", "diapositivas", "foto", "folio", "guion"];

type PatternProps = {
  cells?: Cell[];
  cols?: number;
  rows?: number;
  /** Paleta monocroma; si se omite y `multicolor` está activo, cada columna usa una app. */
  palette?: PaletteId;
  multicolor?: boolean;
  /** Veces que se repite la composición en horizontal. */
  repeat?: number;
  /** Solo las formas, en un color y con opacidad (patrones al 25 % de tarjetas y botones). */
  ghost?: { color: string; opacity: number };
  className?: string;
  style?: React.CSSProperties;
  align?: "left" | "right";
};

export function Pattern({ cells = BANNER, cols = BANNER_COLS, rows = 2, palette = "vector", multicolor, repeat = 1, ghost, className, style, align = "left" }: PatternProps) {
  const U = 90;
  const all = Array.from({ length: repeat }, (_, i) => cells.map((c) => [c[0] + i * cols, ...c.slice(1)] as Cell)).flat();
  const tonesAt = (x: number): Tones => multicolor ? PALETTES[HOME_GROUPS[Math.floor(x / 2) % HOME_GROUPS.length]] : PALETTES[palette];
  return (
    <svg aria-hidden="true" className={className} style={style} viewBox={`0 0 ${cols * repeat * U} ${rows * U}`} preserveAspectRatio={`${align === "left" ? "xMinYMid" : "xMaxYMid"} slice`}>
      {all.map(([cx, cy, cw, ch, shape, bg, fg], i) => {
        const x = cx * U, y = cy * U, w = cw * U, h = ch * U;
        const tones = tonesAt(cx);
        const d = shape === "solid" || shape === "dot" ? "" : shapePath(shape, x, y, w, h);
        return (
          <g key={i}>
            {bg && !ghost && <rect x={x} y={y} width={w} height={h} fill={toneColor(tones, bg)} />}
            {fg && shape === "dot" && <circle cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) / 2} fill={ghost ? ghost.color : toneColor(tones, fg)} opacity={ghost?.opacity} />}
            {fg && d && <path d={d} fill={ghost ? ghost.color : toneColor(tones, fg)} opacity={ghost?.opacity} />}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Patrón de los bloques de app (3 × 2 módulos, ocupa todo el bloque). Las formas quedan a la
 * derecha para dejar libre el nombre de la app.
 */
export const TILE: Cell[] = [
  [2, 0, 1, 1, "qBL", null, "m"],
  [1, 0, 1, 1, "hB", null, "m"],
  [2, 1, 1, 1, "dot", null, "m"],
];

/** Patrón de las bandas de archivo (6 × 1 módulos): solo en el tercio derecho. */
export const BAND: Cell[] = [
  [3, 0, 1, 1, "qBR", null, "m"],
  [4, 0, 1, 1, "hT", null, "m"],
  [5, 0, 1, 1, "qTL", null, "m"],
];
