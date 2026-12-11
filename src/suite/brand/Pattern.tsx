/**
 * Composiciones Bauhaus de Gremio, copiadas de la retícula constructiva: módulos cuadrados con
 * cuartos de círculo de radio 1 y 2 y semicírculos. Cada composición es una lista de figuras
 * (rectángulos y círculos recortados a su módulo) con el tono de su paleta.
 */
import { useId } from "react";
import { CREAM, mix, PALETTES, type PaletteId, type Tones } from "./palette";

/**
 * Pintura de una figura: tono de la paleta activa (d, m, md, l, s), «c» crema común,
 * «app:tono» para otra paleta (portada multicolor), «lt»/«dk» aclarado u oscurecido
 * del color base (patrones tono sobre tono de los bloques) o un color literal.
 */
export type Paint = string;
type Clip = [number, number, number, number];
export type Op =
  | ["R", number, number, number, number, Paint]
  | ["C", number, number, number, Paint, Clip?]
  | ["P", string, Paint, Clip?];
export type Comp = { w: number; h: number; ops: Op[] };

const TONE: Record<string, keyof Tones> = { d: "dark", m: "main", md: "medium", l: "light", s: "sel" };

export function paint(p: Paint, tones: Tones, base: string): string {
  if (p.startsWith("#")) return p;
  if (p === "c") return CREAM;
  if (p === "lt") return mix(base, "#ffffff", 0.13);
  if (p === "lt2") return mix(base, "#ffffff", 0.24);
  if (p === "dk") return mix(base, "#000000", 0.075);
  if (p === "bg") return base;
  const [app, tone] = p.includes(":") ? p.split(":") : [null, p];
  const t = app ? PALETTES[app as PaletteId] : tones;
  return t[TONE[tone]];
}

type ArtProps = {
  comp: Comp;
  palette?: PaletteId;
  /** Color base para «lt», «dk» y «bg» (por defecto, el principal de la paleta). */
  base?: string;
  /** Lado que se conserva cuando la caja no tiene la proporción de la composición. */
  align?: "left" | "right";
  className?: string;
  style?: React.CSSProperties;
  /**
   * Animación de entrada: cada figura gira hacia su sitio desde fuera de su módulo. Los dos
   * números dicen qué tramo del ancho de la página ocupa el dibujo (0–1), para que la ola de
   * entrada recorra el banner entero de izquierda a derecha.
   */
  enter?: [number, number];
};

/** Sector circular que se ve dentro del recorte: cuarto (centro en una esquina) o semicírculo (centro en un borde). */
function pie(cx: number, cy: number, r: number, [x, y, w, h]: Clip): { d: string; span: number } {
  const e = 1e-6;
  const onEdge = (cx > x + e && cx < x + w - e) || (cy > y + e && cy < y + h - e);
  const m = Math.atan2(y + h / 2 - cy, x + w / 2 - cx);
  const q = Math.PI / 2;
  const [a0, a1] = onEdge ? [Math.round(m / q) * q - q, Math.round(m / q) * q + q] : [Math.round((m - q / 2) / q) * q, Math.round((m - q / 2) / q) * q + q];
  const R = r * 1.001;
  const pt = (a: number) => `${cx + R * Math.cos(a)} ${cy + R * Math.sin(a)}`;
  return { d: `M${cx} ${cy}L${pt(a0)}A${R} ${R} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(a1)}Z`, span: ((a1 - a0) * 180) / Math.PI };
}

export function BauhausArt({ comp, palette = "vector", base, align = "right", className, style, enter }: ArtProps) {
  const uid = useId().replace(/:/g, "");
  const tones = PALETTES[palette];
  const b = base ?? tones.main;
  const clips: Clip[] = [];
  const clipId = (c?: Clip) => {
    if (!c) return undefined;
    let i = clips.findIndex((k) => k.every((v, j) => v === c[j]));
    if (i < 0) i = clips.push(c) - 1;
    return `url(#${uid}c${i})`;
  };
  const shapes = comp.ops.map((op, i) => {
    if (op[0] === "R") return <rect key={i} x={op[1]} y={op[2]} width={op[3]} height={op[4]} fill={paint(op[5], tones, b)} />;
    if (op[0] === "C" && enter) {
      const [, cx, cy, r, p, c = [0, 0, comp.w, comp.h] as Clip] = op;
      const { d, span } = pie(cx, cy, r, c);
      const inner = r <= 1.05;
      const xf = enter[0] + (Math.max(0, c[0]) / comp.w) * (enter[1] - enter[0]);
      const anim = { "--gr-from": `${(i % 2 ? 1 : -1) * span}deg`, transformOrigin: `${cx}px ${cy}px`, animationDuration: `${inner ? 620 : 760}ms`, animationDelay: `${Math.round(40 + xf * 520 + (inner ? 110 : 0))}ms` } as React.CSSProperties;
      return <g key={i} clipPath={clipId(c)}><path d={d} fill={paint(p, tones, b)} className="gr-sweep" style={anim} /></g>;
    }
    if (op[0] === "C") return <circle key={i} cx={op[1]} cy={op[2]} r={op[3]} fill={paint(op[4], tones, b)} clipPath={clipId(op[5])} />;
    return <path key={i} d={op[1]} fill={paint(op[2], tones, b)} clipPath={clipId(op[3])} />;
  });
  return (
    <svg aria-hidden="true" className={className} style={style} viewBox={`0 0 ${comp.w} ${comp.h}`}
      preserveAspectRatio={`${align === "left" ? "xMin" : "xMax"}YMid slice`}>
      <defs>{clips.map((c, i) => <clipPath key={i} id={`${uid}c${i}`}><rect x={c[0]} y={c[1]} width={c[2]} height={c[3]} /></clipPath>)}</defs>
      {shapes}
    </svg>
  );
}

/* ——— Banners (8 × 2 módulos) ——— */

const B = (ops: Op[]): Comp => ({ w: 8, h: 2, ops });

/** Portada: cada bloque toma el color de una app. */
export const HOME_BANNER = B([
  ["R", 0, 0, 2, 2, "folio:l"], ["C", 2, 2, 2, "folio:m", [0, 0, 2, 2]], ["C", 2, 2, 1, "c", [1, 1, 1, 1]],
  ["R", 2, 0, 1, 2, "c"], ["C", 2, 0, 1, "guion:m", [2, 0, 1, 1]], ["C", 3, 1, 1, "guion:d", [2, 1, 1, 1]],
  ["R", 3, 0, 2, 2, "hojas:m"], ["C", 4, 0, 1, "c", [3, 0, 1, 1]], ["C", 4, 1, 1, "mesa:m", [3, 1, 1, 1]],
  ["C", 5, 0, 1, "hojas:d", [4, 0, 1, 1]], ["C", 5, 2, 1, "hojas:l", [4, 1, 1, 1]],
  ["R", 5, 0, 1, 2, "diapositivas:m"], ["C", 5, 1, 1, "diapositivas:l", [5, 0, 1, 1]], ["C", 5, 1, 1, "c", [5, 1, 1, 1]],
  ["R", 6, 0, 2, 2, "foto:l"], ["C", 8, 2, 2, "foto:m", [6, 0, 2, 2]], ["C", 7, 2, 1, "foto:d", [6, 1, 2, 1]],
]);

/**
 * Área de marca de la portada (5,4 × 2 módulos, anclada a la derecha): disco naranja bajo
 * «gremio.» y cuartos de círculo de radio 2 y 1 junto a la retícula, sobre naranja oscuro.
 */
export const HOME_BRAND: Comp = { w: 5.4, h: 2, ops: [
  ["R", 0, 0, 5.4, 2, "vector:d"],
  ["C", 2.12, 0, 2.1, "#C46F45"],
  ["C", 5.4, 2, 2, "vector:l"],
  ["C", 5.4, 2, 1, "c"],
] };

/** Banners monocromos de cada app. */
export const APP_BANNERS: Partial<Record<PaletteId, Comp>> = {
  guion: B([
    ["R", 0, 0, 2, 2, "d"], ["C", 2, 2, 2, "md", [0, 0, 2, 2]],
    ["R", 2, 0, 2, 2, "l"], ["C", 2, 0, 2, "m", [2, 0, 2, 2]],
    ["R", 4, 0, 2, 2, "d"], ["C", 4, 2, 1, "d", [3, 1, 2, 1]],
    ["C", 5, 0, 1, "l", [4, 0, 1, 1]], ["C", 5, 0, 1, "md", [5, 0, 1, 1]],
    ["C", 5, 2, 1, "m", [4, 1, 1, 1]], ["C", 6, 1, 1, "l", [5, 1, 1, 1]],
    ["R", 6, 0, 2, 2, "md"], ["C", 8, 2, 2, "m", [6, 0, 2, 2]], ["C", 7, 2, 1, "d", [6, 1, 2, 1]],
  ]),
  folio: B([
    ["R", 0, 0, 2, 2, "l"], ["C", 2, 0, 2, "d", [0, 0, 2, 2]], ["C", 2, 0, 1, "md", [0, 0, 2, 2]],
    ["R", 2, 0, 2, 2, "md"], ["C", 4, 2, 2, "l", [2, 0, 2, 2]], ["C", 4, 2, 1, "m", [2, 0, 2, 2]],
    ["R", 4, 0, 2, 2, "d"],
    ["C", 5, 0, 1, "l", [4, 0, 1, 1]], ["C", 5, 0, 1, "md", [5, 0, 1, 1]],
    ["C", 5, 2, 1, "m", [4, 1, 1, 1]], ["C", 6, 1, 1, "l", [5, 1, 1, 1]],
    ["R", 6, 0, 2, 2, "l"], ["C", 6, 0, 2, "m", [6, 0, 2, 2]], ["C", 8, 0, 1, "d", [6, 0, 2, 2]],
  ]),
  vector: B([
    ["R", 0, 0, 2, 2, "d"], ["C", 2, 2, 2, "l", [0, 0, 2, 2]], ["C", 2, 2, 1, "m", [0, 0, 2, 2]],
    ["R", 2, 0, 2, 2, "l"], ["C", 2, 0, 2, "m", [2, 0, 2, 2]], ["C", 2, 0, 1, "d", [2, 0, 2, 2]],
    ["R", 4, 0, 2, 2, "md"],
    ["C", 5, 0, 1, "d", [4, 0, 1, 1]], ["C", 5, 0, 1, "l", [5, 0, 1, 1]],
    ["C", 5, 2, 1, "l", [4, 1, 1, 1]], ["C", 6, 1, 1, "m", [5, 1, 1, 1]],
    ["R", 6, 0, 2, 2, "d"], ["C", 8, 2, 2, "md", [6, 0, 2, 2]], ["C", 8, 2, 1, "l", [6, 0, 2, 2]],
  ]),
  hojas: B([
    ["R", 0, 0, 2, 2, "md"], ["C", 0, 0, 2, "d", [0, 0, 2, 2]], ["C", 0, 0, 1, "l", [0, 0, 2, 2]],
    ["R", 2, 0, 2, 2, "l"], ["C", 4, 2, 2, "m", [2, 0, 2, 2]], ["C", 4, 2, 1, "d", [2, 0, 2, 2]],
    ["R", 4, 0, 2, 2, "m"],
    ["C", 5, 0, 1, "d", [4, 0, 1, 1]], ["C", 5, 0, 1, "l", [5, 0, 1, 1]],
    ["C", 5, 2, 1, "l", [4, 1, 1, 1]], ["C", 6, 1, 1, "d", [5, 1, 1, 1]],
    ["R", 6, 0, 2, 2, "d"], ["C", 6, 2, 2, "md", [6, 0, 2, 2]], ["C", 6, 2, 1, "l", [6, 0, 2, 2]],
  ]),
  diapositivas: B([
    ["R", 0, 0, 2, 2, "l"], ["C", 2, 0, 2, "d", [0, 0, 2, 2]], ["C", 2, 0, 1, "m", [0, 0, 2, 2]],
    ["R", 2, 0, 2, 2, "d"], ["C", 2, 2, 2, "md", [2, 0, 2, 2]], ["C", 2, 2, 1, "l", [2, 0, 2, 2]],
    ["R", 4, 0, 2, 2, "md"],
    ["C", 5, 0, 1, "d", [4, 0, 1, 1]], ["C", 5, 0, 1, "l", [5, 0, 1, 1]],
    ["C", 5, 2, 1, "l", [4, 1, 1, 1]], ["C", 6, 1, 1, "d", [5, 1, 1, 1]],
    ["R", 6, 0, 2, 2, "m"], ["C", 8, 0, 2, "l", [6, 0, 2, 2]], ["C", 8, 0, 1, "d", [6, 0, 2, 2]],
  ]),
  foto: B([
    ["R", 0, 0, 2, 2, "md"], ["C", 0, 2, 2, "d", [0, 0, 2, 2]], ["C", 0, 2, 1, "l", [0, 0, 2, 2]],
    ["R", 2, 0, 2, 2, "l"], ["C", 4, 0, 2, "m", [2, 0, 2, 2]], ["C", 4, 0, 1, "d", [2, 0, 2, 2]],
    ["R", 4, 0, 2, 2, "d"],
    ["C", 5, 0, 1, "l", [4, 0, 1, 1]], ["C", 5, 0, 1, "md", [5, 0, 1, 1]],
    ["C", 5, 2, 1, "m", [4, 1, 1, 1]], ["C", 6, 1, 1, "l", [5, 1, 1, 1]],
    ["R", 6, 0, 2, 2, "m"], ["C", 6, 2, 2, "l", [6, 0, 2, 2]], ["C", 6, 2, 1, "d", [6, 0, 2, 2]],
  ]),
};

/* ——— Bloques de app (211 × 95, tono sobre tono a la derecha) ——— */

const T = (ops: Op[]): Comp => ({ w: 211, h: 95, ops });
const TOP: Clip = [0, 0, 211, 47];

export const TILES: Record<string, Comp> = {
  vector: T([["C", 210, -60, 110, "dk"], ["C", 211, 95, 96, "lt"], ["C", 211, 95, 48, "dk"]]),
  folio: T([
    ["C", 164, 0, 48, "lt", [116, 0, 48, 48]], ["R", 164, 0, 47, 48, "lt"], ["R", 164, 48, 47, 47, "dk"],
    ["C", 164, 48, 47, "lt", [164, 48, 47, 47]],
  ]),
  guion: T([["C", 211, 0, 95, "dk"], ["C", 187, 22, 23, "lt"], ["C", 162, 95, 46, "lt"]]),
  mesa: T([
    ["C", 163, 0, 47, "lt", [116, 0, 47, 47]], ["C", 163, 0, 48, "dk", [163, 0, 48, 48]],
    ["C", 163, 95, 48, "dk", [115, 47, 48, 48]], ["C", 187, 71, 24, "lt"],
  ]),
  hojas: T([
    ["R", 148, 0, 32, 32, "dk"], ["R", 180, 0, 31, 32, "lt"], ["C", 195.5, 16, 15.5, "dk"],
    ["R", 148, 32, 32, 31, "lt"], ["R", 180, 32, 31, 31, "dk"],
    ["R", 148, 63, 32, 32, "dk"], ["R", 180, 63, 31, 32, "lt"],
  ]),
  diapositivas: T([
    ["P", "M212 0V95H117Z", "dk"], ["P", "M118 0H212L165 47Z", "lt"],
    ["P", "M133 47A32 32 0 0 1 197 47Z", "lt"], ["P", "M133 47A32 32 0 0 0 197 47Z", "bg"],
  ]),
  foto: T([["C", 211, 47, 72, "lt", TOP], ["C", 211, 47, 49, "dk", TOP], ["C", 211, 47, 25, "lt", TOP]]),
  extras: T([["C", 211, 95, 97, "dk"]]),
};
