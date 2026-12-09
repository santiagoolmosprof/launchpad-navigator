/**
 * Puente entre Guion y las apps de texto (Folio, Word, Google Docs…): convierte elementos de
 * guion en párrafos HTML que conservan su tipo (`data-script`) y su maquetación estándar, y al
 * revés. Así un guion enviado a Folio, copiado y pegado de vuelta en Guion recupera sus elementos.
 *
 * Las sangrías están en pulgadas sobre una página con márgenes de 1": el resultado es el formato
 * habitual de guion (acción a 1,5" del borde, personaje a 3,7", diálogo de 2,5" a 6").
 */
export type ScriptElementType =
  | "sceneHeading" | "action" | "character" | "parenthetical" | "dialogue" | "transition" | "shot"
  | "centered" | "lyrics" | "section" | "synopsis" | "note" | "pageBreak" | "sound" | "music" | "panel" | "caption" | "sfx";

export type ScriptLike = { type: ScriptElementType | string; text: string };

export type ScriptLayout = { left: number; right: number; align?: "right" | "center"; upper?: boolean; bold?: boolean; italic?: boolean; before?: number };

export const SCRIPT_LAYOUT: Record<string, ScriptLayout> = {
  sceneHeading: { left: 0.5, right: 0, upper: true, bold: true, before: 1 },
  action: { left: 0.5, right: 0, before: 1 },
  character: { left: 2.7, right: 0, upper: true, before: 1 },
  parenthetical: { left: 2.1, right: 2.0 },
  dialogue: { left: 1.5, right: 1.5 },
  transition: { left: 0.5, right: 0, align: "right", upper: true, before: 1 },
  shot: { left: 0.5, right: 0, upper: true, before: 1 },
  centered: { left: 0.5, right: 0, align: "center", before: 1 },
  lyrics: { left: 1.5, right: 1.5, italic: true },
  sound: { left: 0.5, right: 0, upper: true, before: 1 },
  music: { left: 0.5, right: 0, italic: true, before: 1 },
  panel: { left: 0.5, right: 0, upper: true, bold: true, before: 1 },
  caption: { left: 1.5, right: 0, before: 1 },
  sfx: { left: 1.5, right: 0, upper: true, bold: true, before: 1 },
};

export const SCRIPT_TYPES = new Set<string>(["sceneHeading", "action", "character", "parenthetical", "dialogue", "transition", "shot", "centered", "lyrics", "section", "synopsis", "note", "pageBreak", "sound", "music", "panel", "caption", "sfx"]);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lines = (s: string) => esc(s).replace(/\n/g, "<br>");

/** Estilo en línea equivalente (para pegar en Word o Google Docs, que no conocen las clases). */
export function scriptInlineStyle(type: string): string {
  const l = SCRIPT_LAYOUT[type];
  if (!l) return "";
  return [
    "font-family: 'Courier Prime', 'Courier New', Courier, monospace",
    "font-size: 12pt",
    `margin: ${l.before ? "12pt" : "0"} ${l.right}in 0 ${l.left}in`,
    l.align ? `text-align: ${l.align}` : "",
    l.upper ? "text-transform: uppercase" : "",
    l.bold ? "font-weight: bold" : "",
    l.italic ? "font-style: italic" : "",
  ].filter(Boolean).join("; ");
}

/** Bloques de guion → HTML. Notas y sinopsis se omiten salvo que se pidan. */
export function scriptBlocksToHtml(blocks: ScriptLike[], opts: { inlineStyles?: boolean; notes?: boolean } = {}): string {
  return blocks.map((b) => {
    if (b.type === "pageBreak") return "<hr>";
    if (b.type === "section") return `<h2>${lines(b.text)}</h2>`;
    if (b.type === "note" || b.type === "synopsis") {
      return opts.notes ? `<p data-script="${b.type}"><em>${lines(b.text)}</em></p>` : "";
    }
    const type = SCRIPT_LAYOUT[b.type] ? b.type : "action";
    const text = SCRIPT_LAYOUT[type].upper ? b.text.toUpperCase() : b.text;
    const style = opts.inlineStyles ? ` style="${scriptInlineStyle(type)}"` : "";
    return `<p data-script="${type}"${style}>${lines(text)}</p>`;
  }).join("");
}

/** Texto plano con la sangría aproximada del guion (para pegar en cualquier sitio). */
export function scriptBlocksToText(blocks: ScriptLike[]): string {
  const pad = (n: number) => " ".repeat(Math.round(n * 10));
  const out: string[] = [];
  for (const b of blocks) {
    if (b.type === "note" || b.type === "synopsis" || b.type === "pageBreak") continue;
    const l = SCRIPT_LAYOUT[b.type];
    const text = l?.upper ? b.text.toUpperCase() : b.text;
    if (l?.before && out.length) out.push("");
    const indent = l && !l.align ? pad(l.left - 0.5) : l?.align === "right" ? pad(4.5) : l?.align === "center" ? pad(2.5) : "";
    out.push(...text.split("\n").map((t) => indent + t));
  }
  return out.join("\n");
}

/** HTML (de Folio, de un guion copiado…) → bloques de guion, si trae elementos marcados. */
export function htmlToScriptBlocks(html: string): ScriptLike[] | null {
  if (typeof DOMParser === "undefined" || !/data-script=/.test(html)) return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out: ScriptLike[] = [];
  doc.body.querySelectorAll("[data-script], h1, h2, h3, hr").forEach((el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === "hr") { out.push({ type: "pageBreak", text: "" }); return; }
    if (/^h[1-3]$/.test(tag)) { out.push({ type: "section", text: (el.textContent ?? "").trim() }); return; }
    const type = el.getAttribute("data-script") ?? "action";
    const text = Array.from(el.childNodes).map((n) => (n.nodeName === "BR" ? "\n" : n.textContent ?? "")).join("");
    out.push({ type: SCRIPT_TYPES.has(type) ? type : "action", text });
  });
  return out.length ? out : null;
}

/** Guion completo → documento de Folio (portada sencilla + guion). */
export function scriptToFolioHtml(title: string, author: string, blocks: ScriptLike[]): string {
  const cover = `<h1 style="text-align: center">${esc(title || "Sin título")}</h1>`
    + (author ? `<p style="text-align: center">Escrito por</p><p style="text-align: center">${esc(author)}</p>` : "")
    + "<hr>";
  return cover + scriptBlocksToHtml(blocks);
}
