import { deepClone } from "./geom";
import { I, inv, localBounds, mul, nodeSubs, transformRect, unionRects } from "./geom";
import type { Doc, GroupNode, Layer, Mat, Node, PathNode, Rect, Style } from "./types";

export const uid = (p = "n") => `${p}_${Math.random().toString(36).slice(2, 9)}`;

export type Found = {
  node: Node;
  parent: Node[];
  index: number;
  layer: Layer;
  parentM: Mat;
  ancestors: GroupNode[];
};

export function walk(
  doc: Doc,
  fn: (n: Node, info: Omit<Found, "node">) => boolean | void,
) {
  const rec = (arr: Node[], layer: Layer, pm: Mat, anc: GroupNode[]): boolean => {
    for (let i = 0; i < arr.length; i++) {
      const n = arr[i];
      if (fn(n, { parent: arr, index: i, layer, parentM: pm, ancestors: anc }) === true) return true;
      if (n.type === "group" && rec(n.children, layer, mul(pm, n.m), [...anc, n])) return true;
    }
    return false;
  };
  for (const l of doc.layers) if (rec(l.children, l, I, [])) return;
}

export function find(doc: Doc, id: string): Found | null {
  let out: Found | null = null;
  walk(doc, (n, info) => {
    if (n.id === id) {
      out = { node: n, ...info };
      return true;
    }
  });
  return out;
}

export const worldM = (doc: Doc, id: string): Mat => {
  const f = find(doc, id);
  return f ? mul(f.parentM, f.node.m) : I;
};

export function worldBounds(doc: Doc, id: string): Rect | null {
  const f = find(doc, id);
  if (!f) return null;
  const b = localBounds(f.node);
  return b ? transformRect(mul(f.parentM, f.node.m), b) : null;
}
export const selectionBounds = (doc: Doc, ids: string[]) => unionRects(ids.map((id) => worldBounds(doc, id)));

/** Apply a world-space transform T to node id. */
export function applyWorld(doc: Doc, id: string, T: Mat) {
  const f = find(doc, id);
  if (!f) return;
  f.node.m = mul(inv(f.parentM), mul(T, mul(f.parentM, f.node.m)));
}

export function isEffectivelyLocked(doc: Doc, id: string) {
  const f = find(doc, id);
  if (!f) return true;
  return f.layer.locked || !f.layer.visible || f.node.locked || !f.node.visible || f.ancestors.some((a) => a.locked || !a.visible);
}

/** Sort ids by z-order (bottom→top) across the document. */
export function zSort(doc: Doc, ids: string[]) {
  const order: string[] = [];
  walk(doc, (n) => {
    order.push(n.id);
  });
  return [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

export function removeNodes(doc: Doc, ids: string[]) {
  const set = new Set(ids);
  const rec = (arr: Node[]) => {
    for (let i = arr.length - 1; i >= 0; i--) {
      if (set.has(arr[i].id)) arr.splice(i, 1);
      else {
        const n = arr[i];
        if (n.type === "group") rec(n.children);
      }
    }
  };
  doc.layers.forEach((l) => rec(l.children));
  // remove empty groups
  const prune = (arr: Node[]) => {
    for (let i = arr.length - 1; i >= 0; i--) {
      const n = arr[i];
      if (n.type === "group") {
        prune(n.children);
        if (!n.children.length) arr.splice(i, 1);
      }
    }
  };
  doc.layers.forEach((l) => prune(l.children));
}

export function cloneNode<T extends Node>(n: T): T {
  const c = deepClone(n) as T;
  const re = (x: Node) => {
    x.id = uid(x.type[0]);
    if (x.type === "group") x.children.forEach(re);
  };
  re(c);
  return c;
}

/** Duplicate ids in place (above originals). Returns new ids. */
export function duplicate(doc: Doc, ids: string[], offset = 0): string[] {
  const out: string[] = [];
  for (const id of zSort(doc, ids)) {
    const f = find(doc, id);
    if (!f) continue;
    const c = cloneNode(f.node);
    c.m = [c.m[0], c.m[1], c.m[2], c.m[3], c.m[4] + offset, c.m[5] + offset];
    c.name = f.node.name.endsWith(" copia") ? f.node.name : `${f.node.name} copia`;
    const ff = find(doc, id)!;
    ff.parent.splice(ff.index + 1, 0, c);
    out.push(c.id);
  }
  return out;
}

export function groupNodes(doc: Doc, ids: string[], clip = false): string | null {
  const sorted = zSort(doc, ids);
  if (sorted.length < (clip ? 2 : 1)) return null;
  const top = find(doc, sorted[sorted.length - 1])!;
  const targetParent = top.parent;
  const targetPM = top.parentM;
  const nodes: Node[] = sorted.map((id) => {
    const f = find(doc, id)!;
    const n = deepClone(f.node) as Node;
    n.m = mul(inv(targetPM), mul(f.parentM, f.node.m));
    return n;
  });
  const g: GroupNode = {
    id: uid("g"),
    type: "group",
    name: clip ? "Grupo de recorte" : "Grupo",
    visible: true,
    locked: false,
    m: [...I] as Mat,
    opacity: 1,
    clip,
    children: nodes,
  };
  // placeholder to mark position
  const marker = { id: "__marker__" } as Node;
  targetParent.splice(top.index + 1, 0, marker);
  removeNodes(doc, sorted);
  // find marker again
  const rec = (arr: Node[]): boolean => {
    const i = arr.findIndex((n) => n.id === "__marker__");
    if (i >= 0) {
      arr.splice(i, 1, g);
      return true;
    }
    return arr.some((n) => n.type === "group" && rec(n.children));
  };
  doc.layers.some((l) => rec(l.children));
  return g.id;
}

export function ungroup(doc: Doc, id: string): string[] {
  const f = find(doc, id);
  if (!f || f.node.type !== "group") return [];
  const g = f.node;
  const kids = g.children.map((c) => {
    const n = { ...c, m: mul(g.m, c.m) } as Node;
    if (g.opacity !== 1) n.opacity = n.opacity * g.opacity;
    return n;
  });
  f.parent.splice(f.index, 1, ...kids);
  return kids.map((k) => k.id);
}

export type Arrange = "front" | "forward" | "backward" | "back";
export function arrange(doc: Doc, ids: string[], how: Arrange) {
  let sorted = zSort(doc, ids);
  if (how === "front" || how === "forward") sorted = sorted.reverse();
  for (const id of sorted) {
    const f = find(doc, id);
    if (!f) continue;
    const arr = f.parent;
    const [n] = arr.splice(f.index, 1);
    let to = f.index;
    if (how === "front") to = arr.length;
    else if (how === "back") to = 0;
    else if (how === "forward") to = Math.min(arr.length, f.index + 1);
    else to = Math.max(0, f.index - 1);
    arr.splice(to, 0, n);
  }
}

export function toPathNode(n: Node): PathNode | null {
  const subs = nodeSubs(n);
  if (!subs || !("style" in n)) return null;
  return {
    id: n.id,
    type: "path",
    name: n.type === "path" ? n.name : `${n.name} (trazado)`,
    visible: n.visible,
    locked: n.locked,
    m: n.m,
    opacity: n.opacity,
    subs: deepClone(subs),
    fillRule: n.type === "path" ? n.fillRule : "nonzero",
    style: deepClone(n.style as Style),
  };
}

/** Move node (by id) to a new container and index; preserves world position. */
export function moveNodeTo(doc: Doc, id: string, targetId: string, where: "before" | "after" | "inside") {
  if (id === targetId) return;
  const f = find(doc, id);
  if (!f) return;
  // prevent moving into own descendant
  if (f.node.type === "group") {
    let bad = false;
    const rec = (arr: Node[]) =>
      arr.forEach((c) => {
        if (c.id === targetId) bad = true;
        if (c.type === "group") rec(c.children);
      });
    rec(f.node.children);
    if (bad) return;
  }
  const world = mul(f.parentM, f.node.m);
  const node = f.node;
  f.parent.splice(f.index, 1);
  const layer = doc.layers.find((l) => l.id === targetId);
  if (layer) {
    node.m = world;
    if (where === "inside" || where === "before") layer.children.push(node);
    else layer.children.unshift(node);
    return;
  }
  const t = find(doc, targetId);
  if (!t) {
    f.parent.splice(f.index, 0, node);
    return;
  }
  if (where === "inside" && t.node.type === "group") {
    node.m = mul(inv(mul(t.parentM, t.node.m)), world);
    t.node.children.push(node);
    return;
  }
  node.m = mul(inv(t.parentM), world);
  // panel lists top first: "before" in panel = above = higher index
  t.parent.splice(where === "before" ? t.index + 1 : t.index, 0, node);
}

/** Layer-level child id containing the given id (for selection tool). */
export function topLevelOf(doc: Doc, id: string): string | null {
  const f = find(doc, id);
  if (!f) return null;
  return f.ancestors.length ? f.ancestors[0].id : f.node.id;
}

export function allNodeIds(doc: Doc, onlySelectable = true): string[] {
  const out: string[] = [];
  for (const l of doc.layers) {
    if (onlySelectable && (l.locked || !l.visible)) continue;
    for (const n of l.children) if (!onlySelectable || (n.visible && !n.locked)) out.push(n.id);
  }
  return out;
}
