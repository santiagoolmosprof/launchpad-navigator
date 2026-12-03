/* eslint-disable @typescript-eslint/no-explicit-any */
import { inv, mul, nodeSubs } from "./geom";
import { find } from "./ops";
import { getDefaultPaper, paperToSubs } from "./paperOps";
import type { Doc, Mat, Node, SubPath } from "./types";

/**
 * Operaciones de corte con Paper.js: borrador, cuchillo y tijeras. Todo se calcula en coordenadas
 * del mundo y se devuelve en coordenadas locales de cada objeto, para conservar su transformación.
 */
type Any = any;
type XY = { x: number; y: number };

const toPaperMat = (P: Any, m: Mat) => new P.Matrix(m[0], m[1], m[2], m[3], m[4], m[5]);

export function subPath(P: Any, sp: SubPath, closed = sp.closed) {
  return new P.Path({
    segments: sp.pts.map((pt) => new P.Segment(new P.Point(pt.x, pt.y), new P.Point(pt.hix, pt.hiy), new P.Point(pt.hox, pt.hoy))),
    closed,
    insert: false,
  });
}

/** Se trata como cerrado si todos sus subtrazados lo están o si tiene relleno. */
export const treatClosed = (n: Node, subs: SubPath[]) => subs.every((s) => s.closed) || ("style" in n && n.style.fill.type !== "none");

export function compound(P: Any, paths: Any[]) {
  return paths.length === 1 ? paths[0] : new P.CompoundPath({ children: paths, insert: false });
}

/** Devuelve los subtrazados de un resultado de Paper en coordenadas locales (inversa de wm). */
function back(P: Any, item: Any, wm: Mat): SubPath[] {
  item.transform(toPaperMat(P, inv(wm)));
  return paperToSubs(item).filter((s) => s.pts.length >= 2);
}

function freehand(P: Any, pts: XY[], tol: number) {
  const p = new P.Path({ segments: pts.map((q) => new P.Point(q.x, q.y)), insert: false });
  if (pts.length > 2) p.simplify(tol);
  return p;
}

async function region(pts: XY[], width: number, tol: number) {
  const [P, { offsetStroke }] = await Promise.all([getDefaultPaper(), import("paperjs-offset")]);
  if (pts.length < 2) return { P, area: new P.Path.Circle({ center: new P.Point(pts[0].x, pts[0].y), radius: width / 2, insert: false }) };
  const line = freehand(P, pts, tol);
  return { P, area: offsetStroke(line, width / 2, { cap: "round", join: "round", insert: false }) as Any };
}

/**
 * Borrador: quita la zona barrida (trazo de `width` unidades) de cada objeto. Las formas cerradas
 * pierden esa zona; los trazados abiertos se parten. Devuelve id → subtrazados locales ([] = borrar).
 */
export async function eraseNodes(doc: Doc, ids: string[], pts: XY[], width: number, tol: number) {
  const { P, area } = await region(pts, width, tol);
  const out = new Map<string, SubPath[]>();
  for (const id of ids) {
    const f = find(doc, id);
    const subs = f && nodeSubs(f.node);
    if (!f || !subs?.length) continue;
    const wm = mul(f.parentM, f.node.m);
    const W = toPaperMat(P, wm);
    const closedAll = treatClosed(f.node, subs);
    const closed = subs.filter((s) => closedAll || s.closed);
    const open = closedAll ? [] : subs.filter((s) => !s.closed);
    const res: SubPath[] = [];
    let touched = false;
    if (closed.length) {
      const it = compound(P, closed.map((s) => subPath(P, s, true)));
      it.fillRule = f.node.type === "path" ? f.node.fillRule : "nonzero";
      it.transform(W);
      const r = it.bounds.intersects(area.bounds) ? it.subtract(area, { insert: false }) : null;
      // Sin cambio real de área, el objeto se deja como estaba (sin convertirlo en trazado).
      if (r && Math.abs(Math.abs(r.area) - Math.abs(it.area)) > 1e-6 * Math.max(1, Math.abs(it.area))) {
        touched = true;
        res.push(...back(P, r, wm));
      } else res.push(...closed);
    }
    for (const s of open) {
      const it = subPath(P, s, false);
      it.transform(W);
      const r = it.bounds.intersects(area.bounds) ? it.subtract(area, { trace: false, insert: false }) : null;
      if (r && Math.abs(r.length - it.length) > 1e-6 * Math.max(1, it.length)) {
        touched = true;
        res.push(...back(P, r, wm).map((q) => ({ ...q, closed: false })));
      } else res.push(s);
    }
    if (touched) out.set(id, res);
  }
  return out;
}

/** Separa un resultado en piezas independientes: cada contorno exterior con sus agujeros. */
export function pieces(item: Any): Any[][] {
  const kids: Any[] = item.className === "CompoundPath" ? [...item.children] : [item];
  const depth = kids.map((k) => { const ip = k.interiorPoint; return kids.filter((o) => o !== k && o.contains(ip)).length; });
  const outers = kids.map((k, i) => ({ k, d: depth[i], holes: [] as Any[] })).filter((o) => o.d % 2 === 0);
  kids.forEach((k, i) => {
    if (depth[i] % 2 === 0) return;
    const ip = k.interiorPoint;
    const parent = outers.find((o) => o.d === depth[i] - 1 && o.k.contains(ip));
    parent?.holes.push(k);
  });
  return outers.map((o) => [o.k, ...o.holes]);
}

/**
 * Cuchillo: corta las formas cerradas por la línea dibujada y devuelve id → piezas
 * (cada pieza son los subtrazados locales de un objeto nuevo). Solo incluye los objetos cortados.
 */
export async function knifeNodes(doc: Doc, ids: string[], pts: XY[], tol: number) {
  const [P, { offsetStroke }] = await Promise.all([getDefaultPaper(), import("paperjs-offset")]);
  const line = freehand(P, pts, tol);
  const cut = offsetStroke(line, 0.01, { cap: "butt", join: "round", insert: false }) as Any;
  const out = new Map<string, SubPath[][]>();
  for (const id of ids) {
    const f = find(doc, id);
    const subs = f && nodeSubs(f.node);
    if (!f || !subs?.length || !treatClosed(f.node, subs)) continue;
    const wm = mul(f.parentM, f.node.m);
    const it = compound(P, subs.map((s) => subPath(P, s, true)));
    it.fillRule = f.node.type === "path" ? f.node.fillRule : "nonzero";
    it.transform(toPaperMat(P, wm));
    if (!it.bounds.intersects(line.bounds) || !it.getIntersections(line).length) continue;
    const res = it.subtract(cut, { insert: false });
    const parts = pieces(res).map((paths) => back(P, compound(P, paths.map((p: Any) => p.clone({ insert: false }))), wm));
    if (parts.length > 1) out.set(id, parts.filter((p) => p.length));
  }
  return out;
}

/**
 * Tijeras: abre o parte un trazado en el punto del contorno más cercano a `pt` (mundo), si está a
 * menos de `tol`. Devuelve los subtrazados locales del objeto original y, si se ha partido en dos,
 * los del objeto nuevo.
 */
export async function scissorsAt(doc: Doc, ids: string[], pt: XY, tol: number) {
  const P = await getDefaultPaper();
  let best: { id: string; si: number; d: number; loc: Any; path: Any; wm: Mat } | null = null;
  for (const id of ids) {
    const f = find(doc, id);
    const subs = f && nodeSubs(f.node);
    if (!f || !subs?.length) continue;
    const wm = mul(f.parentM, f.node.m);
    subs.forEach((s, si) => {
      if (s.pts.length < 2) return;
      const p = subPath(P, s);
      p.transform(toPaperMat(P, wm));
      const loc = p.getNearestLocation(new P.Point(pt.x, pt.y));
      const d = loc ? loc.point.getDistance(new P.Point(pt.x, pt.y)) : Infinity;
      if (d <= tol && (!best || d < best.d)) best = { id, si, d, loc, path: p, wm };
    });
  }
  if (!best) return null;
  const b = best as { id: string; si: number; d: number; loc: Any; path: Any; wm: Mat };
  const f = find(doc, b.id)!;
  const subs = nodeSubs(f.node)!;
  const wasClosed = b.path.closed;
  const second = b.path.splitAt(b.loc);
  const rest = subs.filter((_, i) => i !== b.si);
  const first = back(P, b.path, b.wm).map((s) => ({ ...s, closed: false }));
  if (wasClosed || !second || second === b.path) return { id: b.id, a: [...rest, ...first], b: null as SubPath[] | null };
  const other = back(P, second, b.wm).map((s) => ({ ...s, closed: false }));
  return { id: b.id, a: [...rest, ...first], b: other.length ? other : null };
}
