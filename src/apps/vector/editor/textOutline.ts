import type { Font, PathCommand } from "opentype.js";
import { textLayout } from "./geom";
import { customFontBuffer } from "./fonts";
import { ed } from "./store";
import type { Pt, SubPath, TextNode } from "./types";

import { tt } from "@/suite/i18n";
/**
 * Contornos de texto. Las letras se convierten en trazados con opentype.js a partir de fuentes
 * libres incluidas en la app (subconjunto latino, .woff). Las fuentes de sistema se sustituyen
 * por equivalentes libres con las mismas métricas (Arimo ≈ Arial, Tinos ≈ Times New Roman…).
 * Fraunces se usa en su versión variable (./fonts, licencia OFL) para aplicar el mismo tamaño
 * óptico y peso que el navegador al dibujarla.
 */
const FONT_FILES: Record<string, () => Promise<string>> = {
  ...import.meta.glob<string>("./fonts/*.woff", { query: "?url", import: "default" }),
  ...import.meta.glob<string>(["/node_modules/@fontsource/*/files/*-latin-*.woff", "!/node_modules/@fontsource/*/files/*-latin-ext-*.woff"], { query: "?url", import: "default" }),
};

/** Fuente del documento → [paquete, nombre mostrado, ¿sustitución?]. */
const FAMILY: Record<string, [string, string, boolean]> = {
  "IBM Plex Sans": ["ibm-plex-sans", "IBM Plex Sans", false],
  "IBM Plex Mono": ["ibm-plex-mono", "IBM Plex Mono", false],
  Fraunces: ["fraunces-var", "Fraunces", false],
  "Space Grotesk": ["space-grotesk", "Space Grotesk", false],
  Arial: ["arimo", "Arimo", false],
  Helvetica: ["arimo", "Arimo", true],
  "Times New Roman": ["tinos", "Tinos", false],
  Times: ["tinos", "Tinos", false],
  "Courier New": ["cousine", "Cousine", false],
  Courier: ["cousine", "Cousine", false],
  Georgia: ["gelasio", "Gelasio", true],
  Verdana: ["arimo", "Arimo", true],
  "system-ui": ["arimo", "Arimo", true],
};

const cache = new Map<string, Promise<Font>>();

function pickFile(pkg: string, weight: number, italic: boolean) {
  if (pkg === "fraunces-var") return { key: `./fonts/fraunces-var-${italic ? "italic" : "normal"}.woff`, italicMissing: false, variable: true };
  const re = new RegExp(`/@fontsource/${pkg}/files/${pkg}-latin-(\\d+)-(normal|italic)\\.woff$`);
  const opts = Object.keys(FONT_FILES)
    .map((k) => { const m = re.exec(k); return m ? { k, w: +m[1], it: m[2] === "italic" } : null; })
    .filter((o): o is { k: string; w: number; it: boolean } => !!o);
  const pool = opts.filter((o) => o.it === italic).length ? opts.filter((o) => o.it === italic) : opts;
  pool.sort((a, b) => Math.abs(a.w - weight) - Math.abs(b.w - weight) || b.w - a.w);
  const best = pool[0];
  return best && { key: best.k, italicMissing: italic && !best.it, variable: false };
}

async function loadFont(key: string): Promise<Font> {
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const [{ parse }, url] = await Promise.all([import("opentype.js"), FONT_FILES[key]()]);
      const buf = await (await fetch(url)).arrayBuffer();
      return parse(buf);
    })();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** Comandos de opentype → subtrazados de Vector (tiradores relativos al punto). */
function commandsToSubs(cmds: PathCommand[]): SubPath[] {
  const subs: SubPath[] = [];
  let cur: Pt[] | null = null;
  const pt = (x: number, y: number): Pt => ({ x, y, hix: 0, hiy: 0, hox: 0, hoy: 0 });
  const close = () => {
    if (!cur || cur.length < 2) { cur = null; return; }
    // El último punto suele repetir el primero: se fusionan conservando su tirador de entrada.
    const a = cur[0], z = cur[cur.length - 1];
    if (Math.abs(a.x - z.x) < 1e-6 && Math.abs(a.y - z.y) < 1e-6) { a.hix = z.hix; a.hiy = z.hiy; cur.pop(); }
    if (cur.length >= 2) subs.push({ closed: true, pts: cur });
    cur = null;
  };
  for (const c of cmds) {
    if (c.type === "M") { close(); cur = [pt(c.x, c.y)]; }
    else if (!cur) continue;
    else if (c.type === "L") cur.push(pt(c.x, c.y));
    else if (c.type === "C") {
      const prev = cur[cur.length - 1];
      prev.hox = c.x1 - prev.x; prev.hoy = c.y1 - prev.y;
      const n = pt(c.x, c.y); n.hix = c.x2 - c.x; n.hiy = c.y2 - c.y;
      cur.push(n);
    } else if (c.type === "Q") {
      // Cuadrática → cúbica equivalente.
      const prev = cur[cur.length - 1];
      prev.hox = (2 / 3) * (c.x1 - prev.x); prev.hoy = (2 / 3) * (c.y1 - prev.y);
      const n = pt(c.x, c.y); n.hix = (2 / 3) * (c.x1 - c.x); n.hiy = (2 / 3) * (c.y1 - c.y);
      cur.push(n);
    } else if (c.type === "Z") close();
  }
  close();
  return subs;
}

export type TextOutline = { subs: SubPath[]; notes: string[] };

/**
 * Trazados de las letras en coordenadas locales del nodo de texto, con la misma composición que
 * el render: línea base en size·0,8 + i·size·interlineado, alineación según el ancho y espaciado.
 */
export async function textToSubs(n: TextNode): Promise<TextOutline> {
  const notes: string[] = [];
  const own = customFontBuffer(ed().doc, n.font);
  if (own) return layoutWith(n, (await import("opentype.js")).parse(own), undefined, notes);
  if (ed().doc.fonts?.some((f) => f.family === n.font)) notes.push(`«${n.font}» está en formato woff2, que no se puede contornear: se ha usado Arimo.`);
  const fam = FAMILY[n.font] ?? ["arimo", "Arimo", true];
  const file = pickFile(fam[0], n.weight, n.italic);
  if (!file) throw new Error(tt("No hay fuentes disponibles para contornear el texto."));
  if (fam[2] || !FAMILY[n.font]) notes.push(`«${n.font}» se ha sustituido por ${fam[1]}.`);
  if (file.italicMissing) notes.push(`${fam[1]} no tiene cursiva: se ha usado la redonda.`);
  const font = await loadFont(file.key);
  // Tamaño óptico automático, como font-optical-sizing: auto del navegador.
  const variation = file.variable ? { opsz: Math.min(144, Math.max(9, n.size)), wght: n.weight } : undefined;
  return layoutWith(n, font, variation, notes);
}

function layoutWith(n: TextNode, font: Font, variation: Record<string, number> | undefined, notes: string[]): TextOutline {
  const opts = { kerning: true, letterSpacing: n.tracking / 1000, ...(variation && { variation }) };
  const subs: SubPath[] = [];
  let missing = false;
  textLayout(n).forEach(({ text: line, x: ax, y }) => {
    if (!line) return;
    const w = font.getAdvanceWidth(line, n.size, opts);
    const x = ax + (n.align === "center" ? -w / 2 : n.align === "right" ? -w : 0);
    for (const g of font.stringToGlyphs(line)) if (g.index === 0) missing = true;
    subs.push(...commandsToSubs(font.getPath(line, x, y, n.size, opts).commands));
    if (n.decoration) {
      // Subrayado o tachado como un rectángulo bajo/sobre la línea.
      const th = Math.max(0.5, n.size * 0.06);
      const ly = n.decoration === "underline" ? y + n.size * 0.1 : y - n.size * 0.3;
      subs.push({ closed: true, pts: [[x, ly], [x + w, ly], [x + w, ly + th], [x, ly + th]].map(([px, py]) => ({ x: px, y: py, hix: 0, hiy: 0, hox: 0, hoy: 0 })) });
    }
  });
  if (n.caps === "small") notes.push("Las versalitas se convierten como letras normales.");
  if (missing) notes.push("Algunos caracteres no están en la fuente y aparecen como un recuadro.");
  return { subs, notes };
}
