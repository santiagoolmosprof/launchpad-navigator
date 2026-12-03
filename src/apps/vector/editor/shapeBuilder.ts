/* eslint-disable @typescript-eslint/no-explicit-any */
import { compound, pieces, subPath, treatClosed } from "./cutOps";
import { mul, nodeSubs } from "./geom";
import { find } from "./ops";
import { getDefaultPaper, paperToSubs } from "./paperOps";
import type { Doc, SubPath } from "./types";

/**
 * Constructor de formas: divide las formas seleccionadas en todas las zonas que forman al
 * superponerse. Arrastrando por varias zonas se unen; con Alt se eliminan.
 */
type Any = any;
export type Region = { d: string; src: string; item: Any };

let PP: Any = null;
const MIN_AREA = 0.01;

/** Zonas en coordenadas del mundo. `ids` en orden z (de abajo arriba). Cada zona toma el estilo
 * del objeto superior que la cubre. */
export async function buildRegions(doc: Doc, ids: string[]): Promise<Region[]> {
  const P = (PP = await getDefaultPaper());
  let regions: { item: Any; src: string }[] = [];
  let all: Any = null;
  for (const id of ids) {
    const f = find(doc, id);
    const subs = f && nodeSubs(f.node);
    if (!f || !subs?.length || !treatClosed(f.node, subs)) continue;
    const m = mul(f.parentM, f.node.m);
    const B = compound(P, subs.map((s) => subPath(P, s, true)));
    B.fillRule = f.node.type === "path" ? f.node.fillRule : "nonzero";
    B.transform(new P.Matrix(m[0], m[1], m[2], m[3], m[4], m[5]));
    const next: { item: Any; src: string }[] = [];
    for (const r of regions) {
      if (!r.item.bounds.intersects(B.bounds)) { next.push(r); continue; }
      const i = r.item.intersect(B, { insert: false });
      const o = r.item.subtract(B, { insert: false });
      if (Math.abs(i.area) > MIN_AREA) next.push({ item: i, src: id });
      if (Math.abs(o.area) > MIN_AREA) next.push({ item: o, src: r.src });
    }
    const rest = all ? B.subtract(all, { insert: false }) : B;
    if (Math.abs(rest.area) > MIN_AREA) next.push({ item: rest, src: id });
    all = all ? all.unite(B, { insert: false }) : B;
    regions = next;
  }
  // Cada trozo separado es una zona propia.
  const out: Region[] = [];
  for (const r of regions) {
    for (const paths of pieces(r.item)) {
      const item = compound(P, paths.map((p: Any) => p.clone({ insert: false })));
      if (Math.abs(item.area) > MIN_AREA) out.push({ item, src: r.src, d: item.pathData });
    }
  }
  return out;
}

export function regionAt(regions: Region[], x: number, y: number) {
  if (!PP) return -1;
  const pt = new PP.Point(x, y);
  for (let i = regions.length - 1; i >= 0; i--) if (regions[i].item.contains(pt)) return i;
  return -1;
}

/**
 * Resultado: zonas elegidas unidas en una (o eliminadas) y el resto de zonas vueltas a unir por
 * objeto de origen. Devuelve trazados en coordenadas del mundo con el id de origen de su estilo.
 */
export function shapeBuildResult(regions: Region[], picked: number[], remove: boolean) {
  const unite = (items: Any[]) => items.reduce((a, b) => a.unite(b, { insert: false }));
  const set = new Set(picked);
  const out: { src: string; subs: SubPath[]; merged: boolean }[] = [];
  const bySrc = new Map<string, Any[]>();
  regions.forEach((r, i) => { if (!set.has(i)) { if (!bySrc.has(r.src)) bySrc.set(r.src, []); bySrc.get(r.src)!.push(r.item); } });
  for (const [src, items] of bySrc) out.push({ src, subs: paperToSubs(unite(items)), merged: false });
  if (!remove && picked.length) out.push({ src: regions[picked[0]].src, subs: paperToSubs(unite(picked.map((i) => regions[i].item))), merged: true });
  return out.filter((o) => o.subs.length);
}
