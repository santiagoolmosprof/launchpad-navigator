import type { BlockType, ScriptBlock, ScriptFormat } from "./types";

import { tt } from "@/suite/i18n";
/**
 * Maquetación de cada formato. El cine (y la multicámara y el audio) usan las medidas estándar de
 * guion que están en paginate.ts; el teatro y el cómic sustituyen algunas.
 *
 * Teatro: el acto y la escena van centrados; el nombre del personaje centrado y el parlamento a todo
 * el ancho; las acotaciones van en cursiva y sangradas.
 * Cómic: cada escena es una PÁGINA, dentro van las VIÑETAS (descripción, globos, cartelas y
 * onomatopeyas). Páginas y viñetas se numeran solas y los bocadillos se numeran por página.
 */
export interface ElementBox {
  /** Sangría en caracteres desde el margen de la acción (1,5"). */
  indent: number;
  /** Ancho en caracteres (Courier 12 pt). */
  width: number;
  align?: "center" | "right";
  upper?: boolean;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** Etiqueta en el margen izquierdo (CARTELA, SFX…). */
  label?: string;
}

const THEATRE: Partial<Record<BlockType, ElementBox>> = {
  section: { indent: 0, width: 60, align: "center", upper: true, bold: true, underline: true },
  sceneHeading: { indent: 0, width: 60, align: "center", upper: true, bold: true },
  action: { indent: 15, width: 45, italic: true },
  character: { indent: 0, width: 60, align: "center", upper: true },
  parenthetical: { indent: 8, width: 44, italic: true },
  dialogue: { indent: 0, width: 60 },
};

const COMIC: Partial<Record<BlockType, ElementBox>> = {
  sceneHeading: { indent: 0, width: 60, upper: true, bold: true, underline: true },
  panel: { indent: 0, width: 60, upper: true, bold: true },
  action: { indent: 0, width: 60 },
  character: { indent: 10, width: 50, upper: true },
  parenthetical: { indent: 10, width: 50 },
  dialogue: { indent: 10, width: 50 },
  caption: { indent: 10, width: 50, label: tt("CARTELA") },
  sfx: { indent: 10, width: 50, upper: true, bold: true, label: "SFX" },
};

export function elementBox(format: ScriptFormat | undefined, type: BlockType): ElementBox | undefined {
  if (format === "theatre") return THEATRE[type];
  if (format === "comic") return COMIC[type];
  return undefined;
}

/** Elementos que no ocupan líneas de página (van al margen). En teatro el acto sí se imprime. */
const HIDDEN_BASE: BlockType[] = ["section", "synopsis", "note"];
export function isHidden(format: ScriptFormat | undefined, type: BlockType) {
  if (format === "theatre" && type === "section") return false;
  return HIDDEN_BASE.includes(type);
}

/** Elementos propios de un formato (no se ofrecen en los demás). */
export const FORMAT_ONLY: Partial<Record<BlockType, ScriptFormat>> = { panel: "comic", caption: "comic", sfx: "comic" };
export const availableIn = (format: ScriptFormat | undefined, type: BlockType) => !FORMAT_ONLY[type] || FORMAT_ONLY[type] === format;

/** Elementos de la barra y de los atajos Ctrl+Alt+1…9 en cada formato. */
export function keyElements(format: ScriptFormat | undefined): BlockType[] {
  if (format === "comic") return ["sceneHeading", "panel", "action", "character", "parenthetical", "dialogue", "caption", "sfx", "note"];
  if (format === "theatre") return ["section", "sceneHeading", "action", "character", "parenthetical", "dialogue", "transition", "centered", "note"];
  return ["sceneHeading", "action", "character", "parenthetical", "dialogue", "transition", "shot", "section", "note"];
}

/** Elemento que sigue al pulsar Intro al final de un bloque, cuando el formato cambia el habitual. */
export function nextOnEnter(format: ScriptFormat | undefined, type: BlockType): BlockType | undefined {
  if (format === "comic") return ({ sceneHeading: "panel", panel: "action", dialogue: "character", caption: "character", sfx: "action" } as Partial<Record<BlockType, BlockType>>)[type];
  if (format === "theatre") return ({ section: "sceneHeading", dialogue: "character" } as Partial<Record<BlockType, BlockType>>)[type];
  return undefined;
}

/** Tab y Mayús+Tab en cómic: la descripción pasa a globo, el globo a cartela, etc. */
export function tabNext(format: ScriptFormat | undefined, type: BlockType, back: boolean): BlockType | undefined {
  if (format !== "comic") return undefined;
  const fwd: Partial<Record<BlockType, BlockType>> = { action: "character", character: "caption", caption: "sfx", sfx: "action", panel: "action", sceneHeading: "panel", dialogue: "parenthetical", parenthetical: "dialogue" };
  const bwd: Partial<Record<BlockType, BlockType>> = { action: "panel", panel: "sceneHeading", character: "action", caption: "character", sfx: "caption", dialogue: "character", parenthetical: "dialogue" };
  return (back ? bwd : fwd)[type];
}

/* ---------- Cómic: numeración ---------- */

export const PAGE_RE = /^\s*P[ÁA]GINA\b\s*\d*/i;
export const PANEL_RE = /^\s*VI[ÑN]ETA\b\s*\d*/i;
/** Cualquiera de los dos rótulos (al cambiar una viñeta a página, o al revés, el rótulo cambia). */
const LABEL_RE = /^\s*(P[ÁA]GINA|VI[ÑN]ETA)\b\s*\d*/i;

export interface ComicNumbering {
  /** Texto que deben tener los encabezados de página y de viñeta (solo los que cambian). */
  rename: Map<string, string>;
  /** Viñetas de cada página (id del encabezado → número). */
  panels: Map<string, number>;
  /** Número de bocadillo (globos, cartelas y onomatopeyas) dentro de la página. */
  balloons: Map<string, number>;
}

/**
 * Numera páginas y viñetas: «PÁGINA 3», «VIÑETA 2». Lo que se escriba detrás del número se
 * conserva («PÁGINA 3 (SPLASH)»). Un encabezado vacío recibe su número.
 */
export function comicNumbering(blocks: Pick<ScriptBlock, "id" | "type" | "text">[]): ComicNumbering {
  const rename = new Map<string, string>();
  const panels = new Map<string, number>();
  const balloons = new Map<string, number>();
  let page = 0, panel = 0, balloon = 0;
  let pageId: string | null = null;
  const fix = (b: Pick<ScriptBlock, "id" | "text">, _re: RegExp, word: string, n: number) => {
    if (b.text.trim() && !LABEL_RE.test(b.text)) return;
    const rest = b.text.replace(LABEL_RE, "");
    const want = `${word} ${n}${rest}`;
    if (want !== b.text) rename.set(b.id, want);
  };
  for (const b of blocks) {
    if (b.type === "sceneHeading") {
      page += 1; panel = 0; balloon = 0; pageId = b.id; panels.set(b.id, 0);
      fix(b, PAGE_RE, "PÁGINA", page);
    } else if (b.type === "panel") {
      panel += 1;
      if (pageId) panels.set(pageId, panel);
      fix(b, PANEL_RE, "VIÑETA", panel);
    } else if (b.type === "character" || b.type === "caption" || b.type === "sfx") {
      balloon += 1;
      balloons.set(b.id, balloon);
    }
  }
  return { rename, panels, balloons };
}

export function renumberComic<T extends Pick<ScriptBlock, "id" | "type" | "text">>(blocks: T[]): T[] {
  const { rename } = comicNumbering(blocks);
  return rename.size ? blocks.map((b) => (rename.has(b.id) ? { ...b, text: rename.get(b.id)! } : b)) : blocks;
}
