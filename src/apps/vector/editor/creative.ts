import { ap, apv, deepClone, I, inv, mul, nodeSubs, rot, sc, splitSegment, tr } from "./geom";
import { importSVG } from "./io";
import { cloneNode, find, groupNodes, selectionBounds, uid, walk, zSort } from "./ops";
import { ed } from "./store";
import type { Doc, GroupNode, Mat, Node, Paint, PathNode, Pt, Style, SubPath } from "./types";
import { isStyled } from "./types";

import { tt } from "@/suite/i18n";
/* ====================== Repeticiones ====================== */
export type RepeatOpts =
  | { mode: "radial"; count: number; radius: number; rotate: boolean }
  | { mode: "grid"; rows: number; cols: number; gx: number; gy: number }
  | { mode: "mirror"; axis: "v" | "h"; gap: number };

/** Copias de la selección en círculo, cuadrícula o espejo, agrupadas en un objeto «Repetición». */
export function repeatSel(o: RepeatOpts) {
  const st = ed();
  if (!st.selection.length) return st.notify(tt("Selecciona los objetos que quieres repetir."), "error");
  const b = selectionBounds(st.doc, st.selection);
  if (!b) return;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const T: Mat[] = [];
  if (o.mode === "radial") {
    const n = Math.max(2, Math.round(o.count));
    const ox = cx, oy = cy + o.radius;
    for (let i = 1; i < n; i++) {
      const a = (360 * i) / n;
      if (o.rotate) T.push(rot(a, ox, oy));
      else { const p = ap(rot(a, ox, oy), cx, cy); T.push(tr(p.x - cx, p.y - cy)); }
    }
  } else if (o.mode === "grid") {
    for (let r = 0; r < Math.max(1, o.rows); r++)
      for (let c = 0; c < Math.max(1, o.cols); c++) if (r || c) T.push(tr(c * (b.w + o.gx), r * (b.h + o.gy)));
  } else {
    T.push(o.axis === "v" ? sc(-1, 1, b.x + b.w + o.gap / 2, 0) : sc(1, -1, 0, b.y + b.h + o.gap / 2));
  }
  const names = { radial: "Repetición radial", grid: "Repetición en cuadrícula", mirror: "Repetición en espejo" };
  let out = "";
  st.commit(names[o.mode], (d) => {
    const gid = groupNodes(d as Doc, st.selection);
    const f = gid && find(d as Doc, gid);
    if (!f || f.node.type !== "group") return;
    const g = f.node;
    const pm = f.parentM;
    const copies = T.map((t) => { const c = cloneNode(deepClone(g)); c.m = mul(inv(pm), mul(t, mul(pm, g.m))); return c; });
    const rep: GroupNode = { id: uid("g"), type: "group", name: names[o.mode], visible: true, locked: false, opacity: 1, m: [...I] as Mat, clip: false, children: [g, ...copies] };
    f.parent[f.index] = rep;
    out = rep.id;
  });
  if (out) st.select([out]);
}

/* ====================== Recolorear ====================== */
const norm = (c: string) => c.trim().toLowerCase();

function paintColors(p: Paint, add: (c: string) => void) {
  if (p.type === "solid") add(p.color);
  else if (p.type === "pattern") { add(p.color); if (p.bg) add(p.bg); }
  else if (p.type === "free") p.points.forEach((q) => add(q.color));
  else if (p.type !== "none") p.stops.forEach((s) => add(s.color));
}

/** Nodos afectados: la selección (con el contenido de los grupos) o todo el documento. */
function recolorRoots(doc: Doc, ids: string[]): Node[] {
  if (ids.length) return ids.map((id) => find(doc, id)?.node).filter((n): n is Node => !!n);
  return doc.layers.flatMap((l) => l.children);
}

export function collectColors(doc: Doc, ids: string[]) {
  const count = new Map<string, number>();
  const add = (c: string) => { const k = norm(c); count.set(k, (count.get(k) ?? 0) + 1); };
  const rec = (n: Node) => {
    if (n.type === "group") n.children.forEach(rec);
    if (isStyled(n)) { paintColors(n.style.fill, add); paintColors(n.style.stroke, add); }
    if (n.fx?.shadow) add(n.fx.shadow.color);
  };
  recolorRoots(doc, ids).forEach(rec);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

export function recolor(map: Record<string, string>) {
  const st = ed();
  const ids = st.selection;
  const sw = (c: string) => map[norm(c)] ?? c;
  const fix = (p: Paint) => {
    if (p.type === "solid") p.color = sw(p.color);
    else if (p.type === "pattern") { p.color = sw(p.color); if (p.bg) p.bg = sw(p.bg); }
    else if (p.type === "free") p.points.forEach((q) => { q.color = sw(q.color); });
    else if (p.type !== "none") p.stops.forEach((s) => { s.color = sw(s.color); });
  };
  st.commit("Recolorear", (d) => {
    const rec = (n: Node) => {
      if (n.type === "group") n.children.forEach(rec);
      if (isStyled(n)) { fix(n.style.fill); fix(n.style.stroke); }
      if (n.fx?.shadow) n.fx.shadow.color = sw(n.fx.shadow.color);
    };
    recolorRoots(d as Doc, ids).forEach(rec);
  });
}

/* Utilidades de color */
export function hexToHsl(hex: string): [number, number, number] {
  const m = hex.replace("#", "");
  const v = m.length === 3 ? m.split("").map((c) => c + c).join("") : m.slice(0, 6);
  const r = parseInt(v.slice(0, 2), 16) / 255, g = parseInt(v.slice(2, 4), 16) / 255, b = parseInt(v.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function hslToHex(h: number, s: number, l: number) {
  h = ((h % 360) + 360) % 360;
  const f = (n: number) => {
    const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/* ====================== Fusiones ====================== */
const worldSubs = (subs: SubPath[], m: Mat): SubPath[] => subs.map((s) => ({
  closed: s.closed,
  pts: s.pts.map((p) => { const a = ap(m, p.x, p.y), hi = apv(m, p.hix, p.hiy), ho = apv(m, p.hox, p.hoy); return { ...p, x: a.x, y: a.y, hix: hi.x, hiy: hi.y, hox: ho.x, hoy: ho.y }; }),
}));

const segLen = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(a.hox, a.hoy) * 0.3 + Math.hypot(b.hix, b.hiy) * 0.3;

/** Añade puntos (partiendo los tramos más largos) hasta llegar a `n` puntos. */
function growTo(sp: SubPath, n: number): SubPath {
  const pts = sp.pts.map((p) => ({ ...p }));
  while (pts.length < n) {
    const segs = pts.length - (sp.closed ? 0 : 1);
    let best = 0, bl = -1;
    for (let i = 0; i < segs; i++) { const l = segLen(pts[i], pts[(i + 1) % pts.length]); if (l > bl) { bl = l; best = i; } }
    const j = (best + 1) % pts.length;
    const { na, nb, mid } = splitSegment(pts[best], pts[j], 0.5) as { na: Pt; nb: Pt; mid: Pt };
    pts[best] = na; pts[j] = nb;
    pts.splice(best + 1, 0, mid);
  }
  return { closed: sp.closed, pts };
}

/** En formas cerradas, gira el punto inicial de `b` para que case mejor con el de `a`. */
function alignStart(a: SubPath, b: SubPath): SubPath {
  if (!a.closed || !b.closed) return b;
  let best = 0, bd = Infinity;
  for (let k = 0; k < b.pts.length; k++) {
    let d = 0;
    for (let i = 0; i < a.pts.length; i++) { const q = b.pts[(i + k) % b.pts.length]; d += Math.hypot(a.pts[i].x - q.x, a.pts[i].y - q.y); }
    if (d < bd) { bd = d; best = k; }
  }
  return { closed: true, pts: [...b.pts.slice(best), ...b.pts.slice(0, best)] };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function lerpHex(a: string, b: string, t: number) {
  const p = (h: string) => { const v = h.replace("#", ""); const x = v.length === 3 ? v.split("").map((c) => c + c).join("") : v; return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
  const A = p(a), B = p(b);
  return "#" + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, "0")).join("");
}
function lerpPaint(a: Paint, b: Paint, t: number): Paint {
  if (a.type === "solid" && b.type === "solid") return { type: "solid", color: lerpHex(a.color, b.color, t) };
  if (a.type === "none" && b.type === "none") return a;
  return deepClone(t < 0.5 ? a : b);
}

/** Fusión: `steps` formas intermedias entre dos objetos (forma, color, grosor y opacidad). */
export function blendSel(steps: number) {
  const st = ed();
  const ids = zSort(st.doc, st.selection);
  if (ids.length !== 2) return st.notify(tt("Selecciona exactamente dos formas o trazados para fusionarlos."), "error");
  const [fa, fb] = ids.map((id) => find(st.doc, id)!);
  if (!isStyled(fa.node) || !isStyled(fb.node) || fa.node.type === "text" || fb.node.type === "text")
    return st.notify(tt("La fusión funciona con formas y trazados (no con texto, imágenes ni grupos)."), "error");
  const A = worldSubs(nodeSubs(fa.node)!, mul(fa.parentM, fa.node.m));
  const B = worldSubs(nodeSubs(fb.node)!, mul(fb.parentM, fb.node.m));
  const pairs = Math.min(A.length, B.length);
  const pa: SubPath[] = [], pb: SubPath[] = [];
  for (let i = 0; i < pairs; i++) {
    const n = Math.max(A[i].pts.length, B[i].pts.length);
    const closed = A[i].closed && B[i].closed;
    const a = growTo({ ...A[i], closed }, n);
    pa.push(a);
    pb.push(alignStart(a, growTo({ ...B[i], closed }, n)));
  }
  const sa = fa.node.style, sb = fb.node.style;
  const n = Math.max(1, Math.min(200, Math.round(steps)));
  const mids: { subs: SubPath[]; style: Style; opacity: number }[] = [];
  for (let k = 1; k <= n; k++) {
    const t = k / (n + 1);
    const subs = pa.map((s, i) => ({
      closed: s.closed,
      pts: s.pts.map((p, j) => { const q = pb[i].pts[j]; return { x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t), hix: lerp(p.hix, q.hix, t), hiy: lerp(p.hiy, q.hiy, t), hox: lerp(p.hox, q.hox, t), hoy: lerp(p.hoy, q.hoy, t) }; }),
    }));
    mids.push({
      subs,
      opacity: lerp(fa.node.opacity, fb.node.opacity, t),
      style: { ...deepClone(t < 0.5 ? sa : sb), fill: lerpPaint(sa.fill, sb.fill, t), stroke: lerpPaint(sa.stroke, sb.stroke, t), strokeWidth: lerp(sa.strokeWidth, sb.strokeWidth, t) },
    });
  }
  let out = "";
  st.commit("Fusión", (d) => {
    const gid = groupNodes(d as Doc, ids);
    const f = gid && find(d as Doc, gid);
    if (!f || f.node.type !== "group") return;
    const im = inv(mul(f.parentM, f.node.m));
    const nodes: PathNode[] = mids.map((m, k) => ({
      id: uid("p"), type: "path", name: `Paso ${k + 1}`, visible: true, locked: false, opacity: m.opacity, m: [...I] as Mat,
      subs: worldSubs(m.subs, im), fillRule: "nonzero", style: m.style,
    }));
    f.node.children.splice(1, 0, ...nodes);
    f.node.name = `Fusión (${n} pasos)`;
    out = gid;
  });
  if (out) st.select([out]);
}

/* ====================== Vectorizar imagen ====================== */
export type TraceOpts = { colors: number; detail: number; smooth: number; ignoreWhite: boolean };

/** Calco de imagen: convierte la imagen seleccionada en trazados de colores con imagetracerjs. */
export async function traceImage(o: TraceOpts) {
  const st = ed();
  const id = st.selection[0];
  const f = id ? find(st.doc, id) : null;
  if (!f || f.node.type !== "image") return st.notify(tt("Selecciona una imagen colocada."), "error");
  const img = f.node;
  const el = new Image();
  el.src = img.href;
  await el.decode();
  // Se reduce la imagen para que el calco sea rápido; el resultado se escala al tamaño original.
  const max = 260 + o.detail * 74; // detalle 0–10 → 260–1000 px
  const k = Math.min(1, max / Math.max(el.naturalWidth, el.naturalHeight));
  const w = Math.max(1, Math.round(el.naturalWidth * k)), h = Math.max(1, Math.round(el.naturalHeight * k));
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(el, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const { default: Tracer } = (await import("imagetracerjs")) as unknown as { default: { imagedataToSVG: (d: ImageData, o: object) => string } };
  const svg = Tracer.imagedataToSVG(data, {
    numberofcolors: Math.max(2, Math.min(32, o.colors)), colorsampling: 2, colorquantcycles: 3,
    pathomit: Math.round(12 - o.detail), ltres: 0.2 + (10 - o.detail) * 0.18, qtres: 0.2 + (10 - o.detail) * 0.18,
    blurradius: Math.round(o.smooth), blurdelta: 20, strokewidth: 0, roundcoords: 2, linefilter: o.detail < 5, viewbox: true,
  });
  const { node } = await importSVG(svg);
  if (!node) return st.notify(tt("No se ha podido vectorizar la imagen."), "error");
  let drop = 0;
  const strip = (n: Node): boolean => {
    if (n.type === "group") { n.children = n.children.filter((c) => !strip(c)); return !n.children.length; }
    if (!o.ignoreWhite || !isStyled(n) || n.style.fill.type !== "solid") return false;
    const [, s, l] = hexToHsl(n.style.fill.color);
    const white = l > 0.93 && s < 0.25;
    if (white) drop++;
    return white;
  };
  strip(node);
  node.name = `${img.name} (vectorizada)`;
  // El SVG del calco mide w×h: se lleva al tamaño y la posición de la imagen.
  node.m = mul(img.m, mul(sc(img.w / w, img.h / h), node.m));
  let paths = 0;
  walk({ layers: [{ id: "x", name: "", visible: true, locked: false, color: "", children: [node] }] } as unknown as Doc, (n) => { if (n.type === "path") paths++; });
  st.commit("Vectorizar imagen", (d) => {
    const g = find(d as Doc, id);
    if (g) g.parent.splice(g.index + 1, 0, node);
  });
  st.select([node.id]);
  st.notify(tt("Imagen vectorizada: {0} trazados{1}. La imagen original sigue debajo; ocúltala o bórrala si no la necesitas.", paths, drop ? tt(", {0} zonas blancas omitidas", drop) : ""));
}
