/**
 * PowerPoint: exportar con pptxgenjs (texto, formas, imágenes, tablas, gráficos nativos, notas)
 * e importar lo básico de un .pptx (cuadros de texto, formas, imágenes, tablas y notas).
 */
import JSZip from "jszip";
import { tt } from "@/suite/i18n";
import { SIZES, THEMES, clampSide, type Master, bgOf, frameOf, underOf, themeOf, color, elId, fontName, slideId, type AnimKind, type ChartEl, type Deck, type El, type Fx, type FxStart, type Footer, type ThemeId, type ShapeKind, type Slide, type TextStyle, type Theme, type TransKind } from "./model";
import { footerDate, footerOn, tableCells } from "../components/SlideView";
import { clean, cleanIcon } from "./sanitize";
import { timeline, type Entry } from "./anim";
import { morphPairs } from "./morph";

const IN = 144; // unidades de diseño por pulgada (1920 / 13,333)
const PT = 0.5; // puntos por unidad de diseño
const hex = (c: string) => {
  const m = c.match(/^#([0-9a-f]{6})/i);
  if (m) return m[1].toUpperCase();
  const r = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return r ? [r[1], r[2], r[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase() : "000000";
};

type Run = { text: string; options: Record<string, unknown> };
type LinkFn = (href: string | null | undefined) => { url?: string; slide?: number } | undefined;

/** Convierte el HTML de un texto en párrafos y fragmentos de pptxgenjs. */
function runs(html: string, st: TextStyle, t: Theme, base: Record<string, unknown>, link?: LinkFn): Run[] {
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
      if (e.tagName === "A" && link) { const h = link(e.getAttribute("href")); if (h) f.hyperlink = h; }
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
/** Mezcla de dos colores hexadecimales (k = proporción del primero). */
function mixHex(a: string, b: string, k: number): string {
  const p = (h: string) => { const x = h.replace("#", ""); const f = x.length === 3 ? x.split("").map((c) => c + c).join("") : x.slice(0, 6); return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) || 0); };
  const [A, B] = [p(a), p(b)];
  return `#${A.map((v, i) => Math.round(v * k + B[i] * (1 - k)).toString(16).padStart(2, "0")).join("")}`;
}

/** Forma libre en puntos de pptxgenjs (las curvas suaves se muestrean). */
function freePoints(el: { pts?: { x: number; y: number }[]; w: number; h: number; closed?: boolean; smooth?: boolean }) {
  const P = el.pts ?? [];
  let pts = P.map((p) => ({ x: p.x * el.w, y: p.y * el.h }));
  if (el.smooth && P.length > 2) {
    const n = pts.length, closed = el.closed !== false, at = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
      for (let k = 0; k < 8; k++) {
        const u = k / 8, u2 = u * u, u3 = u2 * u;
        const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
        out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
      }
    }
    if (!closed) out.push(pts[n - 1]);
    pts = out;
  }
  const res: { x: number; y: number; moveTo?: boolean; close?: boolean }[] = pts.map((p, i) => ({ x: p.x / IN, y: p.y / IN, ...(i === 0 ? { moveTo: true } : {}) }));
  if (el.closed !== false) res.push({ x: 0, y: 0, close: true });
  return res;
}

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

const MEDIA_EXT: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/x-m4v": "m4v", "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/ogg": "ogg", "audio/webm": "weba" };
const MEDIA_MIME: Record<string, string> = Object.fromEntries([...Object.entries(MEDIA_EXT).reverse().map(([m, e]) => [e, m]), ["mpeg", "video/mpeg"], ["mpg", "video/mpeg"], ["avi", "video/x-msvideo"], ["wmv", "video/x-ms-wmv"], ["wma", "audio/x-ms-wma"]]);

export async function exportPptx(deck: Deck): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  const frame = frameOf(deck);
  const SW = frame.w, SH = frame.h;
  if (deck.size && deck.size !== "16:9") { pptx.defineLayout({ name: "CLARA", width: SW / IN, height: SH / IN }); pptx.layout = "CLARA"; }
  else pptx.layout = "LAYOUT_WIDE";
  pptx.title = deck.title;
  pptx.company = "Gremio";
  const t = themeOf(deck);
  const link: LinkFn = (h) => {
    if (!h) return undefined;
    if (h.startsWith("#slide:")) { const i = deck.slides.findIndex((s) => s.id === h.slice(7)); return i >= 0 ? { slide: i + 1 } : undefined; }
    return /^(https?:|mailto:)/i.test(h) ? { url: h } : undefined;
  };
  const shadow = { type: "outer" as const, blur: 10, offset: 7, angle: 90, color: "000000", opacity: 0.28 };
  deck.slides.forEach((s, si) => {
    const sl = pptx.addSlide();
    sl.background = { color: hex(color(bgOf(s, frame), t, t.bg)) };
    if (s.hidden) sl.hidden = true;
    if (s.notes) sl.addNotes(s.notes);
    // Los elementos del patrón van primero, con un nombre que permite reconocerlos al importar
    const all: [El, string][] = [...underOf(s, frame).map((e): [El, string] => [e, `clara-master-${s.master && frame.masters?.some((m) => m.id === s.master) ? s.master : "main"}~${e.id}~${encodeURIComponent(frame.masters?.find((m) => m.id === s.master)?.name ?? "")}`]), ...s.els.map((e): [El, string] => [e, e.id])];
    for (const [el, objectName] of all) {
      const pos = { x: el.x / IN, y: el.y / IN, w: Math.max(1, el.w) / IN, h: Math.max(1, el.h) / IN, rotate: el.rot ?? 0, objectName,
        ...(el.shadow ? { shadow } : {}), ...(link(el.link) ? { hyperlink: link(el.link) } : {}) };
      const transparency = el.opacity !== undefined ? Math.round((1 - el.opacity) * 100) : 0;
      if (el.kind === "text") {
        const base = textOpts(el.style, t);
        const r = runs(el.html, el.style, t, {}, link);
        const tf = el.grad ? el.grad.from : el.fill;
        sl.addText(r.length ? r as never : "", { ...pos, ...base, margin: (el.pad ?? 0) / IN * 72, fit: "none", ...(tf ? { fill: { color: hex(color(tf, t)) } } : {}),
          ...(el.border?.w ? { line: { color: hex(color(el.border.color, t)), width: el.border.w * PT, dashType: el.border.dash === "dash" ? "dash" : el.border.dash === "dot" ? "sysDot" : "solid" } } : {}) });
      } else if (el.kind === "shape") {
        if (el.icon) {
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${Math.round(el.w)}" height="${Math.round(el.h)}" fill="none" stroke="${color(el.fill, t)}" stroke-width="${el.strokeW || 2}" stroke-linecap="round" stroke-linejoin="round">${cleanIcon(el.icon)}</svg>`;
          sl.addImage({ data: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`, ...pos, transparency, altText: el.desc ?? el.name });
          continue;
        }
        const fill = el.fill === "@none" || (el.pts && el.closed === false) ? { type: "none" as const } : { color: hex(color(el.grad ? el.grad.from : el.fill, t)), transparency };
        const line = el.stroke && el.strokeW ? { color: hex(color(el.stroke, t)), width: el.strokeW * PT, dashType: el.dash === "dash" ? "dash" as const : el.dash === "dot" ? "sysDot" as const : "solid" as const } : { type: "none" as const };
        const textPart = el.html ? runs(el.html, { align: "center", ...el.style }, t, {}, link) : "";
        const opts = { ...pos, fill, line, ...textOpts({ align: "center", valign: "middle", color: "@altInk", ...el.style }, t) };
        if (el.pts) sl.addText(textPart as never, { ...opts, shape: "custGeom", points: freePoints(el) } as never);
        else if (el.shape === "quarter" || el.shape === "half") sl.addText(textPart as never, { ...opts, shape: "custGeom", points: arcPoints(el.shape, el.w, el.h, el.flip) } as never);
        else sl.addText(textPart as never, { ...opts, shape: PRESET[el.shape] as never, ...(el.shape === "pill" ? { rectRadius: 1 } : el.shape === "round" ? { rectRadius: 0.14 } : {}) });
      } else if (el.kind === "image") {
        sl.addImage({ data: el.src, ...pos, ...(el.crop ? {} : { sizing: { type: el.fit === "contain" ? "contain" : "cover", w: pos.w, h: pos.h } }), rounding: false, transparency, altText: el.alt ?? el.desc });
      } else if (el.kind === "line") {
        sl.addShape(pptx.ShapeType.line, { ...pos, flipV: !!el.flip, line: { color: hex(color(el.stroke, t)), width: el.strokeW * PT, dashType: el.dash ? "dash" : "solid", endArrowType: el.arrow ? "triangle" : undefined } });
      } else if (el.kind === "table") {
        const acc = hex(color(el.accent ?? "@a1", t));
        const fs = (el.size ?? 28) * PT;
        const cells = tableCells(el);
        const band = (i: number) => (el.tstyle ?? "banded") === "banded" && i % 2 === 0 ? { fill: { color: hex(mixHex(color(el.accent ?? "@a1", t), t.bg, 0.07)) } } : (el.tstyle === "accent" ? { fill: { color: hex(mixHex(color(el.accent ?? "@a1", t), t.bg, i % 2 ? 0.12 : 0.22)) } } : {});
        const rows = cells.map((row, i) => row.map((c) => ({ text: el.rows[c.r]?.[c.c] ?? "", options: {
          ...(c.rs > 1 ? { rowspan: c.rs } : {}), ...(c.cs > 1 ? { colspan: c.cs } : {}),
          ...(i === 0 && el.header !== false ? (el.tstyle === "minimal" ? { bold: true, color: hex(t.ink) } : { bold: true, color: "FFFFFF", fill: { color: acc } }) : { color: hex(t.ink), ...band(i), ...(el.firstCol && c.c === 0 ? { bold: true } : {}) }),
        } })));
        sl.addTable(rows, { ...pos, fontFace: t.body, fontSize: fs, border: { type: "solid", pt: 0.75, color: hex(t.muted) }, rowH: pos.h / Math.max(1, el.rows.length), margin: 0.08 });
      } else if (el.kind === "media") {
        const mime = (el.mime ?? (/^data:([^;,]+)/.exec(el.src)?.[1] ?? "")).toLowerCase();
        if (el.src.startsWith("data:")) {
          sl.addMedia({ ...pos, type: el.media, data: el.src.slice(5), extn: MEDIA_EXT[mime] ?? (el.media === "video" ? "mp4" : "mp3"), ...(el.poster ? { cover: el.poster } : {}) });
        } else if (el.poster) sl.addImage({ data: el.poster, ...pos, hyperlink: { url: el.src } });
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
    // Pie de diapositiva como cuadros de texto
    const fi = deck.footer ? { f: deck.footer, n: si + 1 } : undefined;
    if (fi && footerOn(fi, s)) {
      const y = (SH - 34 - 30) / IN, base = { y, h: 30 / IN, fontFace: t.body, fontSize: 11, color: hex(t.muted), margin: 0, valign: "bottom" as const };
      if (fi.f.date) sl.addText(footerDate(), { ...base, x: 80 / IN, w: 480 / IN, objectName: "clara-footer-date" });
      if (fi.f.text) sl.addText(fi.f.text, { ...base, x: 560 / IN, w: 800 / IN, align: "center", objectName: "clara-footer-text" });
      if (fi.f.number) sl.addText(String(fi.n), { ...base, x: (SW - 280) / IN, w: 200 / IN, align: "right", objectName: "clara-footer-number" });
    }
  });
  const buf = await pptx.write({ outputType: "arraybuffer" }) as ArrayBuffer;
  return finishPptx(buf, deck);
}

/* ───────────── Retoques del XML: transiciones, animaciones, recortes y filtros ───────────── */

const TRANS_XML: Record<Exclude<TransKind, "none">, string> = {
  fade: "<p:fade/>", push: '<p:push dir="l"/>', wipe: '<p:wipe dir="r"/>', zoom: "<p:zoom/>", cover: '<p:cover dir="l"/>', morph: "<p:fade/>",
};

function transitionXml(s: Slide): string {
  const kind = s.trans?.kind && s.trans.kind !== "none" ? s.trans.kind : null;
  if (!kind && !s.auto) return "";
  const dur = s.trans?.dur ?? 0.6;
  const spd = dur <= 0.45 ? "fast" : dur <= 0.9 ? "med" : "slow";
  const adv = s.auto ? ` advTm="${Math.round(s.auto * 1000)}"` : "";
  if (kind === "morph") {
    // Morph (PowerPoint 2019 o posterior); las versiones antiguas ven un fundido
    return `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159"><p:transition spd="slow"${adv}><p159:morph option="byObject"/></p:transition></mc:Choice><mc:Fallback><p:transition spd="slow"${adv}><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>`;
  }
  return `<p:transition spd="${spd}"${adv}>${kind ? TRANS_XML[kind] : ""}</p:transition>`;
}

type Eff = Entry & { spid: number };

/** Árbol de animaciones de PowerPoint: un grupo por clic con sus efectos (entradas, salidas, énfasis y trayectorias). */
function timingXml(effs: Eff[], frame: { w: number; h: number }): string {
  let id = 2;
  const n = () => ++id;
  const tgt = (spid: number) => `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>`;
  const vis = (spid: number, v: "visible" | "hidden", delay = 0) => `<p:set><p:cBhvr><p:cTn id="${n()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst></p:cTn>${tgt(spid)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${v}"/></p:to></p:set>`;
  const fx = (spid: number, filter: string, dur: number, dirn: "in" | "out" = "in") => `<p:animEffect transition="${dirn}" filter="${filter}"><p:cBhvr><p:cTn id="${n()}" dur="${dur}"/>${tgt(spid)}</p:cBhvr></p:animEffect>`;
  const anim = (spid: number, attr: string, from: string, to: string, dur: number) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${n()}" dur="${dur}" fill="hold"/>${tgt(spid)}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`;
  const off = (d: string | undefined) => (d === "right" ? ["ppt_x", "1+#ppt_w/2"] : d === "up" ? ["ppt_y", "1+#ppt_h/2"] : d === "down" ? ["ppt_y", "0-#ppt_h/2"] : ["ppt_x", "0-#ppt_w/2"]);
  const sub = (d: string | undefined) => ({ left: 8, right: 2, up: 4, down: 1 }[d ?? "left"] ?? 8);
  const wipeDir = (d: string | undefined) => ({ left: "left", right: "right", up: "down", down: "up" }[d ?? "left"] ?? "left");
  const effect = (e: Eff, node: string) => {
    const d = Math.round(e.dur);
    let cls = "entr", preset = 10, subtype = 0, body = "";
    if (e.cls === "in") {
      body = vis(e.spid, "visible");
      if (e.kind === "rise") { preset = 42; body += fx(e.spid, "fade", d) + anim(e.spid, "ppt_y", "#ppt_y+0.1", "#ppt_y", d); }
      else if (e.kind === "zoom" || e.kind === "pop" || e.kind === "spin") { preset = 53; subtype = 16; body += anim(e.spid, "ppt_w", "0", "#ppt_w", d) + anim(e.spid, "ppt_h", "0", "#ppt_h", d) + fx(e.spid, "fade", d); }
      else if (e.kind === "fly") { preset = 2; subtype = sub(e.dir); const [a, v] = off(e.dir); body += anim(e.spid, a, v, `#${a}`, d); }
      else if (e.kind === "wipe") { preset = 22; subtype = sub(e.dir); body += fx(e.spid, `wipe(${wipeDir(e.dir)})`, d); }
      else body += fx(e.spid, "fade", d);
    } else if (e.cls === "out") {
      cls = "exit";
      if (e.kind === "fly") { preset = 2; subtype = sub(e.dir); const [a, v] = off(e.dir); body = anim(e.spid, a, `#${a}`, v, d); }
      else if (e.kind === "wipe") { preset = 22; subtype = sub(e.dir); body = fx(e.spid, `wipe(${wipeDir(e.dir)})`, d, "out"); }
      else if (e.kind === "shrink" || e.kind === "spin") { preset = 53; subtype = 16; body = anim(e.spid, "ppt_w", "#ppt_w", "0", d) + anim(e.spid, "ppt_h", "#ppt_h", "0", d) + fx(e.spid, "fade", d, "out"); }
      else if (e.kind === "sink") { preset = 42; body = fx(e.spid, "fade", d, "out") + anim(e.spid, "ppt_y", "#ppt_y", "#ppt_y+0.1", d); }
      else body = fx(e.spid, "fade", d, "out");
      body += vis(e.spid, "hidden", Math.max(0, d - 1));
    } else if (e.cls === "emph") {
      cls = "emph";
      if (e.kind === "spin") { preset = 8; body = `<p:animRot by="21600000"><p:cBhvr><p:cTn id="${n()}" dur="${d}" fill="hold"/>${tgt(e.spid)}<p:attrNameLst><p:attrName>r</p:attrName></p:attrNameLst></p:cBhvr></p:animRot>`; }
      else if (e.kind === "teeter" || e.kind === "shake") { preset = 32; body = `<p:animRot by="360000"><p:cBhvr><p:cTn id="${n()}" dur="${Math.round(d / 4)}" autoRev="1" repeatCount="2000"/>${tgt(e.spid)}<p:attrNameLst><p:attrName>r</p:attrName></p:attrNameLst></p:cBhvr></p:animRot>`; }
      else { preset = 6; const k = e.kind === "grow" ? 118000 : 108000; body = `<p:animScale><p:cBhvr><p:cTn id="${n()}" dur="${Math.round(d / 2)}" autoRev="1" fill="hold"/>${tgt(e.spid)}</p:cBhvr><p:by x="${k}" y="${k}"/></p:animScale>`; }
    } else {
      cls = "path"; preset = 0;
      const fx2 = ((e.dx ?? 0) / frame.w).toFixed(4), fy = ((e.dy ?? 0) / frame.h).toFixed(4);
      body = `<p:animMotion origin="layout" path="M 0 0 L ${fx2} ${fy} E" pathEditMode="relative" ptsTypes="AA"><p:cBhvr><p:cTn id="${n()}" dur="${d}" fill="hold"/>${tgt(e.spid)}<p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr></p:animMotion>`;
    }
    const cid = n();
    return `<p:par><p:cTn id="${cid}" presetID="${preset}" presetClass="${cls}" presetSubtype="${subtype}" fill="hold" nodeType="${node}"><p:stCondLst><p:cond delay="${Math.round(e.at)}"/></p:stCondLst><p:childTnLst>${body}</p:childTnLst></p:cTn></p:par>`;
  };
  const steps = [...new Set(effs.map((e) => e.step))].sort((a, b) => a - b);
  const clicks = steps.map((st) => {
    const list = effs.filter((e) => e.step === st);
    const a = n(), b = n();
    return `<p:par><p:cTn id="${a}" fill="hold"><p:stCondLst><p:cond delay="${st === 0 ? 0 : "indefinite"}"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${b}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${list.map((e, i) => effect(e, i === 0 && st > 0 ? "clickEffect" : e.at > 0 && i > 0 ? "afterEffect" : "withEffect")).join("")}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
  }).join("");
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
}

const spidOf = (xml: string, name: string) => { const m = xml.match(new RegExp(`<p:cNvPr id="(\\d+)" name="${name}"`)); return m ? Number(m[1]) : null; };

/**
 * Incrusta las fuentes propias en el PowerPoint (ppt/fonts/*.fntdata, Embedded OpenType), como hace
 * PowerPoint con «Incrustar fuentes». Cada familia admite normal, negrita, cursiva y negrita cursiva.
 */
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
async function embedFonts(zip: JSZip, deck: Deck) {
  const fonts = deck.fonts ?? [];
  if (!fonts.length) return;
  const { sfntOf, toEot } = await import("./fonts");
  const latin = (f: (typeof fonts)[number]) => !f.range || /U\+0000-00FF/i.test(f.range);
  const slots = [["regular", false, false], ["bold", true, false], ["italic", false, true], ["boldItalic", true, true]] as const;
  const entries: string[] = [];
  const rels: string[] = [];
  let n = 0;
  for (const name of [...new Set(fonts.map((f) => f.name))]) {
    const fam = fonts.filter((f) => f.name === name && latin(f));
    const parts: string[] = [];
    for (const [slot, bold, italic] of slots) {
      const want = bold ? 700 : 400;
      const cands = fam.filter((f) => (f.style === "italic") === italic && (f.weightMax ? f.weight! <= want && want <= f.weightMax : (f.weight ?? 400) >= 600 === bold));
      const f = cands.sort((a, b) => Math.abs((a.weight ?? 400) - want) - Math.abs((b.weight ?? 400) - want))[0];
      if (!f) continue;
      const ttf = await sfntOf(f);
      const eot = ttf && toEot(ttf, { family: name, style: bold ? (italic ? "Bold Italic" : "Bold") : italic ? "Italic" : "Regular" });
      if (!eot) continue;
      n++;
      zip.file(`ppt/fonts/font${n}.fntdata`, eot);
      rels.push(`<Relationship Id="rIdClaraFont${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/font" Target="fonts/font${n}.fntdata"/>`);
      parts.push(`<p:${slot} r:id="rIdClaraFont${n}"/>`);
    }
    if (parts.length) entries.push(`<p:embeddedFont><p:font typeface="${esc(name)}"/>${parts.join("")}</p:embeddedFont>`);
  }
  if (!entries.length) return;
  const pp = "ppt/presentation.xml", rp = "ppt/_rels/presentation.xml.rels", ct = "[Content_Types].xml";
  let pres = await zip.file(pp)!.async("text");
  pres = pres.replace(/<p:presentation\b([^>]*)>/, (m, a: string) => (/embedTrueTypeFonts/.test(a) ? m : `<p:presentation${a} embedTrueTypeFonts="1">`));
  pres = pres.replace(/(<p:notesSz[^>]*\/>)/, `$1<p:embeddedFontLst>${entries.join("")}</p:embeddedFontLst>`);
  zip.file(pp, pres);
  zip.file(rp, (await zip.file(rp)!.async("text")).replace("</Relationships>", `${rels.join("")}</Relationships>`));
  let types = await zip.file(ct)!.async("text");
  if (!/Extension="fntdata"/.test(types)) types = types.replace("<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">", (m) => `${m}<Default Extension="fntdata" ContentType="application/x-fontdata"/>`);
  zip.file(ct, types);
}

/** Recupera las fuentes incrustadas en un PowerPoint. */
async function fontsFrom(zip: JSZip, pres: Document, presRels: Record<string, string>): Promise<Deck["fonts"]> {
  const { fromFntdata, bytesToDataUrl } = await import("./fonts");
  const out: NonNullable<Deck["fonts"]> = [];
  for (const ef of qa(pres, "p:embeddedFont")) {
    const name = attr(q(ef, "p:font"), "typeface");
    if (!name) continue;
    for (const [slot, weight, style] of [["p:regular", 400, "normal"], ["p:bold", 700, "normal"], ["p:italic", 400, "italic"], ["p:boldItalic", 700, "italic"]] as const) {
      const rid = attr(q(ef, slot), "r:id");
      const file = rid && presRels[rid] ? zip.file(presRels[rid]) : null;
      if (!file) continue;
      const ttf = fromFntdata(await file.async("uint8array"));
      if (ttf) out.push({ name, src: await bytesToDataUrl(ttf, "font/ttf"), weight, style });
    }
  }
  return out.length ? out : undefined;
}

/** Nombres comunes «!!…» para los elementos que Morph empareja entre diapositivas seguidas. */
function morphNameMap(slides: Slide[]): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  for (let i = 1; i < slides.length; i++) {
    const s = slides[i];
    if (s.trans?.kind !== "morph") continue;
    const prev = slides[i - 1];
    const prevNames = out.get(prev.id) ?? new Map<string, string>();
    const mine = out.get(s.id) ?? new Map<string, string>();
    for (const [bId, a] of morphPairs(prev.els, s.els)) {
      const name = prevNames.get(a.id) ?? `!!${(a.name ?? a.id).replace(/[^\w-]/g, "")}`;
      prevNames.set(a.id, name);
      mine.set(bId, name);
    }
    out.set(prev.id, prevNames);
    out.set(s.id, mine);
  }
  return out;
}

async function finishPptx(buf: ArrayBuffer, deck: Deck): Promise<Blob> {
  const zip = await JSZip.loadAsync(buf);
  const morphNames = morphNameMap(deck.slides);
  for (let i = 0; i < deck.slides.length; i++) {
    const s = deck.slides[i];
    const path = `ppt/slides/slide${i + 1}.xml`;
    const f = zip.file(path);
    if (!f) continue;
    let xml = await f.async("text");
    // El audio sale marcado como vídeo: se corrige según el tipo de la relación
    const relPath = `ppt/slides/_rels/slide${i + 1}.xml.rels`;
    const relXml = await zip.file(relPath)?.async("text");
    if (relXml) xml = xml.replace(/<a:videoFile r:link="(rId\d+)"\/>/g, (m, rid: string) => (new RegExp(`Id="${rid}" Type="[^"]*/audio"`).test(relXml) ? `<a:audioFile r:link="${rid}"/>` : m));
    // Imágenes: recorte y filtros
    for (const el of s.els) {
      if (el.kind !== "image" || !(el.crop || el.gray || el.bright || el.contrast)) continue;
      const at = xml.indexOf(`name="${el.id}"`);
      if (at < 0) continue;
      const end = xml.indexOf("</p:pic>", at);
      let pic = xml.slice(at, end);
      const fx = `${el.gray ? "<a:grayscl/>" : ""}${el.bright || el.contrast ? `<a:lum bright="${Math.round((el.bright ?? 0) * 1000)}" contrast="${Math.round((el.contrast ?? 0) * 1000)}"/>` : ""}`;
      if (fx) pic = pic.replace(/<a:blip([^>]*?)\/>/, `<a:blip$1>${fx}</a:blip>`).replace(/<a:blip([^>]*?[^/])>(?!<a:grayscl|<a:lum)/, `<a:blip$1>${fx}`);
      if (el.crop) {
        const c = el.crop, v = (x: number) => Math.round(x * 100000);
        pic = pic.replace(/<a:srcRect[^>]*\/>/, "").replace(/<\/a:blip>|(<a:blip[^>]*\/>)/, (m) => `${m}<a:srcRect l="${v(c.l)}" t="${v(c.t)}" r="${v(c.r)}" b="${v(c.b)}"/>`);
      }
      xml = xml.slice(0, at) + pic + xml.slice(end);
    }
    // Degradados: pptxgenjs solo pone color liso; se sustituye por <a:gradFill>
    const t = themeOf(deck);
    for (const el of s.els) {
      const g = (el.kind === "shape" || el.kind === "text") && !(el.kind === "shape" && el.icon) ? el.grad : undefined;
      if (!g) continue;
      const at = xml.indexOf(`name="${el.id}"`);
      if (at < 0) continue;
      const a = xml.indexOf("<p:spPr", at), b = xml.indexOf("</p:spPr>", a);
      if (a < 0 || b < 0) continue;
      const stop = (pos: number, c: string) => `<a:gs pos="${pos}"><a:srgbClr val="${hex(color(c, t))}"/></a:gs>`;
      const gf = `<a:gradFill rotWithShape="1"><a:gsLst>${stop(0, g.from)}${stop(100000, g.to)}</a:gsLst>${g.type === "radial" ? '<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>' : `<a:lin ang="${Math.round(((g.angle % 360) + 360) % 360 * 60000)}" scaled="0"/>`}</a:gradFill>`;
      const sp = xml.slice(a, b).replace(/<a:solidFill>[\s\S]*?<\/a:solidFill>/, gf);
      xml = xml.slice(0, a) + sp + xml.slice(b);
    }
    // Transición, avance automático y animaciones
    const effs: Eff[] = [];
    for (const e of timeline(s).entries) {
      if (e.para !== undefined && e.para > 0) continue;
      const spid = spidOf(xml, e.el);
      if (spid !== null) effs.push({ ...e, spid });
    }
    const timing = effs.length ? timingXml(effs, frameOf(deck)) : "";
    // Morph: los elementos emparejados llevan el mismo nombre «!!…» en las dos diapositivas
    for (const [elId, name] of morphNames.get(s.id) ?? []) xml = xml.replace(`name="${elId}"`, `name="${name}"`);
    const extra = transitionXml(s) + timing;
    if (extra) xml = xml.includes("</p:clrMapOvr>") ? xml.replace("</p:clrMapOvr>", `</p:clrMapOvr>${extra}`) : xml.replace("</p:sld>", `${extra}</p:sld>`);
    zip.file(path, xml);
  }
  // Tema: colores y fuentes de Clara en el esquema de PowerPoint
  const th = zip.file("ppt/theme/theme1.xml");
  if (th) {
    const t = themeOf(deck), h = (c: string) => c.replace("#", "").toUpperCase();
    const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const set = (xml: string, tag: string, c: string) => xml.replace(new RegExp(`<a:${tag}>[\\s\\S]*?</a:${tag}>`), `<a:${tag}><a:srgbClr val="${h(c)}"/></a:${tag}>`);
    let x = await th.async("text");
    x = x.replace(/(<a:theme[^>]*\sname=")[^"]*"/, `$1${esc(t.name)}"`);
    x = set(x, "dk1", t.ink); x = set(x, "lt1", t.bg); x = set(x, "dk2", t.alt); x = set(x, "lt2", t.altInk);
    t.a.forEach((c, i) => { x = set(x, `accent${i + 1}`, c); });
    x = x.replace(/(<a:majorFont><a:latin typeface=")[^"]*"/, `$1${esc(t.head)}"`).replace(/(<a:minorFont><a:latin typeface=")[^"]*"/, `$1${esc(t.body)}"`);
    zip.file("ppt/theme/theme1.xml", x);
  }
  if (deck.loop) {
    const pp = zip.file("ppt/presProps.xml");
    if (pp) zip.file("ppt/presProps.xml", (await pp.async("text")).replace(/<p:presentationPr([^>]*?)\/>/, '<p:presentationPr$1><p:showPr loop="1" showNarration="1"><p:present/><p:sldAll/><p:penClr><a:srgbClr val="FF0000"/></p:penClr></p:showPr></p:presentationPr>'));
  }
  await embedFonts(zip, deck);
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}

/* ───────────── Importar ───────────── */

const EMU = 914400 / IN;
const attr = (el: Element | null | undefined, n: string) => el?.getAttribute(n) ?? null;
const q = (el: Element | Document, sel: string) => el.getElementsByTagName(sel)[0] as Element | undefined;
const qa = (el: Element | Document, sel: string) => Array.from(el.getElementsByTagName(sel));
const kids = (el: Element, tag: string) => Array.from(el.children).filter((c) => c.tagName === tag);

const SCHEME: Record<string, string> = { accent1: "@a1", accent2: "@a2", accent3: "@a3", accent4: "@a4", tx1: "@ink", dk1: "@ink", bg1: "@bg", lt1: "@bg", tx2: "@alt", dk2: "@alt", bg2: "@bg", lt2: "@bg" };
/** Color de un relleno o trazo: hexadecimal o, si usa el esquema del tema, el color del tema de Clara. */
function srgb(el: Element | undefined): string | undefined {
  if (!el) return undefined;
  const sch = q(el, "a:schemeClr");
  const c = q(el, "a:srgbClr") ?? q(el, "a:sysClr");
  if (sch && (!c || el.firstElementChild === sch || el.tagName === "a:schemeClr")) return SCHEME[attr(sch, "val") ?? ""];
  const v = c && (attr(c, "val")?.length === 6 ? attr(c, "val") : attr(c, "lastClr"));
  return v ? `#${v}` : sch ? SCHEME[attr(sch, "val") ?? ""] : undefined;
}

/** Tema del archivo (colores y fuentes) como tema propio de Clara. */
async function themeFrom(zip: JSZip): Promise<Theme | undefined> {
  const f = zip.file(/^ppt\/theme\/theme\d+\.xml$/).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))[0];
  if (!f) return undefined;
  const x = new DOMParser().parseFromString(await f.async("text"), "application/xml");
  const scheme = q(x, "a:clrScheme");
  if (!scheme) return undefined;
  const col = (n: string, d: string) => {
    const e = q(scheme, `a:${n}`);
    // Los colores de sistema («window», «windowText») traen el color real en lastClr
    const v = e && (attr(q(e, "a:srgbClr"), "val") ?? attr(q(e, "a:sysClr"), "lastClr"));
    return v && /^[0-9a-f]{6}$/i.test(v) ? `#${v}` : d;
  };
  const font = (n: string, d: string) => attr(q(q(x, n) ?? x.createElement("x"), "a:latin"), "typeface") || d;
  const ink = col("dk1", "#111111"), bg = col("lt1", "#FFFFFF");
  const mix = (a: string, b: string) => `#${[1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, "0")).join("")}`;
  return {
    id: "custom", name: attr(q(x, "a:theme"), "name") || tt("Tema del archivo"),
    bg, ink, alt: col("dk2", ink), altInk: col("lt2", bg) === bg ? bg : col("lt1", bg), muted: mix(ink, bg),
    a: [col("accent1", "#4472C4"), col("accent2", "#ED7D31"), col("accent3", "#A5A5A5"), col("accent4", "#FFC000")],
    head: font("a:majorFont", "Inter"), body: font("a:minorFont", "Inter"), headWeight: 600,
  };
}

/** Datos de un gráfico de PowerPoint. */
async function chartFrom(zip: JSZip, path: string): Promise<Pick<ChartEl, "chart" | "labels" | "series" | "title" | "legend"> | null> {
  const f = zip.file(path);
  if (!f) return null;
  const x = new DOMParser().parseFromString(await f.async("text"), "application/xml");
  const plot = ["c:barChart", "c:bar3DChart", "c:lineChart", "c:line3DChart", "c:areaChart", "c:pieChart", "c:pie3DChart", "c:doughnutChart"].map((t) => q(x, t)).find(Boolean);
  if (!plot) return null;
  const kind: ChartEl["chart"] = /pie|doughnut/i.test(plot.tagName) ? "pie" : /line|area/i.test(plot.tagName) ? "line" : "bar";
  const pts = (e: Element | undefined) => (e ? qa(e, "c:pt").sort((a, b) => Number(attr(a, "idx")) - Number(attr(b, "idx"))).map((p) => q(p, "c:v")?.textContent ?? "") : []);
  const sers = qa(plot, "c:ser");
  const labels = pts(q(sers[0] ?? plot, "c:cat"));
  const series = sers.map((se, i) => ({ name: qa(q(se, "c:tx") ?? se.ownerDocument.createElement("x"), "c:v")[0]?.textContent ?? `${tt("Serie")} ${i + 1}`, values: pts(q(se, "c:val")).map((v) => Number(v) || 0) }));
  if (!series.length) return null;
  const n = Math.max(labels.length, ...series.map((s) => s.values.length));
  const title = qa(q(x, "c:title") ?? x.createElement("x"), "a:t").map((t) => t.textContent).join("") || undefined;
  return { chart: kind, labels: Array.from({ length: n }, (_, i) => labels[i] ?? String(i + 1)), series, title, legend: !!q(x, "c:legend") };
}

const ANIM_IN: Record<string, AnimKind> = { "10": "fade", "1": "fade", "42": "rise", "47": "rise", "2": "fly", "53": "zoom", "23": "zoom", "22": "wipe" };
const DIR_IN: Record<string, "left" | "right" | "up" | "down"> = { "8": "left", "2": "right", "4": "up", "1": "down" };
const TRANS_IN: Record<string, TransKind> = { "p159:morph": "morph", "p:fade": "fade", "p:push": "push", "p:wipe": "wipe", "p:zoom": "zoom", "p:cover": "cover", "p:pull": "cover", "p:split": "wipe", "p:dissolve": "fade", "p:cut": "none" };
const PRESET_IN: Record<string, ShapeKind> = { rect: "rect", roundRect: "round", ellipse: "ellipse", triangle: "triangle", diamond: "diamond", rightArrow: "arrow", star5: "star", pie: "quarter", chord: "half" };

function textOf(body: Element, rels: Record<string, string> = {}, ext: Record<string, string> = {}): { html: string; style: TextStyle } {
  let font: string | undefined;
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
      const face = attr(q(rPr ?? body.ownerDocument.createElement("x"), "a:latin"), "typeface");
      if (face && !font) font = face === "+mj-lt" ? "@head" : face === "+mn-lt" ? "@body" : face;
      let s = t;
      const hl = rPr && q(rPr, "a:hlinkClick");
      const rid = attr(hl, "r:id");
      const href = rid ? (ext[rid] ?? (rels[rid] ? `#path:${rels[rid]}` : undefined)) : undefined;
      if (href) s = `<a href="${href.replace(/"/g, "&quot;")}">${s}</a>`;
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
  return { html: paras.join(""), style: { font: font ?? "@body", size, color: col ?? "@ink", align, valign: anchor === "ctr" ? "middle" : anchor === "b" ? "bottom" : "top" } };
}

/** Destinos externos (enlaces web) de las relaciones de una parte. */
async function extRelsOf(zip: JSZip, path: string): Promise<Record<string, string>> {
  const dir = path.replace(/[^/]+$/, "");
  const f = zip.file(`${dir}_rels/${path.split("/").pop()}.rels`);
  if (!f) return {};
  const x = new DOMParser().parseFromString(await f.async("text"), "application/xml");
  const out: Record<string, string> = {};
  for (const r of qa(x, "Relationship")) if (attr(r, "TargetMode") === "External") out[attr(r, "Id") ?? ""] = attr(r, "Target") ?? "";
  return out;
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
  const footer: Footer = {};
  const pres = new DOMParser().parseFromString(await zip.file("ppt/presentation.xml")!.async("text"), "application/xml");
  const sz = q(pres, "p:sldSz");
  const cx = Number(attr(sz, "cx") ?? 12192000), cy = Number(attr(sz, "cy") ?? 6858000);
  // Tamaño: el formato de Clara más parecido; si ninguno encaja, 16:9 con bandas
  const ratio = cx / cy;
  // Un formato de Clara solo si coinciden la proporción y las medidas (un 16:10 de otro tamaño es un tamaño propio)
  const near = SIZES.map((z) => ({ z, d: Math.max(Math.abs(z.w / z.h / ratio - 1), Math.abs(z.w / (cx / EMU) - 1) * 0.5) })).sort((a, b) => a.d - b.d)[0];
  // Sin un formato parecido, la diapositiva conserva sus medidas como tamaño propio
  const size = near.d < 0.02 ? near.z : { id: "custom" as const, w: clampSide(cx / EMU), h: clampSide(cy / EMU) };
  const SW = size.w, SH = size.h;
  const k = Math.min(SW / (cx / EMU), SH / (cy / EMU));
  const ox = (SW - (cx / EMU) * k) / 2, oy = (SH - (cy / EMU) * k) / 2;
  /** Patrones de Clara encontrados en las diapositivas: id → nombre y elementos. */
  const claraMasters = new Map<string, { name: string; els: Map<string, El> }>();
  const slideMasterOf: (string | null)[] = [];
  const presRels = await relsOf(zip, "ppt/presentation.xml");
  const order = qa(pres, "p:sldId").map((s) => presRels[attr(s, "r:id") ?? ""]).filter(Boolean);
  const slides: Slide[] = [];
  const paths: string[] = [];
  const box = (xfrm: Element | undefined) => {
    const off = xfrm && q(xfrm, "a:off"), ext = xfrm && q(xfrm, "a:ext");
    const num = (e: Element | undefined, n: string) => Number(attr(e, n) ?? 0) / EMU * k;
    return { x: Math.round(num(off, "x") + ox), y: Math.round(num(off, "y") + oy), w: Math.round(num(ext, "cx")), h: Math.round(num(ext, "cy")), rot: xfrm && attr(xfrm, "rot") ? Math.round(Number(attr(xfrm, "rot")) / 60000) : undefined };
  };
  /** Lee el árbol de formas de una diapositiva, un diseño o un patrón. */
  // Tamaños de letra por defecto del patrón (títulos y cuerpo), para los marcadores que no traen el suyo
  const msx = zip.file("ppt/slideMasters/slideMaster1.xml");
  const mdoc = msx ? new DOMParser().parseFromString(await msx.async("text"), "application/xml") : null;
  const defSz = (tag: string) => { const v = attr(q(q(q(mdoc ?? new Document(), tag) ?? new Document().createElement("x"), "a:lvl1pPr") ?? new Document().createElement("x"), "a:defRPr"), "sz"); return v ? Math.round(Number(v) / 100 / PT) : undefined; };
  const phSize = { title: defSz("p:titleStyle"), body: defSz("p:bodyStyle") };
  const algnOf = (tag: string): TextStyle["align"] => { const a = attr(q(q(mdoc ?? new Document(), tag) ?? new Document().createElement("x"), "a:lvl1pPr"), "algn"); return a === "ctr" ? "center" : a === "r" ? "right" : undefined; };
  const phAlign = { title: algnOf("p:titleStyle"), body: algnOf("p:bodyStyle") };
  /** Posiciones de los marcadores de un diseño y su patrón (las diapositivas las heredan si no traen la suya). */
  const phCache = new Map<string, Map<string, Element>>();
  const phKey = (ph: Element) => [attr(ph, "idx") ? `idx:${attr(ph, "idx")}` : "", `type:${attr(ph, "type") ?? "body"}`].filter(Boolean);
  const inheritedOf = async (slidePath: string): Promise<Map<string, Element>> => {
    const sr = await relsOf(zip, slidePath);
    const layout = Object.values(sr).find((t) => /slideLayouts\/slideLayout\d+\.xml$/.test(t));
    if (!layout) return new Map();
    if (phCache.has(layout)) return phCache.get(layout)!;
    const out = new Map<string, Element>();
    const lr = await relsOf(zip, layout);
    const mpath = Object.values(lr).find((t) => /slideMasters\/slideMaster\d+\.xml$/.test(t));
    for (const path of [mpath, layout]) {
      const f = path ? zip.file(path) : null;
      if (!f) continue;
      const x = new DOMParser().parseFromString(await f.async("text"), "application/xml");
      for (const sp of qa(x, "p:sp")) {
        const ph = q(sp, "p:ph"), xf = q(sp, "a:xfrm");
        if (!ph || !xf) continue;
        for (const k of phKey(ph)) out.set(k, xf);
        // El título del patrón también sirve para el título de portada, y el cuerpo para «obj»
        const t = attr(ph, "type");
        if (t === "title" && !out.has("type:ctrTitle")) out.set("type:ctrTitle", xf);
        if ((t ?? "body") === "body") { if (!out.has("type:obj")) out.set("type:obj", xf); if (!out.has("type:subTitle")) out.set("type:subTitle", xf); }
      }
    }
    phCache.set(layout, out);
    return out;
  };
  const parsePart = async (path: string, skipPh = false, inherit?: Map<string, Element>) => {
      const file = zip.file(path);
      if (!file) return null;
      const x = new DOMParser().parseFromString(await file.async("text"), "application/xml");
      const rels = await relsOf(zip, path);
      const ext = await extRelsOf(zip, path);
      const els: El[] = [];
      let sawMaster: string | null = null;
      const spids = new Map<string, string>();
      const tree = q(x, "p:spTree");
      /** Datos comunes: id de PowerPoint, enlace del elemento y sombra. */
      const common = (n: Element, group?: string) => {
        const nv = q(n, "p:cNvPr");
        const hl = nv && kids(nv, "a:hlinkClick")[0];
        const rid = attr(hl, "r:id");
        const link = rid ? (ext[rid] ?? (rels[rid] ? `#path:${rels[rid]}` : undefined)) : undefined;
        const shadow = !!q(n, "a:outerShdw");
        return { nvId: attr(nv, "id"), extra: { ...(group ? { group } : {}), ...(link ? { link } : {}), ...(shadow ? { shadow: true } : {}) } };
      };
      let masterRef: [string, string, string] | null = null;
      const add = (el: El, nvId: string | null) => {
        // Elementos del patrón de Clara: vuelven a su patrón, no a la diapositiva
        if (masterRef) {
          const [mid, eid, name] = masterRef;
          sawMaster = mid;
          const m = claraMasters.get(mid) ?? { name, els: new Map<string, El>() };
          claraMasters.set(mid, m);
          if (!m.els.has(eid)) m.els.set(eid, { ...el, id: eid });
          return;
        }
        els.push(el); if (nvId) spids.set(nvId, el.id);
      };
      const visit = async (node: Element, group?: string) => {
        for (const n of Array.from(node.children)) {
          if (n.tagName === "p:grpSp") { await visit(n, group ?? `g${elId()}`); continue; }
          const { nvId, extra } = common(n, group);
          const fname = attr(q(n, "p:cNvPr"), "name") ?? "";
          if (skipPh && q(n, "p:ph")) continue;
          if (fname.startsWith("clara-master-")) {
            // clara-master-<patrón>~<elemento>~<nombre>; los archivos antiguos solo llevan el elemento
            const parts = fname.slice(13).split("~");
            masterRef = parts.length >= 2 ? [parts[0], parts[1], decodeURIComponent(parts[2] ?? "")] : ["main", parts[0], ""];
          } else masterRef = null;
          if (fname.startsWith("clara-footer-")) {
            const k = fname.slice(13);
            if (k === "text") footer.text = (q(n, "p:txBody")?.textContent ?? "").trim() || undefined;
            else if (k === "date") footer.date = true;
            else footer.number = true;
            continue;
          }
          if (n.tagName === "p:sp") {
            const spPr = q(n, "p:spPr");
            const ownXf = spPr && q(spPr, "a:xfrm");
            const phEl = q(n, "p:ph");
            const b = box(ownXf ?? (phEl && inherit ? phKey(phEl).map((k) => inherit.get(k)).find(Boolean) : undefined));
            if (!b.w && !b.h) continue;
            const geom = attr(spPr && q(spPr, "a:prstGeom"), "prst");
            const fill = spPr ? srgb(kids(spPr, "a:solidFill")[0]) : undefined;
            const body = q(n, "p:txBody");
            const tx = body ? textOf(body, rels, ext) : null;
            const ph = attr(q(n, "p:ph"), "type");
            const hasText = !!tx && tx.html.replace(/<[^>]+>/g, "").trim().length > 0;
            if (fill && geom && geom !== "rect" || fill && !hasText) {
              add({ id: elId(), kind: "shape", shape: PRESET_IN[geom ?? "rect"] ?? "rect", ...b, fill, ...extra, ...(hasText ? { html: tx!.html, style: { ...tx!.style, size: tx!.style.size ?? 36, align: tx!.style.align ?? "center", valign: "middle" } } : {}) }, nvId);
            } else if (hasText) {
              const isTitle = ph === "title" || ph === "ctrTitle";
              add({ id: elId(), kind: "text", ...b, ...extra, html: tx!.html, style: { ...tx!.style, ...(isTitle ? { font: tx!.style.font === "@body" ? "@head" : tx!.style.font, bold: true, size: tx!.style.size ?? phSize.title ?? 72, align: tx!.style.align ?? phAlign.title } : { size: tx!.style.size ?? (ph ? phSize.body : undefined) ?? 36, ...(ph && !tx!.style.align && phAlign.body ? { align: phAlign.body } : {}) }) }, ...(fill ? { fill } : {}), role: isTitle ? "title" : ph === "subTitle" ? "subtitle" : ph ? "body" : undefined }, nvId);
            }
          } else if (n.tagName === "p:pic" && (q(n, "a:videoFile") || q(n, "a:audioFile"))) {
            // Vídeo o audio incrustado: el archivo va en p14:media y la portada en a:blip
            const b = box(q(n, "a:xfrm"));
            const mext = (() => { const r0 = attr(q(n, "p14:media"), "r:embed") ?? attr(q(n, "a:videoFile") ?? q(n, "a:audioFile"), "r:link"); return r0 && rels[r0] ? rels[r0].split(".").pop()!.toLowerCase() : ""; })();
            const isVideo = !!q(n, "a:videoFile") && !(MEDIA_MIME[mext] ?? "").startsWith("audio/");
            const mrid = attr(q(n, "p14:media"), "r:embed") ?? attr(q(n, isVideo ? "a:videoFile" : "a:audioFile"), "r:link");
            const target = mrid ? rels[mrid] : undefined;
            const file = target ? zip.file(target) : null;
            if (!file) continue;
            const ext = target!.split(".").pop()!.toLowerCase();
            const mime = MEDIA_MIME[ext] ?? (isVideo ? "video/mp4" : "audio/mpeg");
            const prid = attr(q(n, "a:blip"), "r:embed");
            const pf = prid && rels[prid] ? zip.file(rels[prid]) : null;
            const pext = prid ? rels[prid].split(".").pop()!.toLowerCase() : "";
            const poster = pf && isVideo ? `data:${pext === "jpg" || pext === "jpeg" ? "image/jpeg" : "image/png"};base64,${await pf.async("base64")}` : undefined;
            const descr = attr(q(n, "p:cNvPr"), "descr") ?? attr(q(n, "p:cNvPr"), "name") ?? undefined;
            add({ id: elId(), kind: "media", media: isVideo ? "video" : "audio", ...b, ...extra, src: `data:${mime};base64,${await file.async("base64")}`, mime, ...(poster ? { poster } : {}), ...(descr ? { name: descr } : {}) }, nvId);
          } else if (n.tagName === "p:pic") {
            const b = box(q(n, "a:xfrm"));
            const rid = attr(q(n, "a:blip"), "r:embed");
            const target = rid ? rels[rid] : undefined;
            const img = target ? zip.file(target) : null;
            if (img) {
              const ext = target!.split(".").pop()!.toLowerCase();
              const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "gif" ? "image/gif" : ext === "svg" ? "image/svg+xml" : "image/png";
              const sr = q(n, "a:srcRect");
              const fr = (k: string) => Math.max(0, Math.min(0.8, Number(attr(sr, k) ?? 0) / 100000));
              const crop = sr && (fr("l") || fr("t") || fr("r") || fr("b")) ? { l: fr("l"), t: fr("t"), r: fr("r"), b: fr("b") } : undefined;
              const lum = q(n, "a:lum");
              add({ id: elId(), kind: "image", ...b, ...extra, src: `data:${mime};base64,${await img.async("base64")}`, fit: "cover", alt: attr(q(n, "p:cNvPr"), "descr") ?? undefined,
                ...(crop ? { crop } : {}), ...(q(n, "a:grayscl") ? { gray: true } : {}),
                ...(lum && attr(lum, "bright") ? { bright: Math.round(Number(attr(lum, "bright")) / 1000) } : {}), ...(lum && attr(lum, "contrast") ? { contrast: Math.round(Number(attr(lum, "contrast")) / 1000) } : {}) }, nvId);
            }
          } else if (n.tagName === "p:cxnSp") {
            const xf = q(n, "a:xfrm");
            const b = box(xf);
            const ln = q(n, "a:ln");
            add({ id: elId(), kind: "line", ...b, ...extra, stroke: srgb(ln) ?? "@ink", strokeW: Math.max(2, Math.round(Number(attr(ln, "w") ?? 12700) / 12700 / PT)), flip: attr(xf, "flipV") === "1", ...(ln && q(ln, "a:tailEnd") && attr(q(ln, "a:tailEnd"), "type") !== "none" ? { arrow: true } : {}) }, nvId);
          } else if (n.tagName === "p:graphicFrame" && q(n, "a:tbl")) {
            const b = box(q(n, "p:xfrm"));
            const rows = qa(q(n, "a:tbl")!, "a:tr").map((tr) => qa(tr, "a:tc").map((tc) => qa(tc, "a:t").map((t) => t.textContent).join("")));
            add({ id: elId(), kind: "table", ...b, ...extra, rows, header: true }, nvId);
          } else if (n.tagName === "p:graphicFrame" && q(n, "c:chart")) {
            const b = box(q(n, "p:xfrm"));
            const rid = attr(q(n, "c:chart"), "r:id");
            const data = rid && rels[rid] ? await chartFrom(zip, rels[rid]) : null;
            if (data) add({ id: elId(), kind: "chart", ...b, ...extra, ...data }, nvId);
          }
        }
      };
      if (tree) await visit(tree);
    return { x, rels, els, spids, sawMaster };
  };
  for (const path of order) {
    const part = await parsePart(path, false, await inheritedOf(path));
    if (!part) continue;
    const { x, rels, els, spids, sawMaster } = part;
    let notes = "";
    const notesPath = Object.values(rels).find((p) => /notesSlide/.test(p));
    if (notesPath && zip.file(notesPath)) {
      const nx = new DOMParser().parseFromString(await zip.file(notesPath)!.async("text"), "application/xml");
      for (const sp of qa(nx, "p:sp")) if (attr(q(sp, "p:ph"), "type") === "body") notes = qa(sp, "a:p").map((p) => qa(p, "a:t").map((t) => t.textContent).join("")).join("\n").trim();
    }
    const bg = srgb(q(q(x, "p:bg") ?? x.createElement("x"), "a:solidFill"));
    // Transición y avance automático
    const tr = q(x, "p:transition");
    const trKind = tr && Array.from(tr.children).map((c) => TRANS_IN[c.tagName] ?? (c.tagName.startsWith("p") ? "fade" : null)).find(Boolean);
    const spd = attr(tr, "spd");
    const adv = attr(tr, "advTm");
    // Animaciones de entrada: cada efecto «al hacer clic» abre un paso nuevo
    let order = 0;
    const animated = new Map<string, NonNullable<El["anim"]>>();
    const extra = new Map<string, Fx[]>();
    for (const c of qa(x, "p:cTn")) {
      const cls = attr(c, "presetClass");
      if (cls !== "entr" && cls !== "exit" && cls !== "emph" && cls !== "path") continue;
      const node = attr(c, "nodeType");
      order++;
      const start: FxStart = node === "withEffect" ? "with" : node === "afterEffect" ? "after" : "click";
      const spid = attr(q(c, "p:spTgt"), "spid");
      const id = spid ? spids.get(spid) : undefined;
      if (!id) continue;
      const delay = Number(attr(q(c, "p:cond"), "delay")) || 0;
      const durs = qa(c, "p:cTn").map((t) => Number(attr(t, "dur"))).filter((v) => v > 1);
      const dur = durs.length ? Math.max(...durs) / 1000 : undefined;
      const preset = attr(c, "presetID") ?? "", sub = attr(c, "presetSubtype") ?? "";
      const timing = { order, ...(start !== "click" ? { start } : {}), ...(dur ? { dur: Math.round(dur * 100) / 100 } : {}), ...(delay ? { delay: delay / 1000 } : {}) };
      if (cls === "entr") {
        if (animated.has(id)) continue;
        const kind = ANIM_IN[preset] ?? "fade";
        animated.set(id, { kind, ...timing, ...(kind === "fly" || kind === "wipe" ? { dir: DIR_IN[sub] ?? "left" } : {}) });
        continue;
      }
      const list = extra.get(id) ?? [];
      if (cls === "exit") {
        const kind = ({ "2": "fly", "22": "wipe", "53": "shrink", "23": "shrink", "42": "sink", "47": "sink" } as Record<string, string>)[preset] ?? "fade";
        list.push({ id: `f${elId()}`, cls: "out", kind, ...timing, ...(kind === "fly" || kind === "wipe" ? { dir: DIR_IN[sub] ?? "left" } : {}) });
      } else if (cls === "emph") {
        const kind = ({ "8": "spin", "6": "grow", "32": "teeter", "27": "flash" } as Record<string, string>)[preset] ?? "pulse";
        list.push({ id: `f${elId()}`, cls: "emph", kind, ...timing });
      } else {
        const m = /L\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)/.exec(attr(q(c, "p:animMotion"), "path") ?? "");
        if (m) list.push({ id: `f${elId()}`, cls: "path", kind: "line", ...timing, dx: Math.round(Number(m[1]) * SW), dy: Math.round(Number(m[2]) * SH) });
      }
      extra.set(id, list);
    }
    const withAnim = els.map((e) => ({ ...e, ...(animated.has(e.id) ? { anim: animated.get(e.id) } : {}), ...(extra.has(e.id) ? { fx: extra.get(e.id) } : {}) }) as El);
    slides.push({
      id: slideId(), layout: "blank", els: withAnim, notes, ...(bg ? { bg } : {}),
      ...(trKind && trKind !== "none" ? { trans: { kind: trKind, dur: spd === "fast" ? 0.4 : spd === "slow" ? 1 : 0.6 } } : {}),
      ...(adv ? { auto: Math.max(1, Math.round(Number(adv) / 1000)) } : {}),
      ...(attr(q(x, "p:sld"), "show") === "0" ? { hidden: true } : {}),
    });
    paths.push(path);
    slideMasterOf.push(sawMaster);
  }
  if (!slides.length) throw new Error(tt("El archivo no contiene diapositivas."));
  // Enlaces a otras diapositivas: de la ruta interna al id de Clara
  const fix = (h?: string) => (h?.startsWith("#path:") ? (paths.indexOf(h.slice(6)) >= 0 ? `#slide:${slides[paths.indexOf(h.slice(6))].id}` : undefined) : h);
  for (const sl of slides) sl.els = sl.els.map((e) => ({ ...e, link: fix(e.link), ...("html" in e && e.html ? { html: e.html.replace(/href="(#path:[^"]+)"/g, (_m, h: string) => `href="${fix(h) ?? "#"}"`) } : {}) }) as El);
  const custom = await themeFrom(zip);
  // Un tema de Clara exportado vuelve como ese tema
  const builtIn = custom && Object.values(THEMES).find((b) => b.name === custom.name && b.a.every((c, i) => c.toUpperCase() === custom.a[i]?.toUpperCase()));
  const hasFooter = Object.values(footer).some(Boolean);
  // Patrones: los de Clara si el archivo viene de Clara; si no, los diseños y patrones de PowerPoint
  let master: Deck["master"];
  let masters: Deck["masters"];
  if (claraMasters.size) {
    const main = claraMasters.get("main");
    if (main) master = { els: [...main.els.values()] };
    masters = [...claraMasters].filter(([id]) => id !== "main").map(([id, m]) => ({ id, name: m.name, els: [...m.els.values()] }));
    slides.forEach((sl, i) => { const m = slideMasterOf[i]; if (!m) sl.noMaster = true; else if (m !== "main") sl.master = m; });
  } else {
    // Cada combinación de diseño + patrón de PowerPoint con contenido propio se convierte en un patrón de Clara
    const byLayout = new Map<string, Master | null>();
    const bgFrom = (x: Document) => srgb(q(q(x, "p:bg") ?? x.createElement("x"), "a:solidFill"));
    const used: string[] = [];
    for (let i = 0; i < paths.length; i++) {
      const sr = await relsOf(zip, paths[i]);
      const layout = Object.values(sr).find((t) => /slideLayouts\/slideLayout\d+\.xml$/.test(t));
      if (!layout) { used.push(""); continue; }
      if (!byLayout.has(layout)) {
        const lr = await relsOf(zip, layout);
        const mpath = Object.values(lr).find((t) => /slideMasters\/slideMaster\d+\.xml$/.test(t));
        const mp = mpath ? await parsePart(mpath, true) : null;
        const lp = await parsePart(layout, true);
        const showMaster = lp ? attr(q(lp.x, "p:sldLayout"), "showMasterSp") !== "0" : true;
        const els2 = [...(showMaster && mp ? mp.els : []), ...(lp?.els ?? [])].map((e) => ({ ...e, id: elId() }));
        const bg = (lp && bgFrom(lp.x)) ?? (mp && bgFrom(mp.x)) ?? undefined;
        byLayout.set(layout, els2.length || bg ? { els: els2, ...(bg ? { bg } : {}) } : null);
      }
      used.push(byLayout.get(layout) ? layout : "");
    }
    // El diseño más usado es el patrón principal; los demás, patrones con nombre
    const counts = new Map<string, number>();
    for (const u of used) if (u) counts.set(u, (counts.get(u) ?? 0) + 1);
    const ranked = [...counts].sort((a, b) => b[1] - a[1]).map(([l]) => l);
    const ids = new Map<string, string>();
    for (const [n, l] of ranked.entries()) {
      const m = byLayout.get(l)!;
      if (n === 0) { master = m; ids.set(l, "main"); continue; }
      const id = `m${elId()}`;
      ids.set(l, id);
      const lx = new DOMParser().parseFromString(await zip.file(l)!.async("text"), "application/xml");
      (masters ??= []).push({ id, name: attr(q(lx, "p:cSld"), "name") || tt("Patrón {0}", n + 1), ...m });
    }
    slides.forEach((sl, i) => {
      const id = used[i] ? ids.get(used[i]) : undefined;
      if (!id) { if (master || masters) sl.noMaster = true; return; }
      if (id !== "main") sl.master = id;
    });
    for (let i = 0; i < paths.length; i++) {
      const sx = new DOMParser().parseFromString(await zip.file(paths[i])!.async("text"), "application/xml");
      if (attr(q(sx, "p:sld"), "showMasterSp") === "0") slides[i].noMaster = true;
    }
  }
  const fonts = await fontsFrom(zip, pres, presRels);
  const loop = /<p:showPr[^>]*loop="1"/.test(await zip.file("ppt/presProps.xml")?.async("text") ?? "");
  return { title, theme: builtIn ? (builtIn.id as ThemeId) : custom ? "custom" : "minimo", ...(custom && !builtIn ? { custom } : {}), ...(loop ? { loop } : {}), ...(hasFooter ? { footer } : {}), ...(size.id !== "16:9" ? { size: size.id } : {}), ...(size.id === "custom" ? { dims: { w: size.w, h: size.h } } : {}), ...(master ? { master } : {}), ...(masters?.length ? { masters } : {}), ...(fonts ? { fonts } : {}), slides };
}
