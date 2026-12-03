/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
import { mul, nodeSubs } from "./geom";
import { find } from "./ops";
import { getSymbol } from "./symbols";
import type { Doc, Mat, Node, Pt, SubPath } from "./types";

type Scope = Any;
let scopeP: Promise<Scope> | null = null;

export function getScope(): Promise<Scope> {
  if (!scopeP) {
    scopeP = import("paper").then((mod) => {
      const paper = (mod as unknown as { default: Any }).default ?? (mod as unknown as Any);
      const s = new paper.PaperScope();
      s.setup(new s.Size(10, 10));
      s.settings.insertItems = false;
      return s;
    });
  }
  return scopeP;
}

function subsToPaper(s: Scope, subs: SubPath[], m: Mat): Any {
  const paths = subs
    .filter((sp) => sp.pts.length)
    .map((sp) => {
      const p = new s.Path({
        segments: sp.pts.map(
          (pt) => new s.Segment(new s.Point(pt.x, pt.y), new s.Point(pt.hix, pt.hiy), new s.Point(pt.hox, pt.hoy)),
        ),
        closed: true,
        insert: false,
      });
      return p;
    });
  const item: Any = paths.length === 1 ? paths[0] : new s.CompoundPath({ children: paths, insert: false });
  item.transform(new s.Matrix(m[0], m[1], m[2], m[3], m[4], m[5]));
  return item;
}

export function paperToSubs(item: Any): SubPath[] {
  const paths: Any =
    item.className === "CompoundPath"
      ? ((item as Any).children as Any)
      : item.className === "Path"
        ? [item as Any]
        : [];
  return paths
    .filter((p: Any) => p.segments.length)
    .map((p: Any) => ({
      closed: p.closed,
      pts: p.segments.map(
        (sg: Any): Pt => ({
          x: sg.point.x,
          y: sg.point.y,
          hix: sg.handleIn.x,
          hiy: sg.handleIn.y,
          hox: sg.handleOut.x,
          hoy: sg.handleOut.y,
          smooth: !sg.handleIn.isZero() && !sg.handleOut.isZero() && Math.abs(sg.handleIn.getDirectedAngle(sg.handleOut)) > 175,
        }),
      ),
    }));
}

function nodeToPaper(s: Scope, n: Node, world: Mat): Any | null {
  if (!n.visible) return null;
  const m = mul(world, n.m);
  if (n.type === "symbol") {
    const def = getSymbol(n.ref);
    const items = (def?.children ?? []).map((c) => nodeToPaper(s, c, m)).filter(Boolean) as Any;
    return items.length ? items.reduce((a: Any, b: Any) => a.unite(b, { insert: false }) as Any) : null;
  }
  if (n.type === "group") {
    const items = (n.clip ? [n.children[n.children.length - 1]] : n.children)
      .map((c) => nodeToPaper(s, c, m))
      .filter(Boolean) as Any;
    if (!items.length) return null;
    return items.reduce((a: Any, b: Any) => a.unite(b, { insert: false }) as Any);
  }
  const subs = nodeSubs(n);
  if (!subs) return null;
  return subsToPaper(s, subs, m);
}

export type BoolOp = "unite" | "subtract" | "intersect" | "exclude";

/** Returns world-space subpaths for the boolean result of ids in z order (bottom→top). */
export async function computeBoolean(doc: Doc, sortedIds: string[], op: BoolOp) {
  const s = await getScope();
  const items: Any = [];
  const skipped: string[] = [];
  for (const id of sortedIds) {
    const f = find(doc, id);
    if (!f) continue;
    const it = nodeToPaper(s, f.node, f.parentM);
    if (it) items.push(it);
    else skipped.push(f.node.name);
  }
  if (items.length < 2) return { subs: null, skipped };
  let res: Any;
  if (op === "subtract") {
    const front = items.slice(1).reduce((a: Any, b: Any) => a.unite(b, { insert: false }) as Any);
    res = items[0].subtract(front, { insert: false }) as Any;
  } else {
    res = items.reduce((a: Any, b: Any) => a[op](b, { insert: false }) as Any);
  }
  const subs = paperToSubs(res);
  return { subs, skipped };
}

export async function simplifyPoints(points: { x: number; y: number }[], tolerance: number): Promise<SubPath> {
  const s = await getScope();
  const p = new s.Path({ segments: points.map((q) => new s.Point(q.x, q.y)), insert: false });
  if (points.length > 2) p.simplify(tolerance);
  return paperToSubs(p)[0] ?? { closed: false, pts: [] };
}

export async function parsePathData(d: string): Promise<SubPath[]> {
  const s = await getScope();
  const cp = new s.CompoundPath({ pathData: d, insert: false });
  return paperToSubs(cp.children.length === 1 ? cp.children[0] : cp);
}

/* ---------- Contornear trazo ---------- */
// paperjs-offset trabaja con el ámbito por defecto de Paper.js, así que aquí se usa ese.
let defaultP: Promise<Any> | null = null;
export function getDefaultPaper(): Promise<Any> {
  if (!defaultP) {
    defaultP = import("paper").then((mod) => {
      const paper = (mod as unknown as { default: Any }).default ?? (mod as unknown as Any);
      if (!paper.project) paper.setup(new paper.Size(10, 10));
      paper.settings.insertItems = false;
      return paper;
    });
  }
  return defaultP;
}

/**
 * Convierte el trazo de unos subtrazados (en coordenadas locales) en el contorno relleno
 * equivalente, respetando grosor, remates y uniones.
 */
export async function outlineStrokeSubs(subs: SubPath[], width: number, cap: string, join: string): Promise<SubPath[]> {
  const [paper, { offsetStroke }] = await Promise.all([getDefaultPaper(), import("paperjs-offset")]);
  const parts: Any[] = [];
  for (const sp of subs) {
    if (sp.pts.length < 2 && !(sp.pts.length === 1 && cap !== "butt")) continue;
    const path = new paper.Path({
      segments: sp.pts.map((pt) => new paper.Segment(new paper.Point(pt.x, pt.y), new paper.Point(pt.hix, pt.hiy), new paper.Point(pt.hox, pt.hoy))),
      closed: sp.closed,
      insert: false,
    });
    parts.push(offsetStroke(path, width / 2, { cap: cap as Any, join: join as Any, limit: 10, insert: false }));
  }
  if (!parts.length) return [];
  const res = parts.reduce((a: Any, b: Any) => a.unite(b, { insert: false }));
  return paperToSubs(res);
}
