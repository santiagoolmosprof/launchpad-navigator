import { Extension, type Editor } from "@tiptap/core";

import { tt } from "@/suite/i18n";
/**
 * Estilos con nombre de Folio. Cada documento puede redefinirlos (tipografía, tamaño, color, espaciado…);
 * los párrafos guardan solo el nombre del estilo, así que cambiar la definición cambia todo el documento.
 */
export type StyleId = "normal" | "title" | "subtitle" | "h1" | "h2" | "h3" | "quote" | "caption" | "code";
export type Align = "left" | "center" | "right" | "justify";

export interface StyleDef {
  font: string;
  size: number; // pt
  color: string;
  bold: boolean;
  italic: boolean;
  upper: boolean;
  align: Align | "";
  before: number; // pt
  after: number; // pt
}

export type DocStyles = Partial<Record<StyleId, Partial<StyleDef>>>;

export const SANS = '"IBM Plex Sans", Arial, sans-serif';
export const SERIF = '"Source Serif 4", Georgia, serif';
export const MONO = '"IBM Plex Mono", "Courier New", monospace';

export const STYLE_FONTS = [
  { label: tt("IBM Plex Sans"), value: SANS },
  { label: tt("Source Serif 4"), value: SERIF },
  { label: tt("Arial"), value: "Arial, sans-serif" },
  { label: tt("Georgia"), value: "Georgia, serif" },
  { label: tt("IBM Plex Mono"), value: MONO },
];

const base: StyleDef = { font: SANS, size: 11, color: "#1e2330", bold: false, italic: false, upper: false, align: "", before: 0, after: 7 };

export const STYLE_LIST: { id: StyleId; name: string; word: string; def: StyleDef }[] = [
  { id: "normal", name: tt("Normal"), word: "Normal", def: base },
  { id: "title", name: tt("Título"), word: "Title", def: { ...base, font: SERIF, size: 26, bold: true, after: 4 } },
  { id: "subtitle", name: tt("Subtítulo"), word: "Subtitle", def: { ...base, size: 14, color: "#5b6170", after: 14 } },
  { id: "h1", name: tt("Título 1"), word: "Heading1", def: { ...base, font: SERIF, size: 22, bold: true, before: 10, after: 6 } },
  { id: "h2", name: tt("Título 2"), word: "Heading2", def: { ...base, size: 15.5, bold: true, before: 12, after: 4 } },
  { id: "h3", name: tt("Título 3"), word: "Heading3", def: { ...base, size: 12.5, bold: true, before: 10, after: 3 } },
  { id: "quote", name: tt("Cita"), word: "Quote", def: { ...base, italic: true, color: "#5b6170", before: 6, after: 8 } },
  { id: "caption", name: tt("Leyenda"), word: "Caption", def: { ...base, size: 9, italic: true, color: "#5b6170", after: 8 } },
  { id: "code", name: tt("Código"), word: "Code", def: { ...base, font: MONO, size: 10, after: 8 } },
];
export const PARAGRAPH_STYLES = new Set<StyleId>(["title", "subtitle", "caption", "code"]);

export function resolveStyle(id: StyleId, styles?: DocStyles): StyleDef {
  const d = STYLE_LIST.find((s) => s.id === id)!.def;
  return { ...d, ...(styles?.[id] ?? {}) };
}

const SELECTORS: Record<StyleId, string> = {
  normal: ".folio-editor p:where(:not([data-style]):not(.folio-script)), .folio-editor li",
  title: '.folio-editor p[data-style="title"]',
  subtitle: '.folio-editor p[data-style="subtitle"]',
  h1: ".folio-editor h1",
  h2: ".folio-editor h2",
  h3: ".folio-editor h3",
  quote: ".folio-editor blockquote",
  caption: '.folio-editor p[data-style="caption"]',
  code: '.folio-editor p[data-style="code"]',
};

/** CSS de los estilos del documento, limitado a la hoja (`scope`). */
export function stylesCss(scope: string, styles?: DocStyles): string {
  return STYLE_LIST.map(({ id }) => {
    const d = resolveStyle(id, styles);
    const sel = SELECTORS[id].split(",").map((x) => `${scope} ${x.trim()}`).join(", ");
    const inner = id === "quote" ? `${scope} .folio-editor blockquote p { margin: 0 0 ${d.after / 2}pt; }` : "";
    return `${sel} { font-family: ${safeFont(d.font)}; font-size: ${d.size}pt; color: ${safeColor(d.color)}; font-weight: ${d.bold ? 700 : 400}; font-style: ${d.italic ? "italic" : "normal"}; text-transform: ${d.upper ? "uppercase" : "none"};${d.align ? ` text-align: ${d.align};` : ""} margin-top: ${d.before}pt; margin-bottom: ${d.after}pt; line-height: ${id.startsWith("h") || id === "title" ? 1.25 : 1.6}; }${id === "code" ? ` ${sel} { background: #f3f4f7; padding: 6pt 8pt; border-radius: 4px; white-space: pre-wrap; }` : ""}${inner}`;
  }).join("\n") + `\n${scope} .folio-editor li p, ${scope} .folio-editor td p, ${scope} .folio-editor th p { margin: 0 0 2pt; }`;
}

const safeFont = (f: string) => (/^[\w\s"',.-]+$/.test(f) ? f : SANS);
const safeColor = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : "#1e2330");

/** Limpia estilos que vienen de un archivo: solo campos conocidos y valores válidos. */
export function cleanStyles(v: unknown): DocStyles | undefined {
  if (!v || typeof v !== "object") return undefined;
  const out: DocStyles = {};
  for (const { id } of STYLE_LIST) {
    const s = (v as Record<string, unknown>)[id];
    if (!s || typeof s !== "object") continue;
    const r = s as Record<string, unknown>;
    const d: Partial<StyleDef> = {};
    if (typeof r.font === "string" && /^[\w\s"',.-]{1,120}$/.test(r.font)) d.font = r.font;
    if (typeof r.size === "number" && r.size >= 5 && r.size <= 96) d.size = r.size;
    if (typeof r.color === "string" && /^#[0-9a-f]{3,8}$/i.test(r.color)) d.color = r.color;
    for (const k of ["bold", "italic", "upper"] as const) if (typeof r[k] === "boolean") d[k] = r[k] as boolean;
    if (["", "left", "center", "right", "justify"].includes(String(r.align))) d.align = r.align as StyleDef["align"];
    for (const k of ["before", "after"] as const) if (typeof r[k] === "number" && (r[k] as number) >= 0 && (r[k] as number) <= 120) d[k] = r[k] as number;
    if (Object.keys(d).length) out[id] = d;
  }
  return Object.keys(out).length ? out : undefined;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    namedStyle: { applyStyle: (id: StyleId) => ReturnType };
  }
}

/** Atributo `data-style` en los párrafos (título, subtítulo, leyenda, código) y la orden para aplicar estilos. */
export const NamedStyles = Extension.create({
  name: "namedStyle",
  addGlobalAttributes() {
    return [{
      types: ["paragraph"],
      attributes: {
        pstyle: {
          default: null,
          parseHTML: (el) => { const v = el.getAttribute("data-style") as StyleId | null; return v && PARAGRAPH_STYLES.has(v) ? v : null; },
          renderHTML: (a) => (a.pstyle ? { "data-style": a.pstyle } : {}),
        },
      },
    }];
  },
  addCommands() {
    return {
      applyStyle: (id: StyleId) => ({ chain, editor }) => {
        const c = chain().focus();
        if (id === "quote") return c.setParagraph().updateAttributes("paragraph", { pstyle: null }).toggleBlockquote().run();
        const out = editor.isActive("blockquote") ? c.lift("blockquote") : c;
        if (id === "h1" || id === "h2" || id === "h3") return out.setHeading({ level: Number(id[1]) as 1 | 2 | 3 }).run();
        return out.setParagraph().updateAttributes("paragraph", { pstyle: id === "normal" ? null : id }).run();
      },
    };
  },
});

export function currentStyle(e: Editor | null): StyleId {
  if (!e) return "normal";
  for (const l of [1, 2, 3] as const) if (e.isActive("heading", { level: l })) return `h${l}` as StyleId;
  if (e.isActive("blockquote")) return "quote";
  const p = e.getAttributes("paragraph").pstyle as StyleId | null;
  return p && PARAGRAPH_STYLES.has(p) ? p : "normal";
}

/** Toma el formato del texto seleccionado para redefinir un estilo («actualizar para que coincida»). */
export function styleFromSelection(e: Editor, current: StyleDef): StyleDef {
  const ts = e.getAttributes("textStyle") as { fontFamily?: string; fontSize?: string; color?: string };
  const size = ts.fontSize ? parseFloat(ts.fontSize) * (ts.fontSize.endsWith("px") ? 0.75 : 1) : current.size;
  const align = (["left", "center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a }) && a !== "left");
  return {
    ...current,
    font: ts.fontFamily || current.font,
    size: Number.isFinite(size) ? Math.round(size * 2) / 2 : current.size,
    color: ts.color && /^#[0-9a-f]{3,8}$/i.test(ts.color) ? ts.color : current.color,
    bold: e.isActive("bold") || current.bold,
    italic: e.isActive("italic") || current.italic,
    align: align ?? current.align,
  };
}
