import { getSymbol } from "./symbols";
export const deepClone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
import type { Artboard, Mat, Node, Pt, Rect, SubPath, TextNode } from "./types";

export const I: Mat = [1, 0, 0, 1, 0, 0];
export const mul = (a: Mat, b: Mat): Mat => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
export const inv = (m: Mat): Mat => {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-12;
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
};
export const ap = (m: Mat, x: number, y: number) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
export const apv = (m: Mat, x: number, y: number) => ({ x: m[0] * x + m[2] * y, y: m[1] * x + m[3] * y });
export const tr = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
export const sc = (sx: number, sy: number, ox = 0, oy = 0): Mat => [sx, 0, 0, sy, ox - sx * ox, oy - sy * oy];
export const rot = (deg: number, ox = 0, oy = 0): Mat => {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return mul(tr(ox, oy), mul([c, s, -s, c, 0, 0], tr(-ox, -oy)));
};
export const matStr = (m: Mat) => `matrix(${m.map((v) => +v.toFixed(5)).join(" ")})`;
export const matRotation = (m: Mat) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;
export const isIdent = (m: Mat) => m.every((v, i) => Math.abs(v - I[i]) < 1e-9);

export const P = (x: number, y: number, hix = 0, hiy = 0, hox = 0, hoy = 0, smooth = false): Pt => ({
  x,
  y,
  hix,
  hiy,
  hox,
  hoy,
  smooth,
});

const K = 0.5522847498;

export function rectSubs(w: number, h: number, rx: number, smooth = 0): SubPath[] {
  const r = Math.max(0, Math.min(rx, w / 2, h / 2));
  if (r <= 0) return [{ closed: true, pts: [P(0, 0), P(w, 0), P(w, h), P(0, h)] }];
  const s = Math.max(0, Math.min(1, smooth));
  // Con suavizado la curva empieza antes (p) y sus manejadores se acercan a la esquina (c):
  // la curvatura crece poco a poco en lugar de saltar como en un arco de círculo.
  const p = Math.min(r * (1 + s), w / 2, h / 2);
  const c = r * (1 - K) * (1 - 0.65 * s) * (p / (r * (1 + s)));
  const k = p - c;
  return [
    {
      closed: true,
      pts: [
        P(p, 0, -k, 0, 0, 0),
        P(w - p, 0, 0, 0, k, 0),
        P(w, p, 0, -k, 0, 0),
        P(w, h - p, 0, 0, 0, k),
        P(w - p, h, k, 0, 0, 0),
        P(p, h, 0, 0, -k, 0),
        P(0, h - p, 0, k, 0, 0),
        P(0, p, 0, 0, 0, -k),
      ],
    },
  ];
}

export function ellipseSubs(w: number, h: number): SubPath[] {
  const rx = w / 2;
  const ry = h / 2;
  const kx = rx * K;
  const ky = ry * K;
  return [
    {
      closed: true,
      pts: [
        P(rx, 0, -kx, 0, kx, 0, true),
        P(w, ry, 0, -ky, 0, ky, true),
        P(rx, h, kx, 0, -kx, 0, true),
        P(0, ry, 0, ky, 0, -ky, true),
      ],
    },
  ];
}

export function polygonPoints(w: number, h: number, n: number) {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    out.push({ x: w / 2 + (Math.cos(a) * w) / 2, y: h / 2 + (Math.sin(a) * h) / 2 });
  }
  return out;
}
export function starPoints(w: number, h: number, n: number, inner: number) {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 === 0 ? 1 : inner;
    out.push({ x: w / 2 + (Math.cos(a) * w * r) / 2, y: h / 2 + (Math.sin(a) * h * r) / 2 });
  }
  return out;
}

export function nodeSubs(n: Node): SubPath[] | null {
  switch (n.type) {
    case "rect":
      return rectSubs(n.w, n.h, n.rx, n.smooth);
    case "ellipse":
      return ellipseSubs(n.w, n.h);
    case "polygon":
      return [{ closed: true, pts: polygonPoints(n.w, n.h, n.sides).map((p) => P(p.x, p.y)) }];
    case "star":
      return [{ closed: true, pts: starPoints(n.w, n.h, n.points, n.inner).map((p) => P(p.x, p.y)) }];
    case "path":
      return n.subs;
    default:
      return null;
  }
}

const f = (v: number) => +v.toFixed(3);

export function subsToD(subs: SubPath[]): string {
  let d = "";
  for (const s of subs) {
    if (!s.pts.length) continue;
    const p0 = s.pts[0];
    d += `M${f(p0.x)} ${f(p0.y)}`;
    const n = s.pts.length;
    const segs = s.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = s.pts[i];
      const b = s.pts[(i + 1) % n];
      if (!a.hox && !a.hoy && !b.hix && !b.hiy) d += `L${f(b.x)} ${f(b.y)}`;
      else d += `C${f(a.x + a.hox)} ${f(a.y + a.hoy)} ${f(b.x + b.hix)} ${f(b.y + b.hiy)} ${f(b.x)} ${f(b.y)}`;
    }
    if (s.closed) d += "Z";
  }
  return d;
}

export function bez(p0: number, p1: number, p2: number, p3: number, t: number) {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

export function subsBounds(subs: SubPath[], m: Mat = I): Rect | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x: number, y: number) => {
    const p = ap(m, x, y);
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  };
  for (const s of subs) {
    const n = s.pts.length;
    if (!n) continue;
    add(s.pts[0].x, s.pts[0].y);
    const segs = s.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = s.pts[i];
      const b = s.pts[(i + 1) % n];
      const curved = a.hox || a.hoy || b.hix || b.hiy;
      const steps = curved ? 24 : 1;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        add(bez(a.x, a.x + a.hox, b.x + b.hix, b.x, t), bez(a.y, a.y + a.hoy, b.y + b.hiy, b.y, t));
      }
    }
  }
  if (x0 === Infinity) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function rectCorners(r: Rect) {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
}
export function transformRect(m: Mat, r: Rect): Rect {
  const c = rectCorners(r).map((p) => ap(m, p.x, p.y));
  const xs = c.map((p) => p.x);
  const ys = c.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
export function unionRects(rs: (Rect | null)[]): Rect | null {
  const v = rs.filter(Boolean) as Rect[];
  if (!v.length) return null;
  const x = Math.min(...v.map((r) => r.x));
  const y = Math.min(...v.map((r) => r.y));
  const x1 = Math.max(...v.map((r) => r.x + r.w));
  const y1 = Math.max(...v.map((r) => r.y + r.h));
  return { x, y, w: x1 - x, h: y1 - y };
}
export const rectsIntersect = (a: Rect, b: Rect) =>
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

let measureCtx: CanvasRenderingContext2D | null = null;
export function measureText(t: TextNode, line: string) {
  if (typeof document === "undefined") return line.length * t.size * 0.55;
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return line.length * t.size * 0.55;
  measureCtx.font = `${t.italic ? "italic " : ""}${t.weight} ${t.size}px ${fontStack(t.font)}`;
  const tracking = (t.tracking / 1000) * t.size;
  return measureCtx.measureText(line).width + Math.max(0, line.length - 1) * tracking;
}
export const fontStack = (font: string) =>
  /\s/.test(font) && !font.includes(",") ? `"${font}", sans-serif` : `${font}, sans-serif`;

function wrapPara(t: TextNode, para: string, width: number, firstWidth: number): string[] {
  const out: string[] = [];
  let line = "";
  const lim = () => (out.length ? width : firstWidth);
  for (const tok of para.split(/(\s+)/)) {
    if (!tok) continue;
    const test = line + tok;
    if (line.trim() && measureText(t, test.trimEnd()) > lim()) {
      out.push(line.trimEnd());
      line = tok.trimStart();
    } else line = test;
    // Palabras más largas que la caja: se parten por caracteres.
    while (measureText(t, line.trimEnd()) > lim() && line.trim().length > 1) {
      let k = line.length - 1;
      while (k > 1 && measureText(t, line.slice(0, k)) > lim()) k--;
      out.push(line.slice(0, k));
      line = line.slice(k).trimStart();
    }
  }
  out.push(line.trimEnd());
  return out;
}

export type TextLine = { text: string; x: number; y: number };

/**
 * Composición del texto: líneas con su punto de anclaje (x según la alineación) y su línea base.
 * Aplica ajuste a la caja, sangría de primera línea, espacio entre párrafos y columnas equilibradas.
 */
export function textLayout(t: TextNode): TextLine[] {
  const src = t.caps === "all" ? t.text.toUpperCase() : t.text;
  const paras = src.split("\n");
  if (t.onPath) return [{ text: paras.join(" "), x: 0, y: t.size * 0.8 }];
  const lh = t.size * t.lineHeight;
  const indent = t.indent ?? 0;
  const ps = t.paraSpace ?? 0;
  const cols = t.box && t.box > 0 ? Math.max(1, Math.round(t.columns ?? 1)) : 1;
  const gutter = t.gutter ?? 12;
  const cw = t.box && t.box > 0 ? Math.max(5, (t.box - gutter * (cols - 1)) / cols) : 0;
  const items: { text: string; first: boolean; paraEnd: boolean }[] = [];
  for (const para of paras) {
    const ls = cw ? wrapPara(t, para, cw, Math.max(5, cw - Math.max(0, indent))) : [para];
    ls.forEach((text, i) => items.push({ text, first: i === 0, paraEnd: i === ls.length - 1 }));
  }
  const perCol = Math.ceil(items.length / cols);
  const out: TextLine[] = [];
  let y = 0, col = 0, inCol = 0;
  items.forEach((it, i) => {
    if (cols > 1 && inCol >= perCol) { col++; inCol = 0; y = 0; }
    const colX = cw ? col * (cw + gutter) : 0;
    const ind = it.first && t.align === "left" ? indent : 0;
    const x = !cw ? (t.align === "left" ? ind : 0) : colX + (t.align === "left" ? ind : t.align === "center" ? cw / 2 : cw);
    out.push({ text: it.text, x, y: t.size * 0.8 + y });
    y += lh + (it.paraEnd && i < items.length - 1 ? ps : 0);
    inCol++;
  });
  return out;
}

/** Texto de cada línea (compatibilidad). */
export const textLines = (t: TextNode) => textLayout(t).map((l) => l.text);

export const textAnchorX = (t: TextNode) => (!t.box ? 0 : t.align === "left" ? 0 : t.align === "center" ? t.box / 2 : t.box);
export function textBounds(t: TextNode): Rect {
  if (t.onPath) {
    const b = subsBounds(t.onPath.subs) ?? { x: 0, y: 0, w: 1, h: 1 };
    return { x: b.x - t.size * 0.5, y: b.y - t.size, w: b.w + t.size, h: b.h + t.size * 1.5 };
  }
  const lines = textLayout(t);
  const h = Math.max(...lines.map((l) => l.y - t.size * 0.8)) + t.size;
  if (t.box) return { x: 0, y: 0, w: t.box, h };
  const w = Math.max(1, ...lines.map((l) => measureText(t, l.text) + l.x));
  const x = t.align === "left" ? 0 : t.align === "center" ? -w / 2 : -w;
  return { x, y: 0, w, h };
}

export function localBounds(n: Node): Rect | null {
  switch (n.type) {
    case "rect":
    case "ellipse":
    case "image":
      return { x: 0, y: 0, w: n.w, h: n.h };
    case "polygon":
    case "star":
    case "path":
      return subsBounds(nodeSubs(n)!);
    case "text":
      return textBounds(n);
    case "symbol": {
      const def = getSymbol(n.ref);
      return def ? unionRects(def.children.filter((c) => c.visible).map((c) => { const b = localBounds(c); return b ? transformRect(c.m, b) : null; })) : null;
    }
    case "group": {
      if (n.clip && n.children.length) {
        const mask = n.children[n.children.length - 1];
        const b = localBounds(mask);
        return b ? transformRect(mask.m, b) : null;
      }
      return unionRects(
        n.children
          .filter((c) => c.visible)
          .map((c) => {
            const b = localBounds(c);
            return b ? transformRect(c.m, b) : null;
          }),
      );
    }
  }
}

/** Split a cubic segment at t (de Casteljau). Returns the new mid anchor and updated handles. */
export function splitSegment(a: Pt, b: Pt, t: number) {
  const lerp = (p: { x: number; y: number }, q: { x: number; y: number }) => ({
    x: p.x + (q.x - p.x) * t,
    y: p.y + (q.y - p.y) * t,
  });
  const p0 = { x: a.x, y: a.y };
  const p1 = { x: a.x + a.hox, y: a.y + a.hoy };
  const p2 = { x: b.x + b.hix, y: b.y + b.hiy };
  const p3 = { x: b.x, y: b.y };
  const q0 = lerp(p0, p1);
  const q1 = lerp(p1, p2);
  const q2 = lerp(p2, p3);
  const r0 = lerp(q0, q1);
  const r1 = lerp(q1, q2);
  const s = lerp(r0, r1);
  const curved = a.hox || a.hoy || b.hix || b.hiy;
  const na: Pt = { ...a, hox: curved ? q0.x - a.x : 0, hoy: curved ? q0.y - a.y : 0 };
  const nb: Pt = { ...b, hix: curved ? q2.x - b.x : 0, hiy: curved ? q2.y - b.y : 0 };
  const mid: Pt = curved
    ? { x: s.x, y: s.y, hix: r0.x - s.x, hiy: r0.y - s.y, hox: r1.x - s.x, hoy: r1.y - s.y, smooth: true }
    : P(s.x, s.y);
  return { na, mid, nb };
}

/** Nearest location on subpaths to point (local coords). */
export function nearestOnSubs(subs: SubPath[], x: number, y: number) {
  let best = { d: Infinity, sub: -1, seg: -1, t: 0 };
  subs.forEach((s, si) => {
    const n = s.pts.length;
    const segs = s.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = s.pts[i];
      const b = s.pts[(i + 1) % n];
      for (let k = 0; k <= 60; k++) {
        const t = k / 60;
        const px = bez(a.x, a.x + a.hox, b.x + b.hix, b.x, t);
        const py = bez(a.y, a.y + a.hoy, b.y + b.hiy, b.y, t);
        const d = Math.hypot(px - x, py - y);
        if (d < best.d) best = { d, sub: si, seg: i, t };
      }
    }
  });
  return best;
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Columnas y filas de la rejilla de maquetación de una mesa (en coordenadas del documento). */
export function layoutCells(a: Artboard) {
  const g = a.layout;
  if (!g) return { cols: [] as { x: number; w: number }[], rows: [] as { y: number; h: number }[] };
  const ix = a.x + g.margin, iw = Math.max(0, a.w - g.margin * 2);
  const iy = a.y + g.margin, ih = Math.max(0, a.h - g.margin * 2);
  const nc = Math.max(1, Math.round(g.cols)), nr = Math.max(0, Math.round(g.rows));
  const cw = (iw - g.gutter * (nc - 1)) / nc;
  const cols = Array.from({ length: nc }, (_, i) => ({ x: ix + i * (cw + g.gutter), w: Math.max(0, cw) }));
  const rh = nr ? (ih - g.gutter * (nr - 1)) / nr : 0;
  const rows = Array.from({ length: nr }, (_, i) => ({ y: iy + i * (rh + g.gutter), h: Math.max(0, rh) }));
  return { cols, rows };
}
