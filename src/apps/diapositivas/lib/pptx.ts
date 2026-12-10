/**
 * PowerPoint: exportar con pptxgenjs (texto, formas, imágenes, tablas, gráficos nativos, notas)
 * e importar lo básico de un .pptx (cuadros de texto, formas, imágenes, tablas y notas).
 */
import JSZip from "jszip";
import { tt } from "@/suite/i18n";
import { SH, SW, THEMES, color, elId, fontName, slideId, type Deck, type El, type ShapeKind, type Slide, type TextStyle, type Theme } from "./model";
import { clean } from "./sanitize";

const IN = 144; // unidades de diseño por pulgada (1920 / 13,333)
const PT = 0.5; // puntos por unidad de diseño
const hex = (c: string) => {
  const m = c.match(/^#([0-9a-f]{6})/i);
  if (m) return m[1].toUpperCase();
  const r = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return r ? [r[1], r[2], r[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase() : "000000";
};

type Run = { text: string; options: Record<string, unknown> };

/** Convierte el HTML de un texto en párrafos y fragmentos de pptxgenjs. */
function runs(html: string, st: TextStyle, t: Theme, base: Record<string, unknown>): Run[] {
  const doc = new DOMParser().parseFromString(`<body>${clean(html)}</body>`, "text/html");
  const out: Run[] = [];
  const block = (el: Element, bullet: false | "ul" | "ol") => {
    const parts: Run[] = [];
    const walk = (n: Node, fmt: Record<string, unknown>) => {
      if (n.nodeType === 3) { if (n.textContent) parts.push({ text: n.textContent, options: { ...fmt } }); return; }
      if (n.nodeType !== 1) return;
      const e = n as HTMLElement;
      if (e.tagName === "BR") { parts.push({ text: "", options: { ...fmt, breakLine: true } }); return; }
      const f = { ...fmt };
      if (/^(B|STRONG)$/.test(e.tagName) || e.style.fontWeight === "700") f.bold = true;
      if (/^(I|EM)$/.test(e.tagName) || e.style.fontStyle === "italic") f.italic = true;
      if (e.tagName === "U" || e.style.textDecoration === "underline") f.underline = { style: "sng" };
      if (/^(S|STRIKE)$/.test(e.tagName) || e.style.textDecoration === "line-through") f.strike = "sngStrike";
      if (e.style.color) f.color = hex(e.style.color);
      e.childNodes.forEach((c) => walk(c, f));
    };
    el.childNodes.forEach((c) => walk(c, {}));
    if (!parts.length) parts.push({ text: "", options: {} });
    const align = (el as HTMLElement).style?.textAlign || st.align || "left";
    parts.forEach((p, i) => {
      p.options = { ...base, ...p.options, align };
      if (bullet) p.options.bullet = bullet === "ol" ? { type: "number" } : { indent: 18 };
      if (i === parts.length - 1) p.options.breakLine = true;
    });
    out.push(...parts);
  };
  doc.body.childNodes.forEach((n) => {
    if (n.nodeType === 3) { if (n.textContent?.trim()) out.push({ text: n.textContent, options: { ...base, breakLine: true } }); return; }
    const e = n as Element;
    if (e.tagName === "UL" || e.tagName === "OL") e.querySelectorAll(":scope > li").forEach((li) => block(li, e.tagName === "OL" ? "ol" : "ul"));
    else block(e, false);
  });
  if (out.length) delete out[out.length - 1].options.breakLine;
  void t;
  return out;
}

function textOpts(st: TextStyle | undefined, t: Theme) {
  const s = st ?? {};
  return {
    fontFace: fontName(s.font, t),
    fontSize: Math.round((s.size ?? 40) * PT * 10) / 10,
    color: hex(color(s.color, t)),
    bold: !!s.bold,
    italic: !!s.italic,
    valign: (s.valign === "middle" ? "middle" : s.valign === "bottom" ? "bottom" : "top") as "top" | "middle" | "bottom",
    lineSpacingMultiple: s.lineH ?? 1.3,
    charSpacing: s.spacing ? s.spacing * (s.size ?? 40) * PT : undefined,
  };
}

const PRESET: Partial<Record<ShapeKind, string>> = { rect: "rect", round: "roundRect", pill: "roundRect", ellipse: "ellipse", triangle: "triangle", diamond: "diamond", arrow: "rightArrow", star: "star5" };

/** Cuartos de círculo y semicírculos como geometría propia con arcos. */
function arcPoints(kind: "quarter" | "half", w: number, h: number, flip = 0) {
  const P = (x: number, y: number) => ({ x: x / IN, y: y / IN });
  const A = (x: number, y: number, wR: number, hR: number, stAng: number, swAng: number) => ({ ...P(x, y), curve: { type: "arc" as const, wR: wR / IN, hR: hR / IN, stAng, swAng } });
  const close = { x: 0, y: 0, close: true as const };
  if (kind === "quarter") switch (flip % 4) {
    case 1: return [P(w, h), P(0, h), A(w, 0, w, h, 180, 90), close];
    case 2: return [P(w, 0), P(w, h), A(0, 0, w, h, 90, 90), close];
    case 3: return [P(0, 0), P(w, 0), A(0, h, w, h, 0, 90), close];
    default: return [P(0, h), P(0, 0), A(w, h, w, h, 270, 90), close];
  }
  switch (flip % 4) {
    case 1: return [P(0, 0), A(0, h, w, h / 2, 270, 180), close];
    case 2: return [P(0, 0), P(w, 0), A(0, 0, w / 2, h, 0, 180), close];
    case 3: return [P(w, h), A(w, 0, w, h / 2, 90, 180), close];
    default: return [P(0, h), A(w, h, w / 2, h, 180, 180), close];
  }
}

export async function exportPptx(deck: Deck): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = deck.title;
  pptx.company = "Gremio";
  const t = THEMES[deck.theme] ?? THEMES.gremio;
  const TR: Record<string, string> = {};
  void TR;
  for (const s of deck.slides) {
    const sl = pptx.addSlide();
    sl.background = { color: hex(color(s.bg ?? "@bg", t, t.bg)) };
    if (s.hidden) sl.hidden = true;
    if (s.notes) sl.addNotes(s.notes);
    for (const el of s.els) {
      const pos = { x: el.x / IN, y: el.y / IN, w: Math.max(1, el.w) / IN, h: Math.max(1, el.h) / IN, rotate: el.rot ?? 0 };
      const transparency = el.opacity !== undefined ? Math.round((1 - el.opacity) * 100) : 0;
      if (el.kind === "text") {
        const base = textOpts(el.style, t);
        const r = runs(el.html, el.style, t, {});
        sl.addText(r.length ? r as never : "", { ...pos, ...base, margin: (el.pad ?? 0) / IN * 72, fit: "none", ...(el.fill ? { fill: { color: hex(color(el.fill, t)) } } : {}), ...(el.style.upper ? {} : {}) });
      } else if (el.kind === "shape") {
        const fill = el.fill === "@none" ? { type: "none" as const } : { color: hex(color(el.fill, t)), transparency };
        const line = el.stroke && el.strokeW ? { color: hex(color(el.stroke, t)), width: el.strokeW * PT } : { type: "none" as const };
        const textPart = el.html ? runs(el.html, { align: "center", ...el.style }, t, {}) : "";
        const opts = { ...pos, fill, line, ...textOpts({ align: "center", valign: "middle", color: "@altInk", ...el.style }, t) };
        if (el.shape === "quarter" || el.shape === "half") sl.addText(textPart as never, { ...opts, shape: "custGeom", points: arcPoints(el.shape, el.w, el.h, el.flip) } as never);
        else sl.addText(textPart as never, { ...opts, shape: PRESET[el.shape] as never, ...(el.shape === "pill" ? { rectRadius: 1 } : el.shape === "round" ? { rectRadius: 0.14 } : {}) });
      } else if (el.kind === "image") {
        sl.addImage({ data: el.src, ...pos, sizing: { type: el.fit === "contain" ? "contain" : "cover", w: pos.w, h: pos.h }, rounding: false, transparency, altText: el.alt });
      } else if (el.kind === "line") {
        sl.addShape(pptx.ShapeType.line, { ...pos, flipV: !!el.flip, line: { color: hex(color(el.stroke, t)), width: el.strokeW * PT, dashType: el.dash ? "dash" : "solid", endArrowType: el.arrow ? "triangle" : undefined } });
      } else if (el.kind === "table") {
        const acc = hex(color(el.accent ?? "@a1", t));
        const fs = (el.size ?? 28) * PT;
        const rows = el.rows.map((r, i) => r.map((c) => ({ text: c, options: i === 0 && el.header !== false ? { bold: true, color: "FFFFFF", fill: { color: acc } } : { color: hex(t.ink) } })));
        sl.addTable(rows, { ...pos, fontFace: t.body, fontSize: fs, border: { type: "solid", pt: 0.75, color: hex(t.muted) }, rowH: pos.h / Math.max(1, el.rows.length), margin: 0.08 });
      } else if (el.kind === "chart") {
        const type = el.chart === "bar" ? pptx.ChartType.bar : el.chart === "line" ? pptx.ChartType.line : pptx.ChartType.doughnut;
        const data = el.series.map((se) => ({ name: se.name, labels: el.labels, values: se.values }));
        sl.addChart(type, el.chart === "pie" ? data.slice(0, 1) : data, {
          ...pos, chartColors: t.a.map(hex), showLegend: el.legend !== false && (el.series.length > 1 || el.chart === "pie"), legendPos: "b",
          showTitle: !!el.title, title: el.title, titleColor: hex(t.ink), titleFontFace: t.head,
          catAxisLabelColor: hex(t.muted), valAxisLabelColor: hex(t.muted), legendColor: hex(t.ink), legendFontFace: t.body,
          barGapWidthPct: 60, lineSize: 3, lineDataSymbolSize: 8, holeSize: 55, dataLabelColor: hex(t.ink),
          valGridLine: { color: "DDDDDD", size: 0.5 }, catGridLine: { style: "none" },
        });
      }
    }
    if (s.trans?.kind && s.trans.kind !== "none") (sl as unknown as { transition?: unknown }).transition = s.trans.kind;
  }
  const out = await pptx.write({ outputType: "blob" });
  return out as Blob;
}

/* ───────────── Importar ───────────── */

const EMU = 914400 / IN;
const attr = (el: Element | null | undefined, n: string) => el?.getAttribute(n) ?? null;
const q = (el: Element | Document, sel: string) => el.getElementsByTagName(sel)[0] as Element | undefined;
const qa = (el: Element | Document, sel: string) => Array.from(el.getElementsByTagName(sel));
const kids = (el: Element, tag: string) => Array.from(el.children).filter((c) => c.tagName === tag);

function srgb(el: Element | undefined): string | undefined {
  const c = el && (q(el, "a:srgbClr") ?? q(el, "a:sysClr"));
  const v = c && (attr(c, "val")?.length === 6 ? attr(c, "val") : attr(c, "lastClr"));
  return v ? `#${v}` : undefined;
}
const PRESET_IN: Record<string, ShapeKind> = { rect: "rect", roundRect: "round", ellipse: "ellipse", triangle: "triangle", diamond: "diamond", rightArrow: "arrow", star5: "star", pie: "quarter", chord: "half" };

function textOf(body: Element): { html: string; style: TextStyle } {
  const paras: string[] = [];
  let size: number | undefined, col: string | undefined, align: TextStyle["align"];
  let inList = false;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  for (const p of kids(body, "a:p")) {
    const pPr = q(p, "a:pPr");
    const algn = attr(pPr, "algn");
    if (!align && algn) align = algn === "ctr" ? "center" : algn === "r" ? "right" : "left";
    const bullet = !!(pPr && (q(pPr, "a:buChar") || q(pPr, "a:buAutoNum")));
    let inner = "";
    for (const r of Array.from(p.children)) {
      if (r.tagName === "a:br") { inner += "<br>"; continue; }
      if (r.tagName !== "a:r" && r.tagName !== "a:fld") continue;
      const rPr = q(r, "a:rPr");
      const t = esc(q(r, "a:t")?.textContent ?? "");
      const sz = attr(rPr, "sz");
      if (sz && !size) size = Math.round(Number(sz) / 100 / PT);
      const c = rPr ? srgb(q(rPr, "a:solidFill")) : undefined;
      if (c && !col) col = c;
      let s = t;
      if (attr(rPr, "b") === "1") s = `<b>${s}</b>`;
      if (attr(rPr, "i") === "1") s = `<i>${s}</i>`;
      if (attr(rPr, "u") && attr(rPr, "u") !== "none") s = `<u>${s}</u>`;
      inner += s;
    }
    if (bullet) { if (!inList) { paras.push("<ul>"); inList = true; } paras.push(`<li>${inner || "<br>"}</li>`); }
    else { if (inList) { paras.push("</ul>"); inList = false; } paras.push(`<p>${inner || "<br>"}</p>`); }
  }
  if (inList) paras.push("</ul>");
  const anchor = attr(q(body, "a:bodyPr"), "anchor");
  return { html: paras.join(""), style: { font: "@body", size: size ?? 36, color: col ?? "@ink", align, valign: anchor === "ctr" ? "middle" : anchor === "b" ? "bottom" : "top" } };
}

async function relsOf(zip: JSZip, path: string): Promise<Record<string, string>> {
  const dir = path.replace(/[^/]+$/, "");
  const f = zip.file(`${dir}_rels/${path.split("/").pop()}.rels`);
  if (!f) return {};
  const x = new DOMParser().parseFromString(await f.async("text"), "application/xml");
  const out: Record<string, string> = {};
  for (const r of qa(x, "Relationship")) {
    const target = attr(r, "Target") ?? "";
    out[attr(r, "Id") ?? ""] = target.startsWith("/") ? target.slice(1) : new URL(target, `http://x/${dir}`).pathname.slice(1);
  }
  return out;
}

export async function importPptx(buf: ArrayBuffer, title: string): Promise<Omit<Deck, "id" | "createdAt" | "updatedAt">> {
  const zip = await JSZip.loadAsync(buf);
  const pres = new DOMParser().parseFromString(await zip.file("ppt/presentation.xml")!.async("text"), "application/xml");
  const sz = q(pres, "p:sldSz");
  const cx = Number(attr(sz, "cx") ?? 12192000), cy = Number(attr(sz, "cy") ?? 6858000);
  const k = Math.min(SW / (cx / EMU), SH / (cy / EMU));
  const ox = (SW - (cx / EMU) * k) / 2, oy = (SH - (cy / EMU) * k) / 2;
  const presRels = await relsOf(zip, "ppt/presentation.xml");
  const order = qa(pres, "p:sldId").map((s) => presRels[attr(s, "r:id") ?? ""]).filter(Boolean);
  const slides: Slide[] = [];
  const box = (xfrm: Element | undefined) => {
    const off = xfrm && q(xfrm, "a:off"), ext = xfrm && q(xfrm, "a:ext");
    const num = (e: Element | undefined, n: string) => Number(attr(e, n) ?? 0) / EMU * k;
    return { x: Math.round(num(off, "x") + ox), y: Math.round(num(off, "y") + oy), w: Math.round(num(ext, "cx")), h: Math.round(num(ext, "cy")), rot: xfrm && attr(xfrm, "rot") ? Math.round(Number(attr(xfrm, "rot")) / 60000) : undefined };
  };
  for (const path of order) {
    const file = zip.file(path);
    if (!file) continue;
    const x = new DOMParser().parseFromString(await file.async("text"), "application/xml");
    const rels = await relsOf(zip, path);
    const els: El[] = [];
    const tree = q(x, "p:spTree");
    const visit = async (node: Element) => {
      for (const n of Array.from(node.children)) {
        if (n.tagName === "p:grpSp") { await visit(n); continue; }
        if (n.tagName === "p:sp") {
          const spPr = q(n, "p:spPr");
          const b = box(spPr && q(spPr, "a:xfrm"));
          if (!b.w && !b.h) continue;
          const geom = attr(spPr && q(spPr, "a:prstGeom"), "prst");
          const fill = spPr ? srgb(kids(spPr, "a:solidFill")[0]) : undefined;
          const body = q(n, "p:txBody");
          const tx = body ? textOf(body) : null;
          const ph = attr(q(n, "p:ph"), "type");
          const hasText = !!tx && tx.html.replace(/<[^>]+>/g, "").trim().length > 0;
          if (fill && geom && geom !== "rect" || fill && !hasText) {
            els.push({ id: elId(), kind: "shape", shape: PRESET_IN[geom ?? "rect"] ?? "rect", ...b, fill, ...(hasText ? { html: tx!.html, style: { ...tx!.style, align: tx!.style.align ?? "center", valign: "middle" } } : {}) });
          } else if (hasText) {
            const isTitle = ph === "title" || ph === "ctrTitle";
            els.push({ id: elId(), kind: "text", ...b, html: tx!.html, style: { ...tx!.style, ...(isTitle ? { font: "@head", bold: true, size: tx!.style.size ?? 72 } : {}) }, ...(fill ? { fill } : {}), role: isTitle ? "title" : ph === "subTitle" ? "subtitle" : ph ? "body" : undefined });
          }
        } else if (n.tagName === "p:pic") {
          const b = box(q(n, "a:xfrm"));
          const rid = attr(q(n, "a:blip"), "r:embed");
          const target = rid ? rels[rid] : undefined;
          const img = target ? zip.file(target) : null;
          if (img) {
            const ext = target!.split(".").pop()!.toLowerCase();
            const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "gif" ? "image/gif" : ext === "svg" ? "image/svg+xml" : "image/png";
            els.push({ id: elId(), kind: "image", ...b, src: `data:${mime};base64,${await img.async("base64")}`, fit: "cover" });
          }
        } else if (n.tagName === "p:cxnSp") {
          const xf = q(n, "a:xfrm");
          const b = box(xf);
          const ln = q(n, "a:ln");
          els.push({ id: elId(), kind: "line", ...b, stroke: srgb(ln) ?? "@ink", strokeW: Math.max(2, Math.round(Number(attr(ln, "w") ?? 12700) / 12700 / PT)), flip: attr(xf, "flipV") === "1" });
        } else if (n.tagName === "p:graphicFrame" && q(n, "a:tbl")) {
          const b = box(q(n, "p:xfrm"));
          const rows = qa(q(n, "a:tbl")!, "a:tr").map((tr) => qa(tr, "a:tc").map((tc) => qa(tc, "a:t").map((t) => t.textContent).join("")));
          els.push({ id: elId(), kind: "table", ...b, rows, header: true });
        }
      }
    };
    if (tree) await visit(tree);
    let notes = "";
    const notesPath = Object.values(rels).find((p) => /notesSlide/.test(p));
    if (notesPath && zip.file(notesPath)) {
      const nx = new DOMParser().parseFromString(await zip.file(notesPath)!.async("text"), "application/xml");
      for (const sp of qa(nx, "p:sp")) if (attr(q(sp, "p:ph"), "type") === "body") notes = qa(sp, "a:p").map((p) => qa(p, "a:t").map((t) => t.textContent).join("")).join("\n").trim();
    }
    const bg = srgb(q(q(x, "p:bg") ?? x.createElement("x"), "a:solidFill"));
    slides.push({ id: slideId(), layout: "blank", els, notes, ...(bg ? { bg } : {}) });
  }
  if (!slides.length) throw new Error(tt("El archivo no contiene diapositivas."));
  return { title, theme: "minimo", slides };
}
