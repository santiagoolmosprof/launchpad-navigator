import { get as idbGet, set as idbSet } from "idb-keyval";
import { createElement } from "react";
import { deepClone, I, mul, P } from "./geom";
import { parsePathData } from "./paperOps";
import { find, selectionBounds, uid, walk, zSort } from "./ops";
import { DocArt } from "./render";
import { fontFaceCss } from "./fonts";
import { style } from "./sample";
import type { Artboard, Doc, Mat, Node, Paint, Stop, Style } from "./types";

import { tt } from "@/suite/i18n";
export const safeName = (s: string) => (s.trim() || "documento").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80);

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function exportSVGString(doc: Doc, ab: Artboard, background: string | null = null) {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const el = createElement(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      width: ab.w,
      height: ab.h,
      viewBox: `${ab.x} ${ab.y} ${ab.w} ${ab.h}`,
    },
    fontFaceCss(doc) ? createElement("style", null, fontFaceCss(doc)) : null,
    background ? createElement("rect", { x: ab.x, y: ab.y, width: ab.w, height: ab.h, fill: background }) : null,
    createElement(DocArt, { doc, ctx: { outline: false, interactive: false, zoom: 1 } }),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Creado con Gaudí (Gremio) -->\n${renderToStaticMarkup(el).replace(/ data-[a-z-]+="[^"]*"/g, "")}`;
}

export type RasterFmt = "png" | "jpeg" | "webp";
export const exportPNG = (doc: Doc, ab: Artboard, scale: number, background: string | null) => exportRaster(doc, ab, scale, background, "png");

/** Imagen de mapa de bits. JPEG no admite transparencia: se rellena de blanco si no hay fondo. */
export async function exportRaster(doc: Doc, ab: Artboard, scale: number, background: string | null, fmt: RasterFmt, quality = 0.9) {
  if (fmt === "jpeg" && !background) background = "#ffffff";
  const MAX = 8192;
  const w = Math.round(ab.w * scale);
  const h = Math.round(ab.h * scale);
  if (w > MAX || h > MAX || w * h > 50_000_000) throw new Error(tt("La imagen ({0}×{1}px) supera el límite de {2}px por lado.", w, h, MAX));
  const svg = await exportSVGString(doc, ab, background);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "sync";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error(tt("No se pudo rasterizar el SVG.")));
      img.src = url;
    });
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, w, h);
    const mime = `image/${fmt}`;
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(tt("Error al crear {0}", fmt.toUpperCase())))), mime, quality));
    // Safari no codifica WebP: devuelve PNG; se avisa con el tipo real.
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Documento con solo la selección (en coordenadas del documento) y una mesa ajustada a ella. */
export function selectionDoc(doc: Doc, ids: string[], pad = 0): Doc | null {
  const nodes = zSort(doc, ids).map((id) => { const f = find(doc, id)!; return { ...deepClone(f.node), m: mul(f.parentM, f.node.m) } as Node; });
  const b = selectionBounds(doc, ids);
  if (!nodes.length || !b) return null;
  const ab: Artboard = { id: "sel", name: "Selección", x: b.x - pad, y: b.y - pad, w: Math.max(1, b.w + pad * 2), h: Math.max(1, b.h + pad * 2) };
  const layer = { ...doc.layers[0], visible: true, children: nodes };
  return { ...doc, artboards: [ab], activeArtboard: ab.id, layers: [layer] };
}

export function validateDoc(x: unknown): Doc {
  const d = x as Doc;
  if (!d || d.version !== 1 || !Array.isArray(d.layers) || !Array.isArray(d.artboards) || !d.artboards.length)
    throw new Error(tt("El archivo no es un documento de Gaudí válido."));
  d.guides ??= [];
  d.swatches ??= [];
  d.symbols ??= [];
  if (!d.layers.find((l) => l.id === d.activeLayer)) d.activeLayer = d.layers[0]?.id;
  if (!d.artboards.find((a) => a.id === d.activeArtboard)) d.activeArtboard = d.artboards[0].id;
  return d;
}

// Clave heredada de cuando la app se llamaba "Vector Studio": se mantiene para no perder el autoguardado.
const AUTOSAVE_KEY = "vector-studio:autosave";
export const autosave = (doc: Doc) => idbSet(AUTOSAVE_KEY, doc);
export async function loadAutosave(): Promise<Doc | null> {
  try {
    const d = await idbGet(AUTOSAVE_KEY);
    return d ? validateDoc(d) : null;
  } catch {
    return null;
  }
}

/* ---------------- SVG import ---------------- */

const UNSUPPORTED = new Set(["use", "symbol", "mask", "filter", "pattern", "foreignObject", "marker", "switch", "a", "textPath"]);
const SKIP = new Set(["defs", "title", "desc", "metadata", "style", "linearGradient", "radialGradient", "clipPath", "script"]);

function toHex(c: string): string | null {
  if (!c || c === "none" || c === "transparent") return null;
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const [r, g, b, a] = m[1].split(/[\s,/]+/).map(Number);
    if (a === 0) return null;
    return "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  }
  return c.startsWith("#") ? c : null;
}

function readGradient(root: Element, id: string): Paint | null {
  let el = root.querySelector(`[id="${CSS.escape(id)}"]`);
  if (!el) return null;
  const kind = el.tagName;
  let stopsEl: Element = el;
  for (let i = 0; i < 4 && !stopsEl.querySelector("stop"); i++) {
    const href = (stopsEl.getAttribute("href") || stopsEl.getAttribute("xlink:href") || "").slice(1);
    const nx = href && root.querySelector(`[id="${CSS.escape(href)}"]`);
    if (!nx) break;
    stopsEl = nx;
  }
  const stops: Stop[] = Array.from(stopsEl.querySelectorAll("stop")).map((s) => {
    const cs = getComputedStyle(s);
    const off = s.getAttribute("offset") || "0";
    return {
      offset: off.endsWith("%") ? parseFloat(off) / 100 : parseFloat(off),
      color: toHex(cs.stopColor) ?? "#000000",
      opacity: parseFloat(cs.stopOpacity || "1"),
    };
  });
  if (!stops.length) return null;
  const userSpace = el.getAttribute("gradientUnits") === "userSpaceOnUse";
  const num = (a: string, d: number) => {
    const v = el!.getAttribute(a);
    if (v == null || userSpace) return d;
    return v.endsWith("%") ? parseFloat(v) / 100 : parseFloat(v);
  };
  el = el as Element;
  if (kind === "linearGradient") return { type: "linear", stops, x1: num("x1", 0), y1: num("y1", 0), x2: num("x2", 1), y2: num("y2", 0) };
  return { type: "radial", stops, cx: num("cx", 0.5), cy: num("cy", 0.5), r: num("r", 0.5) };
}

function readPaint(v: string, root: Element): Paint {
  const u = v.match(/url\(["']?#([^"')]+)["']?\)/);
  if (u) return readGradient(root, u[1]) ?? { type: "none" };
  const h = toHex(v);
  return h ? { type: "solid", color: h } : { type: "none" };
}

function readStyle(el: Element, root: Element): Style {
  const cs = getComputedStyle(el);
  const dash = cs.strokeDasharray && cs.strokeDasharray !== "none" ? cs.strokeDasharray.split(/[\s,]+/).map((v) => parseFloat(v)).filter((v) => !isNaN(v)) : [];
  return style(readPaint(cs.fill, root), readPaint(cs.stroke, root), parseFloat(cs.strokeWidth) || 1, {
    cap: (cs.strokeLinecap as Style["cap"]) || "butt",
    join: (["miter", "round", "bevel"].includes(cs.strokeLinejoin) ? cs.strokeLinejoin : "miter") as Style["join"],
    dash,
  });
}

function localMatrix(el: Element): Mat {
  const g = el as SVGGraphicsElement;
  const c = g.transform?.baseVal?.consolidate?.();
  if (!c) return [...I] as Mat;
  const m = c.matrix;
  return [m.a, m.b, m.c, m.d, m.e, m.f];
}

const num = (el: Element, a: string) => parseFloat(el.getAttribute(a) || "0") || 0;

export async function importSVG(text: string): Promise<{ node: Node | null; warnings: string[] }> {
  const warnings = new Set<string>();
  const parsed = new DOMParser().parseFromString(text, "image/svg+xml");
  if (parsed.querySelector("parsererror")) throw new Error(tt("El archivo SVG no es XML válido."));
  const svg = parsed.documentElement;
  if (svg.tagName.toLowerCase() !== "svg") throw new Error(tt("El archivo no contiene un elemento <svg>."));
  // sanitize
  svg.querySelectorAll("script, foreignObject, iframe").forEach((e) => {
    warnings.add(`Se eliminaron elementos <${e.tagName}> por seguridad.`);
    e.remove();
  });
  svg.querySelectorAll("*").forEach((e) => {
    for (const a of Array.from(e.attributes)) {
      if (/^on/i.test(a.name)) e.removeAttribute(a.name);
      if (/href$/i.test(a.name) && !/^(#|data:image\/(png|jpe?g|gif|webp);)/i.test(a.value.trim())) e.removeAttribute(a.name);
    }
  });
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-99999px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden";
  const live = document.importNode(svg, true) as unknown as SVGSVGElement;
  host.appendChild(live);
  document.body.appendChild(host);
  try {
    const conv = async (el: Element): Promise<Node | null> => {
      const tag = el.tagName.replace(/^svg:/, "");
      if (SKIP.has(tag)) return null;
      if (UNSUPPORTED.has(tag)) {
        warnings.add(`<${tag}> no es compatible y se omitió.`);
        return null;
      }
      const cs = getComputedStyle(el);
      if (cs.display === "none") return null;
      if (el.getAttribute("clip-path") || el.getAttribute("mask") || el.getAttribute("filter"))
        warnings.add("Recortes, máscaras y filtros del SVG original se ignoraron.");
      const m = localMatrix(el);
      const name = el.getAttribute("id") || el.getAttribute("inkscape:label") || "";
      const base = { id: uid(tag[0]), visible: true, locked: false, opacity: parseFloat(cs.opacity || "1") };
      const st = () => readStyle(el, live);
      switch (tag) {
        case "g": {
          const kids = (await Promise.all(Array.from(el.children).map(conv))).filter(Boolean) as Node[];
          if (!kids.length) return null;
          return { ...base, name: name || "Grupo", type: "group", m, clip: false, children: kids };
        }
        case "rect":
          return {
            ...base,
            name: name || "Rectángulo",
            type: "rect",
            m: mul(m, [1, 0, 0, 1, num(el, "x"), num(el, "y")]),
            w: num(el, "width"),
            h: num(el, "height"),
            rx: num(el, "rx") || num(el, "ry"),
            style: st(),
          };
        case "circle":
        case "ellipse": {
          const rx = tag === "circle" ? num(el, "r") : num(el, "rx");
          const ry = tag === "circle" ? num(el, "r") : num(el, "ry");
          return {
            ...base,
            name: name || "Elipse",
            type: "ellipse",
            m: mul(m, [1, 0, 0, 1, num(el, "cx") - rx, num(el, "cy") - ry]),
            w: rx * 2,
            h: ry * 2,
            style: st(),
          };
        }
        case "line":
          return {
            ...base,
            name: name || "Línea",
            type: "path",
            m,
            fillRule: "nonzero",
            subs: [{ closed: false, pts: [P(num(el, "x1"), num(el, "y1")), P(num(el, "x2"), num(el, "y2"))] }],
            style: st(),
          };
        case "polyline":
        case "polygon": {
          const nums = (el.getAttribute("points") || "").trim().split(/[\s,]+/).map(Number);
          const pts = [];
          for (let i = 0; i + 1 < nums.length; i += 2) pts.push(P(nums[i], nums[i + 1]));
          return { ...base, name: name || "Polígono", type: "path", m, fillRule: "nonzero", subs: [{ closed: tag === "polygon", pts }], style: st() };
        }
        case "path": {
          const d = el.getAttribute("d");
          if (!d) return null;
          const subs = await parsePathData(d);
          // keep open/closed as parsed
          return {
            ...base,
            name: name || "Trazado",
            type: "path",
            m,
            fillRule: cs.fillRule === "evenodd" ? "evenodd" : "nonzero",
            subs,
            style: st(),
          };
        }
        case "text": {
          const size = parseFloat(cs.fontSize) || 16;
          const anchor = cs.textAnchor;
          if (el.querySelector("tspan[x], tspan[dx], tspan[dy]")) warnings.add("Posiciones individuales de <tspan> se simplificaron.");
          return {
            ...base,
            name: name || "Texto",
            type: "text",
            m: mul(m, [1, 0, 0, 1, num(el, "x"), num(el, "y") - size * 0.8]),
            text: (el.textContent || "").trim(),
            font: cs.fontFamily.split(",")[0].replace(/["']/g, "").trim() || "IBM Plex Sans",
            size,
            weight: parseInt(cs.fontWeight) || 400,
            italic: cs.fontStyle === "italic",
            lineHeight: 1.2,
            tracking: 0,
            align: anchor === "middle" ? "center" : anchor === "end" ? "right" : "left",
            style: st(),
          };
        }
        case "image": {
          const href = el.getAttribute("href") || el.getAttribute("xlink:href");
          if (!href) {
            warnings.add("Imágenes enlazadas externamente no se importan (solo datos incrustados).");
            return null;
          }
          return {
            ...base,
            name: name || "Imagen",
            type: "image",
            m: mul(m, [1, 0, 0, 1, num(el, "x"), num(el, "y")]),
            href,
            w: num(el, "width"),
            h: num(el, "height"),
          };
        }
        case "svg": {
          const kids = (await Promise.all(Array.from(el.children).map(conv))).filter(Boolean) as Node[];
          return kids.length ? { ...base, name: "SVG anidado", type: "group", m: [1, 0, 0, 1, num(el, "x"), num(el, "y")], clip: false, children: kids } : null;
        }
        default:
          warnings.add(`<${tag}> no es compatible y se omitió.`);
          return null;
      }
    };
    const kids = (await Promise.all(Array.from(live.children).map(conv))).filter(Boolean) as Node[];
    if (!kids.length) return { node: null, warnings: [...warnings] };
    // viewBox scaling
    let m: Mat = [...I] as Mat;
    const vb = live.viewBox?.baseVal;
    const w = parseFloat(svg.getAttribute("width") || "");
    const h = parseFloat(svg.getAttribute("height") || "");
    if (vb && vb.width && vb.height) {
      const sx = w ? w / vb.width : 1;
      const sy = h ? h / vb.height : sx;
      m = [sx, 0, 0, sy, -vb.x * sx, -vb.y * sy];
    }
    return {
      node: { id: uid("g"), name: "SVG importado", type: "group", visible: true, locked: false, opacity: 1, clip: false, m, children: kids },
      warnings: [...warnings],
    };
  } finally {
    host.remove();
  }
}

export type PdfOpts = { bleed?: number; marks?: boolean; cmyk?: boolean };
const MARK_LEN = 14, MARK_GAP = 4;

/**
 * PDF vectorial: una página por mesa de trabajo, con el mismo SVG que se exporta.
 * Para imprenta: `bleed` (pt) incluye lo que sobresale de la mesa y `marks` añade marcas de corte.
 */
export async function exportPDF(doc: Doc, opts: PdfOpts = {}) {
  const bleed = Math.max(0, opts.bleed ?? 0);
  const slug = opts.marks ? MARK_LEN + MARK_GAP + 4 : 0;
  const off = bleed + slug;
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([import("jspdf"), import("svg2pdf.js")]);
  let pdf: InstanceType<typeof jsPDF> | null = null;
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-100000px;top:0;visibility:hidden";
  document.body.appendChild(host);
  try {
    for (const ab of doc.artboards) {
      const pw = ab.w + off * 2, ph = ab.h + off * 2;
      const orient = pw >= ph ? "landscape" : "portrait";
      if (!pdf) pdf = new jsPDF({ unit: "pt", format: [pw, ph], orientation: orient });
      else pdf.addPage([pw, ph], orient);
      const area = { ...ab, x: ab.x - bleed, y: ab.y - bleed, w: ab.w + bleed * 2, h: ab.h + bleed * 2 };
      host.innerHTML = (await exportSVGString(doc, area)).replace(/^<\?xml[^>]*>\s*/, "");
      const el = host.querySelector("svg")!;
      await svg2pdf(el, pdf, { x: slug, y: slug, width: area.w, height: area.h });
      if (opts.marks) {
        // Marcas de corte en las esquinas de la mesa, fuera de la zona de sangrado.
        pdf.setDrawColor(0, 0, 0);
        pdf.setLineWidth(0.25);
        const x0 = off, y0 = off, x1 = off + ab.w, y1 = off + ab.h;
        const d = bleed + MARK_GAP;
        for (const [x, y, sx, sy] of [[x0, y0, -1, -1], [x1, y0, 1, -1], [x0, y1, -1, 1], [x1, y1, 1, 1]] as const) {
          pdf.line(x + sx * d, y, x + sx * (d + MARK_LEN), y);
          pdf.line(x, y + sy * d, x, y + sy * (d + MARK_LEN));
        }
        pdf.setFontSize(6);
        pdf.setTextColor(0, 0, 0);
        pdf.text(`${doc.name} · ${ab.name} · ${Math.round(ab.w)}×${Math.round(ab.h)} pt${bleed ? ` · sangrado ${(bleed / 72 * 25.4).toFixed(1)} mm` : ""}`, off, Math.max(6, slug - 6));
      }
    }
    if (opts.cmyk) {
      const { pdfToCmyk } = await import("./cmyk");
      const known: { color: string; cmyk: [number, number, number, number] }[] = [];
      walk(doc, (n) => { if ("style" in n) for (const pt of [n.style.fill, n.style.stroke]) if (pt.type === "solid" && pt.cmyk) known.push({ color: pt.color, cmyk: pt.cmyk }); });
      const { bytes } = pdfToCmyk(new Uint8Array(pdf!.output("arraybuffer")), known);
      return new Blob([bytes as BlobPart], { type: "application/pdf" });
    }
    return pdf!.output("blob");
  } finally {
    host.remove();
  }
}
