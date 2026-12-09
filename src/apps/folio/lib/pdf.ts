/**
 * PDF directo de Folio (sin el diálogo de impresión): maqueta el documento con jsPDF, con texto real
 * seleccionable, estilos del documento, listas, tablas, imágenes, notas al pie, índice con números de
 * página, saltos y encabezado/pie con campos. Dos pasadas: la primera averigua en qué página cae cada título.
 */
import type { jsPDF as JsPDF } from "jspdf";
import { SCRIPT_LAYOUT } from "@/suite/bridges/script-html";
import { MARGIN_PX, type FolioDocument } from "./documents";
import { fillFields, splitChrome } from "./pagination";
import { resolveStyle, type StyleDef, type StyleId } from "./styles";

type Family = "helvetica" | "times" | "courier";
interface RunStyle { family: Family; bold: boolean; italic: boolean; underline: boolean; strike: boolean; size: number; color: string; link?: string; sup?: boolean }
/** Imagen dentro de la línea (ecuaciones): medidas en pt y bajada bajo la línea base. */
interface InlineImage { src: string; w: number; h: number; drop: number }
interface Run { text: string; style: RunStyle; note?: string; image?: InlineImage }
interface Para {
  kind: "para"; runs: Run[]; align: "left" | "center" | "right" | "justify"; indent: number; right: number;
  before: number; after: number; lineHeight: number; marker?: string; quote?: boolean; heading?: number; keepNext?: boolean; code?: boolean;
}
type Block = Para
  | { kind: "table"; rows: { header: boolean; cells: Para[][] }[] }
  | { kind: "image"; src: string; width: number; height: number }
  | { kind: "hr" } | { kind: "break" } | { kind: "toc" };

const familyOf = (font: string): Family => (/mono|courier/i.test(font) ? "courier" : /serif|georgia|times/i.test(font) && !/sans/i.test(font) ? "times" : "helvetica");
const hex = (c: string) => (/^#[0-9a-f]{6}/i.test(c) ? c.slice(0, 7) : /^#[0-9a-f]{3}$/i.test(c) ? `#${c.slice(1).split("").map((x) => x + x).join("")}` : rgbHex(c) ?? "#1e2330");
const rgbHex = (c: string) => { const m = c.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i); return m ? `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("")}` : null; };
/** Las fuentes estándar de PDF usan WinAnsi: lo que no cabe ahí se sustituye para no romper el texto. */
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ•–—˜™š›œžŸ");
const winAnsi = (t: string) => Array.from(t.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2212/g, "-"))
  .map((ch) => (ch.charCodeAt(0) <= 0xff || WIN_ANSI_EXTRA.has(ch) ? ch : "?")).join("");

const runStyleOf = (d: StyleDef): RunStyle => ({ family: familyOf(d.font), bold: d.bold, italic: d.italic, underline: false, strike: false, size: d.size, color: d.color });

function collectRuns(node: Node, st: RunStyle, upper: boolean, out: Run[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    const t = (node.textContent ?? "").replace(/\s+/g, " ");
    if (t) out.push({ text: upper ? t.toUpperCase() : t, style: st });
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === "br") { out.push({ text: "\n", style: st }); return; }
  if (tag === "sup" && el.hasAttribute("data-footnote")) { out.push({ text: "", style: { ...st, sup: true }, note: el.getAttribute("data-footnote") ?? "" }); return; }
  if (tag === "img") {
    // Ecuaciones: imagen en la línea, con su tamaño y su bajada (el resto de imágenes van aparte).
    const src = el.getAttribute("src") ?? "";
    const w = Number(el.getAttribute("width")), h = Number(el.getAttribute("height"));
    if (el.hasAttribute("data-inline") && src.startsWith("data:image/") && w && h) out.push({ text: "", style: st, image: { src, w: w * 0.75, h: h * 0.75, drop: Math.max(0, -Number(el.getAttribute("data-valign") || 0)) * 0.75 } });
    return;
  }
  const next: RunStyle = { ...st };
  if (tag === "strong" || tag === "b") next.bold = true;
  if (tag === "em" || tag === "i") next.italic = true;
  if (tag === "u") next.underline = true;
  if (tag === "s" || tag === "del" || tag === "strike") next.strike = true;
  if (tag === "a") { next.link = el.getAttribute("href") ?? undefined; next.color = "#1d4ed8"; next.underline = true; }
  if (tag === "code") next.family = "courier";
  if (el.style.color) next.color = hex(el.style.color);
  if (el.style.fontFamily) next.family = familyOf(el.style.fontFamily);
  if (el.style.fontSize) { const n = parseFloat(el.style.fontSize); if (Number.isFinite(n)) next.size = el.style.fontSize.endsWith("px") ? n * 0.75 : n; }
  el.childNodes.forEach((c) => collectRuns(c, next, upper, out));
}

function toBlocks(html: string, styles: FolioDocument["styles"]): Block[] {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  const out: Block[] = [];
  const para = (el: HTMLElement, id: StyleId, extra: Partial<Para> = {}): Para => {
    const d = resolveStyle(id, styles);
    const runs: Run[] = [];
    el.childNodes.forEach((c) => collectRuns(c, runStyleOf(d), d.upper, runs));
    const align = (el.style.textAlign || d.align || "left") as Para["align"];
    const indent = (parseFloat(el.style.marginLeft) || 0) * 0.75;
    const lh = parseFloat(el.style.lineHeight);
    return { kind: "para", runs, align, indent, right: 0, before: d.before, after: d.after, lineHeight: Number.isFinite(lh) && lh > 0 ? lh : id.startsWith("h") || id === "title" ? 1.25 : 1.5, ...extra };
  };
  const list = (el: HTMLElement, level: number) => {
    let n = 0;
    for (const li of Array.from(el.children)) {
      if (li.tagName !== "LI") continue;
      n += 1;
      const marker = el.tagName === "OL" ? `${n}.` : level % 2 ? "◦" : "•";
      let first = true;
      for (const c of Array.from(li.childNodes)) {
        if (c.nodeType === Node.ELEMENT_NODE && /^(UL|OL)$/.test((c as HTMLElement).tagName)) { list(c as HTMLElement, level + 1); continue; }
        const holder = c.nodeType === Node.ELEMENT_NODE && (c as HTMLElement).tagName === "P" ? (c as HTMLElement) : (() => { const s = document.createElement("span"); s.append(c.cloneNode(true)); return s; })();
        if (!holder.textContent?.trim() && !first) continue;
        out.push(para(holder, "normal", { indent: 18 * (level + 1), marker: first ? marker : undefined, before: 0, after: 3 }));
        first = false;
      }
    }
    const last = out[out.length - 1];
    if (last?.kind === "para" && level === 0) last.after = Math.max(last.after, 7);
  };
  for (const node of Array.from(body.children) as HTMLElement[]) {
    const tag = node.tagName.toLowerCase();
    if (node.hasAttribute("data-page-break")) { out.push({ kind: "break" }); continue; }
    if (node.hasAttribute("data-toc")) { out.push({ kind: "toc" }); continue; }
    if (/^h[1-3]$/.test(tag)) { out.push(para(node, tag as StyleId, { heading: Number(tag[1]), keepNext: true })); continue; }
    if (tag === "p") {
      const script = node.getAttribute("data-script");
      const layout = script ? SCRIPT_LAYOUT[script] : undefined;
      if (layout) {
        const runs: Run[] = [];
        const base: RunStyle = { family: "courier", bold: !!layout.bold, italic: !!layout.italic, underline: false, strike: false, size: 12, color: "#111111" };
        node.childNodes.forEach((c) => collectRuns(c, base, !!layout.upper, runs));
        out.push({ kind: "para", runs, align: (layout.align ?? "left") as Para["align"], indent: layout.left * 72 - 0, right: layout.right * 72, before: layout.before ? 12 : 0, after: 0, lineHeight: 1.0, keepNext: script === "character" || script === "sceneHeading" });
        continue;
      }
      const id = (node.getAttribute("data-style") ?? "normal") as StyleId;
      out.push(para(node, id, { code: id === "code", keepNext: id === "title" || id === "subtitle" }));
      continue;
    }
    if (tag === "blockquote") { for (const c of Array.from(node.children) as HTMLElement[]) out.push(para(c, "quote", { indent: 18, quote: true })); continue; }
    if (tag === "ul" || tag === "ol") { list(node, 0); continue; }
    if (tag === "hr") { out.push({ kind: "hr" }); continue; }
    if (tag === "img") { const src = node.getAttribute("src") ?? ""; if (src.startsWith("data:image/")) out.push({ kind: "image", src, width: 0, height: 0 }); continue; }
    if (tag === "table" || node.classList.contains("tableWrapper") || node.querySelector("table")) {
      const table = tag === "table" ? node : node.querySelector("table")!;
      out.push({ kind: "table", rows: Array.from(table.querySelectorAll("tr")).map((tr) => ({
        header: !!tr.querySelector("th"),
        cells: Array.from(tr.querySelectorAll("th, td")).map((cell) => {
          const ps = Array.from(cell.children).filter((x) => x.tagName === "P") as HTMLElement[];
          return (ps.length ? ps : [cell as HTMLElement]).map((p) => {
            const pp = para(p, "normal", { before: 0, after: 2, lineHeight: 1.3 });
            return cell.tagName === "TH" ? { ...pp, runs: pp.runs.map((r) => ({ ...r, style: { ...r.style, bold: true } })) } : pp;
          });
        }),
      })) });
      continue;
    }
    if (node.textContent?.trim()) out.push(para(node, "normal"));
  }
  return out;
}

const setFont = (pdf: JsPDF, s: RunStyle, size = s.size) => {
  pdf.setFont(s.family, s.bold && s.italic ? "bolditalic" : s.bold ? "bold" : s.italic ? "italic" : "normal");
  pdf.setFontSize(size);
};

interface Piece { text: string; style: RunStyle; width: number; space: boolean; note?: number; image?: InlineImage }
interface Line { pieces: Piece[]; width: number; height: number; ascent: number; last: boolean }

/** Corta un párrafo en líneas de ancho `width` (pt). Las notas al pie se numeran con `noteNo`. */
function breakLines(pdf: JsPDF, p: Para, width: number, noteNo: () => number): { lines: Line[]; notes: { n: number; text: string }[] } {
  const notes: { n: number; text: string }[] = [];
  const tokens: Piece[] = [];
  const hard: number[] = [];
  for (const r of p.runs) {
    if (r.image) { tokens.push({ text: "", style: r.style, width: r.image.w, space: false, image: r.image }); continue; }
    if (r.note !== undefined) {
      const n = noteNo(); notes.push({ n, text: r.note });
      const st = { ...r.style, size: r.style.size * 0.62, sup: true };
      setFont(pdf, st); tokens.push({ text: String(n), style: st, width: pdf.getTextWidth(String(n)), space: false, note: n });
      continue;
    }
    for (const part of r.text.split(/(\n| +)/)) {
      if (!part) continue;
      if (part === "\n") { hard.push(tokens.length); continue; }
      const text = winAnsi(part);
      setFont(pdf, r.style);
      tokens.push({ text, style: r.style, width: pdf.getTextWidth(text), space: /^ +$/.test(part) });
    }
  }
  const lines: Line[] = [];
  let cur: Piece[] = []; let w = 0;
  const lineOf = (pieces: Piece[], last: boolean): Line => {
    while (pieces.length && pieces[pieces.length - 1]!.space) pieces.pop();
    const size = Math.max(...pieces.filter((x) => !x.style.sup && !x.image).map((x) => x.style.size), p.runs[0]?.style.size ?? 11);
    let height = size * p.lineHeight; let ascent = size * 0.8 + (size * (p.lineHeight - 1)) / 2;
    // Una ecuación alta agranda la línea: sube lo que asoma por encima y baja lo que cuelga.
    for (const im of pieces.filter((x) => x.image).map((x) => x.image!)) {
      const up = im.h - im.drop + 2;
      if (up > ascent) { height += up - ascent; ascent = up; }
      const down = im.drop + 2; const below = height - ascent;
      if (down > below) height += down - below;
    }
    return { pieces, width: pieces.reduce((s, x) => s + x.width, 0), height, ascent, last };
  };
  for (let i = 0; i < tokens.length; i++) {
    if (hard.includes(i) && (cur.length || i > 0)) { lines.push(lineOf(cur, true)); cur = []; w = 0; }
    const t = tokens[i]!;
    if (t.space && !cur.length) continue;
    if (w + t.width > width && cur.length && !t.space && !t.note) {
      lines.push(lineOf(cur, false)); cur = []; w = 0;
    }
    // Palabra más ancha que la línea: se parte por letras.
    if (!t.space && t.width > width) {
      setFont(pdf, t.style);
      let chunk = "";
      for (const ch of t.text) {
        if (pdf.getTextWidth(chunk + ch) > width && chunk) { cur.push({ ...t, text: chunk, width: pdf.getTextWidth(chunk) }); lines.push(lineOf(cur, false)); cur = []; chunk = ""; }
        chunk += ch;
      }
      cur.push({ ...t, text: chunk, width: pdf.getTextWidth(chunk) }); w = cur.reduce((s, x) => s + x.width, 0);
      continue;
    }
    cur.push(t); w += t.width;
  }
  if (hard.includes(tokens.length) && cur.length) { lines.push(lineOf(cur, true)); cur = []; }
  if (cur.length || !lines.length) lines.push(lineOf(cur, true));
  lines[lines.length - 1]!.last = true;
  return { lines, notes };
}

async function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((res) => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => res({ w: 0, h: 0 }); im.src = src; });
}

export async function buildFolioPdf(doc: FolioDocument): Promise<JsPDF> {
  const { jsPDF } = await import("jspdf");
  const ps = doc.pageSettings;
  const landscape = ps.orientation === "landscape";
  const fmt = ps.size === "a4" ? "a4" : "letter";
  const blocks = toBlocks(doc.content, doc.styles);
  for (const b of blocks) if (b.kind === "image") { const s = await imageSize(b.src); b.width = s.w * 0.75; b.height = s.h * 0.75; }
  const headings = blocks.filter((b): b is Para => b.kind === "para" && !!b.heading);

  const render = (headingPages: number[]) => {
    const pdf = new jsPDF({ unit: "pt", format: fmt, orientation: landscape ? "landscape" : "portrait", compress: true });
    pdf.setProperties({ title: doc.title, creator: "Gremio · Pardo" });
    const W = pdf.internal.pageSize.getWidth(); const H = pdf.internal.pageSize.getHeight();
    const M = MARGIN_PX[ps.margins].value * 0.75;
    const CW = W - 2 * M; const bottom = H - M;
    let y = M; let page = 1; let pendingAfter = 0; let atTop = true;
    let notes: { n: number; text: string }[] = []; let notesH = 0; let noteCounter = 0;
    const foundPages: number[] = [];
    const noteHeight = (text: string) => { pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); return pdf.splitTextToSize(winAnsi(text), CW - 10).length * 11; };
    const flushNotes = () => {
      if (!notes.length) return;
      let ny = bottom - notesH;
      pdf.setDrawColor("#c9c9cf"); pdf.setLineWidth(0.5); pdf.line(M, ny - 4, M + CW * 0.33, ny - 4);
      pdf.setTextColor("#1e2330");
      for (const n of notes) {
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(6); pdf.text(String(n.n), M, ny + 5);
        pdf.setFontSize(8.5);
        for (const l of pdf.splitTextToSize(winAnsi(n.text), CW - 10) as string[]) { ny += 11; pdf.text(l, M + 8, ny); }
      }
    };
    const newPage = () => { flushNotes(); pdf.addPage(); page += 1; y = M; pendingAfter = 0; atTop = true; notes = []; notesH = 0; };
    const room = () => bottom - (notes.length ? notesH + 10 : 0);

    const drawLine = (line: Line, p: Para, x0: number, width: number, baseY: number) => {
      const extra = p.align === "justify" && !line.last ? width - line.width : 0;
      const gaps = line.pieces.filter((x) => x.space).length;
      let x = x0 + (p.align === "center" ? (width - line.width) / 2 : p.align === "right" ? width - line.width : 0);
      for (const pc of line.pieces) {
        if (pc.space) { x += pc.width + (gaps ? extra / gaps : 0); continue; }
        if (pc.image) {
          try { pdf.addImage(pc.image.src, x, baseY - pc.image.h + pc.image.drop, pc.image.w, pc.image.h); } catch { /* imagen no admitida */ }
          x += pc.width; continue;
        }
        setFont(pdf, pc.style);
        pdf.setTextColor(pc.style.color);
        const yy = pc.style.sup ? baseY - pc.style.size * 0.7 : baseY;
        if (pc.style.link) pdf.textWithLink(pc.text, x, yy, { url: pc.style.link });
        else pdf.text(pc.text, x, yy);
        if (pc.style.underline || pc.style.strike) {
          pdf.setDrawColor(pc.style.color); pdf.setLineWidth(Math.max(0.4, pc.style.size / 20));
          const ly = pc.style.underline ? yy + pc.style.size * 0.12 : yy - pc.style.size * 0.28;
          pdf.line(x, ly, x + pc.width, ly);
        }
        x += pc.width;
      }
    };

    const placePara = (p: Para, next?: Block, x0 = M, width = CW) => {
      const textW = width - p.indent - p.right;
      const { lines, notes: pNotes } = breakLines(pdf, p, textW, () => ++noteCounter);
      const gap = atTop ? 0 : Math.max(pendingAfter, p.before);
      const total = lines.reduce((s, l) => s + l.height, 0);
      // Título: mantener con al menos dos líneas de lo siguiente.
      const keep = p.keepNext && next?.kind === "para" ? (next.runs[0]?.style.size ?? 11) * next.lineHeight * 2 + Math.max(p.after, next.before) : 0;
      if (!atTop && y + gap + Math.min(total, lines[0]!.height * 2) + keep > room()) newPage();
      else y += gap;
      if (p.heading) foundPages.push(page);
      if (p.code) { pdf.setFillColor("#f3f4f7"); pdf.rect(x0 + p.indent - 6, y - 2, textW + 12, Math.min(total, room() - y) + 8, "F"); }
      const startY = y; let startPage = page;
      let li = 0;
      for (const line of lines) {
        const lineNotes = line.pieces.filter((x) => x.note).map((x) => pNotes.find((n) => n.n === x.note)!);
        const nh = lineNotes.reduce((s, n) => s + noteHeight(n.text), 0);
        if (y + line.height > room() - (nh ? nh + (notes.length ? 0 : 10) : 0) && !(atTop && li === 0)) {
          if (p.quote) { pdf.setDrawColor("#2563eb"); pdf.setLineWidth(2); pdf.line(x0 + 6, page === startPage ? startY : M, x0 + 6, y); }
          newPage(); startPage = -1;
        }
        if (li === 0 && p.marker) {
          const st = line.pieces.find((x) => !x.space)?.style ?? p.runs[0]?.style;
          if (st) { setFont(pdf, { ...st, bold: false, italic: false, underline: false }); pdf.setTextColor(st.color); pdf.text(winAnsi(p.marker), x0 + p.indent - 14, y + line.ascent); }
        }
        drawLine(line, p, x0 + p.indent, textW, y + line.ascent);
        notes.push(...lineNotes); notesH += nh;
        y += line.height; atTop = false; li++;
      }
      if (p.quote) { pdf.setDrawColor("#2563eb"); pdf.setLineWidth(2); pdf.line(x0 + 6, startPage === page ? startY : M, x0 + 6, y); }
      pendingAfter = p.after;
    };

    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i]!;
      if (b.kind === "para") { placePara(b, blocks[i + 1]); continue; }
      if (b.kind === "break") { newPage(); continue; }
      if (b.kind === "hr") {
        if (y + 14 > room()) newPage();
        y += Math.max(pendingAfter, 8); pdf.setDrawColor("#cbd5e1"); pdf.setLineWidth(0.7); pdf.line(M, y, M + CW, y); y += 10; pendingAfter = 0; atTop = false;
        continue;
      }
      if (b.kind === "image") {
        if (!b.width) continue;
        let w = Math.min(b.width, CW); let h = (b.height * w) / b.width;
        const maxH = bottom - M;
        if (h > maxH) { h = maxH; w = (b.width * h) / b.height; }
        const gap = atTop ? 0 : Math.max(pendingAfter, 8);
        if (y + gap + h > room()) newPage(); else y += gap;
        try { pdf.addImage(b.src, M, y, w, h); } catch { /* formato no admitido por jsPDF */ }
        y += h; pendingAfter = 8; atTop = false;
        continue;
      }
      if (b.kind === "toc") {
        const title: Para = { kind: "para", runs: [{ text: "Índice", style: runStyleOf(resolveStyle("h2", doc.styles)) }], align: "left", indent: 0, right: 0, before: 0, after: 8, lineHeight: 1.3 };
        placePara(title);
        headings.forEach((h, k) => {
          const text = h.runs.map((r) => r.text).join("").trim();
          const st = { ...runStyleOf(resolveStyle("normal", doc.styles)), bold: h.heading === 1 };
          const entry: Para = { kind: "para", runs: [{ text, style: st }], align: "left", indent: (h.heading! - 1) * 16, right: 30, before: 0, after: 3, lineHeight: 1.35 };
          placePara(entry);
          const n = String(headingPages[k] ?? "");
          setFont(pdf, st); pdf.setTextColor(st.color);
          const baseY = y - st.size * entry.lineHeight + st.size * 0.8 + (st.size * (entry.lineHeight - 1)) / 2;
          pdf.text(n, M + CW, baseY, { align: "right" });
          // Puntos de relleno entre el título y el número.
          pdf.setDrawColor("#b5b5bd"); pdf.setLineDashPattern([0.5, 2.5], 0); pdf.setLineWidth(0.8);
          const lastW = Math.min(pdf.getTextWidth(winAnsi(text)), CW - 40 - entry.indent);
          pdf.line(M + entry.indent + lastW + 4, baseY, M + CW - pdf.getTextWidth(n) - 4, baseY);
          pdf.setLineDashPattern([], 0);
        });
        pendingAfter = 12;
        continue;
      }
      if (b.kind === "table") {
        const cols = Math.max(1, ...b.rows.map((r) => r.cells.length));
        const cw = CW / cols; const pad = 5;
        y += atTop ? 0 : Math.max(pendingAfter, 8);
        for (const row of b.rows) {
          const laid = row.cells.map((cell) => cell.map((p) => breakLines(pdf, p, cw - 2 * pad - p.indent, () => ++noteCounter)));
          const hgt = Math.max(...laid.map((c) => c.reduce((s, x, k) => s + x.lines.reduce((a, l) => a + l.height, 0) + (k ? row.cells[0]![0]!.after : 0), 0))) + 2 * pad;
          if (y + hgt > room() && !atTop) newPage();
          if (row.header) { pdf.setFillColor("#eef2f6"); pdf.rect(M, y, cw * cols, hgt, "F"); }
          pdf.setDrawColor("#cbd5e1"); pdf.setLineWidth(0.6);
          for (let c = 0; c < cols; c++) {
            pdf.rect(M + c * cw, y, cw, hgt);
            let cy = y + pad;
            (laid[c] ?? []).forEach((pl, k) => {
              const p = row.cells[c]![k]!;
              for (const line of pl.lines) { drawLine(line, p, M + c * cw + pad + p.indent, cw - 2 * pad - p.indent, cy + line.ascent); cy += line.height; }
              notes.push(...pl.notes); notesH += pl.notes.reduce((s, n) => s + noteHeight(n.text), 0);
              cy += p.after;
            });
          }
          y += hgt; atTop = false;
        }
        pendingAfter = 10;
      }
    }
    flushNotes();

    // Encabezado y pie en todas las páginas (ya se conoce el total).
    const total = pdf.getNumberOfPages();
    for (let n = 1; n <= total; n++) {
      if (ps.differentFirst && n === 1) continue;
      pdf.setPage(n);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor("#6b6b72");
      const draw = (text: string | undefined, yy: number) => {
        if (!text?.trim()) return;
        const [l, c, r] = splitChrome(text).map((t) => winAnsi(fillFields(t, { page: n, pages: total, title: doc.title })));
        if (l) pdf.text(l, M, yy);
        if (c) pdf.text(c, W / 2, yy, { align: "center" });
        if (r) pdf.text(r, W - M, yy, { align: "right" });
      };
      draw(ps.header, Math.max(24, M - 18));
      draw(ps.footer, Math.min(H - 16, H - M + 26));
    }
    return { pdf, foundPages };
  };

  // Primera pasada: páginas de los títulos; segunda: se escriben en el índice.
  const first = render([]);
  if (!blocks.some((b) => b.kind === "toc")) return first.pdf;
  return render(first.foundPages).pdf;
}

export async function exportDocumentToPdf(doc: FolioDocument) {
  const pdf = await buildFolioPdf(doc);
  const name = `${(doc.title || "documento").replace(/[\\/:*?"<>|]+/g, "-").trim() || "documento"}.pdf`;
  pdf.save(name);
}
