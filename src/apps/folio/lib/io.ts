import DOMPurify from "dompurify";
import mammoth from "mammoth";
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from "docx";
import { SCRIPT_LAYOUT, scriptToFolioHtml, type ScriptLike } from "@/suite/bridges/script-html";
import { newId, wrapAtelier, type AtelierFile } from "@/suite/storage/atelier";
import { DEFAULT_PAGE_SETTINGS, folioEntry, MARGIN_PX, type FolioDocument } from "./documents";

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
    if (!/^data:image\/(png|jpeg|gif|webp|bmp);base64,/i.test(img.getAttribute("src") ?? "")) img.remove();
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

  throw new Error("Formato no compatible. Usa archivos .docx, .txt o .html.");
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function safeFilename(title: string, ext: string): string {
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

function extractInlineChildren(node: Node, style: RunStyle = {}): (TextRun | ExternalHyperlink)[] {
  const out: (TextRun | ExternalHyperlink)[] = [];
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? "";
    if (text.length > 0) {
      out.push(
        new TextRun({
          text,
          ...(style.bold ? { bold: true } : {}),
          ...(style.italics ? { italics: true } : {}),
          ...(style.underline ? { underline: { type: UnderlineType.SINGLE } } : {}),
          ...(style.strike ? { strike: true } : {}),
          ...(style.color ? { color: style.color } : {}),
          ...(style.size ? {size: style.size} : {}),
          ...(style.shading ? {shading: {fill: style.shading, type: ShadingType.CLEAR}} : {}),
          ...(style.allCaps ? { allCaps: true } : {}),
          font: style.font ?? "Arial",
        }),
      );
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

  const nextStyle: RunStyle = { ...style };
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

  const children: (Paragraph | Table)[] = [];

  const pushBlock = async (el: HTMLElement) => {
    const tag = el.tagName.toLowerCase();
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
      children.push(new Paragraph({children: [new ImageRun({type, data: imageData, transformation: {width, height}, altText: {title: el.getAttribute("alt") ?? "Imagen", description: el.getAttribute("alt") ?? "Imagen del documento", name: "Imagen"}})]}));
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
          alignment: parseAlignment(el),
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
          indent: { left: 720 },
          children: extractInlineChildren(el, { italics: true, color: "475569" }),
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
    const runs = extractInlineChildren(el);
    const line = Number(el.style.lineHeight);
    const indentPx = parseFloat(el.style.marginLeft);
    children.push(
      new Paragraph({
        alignment: parseAlignment(el),
        spacing: {after: 140, ...(Number.isFinite(line) && line > 0 ? {line: Math.round(line * 240)} : {})},
        ...(Number.isFinite(indentPx) && indentPx > 0 ? {indent: {left: Math.round(indentPx * 15)}} : {}),
        children: runs.length ? runs : [new TextRun("")],
      }),
    );
  };

  for (const node of Array.from(parsed.body.childNodes)) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      await pushBlock(node as HTMLElement);
    } else if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim()) {
      children.push(new Paragraph({ children: [new TextRun(node.textContent ?? "")] }));
    }
  }

  if (children.length === 0) {
    children.push(new Paragraph({ children: [new TextRun("")] }));
  }

  const wordDoc = new Document({
    styles: {
      default: { document: { run: { font: "Arial", size: 22 } } },
      paragraphStyles: [
        {
          id: "Heading1",
          name: "Heading 1",
          basedOn: "Normal",
          next: "Normal",
          quickFormat: true,
          run: { size: 36, bold: true, font: "Arial", color: "1E293B" },
          paragraph: { spacing: { before: 240, after: 140 }, outlineLevel: 0 },
        },
        {
          id: "Heading2",
          name: "Heading 2",
          basedOn: "Normal",
          next: "Normal",
          quickFormat: true,
          run: { size: 28, bold: true, font: "Arial", color: "1E3A5F" },
          paragraph: { spacing: { before: 200, after: 100 }, outlineLevel: 1 },
        },
        {
          id: "Heading3",
          name: "Heading 3",
          basedOn: "Normal",
          next: "Normal",
          quickFormat: true,
          run: { size: 24, bold: true, font: "Arial", color: "334155" },
          paragraph: { spacing: { before: 160, after: 80 }, outlineLevel: 2 },
        },
      ],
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
        properties: {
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
/* ---------- Formato común de la suite (.atelier) ---------- */

const validSettings = (p: unknown): p is FolioDocument["pageSettings"] => {
  const s = p as Record<string, unknown> | null;
  return !!s && ["a4", "letter"].includes(String(s.size)) && ["portrait", "landscape"].includes(String(s.orientation)) && ["normal", "narrow", "wide"].includes(String(s.margins));
};

export function folioToAtelier(doc: FolioDocument): AtelierFile<{ content: string; pageSettings: FolioDocument["pageSettings"] }> {
  return wrapAtelier("folio", { id: doc.id, title: doc.title, createdAt: doc.createdAt, updatedAt: doc.updatedAt, preview: folioEntry(doc).preview }, { content: doc.content, pageSettings: doc.pageSettings });
}

/**
 * Convierte un .atelier en documento de Folio. Abre documentos de Folio y también guiones
 * (como documento con formato de guion). El HTML se sanea siempre: el archivo viene de fuera.
 */
export function folioFromAtelier(f: AtelierFile): FolioDocument {
  const now = new Date().toISOString();
  if (f.kind === "folio") {
    const p = f.payload as { content?: unknown; pageSettings?: unknown };
    if (typeof p.content !== "string") throw new Error("El documento de Folio está dañado.");
    return {
      id: f.id, title: f.title || "Documento sin título",
      content: sanitizeDocumentHtml(p.content) || "<p></p>",
      pageSettings: validSettings(p.pageSettings) ? { ...p.pageSettings } : { ...DEFAULT_PAGE_SETTINGS },
      createdAt: f.createdAt, updatedAt: f.updatedAt,
    };
  }
  if (f.kind === "guion") {
    const p = f.payload as { blocks?: unknown; author?: unknown };
    if (!Array.isArray(p.blocks)) throw new Error("El guion está dañado.");
    const blocks = p.blocks.filter((b): b is ScriptLike => !!b && typeof b === "object" && typeof (b as ScriptLike).type === "string" && typeof (b as ScriptLike).text === "string");
    return {
      id: newId("folio"), title: f.title || "Guion",
      content: sanitizeDocumentHtml(scriptToFolioHtml(f.title, typeof p.author === "string" ? p.author : "", blocks)),
      pageSettings: { size: "letter", orientation: "portrait", margins: "normal" },
      createdAt: now, updatedAt: now,
    };
  }
  throw new Error("Este archivo es un dibujo de Vector: ábrelo en Vector.");
}
