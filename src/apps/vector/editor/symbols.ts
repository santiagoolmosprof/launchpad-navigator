import type { Node, SymbolDef, SymbolNode } from "./types";

/**
 * Registro de las definiciones de símbolos del documento actual, para que el cálculo de límites y
 * el dibujo de las instancias no necesiten recibir el documento. La tienda lo mantiene al día.
 */
const defs = new Map<string, SymbolDef>();
let last: SymbolDef[] | undefined;

export function syncSymbols(list: SymbolDef[] | undefined) {
  if (list === last) return;
  last = list;
  defs.clear();
  list?.forEach((d) => defs.set(d.id, d));
}

export const getSymbol = (id: string) => defs.get(id);

/** Contenido que dibuja una copia: su variante y sus cambios propios (color, textos). */
const memo = new WeakMap<SymbolNode, { base: Node[]; out: Node[] }>();
export function symbolContent(n: SymbolNode): Node[] | undefined {
  const def = defs.get(n.ref);
  if (!def) return undefined;
  const base = (n.variant && def.variants?.find((v) => v.id === n.variant)?.children) || def.children;
  const o = n.overrides;
  if (!o || (!o.fill && !o.stroke && !o.texts)) return base;
  const hit = memo.get(n);
  if (hit && hit.base === base) return hit.out;
  const apply = (c: Node): Node => {
    if (c.type === "group") return { ...c, children: c.children.map(apply) };
    if (!("style" in c)) return c;
    const style = { ...c.style };
    if (o.fill && style.fill.type !== "none") style.fill = o.fill;
    if (o.stroke && style.stroke.type !== "none") style.stroke = o.stroke;
    const out = { ...c, style } as Node;
    if (out.type === "text" && o.texts?.[c.id] !== undefined) out.text = o.texts[c.id];
    return out;
  };
  const out = base.map(apply);
  memo.set(n, { base, out });
  return out;
}

/** Textos de una copia (para editarlos sin romper el enlace). */
export function symbolTexts(n: SymbolNode): { id: string; text: string }[] {
  const out: { id: string; text: string }[] = [];
  const rec = (c: Node) => { if (c.type === "text") out.push({ id: c.id, text: c.text }); if (c.type === "group") c.children.forEach(rec); };
  const def = defs.get(n.ref);
  ((n.variant && def?.variants?.find((v) => v.id === n.variant)?.children) || def?.children || []).forEach(rec);
  return out;
}
