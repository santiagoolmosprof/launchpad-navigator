import DOMPurify from "dompurify";
import mammoth from "mammoth";
import {
  AlignmentType,
  BorderStyle,
  CommentRangeEnd,
  CommentRangeStart,
  CommentReference,
  DeletedTextRun,
  InsertedTextRun,
  Document,
  ExternalHyperlink,
  Footer,
  FootnoteReferenceRun,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from "docx";
import { SCRIPT_LAYOUT, scriptToFolioHtml, type ScriptLike } from "@/suite/bridges/script-html";
import { newId, wrapAtelier, type AtelierFile } from "@/suite/storage/atelier";
import { cleanComments } from "@/suite/review/comments";
import { DEFAULT_PAGE_SETTINGS, folioEntry, generateDocId, MARGIN_PX, type FolioDocument, type FolioVersion } from "./documents";
import { splitChrome } from "./pagination";
import { cleanStyles, resolveStyle, STYLE_LIST, type StyleDef } from "./styles";

import { tt } from "@/suite/i18n";
export interface ImportResult {
  title: string;
  content: string;
  warnings: string[];
}

export function sanitizeDocumentHtml(html: string): string {
  const clean = DOMPurify.sanitize(html, {USE_PROFILES: {html: true}, ADD_ATTR: ["style", "colspan", "rowspan"]});
  const parsed = new DOMParser().parseFromString(clean, "text/html");
  // Imported external media must not make background requests or break offline use.
  parsed.querySelectorAll("img").forEach(img => {
    if (!/^data:image\/((png|jpeg|gif|webp|bmp);base64,|svg\+xml;charset=utf-8,)/i.test(img.getAttribute("src") ?? "")) img.remove();
  });
  return parsed.body.innerHTML;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, "").trim() || "Documento importado";
}

export async function importDocumentFile(file: File): Promise<ImportResult> {
  const name = file.name.toLowerCase();
  const title = stripExtension(file.name);

  if (name.endsWith(".docx")) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.convertToHtml({ arrayBuffer });
    const sanitized = sanitizeDocumentHtml(result.value);
    const warnings = result.messages.map((m) => m.message).slice(0, 3);
    return { title, content: sanitized || "<p></p>", warnings };
  }

  if (name.endsWith(".odt")) {
    const { importOdt } = await import("./formats");
    const r = await importOdt(await file.arrayBuffer());
    return { title: r.title || title, content: sanitizeDocumentHtml(r.html) || "<p></p>", warnings: [] };
  }

  if (name.endsWith(".md") || name.endsWith(".markdown")) {
    const { markdownToHtml } = await import("./formats");
    return { title, content: sanitizeDocumentHtml(markdownToHtml(await file.text())) || "<p></p>", warnings: [] };
  }

  if (name.endsWith(".html") || name.endsWith(".htm")) {
    const raw = await file.text();
    const parsed = new DOMParser().parseFromString(raw, "text/html");
    const bodyHtml = parsed.body?.innerHTML ?? raw;
    const sanitized = sanitizeDocumentHtml(bodyHtml);
    return { title, content: sanitized || "<p></p>", warnings: [] };
  }

  if (name.endsWith(".txt")) {
    const raw = await file.text();
    const lines = raw.replace(/\r\n/g, "\n").split("\n");
    const html = lines
      .map((line) => (line.trim() === "" ? "<p></p>" : `<p>${escapeHtml(line)}</p>`))
      .join("");
    return { title, content: html || "<p></p>", warnings: [] };
  }

  throw new Error(tt("Formato no compatible. Usa archivos .docx, .txt o .html."));
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function safeFilename(title: string, ext: string): string {
  const base = (title || "documento")
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return `${base || "documento"}.${ext}`;
}

export function exportDocumentToTxt(doc: FolioDocument) {
  const parsed = new DOMParser().parseFromString(doc.content, "text/html");
  const blocks: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent ?? "";
      if (txt) blocks.push(txt);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === "br") {
      blocks.push("\n");
      return;
    }
    if (tag === "li") blocks.push("• ");
    el.childNodes.forEach(walk);
    if (["p", "h1", "h2", "h3", "li", "tr", "blockquote", "div"].includes(tag)) {
      blocks.push("\n");
    }
  };
  parsed.body.childNodes.forEach(walk);
  const text = blocks.join("").replace(/\n{3,}/g, "\n\n").trim();
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  triggerDownload(blob, safeFilename(doc.title, "txt"));
}

interface RunStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  font?: string;
  allCaps?: boolean;
  size?: number;
  shading?: string;
  /** Cambio rastreado (control de cambios) al que pertenece el texto. */
  rev?: { kind: "ins" | "del"; id: number; author: string; date: string };
}

function normalizeHex(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (trimmed.startsWith("#")) {
    const hex = trimmed.slice(1);
    if (hex.length === 6) return hex.toUpperCase();
    if (hex.length === 3) {
      return hex
        .split("")
        .map((c) => c + c)
        .join("")
        .toUpperCase();
    }
  }
  const rgb = trimmed.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/i);
  if (rgb) {
    const r = Number(rgb[1]).toString(16).padStart(2, "0");
    const g = Number(rgb[2]).toString(16).padStart(2, "0");
    const b = Number(rgb[3]).toString(16).padStart(2, "0");
    return `${r}${g}${b}`.toUpperCase();
  }
  return undefined;
}

function parseAlignment(el: HTMLElement) {
  const align = el.style.textAlign;
  if (align === "center") return AlignmentType.CENTER;
  if (align === "right") return AlignmentType.RIGHT;
  if (align === "justify") return AlignmentType.JUSTIFIED;
  return AlignmentType.LEFT;
}

/** Notas al pie de la exportación en curso (Word las numera por orden de id). */
let footnoteSink: { text: string }[] | null = null;
/** Exportación en curso: ids numéricos de revisiones y rangos de comentarios. */
let docxSink: { revIds: Map<string, number>; commentIds: Map<string, number>; seen: Map<string, number>; total: Map<string, number> } | null = null;

type InlineRun = TextRun | ImageRun | ExternalHyperlink | FootnoteReferenceRun | InsertedTextRun | DeletedTextRun | CommentRangeStart | CommentRangeEnd;
function extractInlineChildren(node: Node, style: RunStyle = {}): InlineRun[] {
  const out: InlineRun[] = [];
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? "";
    if (text.length > 0) {
      const opts = {
          text,
          ...(style.bold ? { bold: true } : {}),
          ...(style.italics ? { italics: true } : {}),
          ...(style.underline ? { underline: { type: UnderlineType.SINGLE } } : {}),
          ...(style.strike ? { strike: true } : {}),
          ...(style.color ? { color: style.color } : {}),
          ...(style.size ? {size: style.size} : {}),
          ...(style.shading ? {shading: {fill: style.shading, type: ShadingType.CLEAR}} : {}),
          ...(style.allCaps ? { allCaps: true } : {}),
          ...(style.font ? { font: style.font } : {}),
      };
      const rev = style.rev;
      out.push(rev ? (rev.kind === "ins" ? new InsertedTextRun({ ...opts, id: rev.id, author: rev.author, date: rev.date }) : new DeletedTextRun({ ...opts, id: rev.id, author: rev.author, date: rev.date })) : new TextRun(opts));
    }
    return out;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return out;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === "br") {
    out.push(new TextRun({ break: 1 }));
    return out;
  }
  if (tag === "img" && el.hasAttribute("data-inline")) {
    // Ecuación: imagen PNG dentro de la línea, con su tamaño.
    const m = /^data:image\/png;base64,(.*)$/.exec(el.getAttribute("src") ?? "");
    if (m) {
      const bin = atob(m[1]!); const data = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
      out.push(new ImageRun({ type: "png", data, transformation: { width: Number(el.getAttribute("width")) || 40, height: Number(el.getAttribute("height")) || 16 }, altText: { title: tt("Ecuación"), description: el.getAttribute("alt") ?? "", name: "Ecuación" } }));
    }
    return out;
  }
  if (tag === "sup" && el.hasAttribute("data-footnote")) {
    if (footnoteSink) { footnoteSink.push({ text: el.getAttribute("data-footnote") ?? "" }); out.push(new FootnoteReferenceRun(footnoteSink.length)); }
    return out;
  }

  // Rango de un comentario (span[data-cref]): puede venir partido en varios elementos.
  const cref = tag === "span" ? el.getAttribute("data-cref") : null;
  if (cref && docxSink?.commentIds.has(cref)) {
    const n = docxSink.commentIds.get(cref)!;
    const k = (docxSink.seen.get(cref) ?? 0) + 1;
    docxSink.seen.set(cref, k);
    if (k === 1) out.push(new CommentRangeStart(n));
    el.childNodes.forEach((child) => out.push(...extractInlineChildren(child, style)));
    if (k === docxSink.total.get(cref)) out.push(new CommentRangeEnd(n), new TextRun({ children: [new CommentReference(n)] }));
    return out;
  }

  const nextStyle: RunStyle = { ...style };
  if ((tag === "ins" || tag === "del") && el.hasAttribute("data-tc") && docxSink) {
    const key = el.getAttribute("data-id") || `${tag}-${docxSink.revIds.size}`;
    if (!docxSink.revIds.has(key)) docxSink.revIds.set(key, 1000 + docxSink.revIds.size);
    const date = el.getAttribute("data-date") || new Date().toISOString();
    nextStyle.rev = { kind: tag, id: docxSink.revIds.get(key)!, author: el.getAttribute("data-author") || "Autor", date: date.replace(/\.\d+Z$/, "Z") };
    el.childNodes.forEach((child) => out.push(...extractInlineChildren(child, nextStyle)));
    return out;
  }
  if (tag === "strong" || tag === "b") nextStyle.bold = true;
  if (tag === "em" || tag === "i") nextStyle.italics = true;
  if (tag === "u") nextStyle.underline = true;
  if (tag === "s" || tag === "del" || tag === "strike") nextStyle.strike = true;
  const color = normalizeHex(el.style.color);
  if (color) nextStyle.color = color;
  if (el.style.fontFamily) nextStyle.font = el.style.fontFamily.split(",")[0]?.replace(/["']/g, "").trim() || "Arial";
  if (el.style.fontSize) {
    const numeric = parseFloat(el.style.fontSize);
    if (Number.isFinite(numeric)) nextStyle.size = Math.round(numeric * (el.style.fontSize.endsWith("px") ? 1.5 : 2));
  }
  const shading = normalizeHex(el.style.backgroundColor);
  if (shading) nextStyle.shading = shading;

  if (tag === "a") {
    const href = el.getAttribute("href") ?? "";
    const text = el.textContent ?? href;
    if (href) {
      out.push(
        new ExternalHyperlink({
          link: href,
          children: [
            new TextRun({
              text,
              style: "Hyperlink",
              underline: { type: UnderlineType.SINGLE },
              color: "1D4ED8",
              font: "Arial",
            }),
          ],
        }),
      );
      return out;
    }
  }

  el.childNodes.forEach((child) => {
    out.push(...extractInlineChildren(child, nextStyle));
  });
  return out;
}

function buildTable(el: HTMLElement, contentWidthDxa: number): Table {
  const rowEls = Array.from(el.querySelectorAll("tr"));
  const maxCols = Math.max(
    1,
    ...rowEls.map((r) => r.querySelectorAll("th, td").length),
  );
  const colWidth = Math.floor(contentWidthDxa / maxCols);
  const columnWidths = Array.from({ length: maxCols }, () => colWidth);
  const border = { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" };
  const borders = { top: border, bottom: border, left: border, right: border };

  const rows = rowEls.map((rowEl) => {
    const cellEls = Array.from(rowEl.querySelectorAll("th, td"));
    const cells = cellEls.map((cellEl) => {
      const isHeader = cellEl.tagName.toLowerCase() === "th";
      const runs = extractInlineChildren(cellEl, isHeader ? { bold: true } : {});
      return new TableCell({
        width: { size: colWidth, type: WidthType.DXA },
        borders,
        ...(isHeader ? { shading: { fill: "EEF2F6", type: ShadingType.CLEAR } } : {}),
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        children: [new Paragraph({ children: runs.length ? runs : [new TextRun("")] })],
      });
    });
    return new TableRow({ children: cells });
  });

  return new Table({
    width: { size: colWidth * maxCols, type: WidthType.DXA },
    columnWidths,
    rows,
  });
}

export async function exportDocumentToDocx(doc: FolioDocument) {
  const parsed = new DOMParser().parseFromString(doc.content, "text/html");
  const isA4 = doc.pageSettings.size === "a4";
  const isLandscape = doc.pageSettings.orientation === "landscape";
  const pageW = isA4 ? 11906 : 12240;
  const pageH = isA4 ? 16838 : 15840;
  const marginDxa = MARGIN_PX[doc.pageSettings.margins].dxa;
  const contentWidthDxa = (isLandscape ? pageH : pageW) - marginDxa * 2;

  const children: (Paragraph | Table | TableOfContents)[] = [];
  const footnotes: { text: string }[] = [];
  footnoteSink = footnotes;
  // Comentarios: ids numéricos de Word (las respuestas son comentarios hijos).
  const commentIds = new Map<string, number>();
  const total = new Map<string, number>();
  parsed.querySelectorAll("span[data-cref]").forEach((el) => { const id = el.getAttribute("data-cref")!; total.set(id, (total.get(id) ?? 0) + 1); });
  const wordComments: { id: number; author: string; initials: string; date?: Date; resolved?: boolean; parentId?: number; children: Paragraph[] }[] = [];
  const toDate = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? undefined : d; };
  const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
  for (const c of doc.comments ?? []) {
    if (c.orphan || !total.has(c.id)) continue;
    const n = wordComments.length;
    commentIds.set(c.id, n);
    wordComments.push({ id: n, author: c.author || "Autor", initials: initialsOf(c.author), date: toDate(c.date), ...(c.resolved ? { resolved: true } : {}), children: [new Paragraph({ children: [new TextRun(c.text)] })] });
    for (const r of c.replies) wordComments.push({ id: wordComments.length, parentId: n, author: r.author || "Autor", initials: initialsOf(r.author), date: toDate(r.date), children: [new Paragraph({ children: [new TextRun(r.text)] })] });
  }
  docxSink = { revIds: new Map(), commentIds, seen: new Map(), total };
  let hasToc = false;

  const pushBlock = async (el: HTMLElement) => {
    const tag = el.tagName.toLowerCase();
    if (el.hasAttribute("data-page-break")) { children.push(new Paragraph({ children: [new PageBreak()] })); return; }
    if (el.hasAttribute("data-toc")) {
      hasToc = true;
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Índice")] }));
      children.push(new TableOfContents("Índice", { hyperlink: true, headingStyleRange: "1-3" }));
      return;
    }
    if (tag === "img") {
      const src = el.getAttribute("src") ?? "";
      if (!src.startsWith("data:image/")) return;
      const data = new Uint8Array(await (await fetch(src)).arrayBuffer());
      const bitmap = await createImageBitmap(new Blob([data]));
      const width = Math.min(bitmap.width, contentWidthDxa / 15);
      const height = bitmap.height * width / bitmap.width;
      let imageData = data;
      let type: "png" | "jpg" | "gif" | "bmp" = src.startsWith("data:image/jpeg") ? "jpg" : src.startsWith("data:image/gif") ? "gif" : src.startsWith("data:image/bmp") ? "bmp" : "png";
      if (src.startsWith("data:image/webp")) {
        const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
        canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
        imageData = new Uint8Array(await (await fetch(canvas.toDataURL("image/png"))).arrayBuffer());
        type = "png";
      }
      bitmap.close();
      children.push(new Paragraph({children: [new ImageRun({type, data: imageData, transformation: {width, height}, altText: {title: el.getAttribute("alt") ?? tt("Imagen"), description: el.getAttribute("alt") ?? tt("Imagen del documento"), name: "Imagen"}})]}));
      return;
    }
    if (tag === "blockquote" && el.querySelector(":scope > p")) {
      for (const p of Array.from(el.querySelectorAll(":scope > p"))) children.push(new Paragraph({ style: "Quote", children: extractInlineChildren(p) }));
      return;
    }
    if (tag === "h1" || tag === "h2" || tag === "h3") {
      const heading =
        tag === "h1"
          ? HeadingLevel.HEADING_1
          : tag === "h2"
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3;
      children.push(
        new Paragraph({
          heading,
          ...(el.style.textAlign ? { alignment: parseAlignment(el) } : {}),
          children: extractInlineChildren(el),
        }),
      );
      return;
    }
    if (tag === "ul" || tag === "ol") {
      const reference = tag === "ul" ? "folio-bullets" : "folio-numbers";
      Array.from(el.children).forEach((li) => {
        if (li.tagName.toLowerCase() === "li") {
          children.push(
            new Paragraph({
              numbering: { reference, level: 0 },
              children: extractInlineChildren(li),
            }),
          );
        }
      });
      return;
    }
    if (tag === "table") {
      children.push(buildTable(el, contentWidthDxa));
      return;
    }
    if (tag === "hr") {
      children.push(
        new Paragraph({
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1", space: 1 } },
          children: [],
        }),
      );
      return;
    }
    if (tag === "blockquote") {
      children.push(
        new Paragraph({
          style: "Quote",
          children: extractInlineChildren(el),
        }),
      );
      return;
    }
    const script = el.getAttribute("data-script");
    const layout = script ? SCRIPT_LAYOUT[script] : undefined;
    if (layout) {
      const inch = 1440;
      const runs = extractInlineChildren(el, { font: "Courier New", size: 24, allCaps: layout.upper, bold: layout.bold, italics: layout.italic });
      children.push(new Paragraph({
        alignment: layout.align === "right" ? AlignmentType.RIGHT : layout.align === "center" ? AlignmentType.CENTER : AlignmentType.LEFT,
        spacing: { before: layout.before ? 240 : 0, after: 0, line: 240 },
        indent: { left: Math.round(layout.left * inch), right: Math.round(layout.right * inch) },
        keepNext: script === "character" || script === "sceneHeading" || script === "parenthetical",
        children: runs.length ? runs : [new TextRun("")],
      }));
      return;
    }
    const named = el.getAttribute("data-style");
    const wordStyle = named ? STYLE_LIST.find((x) => x.id === named)?.word : undefined;
    const runs = extractInlineChildren(el);
    const line = Number(el.style.lineHeight);
    const indentPx = parseFloat(el.style.marginLeft);
    children.push(
      new Paragraph({
        ...(wordStyle ? { style: wordStyle } : {}),
        ...(el.style.textAlign ? { alignment: parseAlignment(el) } : {}),
        ...(Number.isFinite(line) && line > 0 ? { spacing: { line: Math.round(line * 240) } } : {}),
        ...(Number.isFinite(indentPx) && indentPx > 0 ? {indent: {left: Math.round(indentPx * 15)}} : {}),
        children: runs.length ? runs : [new TextRun("")],
      }),
    );
  };

  try {
    for (const node of Array.from(parsed.body.childNodes)) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        await pushBlock(node as HTMLElement);
      } else if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim()) {
        children.push(new Paragraph({ children: [new TextRun(node.textContent ?? "")] }));
      }
    }
  } finally { footnoteSink = null; docxSink = null; }

  if (children.length === 0) {
    children.push(new Paragraph({ children: [new TextRun("")] }));
  }

  const ps = doc.pageSettings;
  const normal = resolveStyle("normal", doc.styles);
  const chrome = (text: string | undefined, Kind: typeof Header | typeof Footer) => {
    if (!text?.trim()) return undefined;
    const [l, c, r] = splitChrome(text);
    const usable = contentWidthDxa;
    return new Kind({ children: [new Paragraph({
      tabStops: [{ type: "center", position: Math.round(usable / 2) }, { type: "right", position: usable }],
      children: [l, c, r].flatMap((part, i) => [...(i ? [new TextRun({ text: "\t", font: "Arial", size: 18 })] : []), ...fieldRuns(part, doc.title)]),
    })] });
  };
  const header = chrome(ps.header, Header);
  const footer = chrome(ps.footer, Footer);
  const empty = (Kind: typeof Header | typeof Footer) => new Kind({ children: [new Paragraph("")] });

  const wordDoc = new Document({
    ...(hasToc ? { features: { updateFields: true } } : {}),
    ...(wordComments.length ? { comments: { children: wordComments } } : {}),
    footnotes: Object.fromEntries(footnotes.map((f, i) => [i + 1, { children: [new Paragraph({ children: [new TextRun({ text: f.text, font: "Arial", size: 18 })] })] }])),
    styles: {
      default: { document: { run: wordRun(normal), paragraph: wordPara(normal) } },
      paragraphStyles: STYLE_LIST.filter((x) => x.id !== "normal").map((x) => {
        const d = resolveStyle(x.id, doc.styles);
        const level = x.id === "h1" ? 0 : x.id === "h2" ? 1 : x.id === "h3" ? 2 : undefined;
        return {
          id: x.word, name: x.id.startsWith("h") ? `Heading ${x.id[1]}` : x.word, basedOn: "Normal", next: "Normal", quickFormat: true,
          run: wordRun(d),
          paragraph: { ...wordPara(d), ...(level !== undefined ? { outlineLevel: level, keepNext: true } : {}), ...(x.id === "quote" ? { indent: { left: 720 } } : {}) },
        };
      }),
    },
    numbering: {
      config: [
        {
          reference: "folio-bullets",
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: "•",
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 720, hanging: 360 } } },
            },
          ],
        },
        {
          reference: "folio-numbers",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 720, hanging: 360 } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        ...(header ? { headers: { default: header, ...(ps.differentFirst ? { first: empty(Header) } : {}) } } : {}),
        ...(footer ? { footers: { default: footer, ...(ps.differentFirst ? { first: empty(Footer) } : {}) } } : {}),
        properties: {
          ...(ps.differentFirst ? { titlePage: true } : {}),
          page: {
            size: {
              width: pageW,
              height: pageH,
              orientation: isLandscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: {
              top: marginDxa,
              right: marginDxa,
              bottom: marginDxa,
              left: marginDxa,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(wordDoc);
  triggerDownload(blob, safeFilename(doc.title, "docx"));
}
/** Definición de estilo de Folio → propiedades de Word. */
const firstFont = (f: string) => f.split(",")[0]!.replace(/["']/g, "").trim() || "Arial";
function wordRun(d: StyleDef) {
  return { font: firstFont(d.font), size: Math.round(d.size * 2), color: d.color.replace("#", "").toUpperCase().slice(0, 6), bold: d.bold, italics: d.italic, allCaps: d.upper };
}
function wordPara(d: StyleDef) {
  const al = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED, "": undefined }[d.align];
  return { spacing: { before: Math.round(d.before * 20), after: Math.round(d.after * 20) }, ...(al ? { alignment: al } : {}) };
}

/** Texto de encabezado o pie con sus campos: el número de página lo pone Word. */
function fieldRuns(text: string, title: string): TextRun[] {
  const date = new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  return text.split(/(\{página\}|\{páginas\})/).filter(Boolean).map((part) => {
    if (part === "{página}") return new TextRun({ children: [PageNumber.CURRENT], font: "Arial", size: 18, color: "6B6B72" });
    if (part === "{páginas}") return new TextRun({ children: [PageNumber.TOTAL_PAGES], font: "Arial", size: 18, color: "6B6B72" });
    return new TextRun({ text: part.replace(/\{título\}/g, title).replace(/\{fecha\}/g, date), font: "Arial", size: 18, color: "6B6B72" });
  });
}

/* ---------- Formato común de la suite (.atelier) ---------- */

const validSettings = (p: unknown): p is FolioDocument["pageSettings"] => {
  const s = p as Record<string, unknown> | null;
  return !!s && ["a4", "letter"].includes(String(s.size)) && ["portrait", "landscape"].includes(String(s.orientation)) && ["normal", "narrow", "wide"].includes(String(s.margins));
};
/** Copia solo los ajustes conocidos (los encabezados son texto plano, nunca HTML). */
const cleanSettings = (s: FolioDocument["pageSettings"]): FolioDocument["pageSettings"] => ({
  size: s.size, orientation: s.orientation, margins: s.margins,
  ...(typeof s.header === "string" ? { header: s.header.slice(0, 500) } : {}),
  ...(typeof s.footer === "string" ? { footer: s.footer.slice(0, 500) } : {}),
  ...(s.differentFirst === true ? { differentFirst: true } : {}),
});

/** Versiones de un .atelier: HTML saneado, como el contenido principal. */
export function cleanFolioVersions(v: unknown): FolioVersion[] {
  if (!Array.isArray(v)) return [];
  const str = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  return v.filter((x) => x && typeof x === "object" && typeof x.content === "string").slice(-100).map((x) => ({
    id: str(x.id, 80) || generateDocId(), name: str(x.name, 200) || "Versión", date: str(x.date, 40), auto: x.auto === true || undefined,
    title: str(x.title, 300), content: sanitizeDocumentHtml(x.content) || "<p></p>",
  }));
}

export function folioToAtelier(doc: FolioDocument): AtelierFile<{ content: string; pageSettings: FolioDocument["pageSettings"]; styles?: FolioDocument["styles"]; comments?: FolioDocument["comments"]; versions?: FolioDocument["versions"]; trackChanges?: boolean }> {
  return wrapAtelier("folio", { id: doc.id, title: doc.title, createdAt: doc.createdAt, updatedAt: doc.updatedAt, preview: folioEntry(doc).preview }, {
    content: doc.content, pageSettings: doc.pageSettings,
    ...(doc.styles ? { styles: doc.styles } : {}),
    ...(doc.comments?.length ? { comments: doc.comments } : {}),
    ...(doc.versions?.length ? { versions: doc.versions } : {}),
    ...(doc.trackChanges ? { trackChanges: true } : {}),
  });
}

/**
 * Convierte un .atelier en documento de Folio. Abre documentos de Folio y también guiones
 * (como documento con formato de guion). El HTML se sanea siempre: el archivo viene de fuera.
 */
export function folioFromAtelier(f: AtelierFile): FolioDocument {
  const now = new Date().toISOString();
  if (f.kind === "folio") {
    const p = f.payload as { content?: unknown; pageSettings?: unknown; styles?: unknown; comments?: unknown; versions?: unknown };
    if (typeof p.content !== "string") throw new Error(tt("El documento de Folio está dañado."));
    const styles = cleanStyles(p.styles);
    const comments = cleanComments(p.comments);
    const versions = cleanFolioVersions(p.versions);
    return {
      ...(styles ? { styles } : {}),
      ...(comments.length ? { comments } : {}),
      ...(versions.length ? { versions } : {}),
      ...((p as { trackChanges?: unknown }).trackChanges === true ? { trackChanges: true } : {}),
      id: f.id, title: f.title || tt("Documento sin título"),
      content: sanitizeDocumentHtml(p.content) || "<p></p>",
      pageSettings: validSettings(p.pageSettings) ? cleanSettings(p.pageSettings) : { ...DEFAULT_PAGE_SETTINGS },
      createdAt: f.createdAt, updatedAt: f.updatedAt,
    };
  }
  if (f.kind === "guion") {
    const p = f.payload as { blocks?: unknown; author?: unknown };
    if (!Array.isArray(p.blocks)) throw new Error(tt("El guion está dañado."));
    const blocks = p.blocks.filter((b): b is ScriptLike => !!b && typeof b === "object" && typeof (b as ScriptLike).type === "string" && typeof (b as ScriptLike).text === "string");
    return {
      id: newId("folio"), title: f.title || tt("Guion"),
      content: sanitizeDocumentHtml(scriptToFolioHtml(f.title, typeof p.author === "string" ? p.author : "", blocks)),
      pageSettings: { size: "letter", orientation: "portrait", margins: "normal" },
      createdAt: now, updatedAt: now,
    };
  }
  throw new Error(tt("Este archivo es un dibujo de Vector: ábrelo en Vector."));
}
