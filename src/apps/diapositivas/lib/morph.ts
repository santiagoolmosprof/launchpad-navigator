/**
 * Clara — Morph: empareja los elementos de dos diapositivas seguidas para animar el paso de una a otra.
 * Se emparejan por nombre, por linaje (un elemento y sus copias al duplicar la diapositiva) y, si no,
 * por contenido igual (mismo texto, misma imagen, misma forma y color).
 */
import { plain, type El } from "./model";

const sig = (e: El): string => {
  switch (e.kind) {
    case "text": return `t:${plain(e.html)}`;
    case "shape": return `s:${e.shape}:${e.icon ? e.icon.length : ""}:${plain(e.html)}`;
    case "image": return `i:${e.src.slice(0, 200)}${e.src.length}`;
    case "media": return `m:${e.src.length}`;
    case "chart": return `c:${e.chart}`;
    case "table": return `tb:${e.rows.length}`;
    case "line": return "l";
    case "embed": return `e:${e.doc}:${e.part}`;
  }
};

/** Mapa id del elemento nuevo → elemento de la diapositiva anterior. */
export function morphPairs(from: El[], to: El[]): Map<string, El> {
  const out = new Map<string, El>();
  const used = new Set<string>();
  const take = (b: El, a: El | undefined) => { if (a && !used.has(a.id) && !out.has(b.id)) { out.set(b.id, a); used.add(a.id); } };
  for (const b of to) if (b.name) take(b, from.find((a) => a.name === b.name && !used.has(a.id)));
  const root = (e: El) => e.mk ?? e.id;
  for (const b of to) if (!out.has(b.id)) take(b, from.find((a) => !used.has(a.id) && a.kind === b.kind && (a.id === b.id || root(a) === root(b) || a.id === root(b) || root(a) === b.id)));
  for (const b of to) if (!out.has(b.id)) take(b, from.find((a) => !used.has(a.id) && a.kind === b.kind && sig(a) === sig(b)));
  return out;
}
